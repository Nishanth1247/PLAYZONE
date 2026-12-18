-- PLAYZONE Room-Based Multiplayer Schema & RLS Migration
-- Phase 1: rooms, room_secrets, room_members, room_teams, room_game_config, room_players, room_events
-- Safe, idempotent migration for Supabase SQL Editor (Project: ydshegogaqsjhzbwgijp)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. ROOMS
CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL UNIQUE,
  game_type text NOT NULL CHECK (game_type IN ('auction', 'battle')),
  status text NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'in_progress', 'completed', 'closed')),
  host_session_id text NOT NULL,
  host_display_name text NOT NULL,
  has_pin boolean NOT NULL DEFAULT false,
  allow_custom_teams boolean NOT NULL DEFAULT false,
  max_teams integer NOT NULL CHECK (max_teams BETWEEN 2 AND 16),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rooms_room_code ON public.rooms (room_code);
CREATE INDEX IF NOT EXISTS idx_rooms_status ON public.rooms (status);
CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON public.rooms (expires_at);

-- 1b. ROOM SECRETS (Server-only PIN hashes; never readable via anon/authenticated SELECT)
CREATE TABLE IF NOT EXISTS public.room_secrets (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  join_pin_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. ROOM TEAMS
CREATE TABLE IF NOT EXISTS public.room_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  team_index integer NOT NULL,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#45C4A1',
  starting_purse numeric(10,2) NOT NULL DEFAULT 100,
  remaining_purse numeric(10,2) NOT NULL DEFAULT 100,
  is_custom boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_room_teams_name UNIQUE (room_id, name)
);

CREATE INDEX IF NOT EXISTS idx_room_teams_room_id ON public.room_teams (room_id);

-- 3. ROOM MEMBERS
CREATE TABLE IF NOT EXISTS public.room_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  display_name text NOT NULL,
  team_id uuid REFERENCES public.room_teams(id) ON DELETE SET NULL,
  team_name text NOT NULL,
  role text NOT NULL DEFAULT 'player' CHECK (role IN ('host', 'player')),
  is_ready boolean NOT NULL DEFAULT false,
  connection_status text NOT NULL DEFAULT 'online' CHECK (connection_status IN ('online', 'offline')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_room_members_session UNIQUE (room_id, session_id),
  CONSTRAINT uq_room_members_display_name UNIQUE (room_id, display_name)
);

CREATE INDEX IF NOT EXISTS idx_room_members_room_id ON public.room_members (room_id);

-- 4. ROOM GAME CONFIG
CREATE TABLE IF NOT EXISTS public.room_game_config (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  game_type text NOT NULL CHECK (game_type IN ('auction', 'battle')),
  starting_purse numeric(10,2) NOT NULL DEFAULT 100,
  min_squad_size integer NOT NULL DEFAULT 1,
  max_squad_size integer NOT NULL DEFAULT 8,
  players_per_team integer NOT NULL DEFAULT 3,
  match_lineup_size integer NOT NULL DEFAULT 3,
  timer_duration integer NOT NULL DEFAULT 20,
  shuffle_players boolean NOT NULL DEFAULT false,
  anti_self_bidding boolean NOT NULL DEFAULT true,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. ROOM PLAYERS
CREATE TABLE IF NOT EXISTS public.room_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_order integer NOT NULL,
  external_id text NOT NULL,
  name text NOT NULL,
  role text,
  category text,
  base_price numeric(10,2) NOT NULL DEFAULT 1,
  rating numeric(10,2),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sold', 'unsold')),
  sold_to_team_id uuid REFERENCES public.room_teams(id) ON DELETE SET NULL,
  sold_price numeric(10,2),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_players_room_id ON public.room_players (room_id, player_order);

-- 6. ROOM EVENTS
CREATE TABLE IF NOT EXISTS public.room_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  actor_session_id text,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_events_room_id ON public.room_events (room_id, created_at DESC);

-- =====================================================================
-- ROW LEVEL SECURITY (RLS)
-- Direct INSERT / UPDATE / DELETE from anon / authenticated is blocked.
-- room_secrets has zero SELECT policies (server-only via SECURITY DEFINER).
-- =====================================================================

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_game_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rooms_select_active" ON public.rooms;
CREATE POLICY "rooms_select_active" ON public.rooms
  FOR SELECT TO anon, authenticated
  USING (expires_at > now() AND status <> 'closed');

DROP POLICY IF EXISTS "room_teams_select" ON public.room_teams;
CREATE POLICY "room_teams_select" ON public.room_teams
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.expires_at > now() AND r.status <> 'closed'));

DROP POLICY IF EXISTS "room_members_select" ON public.room_members;
CREATE POLICY "room_members_select" ON public.room_members
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.expires_at > now() AND r.status <> 'closed'));

DROP POLICY IF EXISTS "room_game_config_select" ON public.room_game_config;
CREATE POLICY "room_game_config_select" ON public.room_game_config
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.expires_at > now() AND r.status <> 'closed'));

DROP POLICY IF EXISTS "room_players_select" ON public.room_players;
CREATE POLICY "room_players_select" ON public.room_players
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.expires_at > now() AND r.status <> 'closed'));

DROP POLICY IF EXISTS "room_events_select" ON public.room_events;
CREATE POLICY "room_events_select" ON public.room_events
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.expires_at > now() AND r.status <> 'closed'));

-- =====================================================================
-- HELPER: Generate unique 6-char room code
-- =====================================================================
CREATE OR REPLACE FUNCTION public.generate_playzone_room_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
  i integer;
BEGIN
  LOOP
    code := '';
    FOR i IN 1..6 LOOP
      code := code || substr(chars, floor(random() * length(chars) + 1)::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.rooms WHERE room_code = code);
  END LOOP;
  RETURN code;
END;
$$;

-- =====================================================================
-- RPC 1: CREATE PLAYZONE ROOM (Atomic)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.create_playzone_room(
  p_host_session_id text,
  p_host_display_name text,
  p_host_team_name text,
  p_game_type text,
  p_max_teams integer,
  p_allow_custom_teams boolean DEFAULT false,
  p_join_pin text DEFAULT NULL,
  p_teams jsonb DEFAULT '[]'::jsonb,
  p_config jsonb DEFAULT '{}'::jsonb,
  p_players jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room_id uuid;
  v_room_code text;
  v_has_pin boolean := (p_join_pin IS NOT NULL AND length(trim(p_join_pin)) > 0);
  v_pin_hash text := CASE WHEN v_has_pin THEN encode(digest(trim(p_join_pin), 'sha256'), 'hex') ELSE NULL END;
  v_team jsonb;
  v_idx integer := 0;
  v_team_id uuid;
  v_host_team_id uuid := NULL;
  v_starting_purse numeric(10,2) := COALESCE((p_config->>'startingPurse')::numeric, 100);
  v_player jsonb;
  v_p_idx integer := 0;
BEGIN
  IF p_host_session_id IS NULL OR length(trim(p_host_session_id)) = 0 THEN
    RAISE EXCEPTION 'Host session ID is required';
  END IF;
  IF p_host_display_name IS NULL OR length(trim(p_host_display_name)) = 0 THEN
    RAISE EXCEPTION 'Host display name is required';
  END IF;
  IF p_host_team_name IS NULL OR length(trim(p_host_team_name)) = 0 THEN
    RAISE EXCEPTION 'Host team name is required';
  END IF;
  IF p_game_type NOT IN ('auction', 'battle') THEN
    RAISE EXCEPTION 'Invalid game type';
  END IF;

  v_room_code := public.generate_playzone_room_code();

  INSERT INTO public.rooms (
    room_code, game_type, status, host_session_id, host_display_name,
    has_pin, allow_custom_teams, max_teams
  ) VALUES (
    v_room_code, p_game_type, 'lobby', trim(p_host_session_id), trim(p_host_display_name),
    v_has_pin, COALESCE(p_allow_custom_teams, false), GREATEST(2, LEAST(16, COALESCE(p_max_teams, 4)))
  )
  RETURNING id INTO v_room_id;

  IF v_has_pin THEN
    INSERT INTO public.room_secrets (room_id, join_pin_hash)
    VALUES (v_room_id, v_pin_hash);
  END IF;

  -- Insert teams
  FOR v_team IN SELECT * FROM jsonb_array_elements(COALESCE(p_teams, '[]'::jsonb))
  LOOP
    v_idx := v_idx + 1;
    INSERT INTO public.room_teams (
      room_id, team_index, name, color, starting_purse, remaining_purse, is_custom
    ) VALUES (
      v_room_id,
      v_idx,
      trim(v_team->>'name'),
      COALESCE(NULLIF(trim(v_team->>'color'), ''), '#45C4A1'),
      COALESCE((v_team->>'startingPurse')::numeric, v_starting_purse),
      COALESCE((v_team->>'startingPurse')::numeric, v_starting_purse),
      false
    )
    RETURNING id INTO v_team_id;

    IF lower(trim(v_team->>'name')) = lower(trim(p_host_team_name)) THEN
      v_host_team_id := v_team_id;
    END IF;
  END LOOP;

  IF v_host_team_id IS NULL THEN
    v_idx := v_idx + 1;
    INSERT INTO public.room_teams (
      room_id, team_index, name, color, starting_purse, remaining_purse, is_custom
    ) VALUES (
      v_room_id, v_idx, trim(p_host_team_name), '#45C4A1', v_starting_purse, v_starting_purse, true
    )
    RETURNING id INTO v_host_team_id;
  END IF;

  INSERT INTO public.room_members (
    room_id, session_id, display_name, team_id, team_name, role, is_ready, connection_status
  ) VALUES (
    v_room_id, trim(p_host_session_id), trim(p_host_display_name), v_host_team_id,
    trim(p_host_team_name), 'host', true, 'online'
  );

  INSERT INTO public.room_game_config (
    room_id, game_type, starting_purse, min_squad_size, max_squad_size,
    players_per_team, match_lineup_size, timer_duration, shuffle_players,
    anti_self_bidding, settings
  ) VALUES (
    v_room_id,
    p_game_type,
    v_starting_purse,
    COALESCE((p_config->>'minSquadSize')::integer, 1),
    COALESCE((p_config->>'maxSquadSize')::integer, 8),
    COALESCE((p_config->>'playersPerTeam')::integer, 3),
    COALESCE((p_config->>'matchLineupSize')::integer, 3),
    COALESCE((p_config->>'timerDuration')::integer, 20),
    COALESCE((p_config->>'shufflePlayers')::boolean, false),
    COALESCE((p_config->>'antiSelfBidding')::boolean, true),
    COALESCE(p_config, '{}'::jsonb)
  );

  FOR v_player IN SELECT * FROM jsonb_array_elements(COALESCE(p_players, '[]'::jsonb))
  LOOP
    v_p_idx := v_p_idx + 1;
    INSERT INTO public.room_players (
      room_id, player_order, external_id, name, role, category, base_price, rating, metadata
    ) VALUES (
      v_room_id,
      v_p_idx,
      COALESCE(v_player->>'id', 'p_' || v_p_idx),
      trim(v_player->>'name'),
      v_player->>'role',
      v_player->>'category',
      COALESCE((v_player->>'basePrice')::numeric, 1),
      CASE WHEN (v_player->>'rating') IS NOT NULL AND (v_player->>'rating') <> '' THEN (v_player->>'rating')::numeric ELSE NULL END,
      v_player - 'id' - 'name' - 'role' - 'category' - 'basePrice' - 'rating'
    );
  END LOOP;

  INSERT INTO public.room_events (room_id, actor_session_id, event_type, payload)
  VALUES (
    v_room_id,
    trim(p_host_session_id),
    'room_created',
    jsonb_build_object('host', trim(p_host_display_name), 'gameType', p_game_type, 'playerCount', v_p_idx)
  );

  RETURN jsonb_build_object(
    'roomId', v_room_id,
    'roomCode', v_room_code
  );
END;
$$;

-- =====================================================================
-- RPC 2: JOIN PLAYZONE ROOM
-- =====================================================================
CREATE OR REPLACE FUNCTION public.join_playzone_room(
  p_room_code text,
  p_session_id text,
  p_display_name text,
  p_team_name text,
  p_team_id uuid DEFAULT NULL,
  p_pin text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_pin_hash text;
  v_existing_member public.room_members%ROWTYPE;
  v_target_team public.room_teams%ROWTYPE;
  v_team_id uuid;
  v_team_name text;
  v_team_count integer;
  v_starting_purse numeric(10,2);
  v_member_id uuid;
BEGIN
  IF p_session_id IS NULL OR length(trim(p_session_id)) = 0 THEN
    RAISE EXCEPTION 'Session ID is required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE upper(room_code) = upper(trim(p_room_code))
    AND expires_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found or expired';
  END IF;

  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'This room has been closed by the host';
  END IF;

  SELECT * INTO v_existing_member
  FROM public.room_members
  WHERE room_id = v_room.id AND session_id = trim(p_session_id);

  IF FOUND THEN
    UPDATE public.room_members
    SET connection_status = 'online', last_seen_at = now()
    WHERE id = v_existing_member.id;

    RETURN jsonb_build_object(
      'roomId', v_room.id,
      'roomCode', v_room.room_code,
      'memberId', v_existing_member.id,
      'reconnected', true
    );
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Game has already started in this room';
  END IF;

  IF v_room.has_pin THEN
    SELECT join_pin_hash INTO v_pin_hash FROM public.room_secrets WHERE room_id = v_room.id;
    IF p_pin IS NULL OR v_pin_hash IS NULL OR encode(digest(trim(p_pin), 'sha256'), 'hex') <> v_pin_hash THEN
      RAISE EXCEPTION 'Invalid room PIN';
    END IF;
  END IF;

  IF p_display_name IS NULL OR length(trim(p_display_name)) = 0 THEN
    RAISE EXCEPTION 'Display name is required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = v_room.id AND lower(display_name) = lower(trim(p_display_name))
  ) THEN
    RAISE EXCEPTION 'Display name is already taken in this room';
  END IF;

  IF p_team_id IS NOT NULL THEN
    SELECT * INTO v_target_team
    FROM public.room_teams
    WHERE id = p_team_id AND room_id = v_room.id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected team does not exist in this room';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.room_members
      WHERE room_id = v_room.id AND team_id = v_target_team.id
    ) THEN
      RAISE EXCEPTION 'This team is already claimed by another player';
    END IF;

    v_team_id := v_target_team.id;
    v_team_name := v_target_team.name;
  ELSE
    IF p_team_name IS NULL OR length(trim(p_team_name)) = 0 THEN
      RAISE EXCEPTION 'Team name is required';
    END IF;

    SELECT * INTO v_target_team
    FROM public.room_teams
    WHERE room_id = v_room.id AND lower(name) = lower(trim(p_team_name));

    IF FOUND THEN
      IF EXISTS (
        SELECT 1 FROM public.room_members
        WHERE room_id = v_room.id AND team_id = v_target_team.id
      ) THEN
        RAISE EXCEPTION 'This team name is already claimed by another player';
      END IF;
      v_team_id := v_target_team.id;
      v_team_name := v_target_team.name;
    ELSE
      IF NOT v_room.allow_custom_teams THEN
        RAISE EXCEPTION 'Please select one of the host-configured teams';
      END IF;

      SELECT count(*) INTO v_team_count FROM public.room_teams WHERE room_id = v_room.id;
      IF v_team_count >= v_room.max_teams THEN
        RAISE EXCEPTION 'Maximum team limit (%) reached for this room', v_room.max_teams;
      END IF;

      SELECT starting_purse INTO v_starting_purse FROM public.room_game_config WHERE room_id = v_room.id;

      INSERT INTO public.room_teams (
        room_id, team_index, name, color, starting_purse, remaining_purse, is_custom
      ) VALUES (
        v_room.id, v_team_count + 1, trim(p_team_name), '#45C4A1', COALESCE(v_starting_purse, 100), COALESCE(v_starting_purse, 100), true
      )
      RETURNING id, name INTO v_team_id, v_team_name;
    END IF;
  END IF;

  INSERT INTO public.room_members (
    room_id, session_id, display_name, team_id, team_name, role, is_ready, connection_status
  ) VALUES (
    v_room.id, trim(p_session_id), trim(p_display_name), v_team_id, v_team_name, 'player', false, 'online'
  )
  RETURNING id INTO v_member_id;

  INSERT INTO public.room_events (room_id, actor_session_id, event_type, payload)
  VALUES (
    v_room.id,
    trim(p_session_id),
    'member_joined',
    jsonb_build_object('displayName', trim(p_display_name), 'teamName', v_team_name)
  );

  RETURN jsonb_build_object(
    'roomId', v_room.id,
    'roomCode', v_room.room_code,
    'memberId', v_member_id,
    'reconnected', false
  );
END;
$$;

-- =====================================================================
-- RPC 3: PARTICIPANT UPDATE OWN PROFILE / READY STATUS
-- =====================================================================
CREATE OR REPLACE FUNCTION public.update_room_member_state(
  p_room_id uuid,
  p_session_id text,
  p_display_name text DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_is_ready boolean DEFAULT NULL,
  p_connection_status text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_member public.room_members%ROWTYPE;
  v_team public.room_teams%ROWTYPE;
BEGIN
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.expires_at <= now() OR v_room.status = 'closed' THEN
    RAISE EXCEPTION 'Room not found, closed, or expired';
  END IF;

  SELECT * INTO v_member FROM public.room_members WHERE room_id = p_room_id AND session_id = trim(p_session_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Not a member of this room'; END IF;

  IF p_display_name IS NOT NULL AND length(trim(p_display_name)) > 0 THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot change display name after game starts'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.room_members
      WHERE room_id = p_room_id AND id <> v_member.id AND lower(display_name) = lower(trim(p_display_name))
    ) THEN
      RAISE EXCEPTION 'Display name is already taken';
    END IF;
    UPDATE public.room_members SET display_name = trim(p_display_name) WHERE id = v_member.id;
  END IF;

  IF p_team_id IS NOT NULL THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot change team after game starts'; END IF;
    SELECT * INTO v_team FROM public.room_teams WHERE id = p_team_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.room_members
      WHERE room_id = p_room_id AND id <> v_member.id AND team_id = p_team_id
    ) THEN
      RAISE EXCEPTION 'Team already claimed by another participant';
    END IF;
    UPDATE public.room_members SET team_id = v_team.id, team_name = v_team.name WHERE id = v_member.id;
  END IF;

  IF p_is_ready IS NOT NULL THEN
    UPDATE public.room_members SET is_ready = p_is_ready WHERE id = v_member.id;
  END IF;

  IF p_connection_status IN ('online', 'offline') THEN
    UPDATE public.room_members SET connection_status = p_connection_status, last_seen_at = now() WHERE id = v_member.id;
  ELSE
    UPDATE public.room_members SET last_seen_at = now() WHERE id = v_member.id;
  END IF;
END;
$$;

-- =====================================================================
-- RPC 4: PARTICIPANT LEAVE ROOM
-- =====================================================================
CREATE OR REPLACE FUNCTION public.leave_playzone_room(
  p_room_id uuid,
  p_session_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.room_members%ROWTYPE;
BEGIN
  SELECT * INTO v_member FROM public.room_members WHERE room_id = p_room_id AND session_id = trim(p_session_id);
  IF NOT FOUND THEN RETURN; END IF;
  IF v_member.role = 'host' THEN
    RAISE EXCEPTION 'Host cannot leave without closing the room';
  END IF;

  DELETE FROM public.room_members WHERE id = v_member.id;

  INSERT INTO public.room_events (room_id, actor_session_id, event_type, payload)
  VALUES (p_room_id, trim(p_session_id), 'member_left', jsonb_build_object('displayName', v_member.display_name));
END;
$$;

-- =====================================================================
-- RPC 5: HOST ACTIONS (Remove member, Assign team, Start game, Close room)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.host_manage_room(
  p_room_id uuid,
  p_host_session_id text,
  p_action text,
  p_target_member_id uuid DEFAULT NULL,
  p_team_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_member_count integer;
  v_target_member public.room_members%ROWTYPE;
  v_team public.room_teams%ROWTYPE;
BEGIN
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.expires_at <= now() THEN
    RAISE EXCEPTION 'Room not found or expired';
  END IF;

  IF v_room.host_session_id <> trim(p_host_session_id) THEN
    RAISE EXCEPTION 'Unauthorized: only the room host can perform this action';
  END IF;

  IF p_action = 'remove_member' THEN
    SELECT * INTO v_target_member FROM public.room_members WHERE id = p_target_member_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;
    IF v_target_member.role = 'host' THEN RAISE EXCEPTION 'Cannot remove host'; END IF;

    DELETE FROM public.room_members WHERE id = v_target_member.id;
    INSERT INTO public.room_events (room_id, actor_session_id, event_type, payload)
    VALUES (p_room_id, trim(p_host_session_id), 'member_removed', jsonb_build_object('displayName', v_target_member.display_name));

  ELSIF p_action = 'assign_team' THEN
    SELECT * INTO v_target_member FROM public.room_members WHERE id = p_target_member_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;
    SELECT * INTO v_team FROM public.room_teams WHERE id = p_team_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.room_members
      WHERE room_id = p_room_id AND id <> v_target_member.id AND team_id = p_team_id
    ) THEN
      RAISE EXCEPTION 'Team is already assigned to another participant';
    END IF;
    UPDATE public.room_members SET team_id = v_team.id, team_name = v_team.name WHERE id = v_target_member.id;

  ELSIF p_action = 'start_game' THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Room is not in lobby state'; END IF;
    SELECT count(*) INTO v_member_count FROM public.room_members WHERE room_id = p_room_id;
    IF v_member_count < 2 THEN
      RAISE EXCEPTION 'At least 2 participants are required to start the game';
    END IF;
    UPDATE public.rooms SET status = 'in_progress', updated_at = now() WHERE id = p_room_id;
    INSERT INTO public.room_events (room_id, actor_session_id, event_type, payload)
    VALUES (p_room_id, trim(p_host_session_id), 'game_started', jsonb_build_object('memberCount', v_member_count));

  ELSIF p_action = 'close_room' THEN
    UPDATE public.rooms SET status = 'closed', updated_at = now() WHERE id = p_room_id;
    INSERT INTO public.room_events (room_id, actor_session_id, event_type, payload)
    VALUES (p_room_id, trim(p_host_session_id), 'room_closed', '{}'::jsonb);

  ELSE
    RAISE EXCEPTION 'Unknown host action: %', p_action;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_playzone_room_code() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_playzone_room(text, text, text, text, integer, boolean, text, jsonb, jsonb, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_playzone_room(text, text, text, text, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_room_member_state(uuid, text, text, uuid, boolean, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_playzone_room(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.host_manage_room(uuid, text, text, uuid, uuid) TO anon, authenticated;

-- Enable Supabase Realtime idempotently per table
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['rooms', 'room_teams', 'room_members', 'room_game_config', 'room_events']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
