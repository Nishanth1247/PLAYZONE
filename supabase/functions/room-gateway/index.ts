// Supabase Edge Function: room-gateway
// - Enforces trusted server-side IP rate limiting for room previews & PIN joins
// - Issues scoped HS256 Realtime JWTs for private channel authorization (realtime.messages RLS)
// - Never exposes service_role or JWT secret to clients

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Ephemeral Edge-instance rate limiter (supplementing persistent PostgreSQL atomic rate limits)
const ipBuckets = new Map<string, { count: number; resetAt: number }>();

function checkEdgeRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = ipBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    ipBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip');
  if (cf) return cf.split(',')[0].trim();
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signRealtimeJwt(
  jwtSecret: string,
  payload: { room_id: string; member_id: string }
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({
      role: 'authenticated',
      aud: 'authenticated',
      sub: payload.member_id,
      room_id: payload.room_id,
      member_id: payload.member_id,
      iat: nowSec,
      exp: nowSec + 60 * 60 * 6, // 6 hours
    })
  );
  const signingInput = `${header}.${body}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(jwtSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${base64UrlEncode(new Uint8Array(sig))}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const jwtSecret = Deno.env.get('SUPABASE_JWT_SECRET') ?? '';

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Server configuration incomplete' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const clientIp = getClientIp(req);
    const body = await req.json();
    const action = String(body?.action || '');

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === 'preview') {
      if (!checkEdgeRateLimit(`preview:${clientIp}`, 20, 60_000)) {
        return new Response(JSON.stringify({ error: 'Too many room lookups. Please wait a minute.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data, error } = await admin.rpc('get_room_preview', {
        p_room_code: body.roomCode,
      });
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'join') {
      if (!checkEdgeRateLimit(`join:${clientIp}:${String(body.roomCode || '').toUpperCase()}`, 10, 60_000)) {
        return new Response(JSON.stringify({ error: 'Too many join attempts. Please wait before retrying.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data, error } = await admin.rpc('join_playzone_room', {
        p_room_code: body.roomCode,
        p_display_name: body.displayName ?? null,
        p_team_name: body.teamName ?? null,
        p_team_id: body.teamId ?? null,
        p_pin: body.pin ?? null,
        p_existing_token: body.existingToken ?? null,
      });
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const realtimeJwt =
        jwtSecret && data?.roomId && data?.memberId
          ? await signRealtimeJwt(jwtSecret, { room_id: data.roomId, member_id: data.memberId })
          : null;

      return new Response(JSON.stringify({ data: { ...data, realtimeJwt } }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'create') {
      const { data, error } = await admin.rpc('create_playzone_room', {
        p_host_display_name: body.hostDisplayName,
        p_host_team_name: body.hostTeamName,
        p_game_type: body.gameType,
        p_max_teams: body.maxTeams,
        p_allow_custom_teams: Boolean(body.allowCustomTeams),
        p_join_pin: body.joinPin ?? null,
        p_teams: body.teams ?? [],
        p_config: body.config ?? {},
        p_players: body.players ?? [],
      });
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const realtimeJwt =
        jwtSecret && data?.roomId && data?.memberId
          ? await signRealtimeJwt(jwtSecret, { room_id: data.roomId, member_id: data.memberId })
          : null;

      return new Response(JSON.stringify({ data: { ...data, realtimeJwt } }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'snapshot') {
      const { data, error } = await admin.rpc('get_room_snapshot', {
        p_room_code: body.roomCode,
        p_member_token: body.memberToken,
      });
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const realtimeJwt =
        jwtSecret && data?.room?.id && data?.currentMemberId
          ? await signRealtimeJwt(jwtSecret, { room_id: data.room.id, member_id: data.currentMemberId })
          : null;

      return new Response(JSON.stringify({ data: { ...data, realtimeJwt } }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err?.message || 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
