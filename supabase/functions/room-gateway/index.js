// Supabase Edge Function: room-gateway (Plain JavaScript)
// - Validates required server secrets (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_JWT_SECRET)
// - Extracts trusted proxy IP (cf-connecting-ip) and HMAC-hashes it before calling DB rate-limited RPCs
// - Enforces HTTP method & payload size limits (512 KB max)
// - Mints scoped HS256 Realtime JWTs for private channel authorization (realtime.messages RLS)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MAX_BODY_BYTES = 512 * 1024;
const ALLOWED_ACTIONS = new Set(['create', 'preview', 'join', 'snapshot', 'auction_action', 'sync']);

async function broadcastRoomSync(supabaseUrl, serviceRoleKey, topic, payload = {}) {
  if (!topic) return;
  try {
    await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            topic,
            event: 'room_sync',
            payload: { ...payload, ts: Date.now() },
            private: true,
          },
          {
            topic,
            event: 'room_sync',
            payload: { ...payload, ts: Date.now() },
            private: false,
          },
        ],
      }),
    });
  } catch {
    // Non-fatal if broadcast notify fails
  }
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// Trust ONLY the platform-controlled Cloudflare edge header (`cf-connecting-ip`).
// Never trust caller-spoofable `x-real-ip` or `x-forwarded-for` headers.
// If `cf-connecting-ip` is absent (e.g. local dev without Cloudflare proxy), fall back
// to a shared documented bucket so DB-backed rate limiting remains active.
function getTrustedClientIp(req) {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) {
    return cfIp.trim();
  }
  return 'unattributed_proxy_bucket';
}

function parseAllowCustomTeams(rawValue) {
  if (rawValue === undefined) {
    return { ok: true, value: false };
  }
  if (typeof rawValue !== 'boolean') {
    return { ok: false, error: 'allowCustomTeams must be a boolean (true or false)' };
  }
  return { ok: true, value: rawValue };
}

function base64UrlEncode(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signRealtimeJwt(jwtSecret, { roomId, memberId }) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      role: 'authenticated',
      aud: 'authenticated',
      sub: memberId,
      room_id: roomId,
      member_id: memberId,
      iat: nowSec,
      exp: nowSec + 60 * 60 * 6,
    })
  );
  const signingInput = `${header}.${payload}`;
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

function mapFailureStatus(code) {
  if (code === 'rate_limited' || code === 'pin_locked') return 429;
  if (code === 'conflict' || code === 'name_taken') return 409;
  return 400;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const jwtSecret = Deno.env.get('PLAYZONE_JWT_SECRET') ?? '';

  if (!supabaseUrl || !serviceRoleKey || !jwtSecret) {
    return jsonResponse(
      { error: 'Room gateway configuration is incomplete on server' },
      500
    );
  }

  const contentLength = Number(req.headers.get('content-length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Request payload exceeds size limit' }, 413);
  }

  let rawBody;
  try {
    rawBody = await req.text();
  } catch {
    return jsonResponse({ error: 'Unable to read request body' }, 400);
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Request payload exceeds size limit' }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  const action = typeof body?.action === 'string' ? body.action.trim() : '';
  if (!ALLOWED_ACTIONS.has(action)) {
    return jsonResponse({ error: 'Invalid or unsupported gateway action' }, 400);
  }

  const trustedIp = getTrustedClientIp(req);
  const sourceIpHash = await hmacSha256Hex(jwtSecret, `ip:${trustedIp}`);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (action === 'preview') {
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim() : '';
    if (!roomCode) {
      return jsonResponse({ error: 'Room code is required' }, 400);
    }

    const { data, error } = await admin.rpc('get_room_preview', {
      p_room_code: roomCode,
      p_source_ip_hash: sourceIpHash,
    });

    if (error) {
      return jsonResponse({ error: error.message }, 400);
    }
    if (data && data.ok === false) {
      return jsonResponse({ error: data.error || 'Preview unavailable' }, mapFailureStatus(data.code));
    }

    return jsonResponse({ data: data?.preview ?? null });
  }

  if (action === 'create') {
    if (!body.hostDisplayName || !body.hostTeamName || !body.gameType) {
      return jsonResponse({ error: 'Missing required room creation fields' }, 400);
    }

    const allowCustomCheck = parseAllowCustomTeams(body.allowCustomTeams);
    if (!allowCustomCheck.ok) {
      return jsonResponse({ error: allowCustomCheck.error }, 400);
    }

    const { data, error } = await admin.rpc('create_playzone_room', {
      p_host_display_name: body.hostDisplayName,
      p_host_team_name: body.hostTeamName,
      p_game_type: body.gameType,
      p_max_teams: body.maxTeams,
      p_allow_custom_teams: allowCustomCheck.value,
      p_join_pin: body.joinPin ?? null,
      p_teams: body.teams ?? [],
      p_config: body.config ?? {},
      p_players: body.players ?? [],
      p_source_ip_hash: sourceIpHash,
    });

    if (error) {
      return jsonResponse({ error: error.message }, 400);
    }
    if (!data || data.ok === false) {
      return jsonResponse({ error: data?.error || 'Failed to create room' }, mapFailureStatus(data?.code));
    }

    const realtimeJwt = await signRealtimeJwt(jwtSecret, {
      roomId: data.roomId,
      memberId: data.memberId,
    });

    return jsonResponse({ data: { ...data, realtimeJwt } });
  }

  if (action === 'join') {
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim() : '';
    if (!roomCode) {
      return jsonResponse({ error: 'Room code is required' }, 400);
    }

    const { data, error } = await admin.rpc('join_playzone_room', {
      p_room_code: roomCode,
      p_display_name: body.displayName ?? null,
      p_team_name: body.teamName ?? null,
      p_team_id: body.teamId ?? null,
      p_pin: body.pin ?? null,
      p_existing_token: body.existingToken ?? null,
      p_source_ip_hash: sourceIpHash,
    });

    if (error) {
      return jsonResponse({ error: error.message }, 400);
    }
    if (!data || data.ok === false) {
      return jsonResponse({ error: data?.error || 'Unable to join room' }, mapFailureStatus(data?.code));
    }

    // Notify approved room members (especially the host) of the new join request via server-side broadcast
    const serverRealtimeTopic = data.realtimeTopic || null;
    if (serverRealtimeTopic && !data.reconnected) {
      await broadcastRoomSync(supabaseUrl, serviceRoleKey, serverRealtimeTopic, { type: 'join_requested' });
    }

    const { realtimeTopic: _omitted, ...safeJoinData } = data;
    const isApproved = safeJoinData.admissionStatus === 'approved';
    const realtimeJwt = isApproved
      ? await signRealtimeJwt(jwtSecret, {
          roomId: safeJoinData.roomId,
          memberId: safeJoinData.memberId,
        })
      : null;

    return jsonResponse({ data: { ...safeJoinData, realtimeJwt } });
  }

  if (action === 'snapshot') {
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim() : '';
    const memberToken = typeof body.memberToken === 'string' ? body.memberToken.trim() : '';
    if (!roomCode || !memberToken) {
      return jsonResponse({ error: 'Room code and member token are required' }, 400);
    }

    const { data, error } = await admin.rpc('get_room_snapshot', {
      p_room_code: roomCode,
      p_member_token: memberToken,
    });

    if (error || !data?.room?.id || !data?.currentMemberId) {
      return jsonResponse({ error: error?.message || 'Unauthorized' }, 401);
    }

    const isApproved = data.admissionStatus === 'approved';
    const realtimeJwt = isApproved
      ? await signRealtimeJwt(jwtSecret, {
          roomId: data.room.id,
          memberId: data.currentMemberId,
        })
      : null;

    return jsonResponse({ data: { ...data, realtimeJwt } });
  }

  if (action === 'auction_action') {
    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim() : '';
    const memberToken = typeof body.memberToken === 'string' ? body.memberToken.trim() : '';
    const auctionAction = typeof body.auctionAction === 'string' ? body.auctionAction.trim() : '';
    const expectedVersion = body.expectedVersion ?? null;

    if (!roomId || !memberToken || !auctionAction) {
      return jsonResponse({ error: 'roomId, memberToken, and auctionAction are required' }, 400);
    }

    const { data, error } = await admin.rpc('auction_room_action', {
      p_room_id: roomId,
      p_member_token: memberToken,
      p_action: auctionAction,
      p_expected_version: expectedVersion,
    });

    if (error) {
      return jsonResponse({ error: error.message || `Auction action "${auctionAction}" failed` }, 400);
    }

    const { data: roomRow } = await admin
      .from('rooms')
      .select('id, realtime_secret')
      .eq('id', roomId)
      .maybeSingle();

    if (roomRow?.realtime_secret) {
      const topic = `playzone_room_${roomRow.id}_${roomRow.realtime_secret}`;
      await broadcastRoomSync(supabaseUrl, serviceRoleKey, topic, {
        type: 'auction_action',
        action: auctionAction,
        version: data?.version ?? null,
        auctionState: data ?? null,
      });
    }

    return jsonResponse({ data });
  }

  if (action === 'sync') {
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim() : '';
    const memberToken = typeof body.memberToken === 'string' ? body.memberToken.trim() : '';
    if (!roomCode || !memberToken) {
      return jsonResponse({ error: 'Room code and member token are required' }, 400);
    }

    const { data, error } = await admin.rpc('get_room_snapshot', {
      p_room_code: roomCode,
      p_member_token: memberToken,
    });

    if (error || !data?.room?.id || data.admissionStatus !== 'approved') {
      return jsonResponse({ error: error?.message || 'Unauthorized' }, 401);
    }

    if (data.room.realtime_topic) {
      await broadcastRoomSync(supabaseUrl, serviceRoleKey, data.room.realtime_topic, {
        type: 'room_sync',
      });
    }

    return jsonResponse({ data: { ok: true } });
  }

  return jsonResponse({ error: 'Unsupported action' }, 400);
});
