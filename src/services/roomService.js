import { supabase } from '../lib/supabaseClient';

const SESSION_ID_KEY = 'playzone_session_id';
const ACTIVE_ROOM_CODE_KEY = 'playzone_active_room_code';

const SAFE_ROOM_COLUMNS =
  'id, room_code, game_type, status, host_session_id, host_display_name, has_pin, allow_custom_teams, max_teams, expires_at, created_at, updated_at';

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
 * Persistent anonymous browser session ID used to identify host & participants
 * without requiring account sign-up.
 */
export function getOrCreateSessionId() {
  try {
    let existing = localStorage.getItem(SESSION_ID_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pz_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    localStorage.setItem(SESSION_ID_KEY, generated);
    return generated;
  } catch {
    return `pz_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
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
  const sessionId = getOrCreateSessionId();

  const { data, error } = await client.rpc('create_playzone_room', {
    p_host_session_id: sessionId,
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

  saveActiveRoomCode(data.roomCode);
  syncUrlRoomCode(data.roomCode);

  return {
    roomId: data.roomId,
    roomCode: data.roomCode,
    inviteUrl: buildRoomInviteUrl(data.roomCode),
    sessionId,
  };
}

/**
 * Fetch full room bundle by room code (room, teams, members, config, players, events).
 */
export async function fetchRoomSnapshot(roomCode) {
  const client = ensureSupabase();
  const normalized = String(roomCode || '').trim().toUpperCase();
  if (!normalized) {
    throw new Error('Room code is required');
  }

  const { data: room, error: roomError } = await client
    .from('rooms')
    .select(SAFE_ROOM_COLUMNS)
    .eq('room_code', normalized)
    .maybeSingle();

  if (roomError) {
    throw formatSupabaseError(roomError, 'Failed to look up room');
  }

  if (!room) {
    return null;
  }

  const [teamsRes, membersRes, configRes, playersRes, eventsRes] = await Promise.all([
    client.from('room_teams').select('*').eq('room_id', room.id).order('team_index', { ascending: true }),
    client.from('room_members').select('*').eq('room_id', room.id).order('joined_at', { ascending: true }),
    client.from('room_game_config').select('*').eq('room_id', room.id).maybeSingle(),
    client
      .from('room_players')
      .select('id, room_id, player_order, external_id, name, role, category, base_price, metadata, status, sold_to_team_id, sold_price')
      .eq('room_id', room.id)
      .order('player_order', { ascending: true }),
    client
      .from('room_events')
      .select('*')
      .eq('room_id', room.id)
      .order('created_at', { ascending: false })
      .limit(25),
  ]);

  if (teamsRes.error) throw formatSupabaseError(teamsRes.error);
  if (membersRes.error) throw formatSupabaseError(membersRes.error);
  if (configRes.error) throw formatSupabaseError(configRes.error);
  if (playersRes.error) throw formatSupabaseError(playersRes.error);
  if (eventsRes.error) throw formatSupabaseError(eventsRes.error);

  return {
    room,
    teams: teamsRes.data || [],
    members: membersRes.data || [],
    config: configRes.data || null,
    players: playersRes.data || [],
    events: eventsRes.data || [],
  };
}

/**
 * Join a room (or reconnect if session_id already belongs to the room).
 */
export async function joinRoom({
  roomCode,
  displayName,
  teamName,
  teamId = null,
  pin = null,
}) {
  const client = ensureSupabase();
  const sessionId = getOrCreateSessionId();
  const normalized = String(roomCode || '').trim().toUpperCase();

  const { data, error } = await client.rpc('join_playzone_room', {
    p_room_code: normalized,
    p_session_id: sessionId,
    p_display_name: displayName,
    p_team_name: teamName || '',
    p_team_id: teamId || null,
    p_pin: pin ? String(pin).trim() : null,
  });

  if (error) {
    throw formatSupabaseError(error, 'Unable to join room');
  }

  saveActiveRoomCode(data.roomCode);
  syncUrlRoomCode(data.roomCode);

  return {
    roomId: data.roomId,
    roomCode: data.roomCode,
    memberId: data.memberId,
    reconnected: Boolean(data.reconnected),
    sessionId,
  };
}

export async function updateMemberState(roomId, updates = {}) {
  const client = ensureSupabase();
  const sessionId = getOrCreateSessionId();

  const { error } = await client.rpc('update_room_member_state', {
    p_room_id: roomId,
    p_session_id: sessionId,
    p_display_name: updates.displayName ?? null,
    p_team_id: updates.teamId ?? null,
    p_is_ready: typeof updates.isReady === 'boolean' ? updates.isReady : null,
    p_connection_status: updates.connectionStatus ?? null,
  });

  if (error) {
    throw formatSupabaseError(error, 'Failed to update participant state');
  }
}

export async function leaveRoom(roomId) {
  const client = ensureSupabase();
  const sessionId = getOrCreateSessionId();

  const { error } = await client.rpc('leave_playzone_room', {
    p_room_id: roomId,
    p_session_id: sessionId,
  });

  if (error) {
    throw formatSupabaseError(error, 'Failed to leave room');
  }

  saveActiveRoomCode(null);
  syncUrlRoomCode(null);
}

export async function hostManageRoom(roomId, action, { targetMemberId = null, teamId = null } = {}) {
  const client = ensureSupabase();
  const sessionId = getOrCreateSessionId();

  const { error } = await client.rpc('host_manage_room', {
    p_room_id: roomId,
    p_host_session_id: sessionId,
    p_action: action,
    p_target_member_id: targetMemberId,
    p_team_id: teamId,
  });

  if (error) {
    throw formatSupabaseError(error, `Host action "${action}" failed`);
  }

  if (action === 'close_room') {
    saveActiveRoomCode(null);
    syncUrlRoomCode(null);
  }
}

/**
 * Subscribe to real-time room updates + Presence for online/offline tracking.
 */
export function subscribeToRoom(roomId, { onRoomUpdate, onPresenceSync }) {
  const client = ensureSupabase();
  const sessionId = getOrCreateSessionId();

  const channel = client
    .channel(`playzone_room_${roomId}`, {
      config: {
        presence: { key: sessionId },
      },
    })
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
      () => onRoomUpdate?.('rooms')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` },
      () => onRoomUpdate?.('room_members')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'room_teams', filter: `room_id=eq.${roomId}` },
      () => onRoomUpdate?.('room_teams')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'room_events', filter: `room_id=eq.${roomId}` },
      () => onRoomUpdate?.('room_events')
    )
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const onlineIds = new Set(Object.keys(state));
      onPresenceSync?.(onlineIds);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        try {
          await channel.track({
            session_id: sessionId,
            online_at: new Date().toISOString(),
          });
        } catch {
          // Ignore presence track failures
        }
      }
    });

  return () => {
    try {
      client.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
  };
}
