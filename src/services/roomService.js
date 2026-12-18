import { supabase } from '../lib/supabaseClient';

const ACTIVE_ROOM_CODE_KEY = 'playzone_active_room_code';
const CLIENT_FINGERPRINT_KEY = 'playzone_client_fp';
const tokenStorageKey = (roomCode) => `playzone_room_token_${String(roomCode || '').trim().toUpperCase()}`;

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

export function getClientFingerprint() {
  try {
    let fp = localStorage.getItem(CLIENT_FINGERPRINT_KEY);
    if (fp && fp.length >= 8) return fp;
    fp =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `fp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_FINGERPRINT_KEY, fp);
    return fp;
  } catch {
    return 'default';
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
 * Receives a server-issued 256-bit host memberToken.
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

  const { data, error } = await client.rpc('create_playzone_room', {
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

  if (error) {
    throw formatSupabaseError(error, 'Failed to create room');
  }

  saveMemberToken(data.roomCode, data.memberToken);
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
 * Safe pre-join preview lookup (does not expose member list, config, players, or secrets).
 */
export async function fetchRoomPreview(roomCode) {
  const client = ensureSupabase();
  const normalized = String(roomCode || '').trim().toUpperCase();
  if (!normalized) {
    throw new Error('Room code is required');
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

  const { data, error } = await client.rpc('get_room_snapshot', {
    p_room_code: normalized,
    p_member_token: memberToken,
  });

  if (error) {
    throw formatSupabaseError(error, 'Failed to load room snapshot');
  }

  return data || null;
}

/**
 * Join a room (or reconnect using stored server-issued memberToken).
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

  const { data, error } = await client.rpc('join_playzone_room', {
    p_room_code: normalized,
    p_display_name: displayName,
    p_team_name: teamName || null,
    p_team_id: teamId || null,
    p_pin: pin ? String(pin).trim() : null,
    p_existing_token: existingToken,
    p_client_fingerprint: getClientFingerprint(),
  });

  if (error) {
    throw formatSupabaseError(error, 'Unable to join room');
  }

  if (data.memberToken) {
    saveMemberToken(data.roomCode, data.memberToken);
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
 * Subscribe to the server-issued secret room Realtime channel (Broadcast + Presence).
 * Only authenticated room members receive `realtimeTopic` from `get_room_snapshot`.
 */
export function subscribeToRoom(realtimeTopic, memberId, { onRoomUpdate, onPresenceSync }) {
  const client = ensureSupabase();

  const channel = client
    .channel(realtimeTopic, {
      config: {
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
