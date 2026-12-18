import { supabase } from '../lib/supabaseClient';

const ACTIVE_ROOM_CODE_KEY = 'playzone_active_room_code';
const tokenStorageKey = (roomCode) => `playzone_room_token_${String(roomCode || '').trim().toUpperCase()}`;
const realtimeJwtStorageKey = (roomCode) => `playzone_room_rtjwt_${String(roomCode || '').trim().toUpperCase()}`;

function ensureSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase client is not initialized. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.'
    );
  }
  return supabase;
}

function formatSupabaseError(error, fallbackMsg = 'Room operation failed') {
  const msg = error?.message || fallbackMsg;
  if (
    msg.includes('Could not find the function') ||
    msg.includes('Could not find the table') ||
    error?.code === 'PGRST202' ||
    error?.code === 'PGRST205'
  ) {
    return new Error(
      'Supabase room tables/functions are not deployed yet. Run supabase/migrations/001_playzone_rooms.sql in your Supabase SQL Editor.'
    );
  }
  return new Error(msg);
}

/**
 * Call the trusted room-gateway Edge Function when deployed; if the Edge Function
 * itself is unreachable (404 / network), returns null so caller can fall back to RPC.
 */
async function invokeGateway(client, payload) {
  try {
    const { data, error } = await client.functions.invoke('room-gateway', {
      body: payload,
    });
    if (error) {
      // Distinguish Edge Function deployment missing vs application-level 4xx/429 error
      const status = error?.context?.status;
      if (status === 404 || error.name === 'FunctionsFetchError') {
        return { unavailable: true };
      }
      let serverMsg = error.message;
      try {
        const parsed = await error.context?.json?.();
        if (parsed?.error) serverMsg = parsed.error;
      } catch {
        // Keep default message
      }
      throw new Error(serverMsg || 'Gateway request failed');
    }
    return { unavailable: false, data: data?.data ?? null };
  } catch (err) {
    if (err?.message && !err.message.includes('FunctionsFetchError')) {
      throw err;
    }
    return { unavailable: true };
  }
}

export function getMemberToken(roomCode) {
  try {
    if (!roomCode) return null;
    return localStorage.getItem(tokenStorageKey(roomCode)) || null;
  } catch {
    return null;
  }
}

export function saveMemberToken(roomCode, token) {
  try {
    if (!roomCode) return;
    if (token) {
      localStorage.setItem(tokenStorageKey(roomCode), token);
    } else {
      localStorage.removeItem(tokenStorageKey(roomCode));
      localStorage.removeItem(realtimeJwtStorageKey(roomCode));
    }
  } catch {
    // Ignore storage errors
  }
}

export function getRealtimeJwt(roomCode) {
  try {
    if (!roomCode) return null;
    return localStorage.getItem(realtimeJwtStorageKey(roomCode)) || null;
  } catch {
    return null;
  }
}

export function saveRealtimeJwt(roomCode, jwt) {
  try {
    if (!roomCode) return;
    if (jwt) {
      localStorage.setItem(realtimeJwtStorageKey(roomCode), jwt);
    } else {
      localStorage.removeItem(realtimeJwtStorageKey(roomCode));
    }
  } catch {
    // Ignore storage errors
  }
}

export function getSavedActiveRoomCode() {
  try {
    return localStorage.getItem(ACTIVE_ROOM_CODE_KEY) || null;
  } catch {
    return null;
  }
}

export function saveActiveRoomCode(roomCode) {
  try {
    if (roomCode) {
      localStorage.setItem(ACTIVE_ROOM_CODE_KEY, String(roomCode).toUpperCase());
    } else {
      localStorage.removeItem(ACTIVE_ROOM_CODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildRoomInviteUrl(roomCode) {
  const normalized = String(roomCode || '').trim().toUpperCase();
  if (typeof window === 'undefined') return `?room=${normalized}`;
  const url = new URL(window.location.href);
  url.pathname = '/';
  url.search = `?room=${encodeURIComponent(normalized)}`;
  url.hash = '';
  return url.toString();
}

export function extractRoomCodeFromUrl() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get('room') || params.get('join') || params.get('code');
  if (queryCode && queryCode.trim()) {
    return queryCode.trim().toUpperCase();
  }
  const pathMatch = window.location.pathname.match(/^\/(?:join|room)\/([A-Za-z0-9]{4,12})\/?$/i);
  if (pathMatch) {
    return pathMatch[1].toUpperCase();
  }
  return null;
}

export function syncUrlRoomCode(roomCode) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (roomCode) {
      url.searchParams.set('room', String(roomCode).toUpperCase());
    } else {
      url.searchParams.delete('room');
      url.searchParams.delete('join');
      url.searchParams.delete('code');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API errors
  }
}

/**
 * Create an Auction or Battle multiplayer room atomically in Supabase.
 * Receives a server-issued 256-bit host memberToken and scoped Realtime JWT.
 */
export async function createRoom({
  hostDisplayName,
  hostTeamName,
  gameType,
  maxTeams,
  allowCustomTeams = false,
  joinPin = null,
  teams = [],
  config = {},
  players = [],
}) {
  const client = ensureSupabase();

  const gw = await invokeGateway(client, {
    action: 'create',
    hostDisplayName,
    hostTeamName,
    gameType,
    maxTeams: Number(maxTeams) || teams.length || 4,
    allowCustomTeams: Boolean(allowCustomTeams),
    joinPin: joinPin ? String(joinPin).trim() : null,
    teams,
    config,
    players,
  });

  let data = gw.data;
  if (gw.unavailable) {
    const res = await client.rpc('create_playzone_room', {
      p_host_display_name: hostDisplayName,
      p_host_team_name: hostTeamName,
      p_game_type: gameType,
      p_max_teams: Number(maxTeams) || teams.length || 4,
      p_allow_custom_teams: Boolean(allowCustomTeams),
      p_join_pin: joinPin ? String(joinPin).trim() : null,
      p_teams: teams,
      p_config: config,
      p_players: players,
    });
    if (res.error) throw formatSupabaseError(res.error, 'Failed to create room');
    data = res.data;
  }

  saveMemberToken(data.roomCode, data.memberToken);
  if (data.realtimeJwt) saveRealtimeJwt(data.roomCode, data.realtimeJwt);
  saveActiveRoomCode(data.roomCode);
  syncUrlRoomCode(data.roomCode);

  return {
    roomId: data.roomId,
    roomCode: data.roomCode,
    memberId: data.memberId,
    inviteUrl: buildRoomInviteUrl(data.roomCode),
  };
}

/**
 * Rate-limited minimal pre-join preview lookup.
 */
export async function fetchRoomPreview(roomCode) {
  const client = ensureSupabase();
  const normalized = String(roomCode || '').trim().toUpperCase();
  if (!normalized) {
    throw new Error('Room code is required');
  }

  const gw = await invokeGateway(client, {
    action: 'preview',
    roomCode: normalized,
  });

  if (!gw.unavailable) {
    return gw.data || null;
  }

  const { data, error } = await client.rpc('get_room_preview', {
    p_room_code: normalized,
  });

  if (error) {
    throw formatSupabaseError(error, 'Failed to look up room');
  }

  return data || null;
}

/**
 * Authenticated room snapshot retrieval (requires valid server-issued memberToken).
 */
export async function fetchRoomSnapshot(roomCode) {
  const client = ensureSupabase();
  const normalized = String(roomCode || '').trim().toUpperCase();
  const memberToken = getMemberToken(normalized);

  if (!normalized || !memberToken) {
    return null;
  }

  const gw = await invokeGateway(client, {
    action: 'snapshot',
    roomCode: normalized,
    memberToken,
  });

  let data = gw.data;
  if (gw.unavailable) {
    const res = await client.rpc('get_room_snapshot', {
      p_room_code: normalized,
      p_member_token: memberToken,
    });
    if (res.error) throw formatSupabaseError(res.error, 'Failed to load room snapshot');
    data = res.data;
  }

  if (data?.realtimeJwt) {
    saveRealtimeJwt(normalized, data.realtimeJwt);
  }

  return data || null;
}

/**
 * Join a room (or reconnect using stored server-issued memberToken).
 * Rate limiting is enforced server-side via trusted headers + atomic DB locks.
 */
export async function joinRoom({
  roomCode,
  displayName = null,
  teamName = null,
  teamId = null,
  pin = null,
}) {
  const client = ensureSupabase();
  const normalized = String(roomCode || '').trim().toUpperCase();
  const existingToken = getMemberToken(normalized);

  const gw = await invokeGateway(client, {
    action: 'join',
    roomCode: normalized,
    displayName,
    teamName: teamName || null,
    teamId: teamId || null,
    pin: pin ? String(pin).trim() : null,
    existingToken,
  });

  let data = gw.data;
  if (gw.unavailable) {
    const res = await client.rpc('join_playzone_room', {
      p_room_code: normalized,
      p_display_name: displayName,
      p_team_name: teamName || null,
      p_team_id: teamId || null,
      p_pin: pin ? String(pin).trim() : null,
      p_existing_token: existingToken,
    });
    if (res.error) throw formatSupabaseError(res.error, 'Unable to join room');
    data = res.data;
  }

  if (data.memberToken) {
    saveMemberToken(data.roomCode, data.memberToken);
  }
  if (data.realtimeJwt) {
    saveRealtimeJwt(data.roomCode, data.realtimeJwt);
  }
  saveActiveRoomCode(data.roomCode);
  syncUrlRoomCode(data.roomCode);

  return {
    roomId: data.roomId,
    roomCode: data.roomCode,
    memberId: data.memberId,
    reconnected: Boolean(data.reconnected),
  };
}

export async function updateMemberState(roomId, roomCode, updates = {}) {
  const client = ensureSupabase();
  const memberToken = getMemberToken(roomCode);
  if (!memberToken) throw new Error('Missing room session token');

  const { error } = await client.rpc('update_room_member_state', {
    p_room_id: roomId,
    p_member_token: memberToken,
    p_display_name: updates.displayName ?? null,
    p_team_id: updates.teamId ?? null,
    p_is_ready: typeof updates.isReady === 'boolean' ? updates.isReady : null,
    p_connection_status: updates.connectionStatus ?? null,
  });

  if (error) {
    throw formatSupabaseError(error, 'Failed to update participant state');
  }
}

export async function leaveRoom(roomId, roomCode) {
  const client = ensureSupabase();
  const memberToken = getMemberToken(roomCode);
  if (memberToken) {
    const { error } = await client.rpc('leave_playzone_room', {
      p_room_id: roomId,
      p_member_token: memberToken,
    });
    if (error) {
      throw formatSupabaseError(error, 'Failed to leave room');
    }
  }

  saveMemberToken(roomCode, null);
  saveActiveRoomCode(null);
  syncUrlRoomCode(null);
}

export async function hostManageRoom(roomId, roomCode, action, { targetMemberId = null, teamId = null } = {}) {
  const client = ensureSupabase();
  const memberToken = getMemberToken(roomCode);
  if (!memberToken) throw new Error('Missing host session token');

  const { error } = await client.rpc('host_manage_room', {
    p_room_id: roomId,
    p_member_token: memberToken,
    p_action: action,
    p_target_member_id: targetMemberId,
    p_team_id: teamId,
  });

  if (error) {
    throw formatSupabaseError(error, `Host action "${action}" failed`);
  }

  if (action === 'close_room') {
    saveMemberToken(roomCode, null);
    saveActiveRoomCode(null);
    syncUrlRoomCode(null);
  }
}

/**
 * Subscribe to the private room-scoped Realtime channel (Broadcast + Presence).
 * Uses `config: { private: true }` enforced by `realtime.messages` RLS policies,
 * authenticated with the room-scoped JWT issued by `room-gateway`.
 */
export function subscribeToRoom(realtimeTopic, memberId, { roomCode, realtimeJwt, onRoomUpdate, onPresenceSync }) {
  const client = ensureSupabase();
  const tokenToUse = realtimeJwt || getRealtimeJwt(roomCode);

  if (tokenToUse && typeof client.realtime?.setAuth === 'function') {
    client.realtime.setAuth(tokenToUse);
  }

  const channel = client
    .channel(realtimeTopic, {
      config: {
        private: true,
        broadcast: { self: false },
        presence: { key: memberId },
      },
    })
    .on('broadcast', { event: 'room_sync' }, () => {
      onRoomUpdate?.();
    })
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const onlineIds = new Set(Object.keys(state));
      onPresenceSync?.(onlineIds);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        try {
          await channel.track({
            member_id: memberId,
            online_at: new Date().toISOString(),
          });
        } catch {
          // Ignore presence track failures
        }
      }
    });

  const notifyPeers = () => {
    try {
      channel.send({
        type: 'broadcast',
        event: 'room_sync',
        payload: { ts: Date.now() },
      });
    } catch {
      // Ignore broadcast send failures
    }
  };

  return {
    notifyPeers,
    unsubscribe: () => {
      try {
        client.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    },
  };
}
