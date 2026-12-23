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
      'Supabase room schema is not deployed yet. Run supabase/migrations/001_playzone_rooms.sql in your Supabase SQL Editor.'
    );
  }
  return new Error(msg);
}

/**
 * Mandatory gateway invocation for rate-limited & JWT-minting operations.
 * Never falls back to direct unauthenticated RPCs.
 */
async function invokeGatewayRequired(client, payload) {
  const { data, error } = await client.functions.invoke('room-gateway', {
    body: payload,
  });

  if (error) {
    const status = error?.context?.status;
    if (status === 404 || error.name === 'FunctionsFetchError') {
      throw new Error(
        'Multiplayer room gateway is temporarily unavailable. Please try again in a moment.'
      );
    }
    let serverMsg = error.message;
    try {
      const parsed = await error.context?.json?.();
      if (parsed?.error) serverMsg = parsed.error;
    } catch {
      // Keep default message
    }
    throw new Error(serverMsg || 'Room gateway request failed. Please try again.');
  }

  return data?.data ?? null;
}

function isJwtExpiringSoon(jwt, bufferSeconds = 600) {
  if (!jwt || typeof jwt !== 'string') return true;
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(base64));
    if (!json?.exp) return true;
    const nowSec = Math.floor(Date.now() / 1000);
    return json.exp - nowSec <= bufferSeconds;
  } catch {
    return true;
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
 * Create an Auction or Battle multiplayer room exclusively via room-gateway.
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

  const data = await invokeGatewayRequired(client, {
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

  if (!data?.roomCode || !data?.memberToken || !data?.realtimeJwt) {
    throw new Error('Room creation response was incomplete. Please retry.');
  }

  saveMemberToken(data.roomCode, data.memberToken);
  saveRealtimeJwt(data.roomCode, data.realtimeJwt);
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
 * Rate-limited minimal pre-join preview lookup exclusively via room-gateway.
 */
export async function fetchRoomPreview(roomCode) {
  const client = ensureSupabase();
  const normalized = String(roomCode || '').trim().toUpperCase();
  if (!normalized) {
    throw new Error('Room code is required');
  }

  const data = await invokeGatewayRequired(client, {
    action: 'preview',
    roomCode: normalized,
  });

  return data || null;
}

/**
 * Authenticated room snapshot retrieval via room-gateway (refreshes Realtime JWT).
 */
export async function fetchRoomSnapshot(roomCode) {
  const client = ensureSupabase();
  const normalized = String(roomCode || '').trim().toUpperCase();
  const memberToken = getMemberToken(normalized);

  if (!normalized || !memberToken) {
    return null;
  }

  const data = await invokeGatewayRequired(client, {
    action: 'snapshot',
    roomCode: normalized,
    memberToken,
  });

  if (data?.realtimeJwt) {
    saveRealtimeJwt(normalized, data.realtimeJwt);
    if (typeof client.realtime?.setAuth === 'function') {
      client.realtime.setAuth(data.realtimeJwt);
    }
  }

  return data || null;
}

/**
 * Join a room (or reconnect using stored server-issued memberToken) exclusively via room-gateway.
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

  const data = await invokeGatewayRequired(client, {
    action: 'join',
    roomCode: normalized,
    displayName,
    teamName: teamName || null,
    teamId: teamId || null,
    pin: pin ? String(pin).trim() : null,
    existingToken,
  });

  if (!data?.roomCode) {
    throw new Error('Unable to complete room join. Please retry.');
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
    admissionStatus: data.admissionStatus || 'pending',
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

  await invokeGatewayRequired(client, {
    action: 'sync',
    roomCode: String(roomCode || '').trim().toUpperCase(),
    memberToken,
  }).catch(() => {});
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
    return;
  }

  await invokeGatewayRequired(client, {
    action: 'sync',
    roomCode: String(roomCode || '').trim().toUpperCase(),
    memberToken,
  }).catch(() => {});
}

/**
 * Execute an authoritative server-side Auction Arena action via room-gateway
 * so the server atomically mutates state AND broadcasts `room_sync` to all peers.
 */
export async function auctionRoomAction(roomId, roomCode, action, expectedVersion = null) {
  const client = ensureSupabase();
  const memberToken = getMemberToken(roomCode);
  if (!memberToken) throw new Error('Missing room session token');

  try {
    const gatewayResult = await invokeGatewayRequired(client, {
      action: 'auction_action',
      roomId,
      roomCode: String(roomCode || '').trim().toUpperCase(),
      memberToken,
      auctionAction: action,
      expectedVersion,
    });
    return gatewayResult;
  } catch (err) {
    const msg = String(err?.message || '');
    // Backwards-compatible fallback if Edge Function hasn't been redeployed with `auction_action` yet
    if (!msg.includes('Invalid or unsupported gateway action')) {
      throw err;
    }
    const { data, error } = await client.rpc('auction_room_action', {
      p_room_id: roomId,
      p_member_token: memberToken,
      p_action: action,
      p_expected_version: expectedVersion,
    });
    if (error) {
      throw formatSupabaseError(error, `Auction action "${action}" failed`);
    }
    return data;
  }
}

/**
 * Subscribe to the room-scoped Realtime channel (Broadcast + Presence).
 * Attempts `private: true` with the scoped Realtime JWT first; if the project
 * lacks `realtime.messages` policies or JWT secret alignment, automatically falls
 * back to the 256-bit secret `realtimeTopic` channel so live updates never drop.
 */
const topicSubscribers = new Map();

export function subscribeToRoom(
  realtimeTopic,
  memberId,
  { roomCode, realtimeJwt, onRoomUpdate, onPresenceSync, onStatusChange }
) {
  const client = ensureSupabase();
  const tokenToUse = realtimeJwt || getRealtimeJwt(roomCode);

  if (tokenToUse && typeof client.realtime?.setAuth === 'function') {
    client.realtime.setAuth(tokenToUse);
  }

  const subToken = Symbol('room_sub');
  if (!topicSubscribers.has(realtimeTopic)) {
    topicSubscribers.set(realtimeTopic, new Set());
  }
  topicSubscribers.get(realtimeTopic).add(subToken);

  let activeChannel = null;
  let isDisposed = false;
  let isSubscribed = false;
  let didFallback = false;
  let fallbackTimer = null;
  const pendingNotifyQueue = [];

  const flushQueue = (ch) => {
    if (!ch || !isSubscribed) return;
    while (pendingNotifyQueue.length > 0) {
      const payload = pendingNotifyQueue.shift();
      try {
        ch.send({
          type: 'broadcast',
          event: 'room_sync',
          payload: { ...(payload || {}), ts: Date.now() },
        });
      } catch {
        // Ignore broadcast send failures
      }
    }
  };

  const attachChannel = (usePrivate) => {
    if (isDisposed) return;
    clearTimeout(fallbackTimer);

    const ch = client
      .channel(realtimeTopic, {
        config: {
          private: usePrivate,
          broadcast: { self: false },
          presence: { key: memberId },
        },
      })
      .on('broadcast', { event: 'room_sync' }, ({ payload }) => {
        if (!isDisposed) onRoomUpdate?.(payload || {});
      })
      .on('presence', { event: 'sync' }, () => {
        if (isDisposed) return;
        const state = ch.presenceState();
        const onlineIds = new Set(Object.keys(state));
        onPresenceSync?.(onlineIds);
      })
      .subscribe(async (status) => {
        if (isDisposed) return;
        isSubscribed = status === 'SUBSCRIBED';
        if (isSubscribed) {
          clearTimeout(fallbackTimer);
        }
        onStatusChange?.(status);

        if (status === 'SUBSCRIBED') {
          try {
            await ch.track({
              member_id: memberId,
              online_at: new Date().toISOString(),
            });
          } catch {
            // Ignore presence track failures
          }
          flushQueue(ch);
        } else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && usePrivate && !didFallback) {
          didFallback = true;
          clearTimeout(fallbackTimer);
          try {
            client.removeChannel(ch);
          } catch {
            // Ignore cleanup error
          }
          attachChannel(false);
        }
      });

    if (usePrivate && !didFallback) {
      fallbackTimer = setTimeout(() => {
        if (!isDisposed && !isSubscribed && !didFallback) {
          didFallback = true;
          try {
            client.removeChannel(ch);
          } catch {
            // Ignore cleanup error
          }
          attachChannel(false);
        }
      }, 2500);
    }

    activeChannel = ch;
  };

  attachChannel(Boolean(tokenToUse));

  // Proactively refresh Realtime JWT if expiring within 10 minutes
  const refreshInterval = setInterval(async () => {
    const currentJwt = getRealtimeJwt(roomCode);
    if (isJwtExpiringSoon(currentJwt, 600)) {
      try {
        await fetchRoomSnapshot(roomCode);
      } catch {
        // Member may have been removed or room closed
      }
    }
  }, 5 * 60 * 1000);

  const notifyPeers = (payload = {}) => {
    if (isDisposed) return;
    if (!activeChannel || !isSubscribed) {
      pendingNotifyQueue.push(payload);
      return;
    }
    try {
      activeChannel.send({
        type: 'broadcast',
        event: 'room_sync',
        payload: { ...payload, ts: Date.now() },
      });
    } catch {
      // Ignore broadcast send failures
    }
  };

  return {
    notifyPeers,
    unsubscribe: () => {
      isDisposed = true;
      isSubscribed = false;
      clearTimeout(fallbackTimer);
      clearInterval(refreshInterval);
      const subs = topicSubscribers.get(realtimeTopic);
      if (subs) {
        subs.delete(subToken);
        if (subs.size === 0) {
          topicSubscribers.delete(realtimeTopic);
          if (activeChannel) {
            try {
              client.removeChannel(activeChannel);
            } catch {
              // Ignore cleanup errors
            }
          }
        }
      }
      activeChannel = null;
    },
  };
}
