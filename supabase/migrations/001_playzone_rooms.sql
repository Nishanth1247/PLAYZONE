-- PLAYZONE Room-Based Multiplayer Schema, RLS & Hardened RPC Migration
-- Security & Concurrency Model:
--   1. Zero public SELECT/INSERT/UPDATE/DELETE policies on all room tables.
--   2. Gateway-only RPCs (create_playzone_room, get_room_preview, join_playzone_room)
--      are revoked from anon/authenticated and granted ONLY to service_role.
--   3. Durable rate-limiting: invalid PINs & throttled requests return structured JSON
--      ({ ok: false, ... }) instead of raising exceptions so PostgreSQL commits attempt counters.
--   4. Atomic team assignment via partial unique index + SELECT ... FOR UPDATE row locking.
--   5. Private Realtime Broadcast authorization via SECURITY DEFINER _can_access_room_realtime()
--      checking JWT room_id + member_id against live room_members rows.

CREATE SCHEMA IF NOT EXISTS extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') THEN
    CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
  ELSE
    IF EXISTS (
      SELECT 1
      FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace
      WHERE e.extname = 'pgcrypto' AND n.nspname <> 'extensions'
    ) THEN
      ALTER EXTENSION pgcrypto SET SCHEMA extensions;
    END IF;
  END IF;
END $$;

-- =====================================================================
-- 1. TABLES
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL UNIQUE,
  game_type text NOT NULL CHECK (game_type IN ('auction', 'battle')),
  status text NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'in_progress', 'completed', 'closed')),
  host_token_hash text NOT NULL,
  host_display_name text NOT NULL,
  realtime_secret text NOT NULL,
  has_pin boolean NOT NULL DEFAULT false,
  allow_custom_teams boolean NOT NULL DEFAULT false,
  max_teams integer NOT NULL CHECK (max_teams BETWEEN 2 AND 16),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS host_token_hash text;
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS realtime_secret text;

-- Safely handle any legacy pre-opaque-token rooms:
-- Never invent fake host credentials that the original host does not possess.
-- Close any legacy room lacking host_token_hash or realtime_secret, then enforce
-- active-credential integrity and apply NOT NULL when no legacy NULL rows remain.
DO $$
BEGIN
  UPDATE public.rooms
  SET status = 'closed', updated_at = now()
  WHERE (host_token_hash IS NULL OR realtime_secret IS NULL)
    AND status <> 'closed';

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_rooms_active_credentials'
      AND conrelid = 'public.rooms'::regclass
  ) THEN
    ALTER TABLE public.rooms
      ADD CONSTRAINT chk_rooms_active_credentials
      CHECK (status = 'closed' OR (host_token_hash IS NOT NULL AND realtime_secret IS NOT NULL));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.rooms WHERE host_token_hash IS NULL OR realtime_secret IS NULL
  ) THEN
    ALTER TABLE public.rooms ALTER COLUMN host_token_hash SET NOT NULL;
    ALTER TABLE public.rooms ALTER COLUMN realtime_secret SET NOT NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rooms_room_code ON public.rooms (room_code);
CREATE INDEX IF NOT EXISTS idx_rooms_status ON public.rooms (status);
CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON public.rooms (expires_at);

CREATE TABLE IF NOT EXISTS public.room_secrets (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  join_pin_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_pin_attempts (
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  attempt_key text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, attempt_key)
);

CREATE TABLE IF NOT EXISTS public.room_preview_attempts (
  attempt_key text PRIMARY KEY,
  request_count integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_create_attempts (
  attempt_key text PRIMARY KEY,
  request_count integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_join_attempts (
  attempt_key text PRIMARY KEY,
  request_count integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  team_index integer NOT NULL,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#45C4A1',
  starting_purse numeric(10,2) NOT NULL DEFAULT 100 CHECK (starting_purse > 0 AND starting_purse <= 100000),
  remaining_purse numeric(10,2) NOT NULL DEFAULT 100 CHECK (remaining_purse >= 0),
  is_custom boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_room_teams_name UNIQUE (room_id, name)
);

CREATE INDEX IF NOT EXISTS idx_room_teams_room_id ON public.room_teams (room_id);

CREATE TABLE IF NOT EXISTS public.room_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  member_token_hash text NOT NULL,
  display_name text NOT NULL,
  team_id uuid REFERENCES public.room_teams(id) ON DELETE SET NULL,
  team_name text NOT NULL,
  role text NOT NULL DEFAULT 'player' CHECK (role IN ('host', 'player')),
  admission_status text NOT NULL DEFAULT 'approved' CHECK (admission_status IN ('pending', 'approved', 'rejected')),
  is_ready boolean NOT NULL DEFAULT false,
  connection_status text NOT NULL DEFAULT 'online' CHECK (connection_status IN ('online', 'offline')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_room_members_token_hash UNIQUE (room_id, member_token_hash),
  CONSTRAINT uq_room_members_display_name UNIQUE (room_id, display_name)
);

ALTER TABLE public.room_members
  ADD COLUMN IF NOT EXISTS admission_status text NOT NULL DEFAULT 'approved'
  CHECK (admission_status IN ('pending', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_room_members_room_id ON public.room_members (room_id);

DROP INDEX IF EXISTS public.uq_room_members_room_team;

CREATE TABLE IF NOT EXISTS public.room_game_config (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  game_type text NOT NULL CHECK (game_type IN ('auction', 'battle')),
  auction_format text NOT NULL DEFAULT 'cinema' CHECK (auction_format IN ('ipl_full', 'ipl_quick', 'cinema')),
  starting_purse numeric(10,2) NOT NULL DEFAULT 100 CHECK (starting_purse > 0 AND starting_purse <= 100000),
  min_squad_size integer NOT NULL DEFAULT 0 CHECK (min_squad_size >= 0 AND min_squad_size <= 50),
  max_squad_size integer NOT NULL DEFAULT 8 CHECK (max_squad_size >= 1 AND max_squad_size <= 50),
  max_overseas integer,
  players_per_team integer NOT NULL DEFAULT 3 CHECK (players_per_team >= 1 AND players_per_team <= 25),
  match_lineup_size integer NOT NULL DEFAULT 3 CHECK (match_lineup_size >= 1 AND match_lineup_size <= 25),
  timer_duration integer NOT NULL DEFAULT 20 CHECK (timer_duration BETWEEN 5 AND 300),
  reveal_duration integer NOT NULL DEFAULT 30 CHECK (reveal_duration BETWEEN 5 AND 120),
  shuffle_players boolean NOT NULL DEFAULT false,
  anti_self_bidding boolean NOT NULL DEFAULT true,
  unsold_round_enabled boolean NOT NULL DEFAULT false,
  allow_pause_requests boolean NOT NULL DEFAULT true,
  winner_method text NOT NULL DEFAULT 'total_points' CHECK (winner_method IN ('total_points', 'average_points')),
  min_rated_players integer NOT NULL DEFAULT 0 CHECK (min_rated_players >= 0 AND min_rated_players <= 50),
  enabled_sets jsonb NOT NULL DEFAULT '[]'::jsonb,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.room_game_config
  ADD COLUMN IF NOT EXISTS auction_format text NOT NULL DEFAULT 'cinema',
  ADD COLUMN IF NOT EXISTS max_overseas integer,
  ADD COLUMN IF NOT EXISTS reveal_duration integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS unsold_round_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_pause_requests boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS winner_method text NOT NULL DEFAULT 'total_points',
  ADD COLUMN IF NOT EXISTS min_rated_players integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS enabled_sets jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  ALTER TABLE public.room_game_config DROP CONSTRAINT IF EXISTS room_game_config_min_squad_size_check;
  ALTER TABLE public.room_game_config ADD CONSTRAINT room_game_config_min_squad_size_check
    CHECK (min_squad_size >= 0 AND min_squad_size <= 50);
END $$;

CREATE TABLE IF NOT EXISTS public.room_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_order integer NOT NULL,
  external_id text NOT NULL,
  name text NOT NULL,
  role text,
  category text,
  nationality text,
  is_overseas boolean NOT NULL DEFAULT false,
  is_capped boolean NOT NULL DEFAULT true,
  auction_set text,
  base_price numeric(10,2) NOT NULL DEFAULT 1 CHECK (base_price > 0 AND base_price <= 10000),
  rating numeric(10,2) CHECK (rating IS NULL OR (rating >= 0 AND rating <= 1000)),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sold', 'unsold')),
  sold_to_team_id uuid REFERENCES public.room_teams(id) ON DELETE SET NULL,
  sold_price numeric(10,2),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.room_players
  ADD COLUMN IF NOT EXISTS nationality text,
  ADD COLUMN IF NOT EXISTS is_overseas boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_capped boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auction_set text;

CREATE INDEX IF NOT EXISTS idx_room_players_room_id ON public.room_players (room_id, player_order);

CREATE TABLE IF NOT EXISTS public.room_auction_state (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  phase text NOT NULL DEFAULT 'live' CHECK (phase IN ('reveal', 'live', 'paused', 'lot_settled', 'unsold_ready', 'completed')),
  current_player_id uuid REFERENCES public.room_players(id) ON DELETE SET NULL,
  current_lot_index integer NOT NULL DEFAULT 1,
  current_bid numeric(10,2) NOT NULL DEFAULT 0,
  highest_bidder_team_id uuid REFERENCES public.room_teams(id) ON DELETE SET NULL,
  highest_bidder_member_id uuid REFERENCES public.room_members(id) ON DELETE SET NULL,
  bid_count integer NOT NULL DEFAULT 0,
  timer_seconds integer NOT NULL DEFAULT 20,
  timer_expires_at timestamptz,
  paused_remaining_seconds integer,
  reveal_started_at timestamptz,
  reveal_batch_seconds integer NOT NULL DEFAULT 30,
  reveal_total_batches integer NOT NULL DEFAULT 1,
  pause_requested_by_member_id uuid REFERENCES public.room_members(id) ON DELETE SET NULL,
  pause_requested_by_name text,
  pause_requested_by_team text,
  paused_by_name text,
  lot_participant_statuses jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_settlement jsonb,
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.room_auction_state
  ADD COLUMN IF NOT EXISTS paused_remaining_seconds integer,
  ADD COLUMN IF NOT EXISTS reveal_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS reveal_batch_seconds integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS reveal_total_batches integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS pause_requested_by_member_id uuid REFERENCES public.room_members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pause_requested_by_name text,
  ADD COLUMN IF NOT EXISTS pause_requested_by_team text,
  ADD COLUMN IF NOT EXISTS paused_by_name text;

DO $$
BEGIN
  ALTER TABLE public.room_auction_state DROP CONSTRAINT IF EXISTS room_auction_state_phase_check;
  ALTER TABLE public.room_auction_state ADD CONSTRAINT room_auction_state_phase_check
    CHECK (phase IN ('reveal', 'live', 'paused', 'lot_settled', 'unsold_ready', 'completed'));
END $$;

CREATE TABLE IF NOT EXISTS public.room_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  actor_member_id uuid REFERENCES public.room_members(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_events_room_id ON public.room_events (room_id, created_at DESC);

-- =====================================================================
-- 2. STRICT ROW LEVEL SECURITY (ZERO PUBLIC TABLE ACCESS)
-- =====================================================================

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_pin_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_preview_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_create_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_join_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_auction_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_game_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rooms_select_active" ON public.rooms;
DROP POLICY IF EXISTS "room_teams_select" ON public.room_teams;
DROP POLICY IF EXISTS "room_members_select" ON public.room_members;
DROP POLICY IF EXISTS "room_game_config_select" ON public.room_game_config;
DROP POLICY IF EXISTS "room_players_select" ON public.room_players;
DROP POLICY IF EXISTS "room_events_select" ON public.room_events;

REVOKE ALL ON public.rooms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_secrets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_pin_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_preview_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_create_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_join_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_teams FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_members FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_auction_state FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_game_config FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_players FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.room_events FROM PUBLIC, anon, authenticated;

-- Drop raw tables from supabase_realtime publication
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['rooms', 'room_teams', 'room_members', 'room_game_config', 'room_events']
    LOOP
      IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;

-- =====================================================================
-- 3. INTERNAL HELPERS (NOT EXECUTABLE BY CLIENTS)
-- =====================================================================

CREATE OR REPLACE FUNCTION public._generate_playzone_room_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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

CREATE OR REPLACE FUNCTION public._hash_token(p_token text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT encode(extensions.digest(convert_to(trim(p_token), 'UTF8'), 'sha256'), 'hex');
$$;

-- Narrowly scoped SECURITY DEFINER membership check for realtime.messages RLS.
-- Grants zero broad SELECT access on room tables to authenticated/anon.
CREATE OR REPLACE FUNCTION public._can_access_room_realtime(p_topic text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.rooms r
    JOIN public.room_members m ON m.room_id = r.id
    WHERE p_topic = ('playzone_room_' || r.id || '_' || r.realtime_secret)
      AND r.status <> 'closed'
      AND r.expires_at > now()
      AND m.admission_status = 'approved'
      AND r.id::text = (auth.jwt() ->> 'room_id')
      AND m.id::text = (auth.jwt() ->> 'member_id')
      AND m.id::text = (auth.jwt() ->> 'sub')
      AND (auth.jwt() ->> 'sub') = (auth.jwt() ->> 'member_id')
  );
$$;

CREATE OR REPLACE FUNCTION public._auction_increment(p_bid numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_bid < 5 THEN 0.50
    WHEN p_bid < 10 THEN 1.00
    WHEN p_bid < 25 THEN 2.00
    WHEN p_bid < 50 THEN 5.00
    ELSE 10.00
  END;
$$;

CREATE OR REPLACE FUNCTION public._cleanup_expired_rate_limits()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Bounded cleanup: only rows strictly older than 1 hour (never active 1m/15m windows or active lockouts)
  DELETE FROM public.room_preview_attempts
  WHERE attempt_key IN (
    SELECT attempt_key FROM public.room_preview_attempts
    WHERE window_started_at < now() - interval '1 hour'
    LIMIT 50
  );

  DELETE FROM public.room_create_attempts
  WHERE attempt_key IN (
    SELECT attempt_key FROM public.room_create_attempts
    WHERE window_started_at < now() - interval '1 hour'
    LIMIT 50
  );

  DELETE FROM public.room_join_attempts
  WHERE attempt_key IN (
    SELECT attempt_key FROM public.room_join_attempts
    WHERE window_started_at < now() - interval '1 hour'
    LIMIT 50
  );

  DELETE FROM public.room_pin_attempts
  WHERE ctid IN (
    SELECT ctid FROM public.room_pin_attempts
    WHERE last_attempt_at < now() - interval '1 hour'
      AND (locked_until IS NULL OR locked_until < now())
    LIMIT 50
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._safe_jsonb_numeric(
  p_obj jsonb,
  p_key text,
  p_default numeric,
  OUT ok boolean,
  OUT val numeric
)
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_elem jsonb;
  v_str text;
BEGIN
  IF p_obj IS NULL OR NOT (p_obj ? p_key) THEN
    ok := true; val := p_default; RETURN;
  END IF;
  v_elem := p_obj -> p_key;
  IF v_elem IS NULL OR jsonb_typeof(v_elem) = 'null' THEN
    ok := true; val := p_default; RETURN;
  END IF;
  IF jsonb_typeof(v_elem) NOT IN ('number', 'string') THEN
    ok := false; val := NULL; RETURN;
  END IF;
  v_str := trim(v_elem #>> '{}');
  IF v_str = '' THEN
    ok := true; val := p_default; RETURN;
  END IF;
  IF v_str !~ '^[+-]?([0-9]+(\.[0-9]+)?|\.[0-9]+)$' THEN
    ok := false; val := NULL; RETURN;
  END IF;
  BEGIN
    val := v_str::numeric(10,2);
    ok := true;
  EXCEPTION WHEN OTHERS THEN
    ok := false; val := NULL;
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public._safe_jsonb_int(
  p_obj jsonb,
  p_key text,
  p_default integer,
  OUT ok boolean,
  OUT val integer
)
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_elem jsonb;
  v_str text;
BEGIN
  IF p_obj IS NULL OR NOT (p_obj ? p_key) THEN
    ok := true; val := p_default; RETURN;
  END IF;
  v_elem := p_obj -> p_key;
  IF v_elem IS NULL OR jsonb_typeof(v_elem) = 'null' THEN
    ok := true; val := p_default; RETURN;
  END IF;
  IF jsonb_typeof(v_elem) NOT IN ('number', 'string') THEN
    ok := false; val := NULL; RETURN;
  END IF;
  v_str := trim(v_elem #>> '{}');
  IF v_str = '' THEN
    ok := true; val := p_default; RETURN;
  END IF;
  IF v_str !~ '^[+-]?[0-9]+$' THEN
    ok := false; val := NULL; RETURN;
  END IF;
  BEGIN
    val := v_str::integer;
    ok := true;
  EXCEPTION WHEN OTHERS THEN
    ok := false; val := NULL;
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public._safe_jsonb_bool(
  p_obj jsonb,
  p_key text,
  p_default boolean,
  OUT ok boolean,
  OUT val boolean
)
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_elem jsonb;
  v_str text;
BEGIN
  IF p_obj IS NULL OR NOT (p_obj ? p_key) THEN
    ok := true; val := p_default; RETURN;
  END IF;
  v_elem := p_obj -> p_key;
  IF v_elem IS NULL OR jsonb_typeof(v_elem) = 'null' THEN
    ok := true; val := p_default; RETURN;
  END IF;
  IF jsonb_typeof(v_elem) = 'boolean' THEN
    val := (v_elem::text)::boolean;
    ok := true; RETURN;
  END IF;
  IF jsonb_typeof(v_elem) = 'string' THEN
    v_str := lower(trim(v_elem #>> '{}'));
    IF v_str = '' THEN
      ok := true; val := p_default; RETURN;
    ELSIF v_str = 'true' THEN
      ok := true; val := true; RETURN;
    ELSIF v_str = 'false' THEN
      ok := true; val := false; RETURN;
    END IF;
  END IF;
  ok := false; val := NULL;
END;
$$;

REVOKE ALL ON FUNCTION public._generate_playzone_room_code() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._hash_token(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._auction_increment(numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._safe_jsonb_numeric(jsonb, text, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._safe_jsonb_int(jsonb, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._safe_jsonb_bool(jsonb, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._cleanup_expired_rate_limits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._can_access_room_realtime(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._can_access_room_realtime(text) TO authenticated;

-- =====================================================================
-- 3b. PRIVATE REALTIME BROADCAST & PRESENCE AUTHORIZATION (realtime.messages)
-- Note: RLS is already enabled by default on realtime.messages in Supabase.
-- Do NOT run ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY (requires table owner).
-- =====================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'realtime' AND table_name = 'messages'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS "playzone_private_realtime_select" ON realtime.messages';
    EXECUTE 'CREATE POLICY "playzone_private_realtime_select" ON realtime.messages FOR SELECT TO authenticated USING (public._can_access_room_realtime(realtime.topic()))';

    EXECUTE 'DROP POLICY IF EXISTS "playzone_private_realtime_insert" ON realtime.messages';
    EXECUTE 'CREATE POLICY "playzone_private_realtime_insert" ON realtime.messages FOR INSERT TO authenticated WITH CHECK (public._can_access_room_realtime(realtime.topic()))';
  END IF;
END $$;

-- =====================================================================
-- 4. GATEWAY-ONLY RPC 1: CREATE PLAYZONE ROOM (service_role only)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.create_playzone_room(
  p_host_display_name text,
  p_host_team_name text,
  p_game_type text,
  p_max_teams integer,
  p_allow_custom_teams boolean DEFAULT false,
  p_join_pin text DEFAULT NULL,
  p_teams jsonb DEFAULT '[]'::jsonb,
  p_config jsonb DEFAULT '{}'::jsonb,
  p_players jsonb DEFAULT '[]'::jsonb,
  p_source_ip_hash text DEFAULT 'unattributed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ip_key text := COALESCE(NULLIF(trim(p_source_ip_hash), ''), 'unattributed');
  v_create_attempts public.room_create_attempts%ROWTYPE;
  v_room_id uuid;
  v_room_code text;
  v_raw_host_token text;
  v_host_token_hash text;
  v_realtime_secret text;
  v_has_pin boolean := (p_join_pin IS NOT NULL AND length(trim(p_join_pin)) > 0);
  v_pin_trimmed text := COALESCE(trim(p_join_pin), '');
  v_pin_hash text;
  v_team jsonb;
  v_idx integer := 0;
  v_team_id uuid;
  v_host_team_id uuid := NULL;
  v_host_member_id uuid;
  v_starting_purse numeric(10,2);
  v_min_squad integer;
  v_max_squad integer;
  v_players_per_team integer;
  v_match_lineup integer;
  v_timer_duration integer;
  v_shuffle_players boolean;
  v_anti_self_bidding boolean;
  v_parse_ok boolean;
  v_player jsonb;
  v_p_idx integer := 0;
  v_team_name text;
  v_team_color text;
  v_player_name text;
  v_base_price numeric(10,2);
  v_rating numeric(10,2);
  v_seen_teams text[] := ARRAY[]::text[];
  v_host_team_matched boolean := false;
  v_auction_format text := 'cinema';
  v_max_overseas integer := NULL;
  v_reveal_duration integer := 30;
  v_unsold_round boolean := true;
  v_allow_pause_requests boolean := true;
  v_winner_method text := 'total_points';
  v_min_rated_players integer := 0;
  v_enabled_sets jsonb := '[]'::jsonb;
  v_is_overseas boolean := false;
  v_is_capped boolean := true;
BEGIN
  -- Opportunistic bounded retention cleanup (never deletes active windows)
  IF random() < 0.05 THEN
    PERFORM public._cleanup_expired_rate_limits();
  END IF;

  -- Durable room creation rate limit: max 10 rooms / 15 min per source IP hash
  INSERT INTO public.room_create_attempts (attempt_key, request_count, window_started_at)
  VALUES (v_ip_key, 1, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET
    request_count = CASE
      WHEN public.room_create_attempts.window_started_at < now() - interval '15 minutes' THEN 1
      ELSE public.room_create_attempts.request_count + 1
    END,
    window_started_at = CASE
      WHEN public.room_create_attempts.window_started_at < now() - interval '15 minutes' THEN now()
      ELSE public.room_create_attempts.window_started_at
    END
  RETURNING * INTO v_create_attempts;

  IF v_create_attempts.request_count > 10 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'rate_limited', 'error', 'Too many rooms created. Please wait before creating another.');
  END IF;

  -- Pre-insert validation: return structured JSON failures so rate-limit increments commit durably
  IF p_host_display_name IS NULL OR length(trim(p_host_display_name)) < 1 OR length(trim(p_host_display_name)) > 32 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Host display name must be between 1 and 32 characters');
  END IF;
  IF p_host_team_name IS NULL OR length(trim(p_host_team_name)) < 1 OR length(trim(p_host_team_name)) > 40 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Host team name must be between 1 and 40 characters');
  END IF;
  IF p_game_type NOT IN ('auction', 'battle') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid game type');
  END IF;
  IF p_max_teams IS NULL OR p_max_teams < 2 OR p_max_teams > 16 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Maximum teams must be between 2 and 16');
  END IF;
  IF v_has_pin AND (length(v_pin_trimmed) < 4 OR length(v_pin_trimmed) > 12) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Room PIN must be between 4 and 12 characters');
  END IF;

  IF jsonb_typeof(COALESCE(p_teams, '[]'::jsonb)) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Teams payload must be a JSON array');
  END IF;
  IF jsonb_array_length(COALESCE(p_teams, '[]'::jsonb)) < 1 OR jsonb_array_length(p_teams) > p_max_teams THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Teams count must be between 1 and max participants');
  END IF;

  IF jsonb_typeof(COALESCE(p_players, '[]'::jsonb)) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Players payload must be a JSON array');
  END IF;
  IF jsonb_array_length(COALESCE(p_players, '[]'::jsonb)) < 1 OR jsonb_array_length(p_players) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Imported player count must be between 1 and 500');
  END IF;

  IF p_config IS NOT NULL AND jsonb_typeof(p_config) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Config payload must be a JSON object');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_starting_purse FROM public._safe_jsonb_numeric(p_config, 'startingPurse', 100);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid numeric value for startingPurse');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_min_squad FROM public._safe_jsonb_int(p_config, 'minSquadSize', 0);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid integer value for minSquadSize');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_max_squad FROM public._safe_jsonb_int(p_config, 'maxSquadSize', 8);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid integer value for maxSquadSize');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_players_per_team FROM public._safe_jsonb_int(p_config, 'playersPerTeam', 3);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid integer value for playersPerTeam');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_match_lineup FROM public._safe_jsonb_int(p_config, 'matchLineupSize', 3);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid integer value for matchLineupSize');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_timer_duration FROM public._safe_jsonb_int(p_config, 'timerDuration', 20);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid integer value for timerDuration');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_shuffle_players FROM public._safe_jsonb_bool(p_config, 'shufflePlayers', false);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid boolean value for shufflePlayers');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_anti_self_bidding FROM public._safe_jsonb_bool(p_config, 'antiSelfBidding', true);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid boolean value for antiSelfBidding');
  END IF;

  IF v_starting_purse <= 0 OR v_starting_purse > 100000 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Starting purse must be between 0.01 and 100000');
  END IF;
  IF v_min_squad < 0 OR v_max_squad < v_min_squad OR v_max_squad > 50 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid squad size configuration');
  END IF;
  IF v_players_per_team < 1 OR v_players_per_team > 25 OR v_match_lineup < 1 OR v_match_lineup > v_players_per_team THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid players-per-team or match lineup configuration');
  END IF;
  IF v_timer_duration < 5 OR v_timer_duration > 300 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Timer duration must be between 5 and 300 seconds');
  END IF;

  v_auction_format := COALESCE(NULLIF(trim(p_config->>'auctionFormat'), ''), 'cinema');
  IF v_auction_format NOT IN ('ipl_full', 'ipl_quick', 'cinema') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid auction format');
  END IF;

  IF v_auction_format IN ('ipl_full', 'ipl_quick') THEN
    SELECT ok, val INTO v_parse_ok, v_max_overseas FROM public._safe_jsonb_int(
      p_config, 'maxOverseas', CASE WHEN v_auction_format = 'ipl_full' THEN 8 ELSE 3 END
    );
    IF NOT v_parse_ok OR v_max_overseas IS NULL OR v_max_overseas < 0 OR v_max_overseas > v_max_squad THEN
      RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid maxOverseas configuration');
    END IF;
  ELSE
    v_max_overseas := NULL;
  END IF;

  SELECT ok, val INTO v_parse_ok, v_reveal_duration FROM public._safe_jsonb_int(
    p_config, 'revealDuration', CASE WHEN v_auction_format = 'ipl_quick' THEN 15 ELSE 30 END
  );
  IF NOT v_parse_ok OR v_reveal_duration < 5 OR v_reveal_duration > 120 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Reveal duration must be between 5 and 120 seconds');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_unsold_round FROM public._safe_jsonb_bool(p_config, 'unsoldRoundEnabled', false);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid boolean value for unsoldRoundEnabled');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_allow_pause_requests FROM public._safe_jsonb_bool(p_config, 'allowPauseRequests', true);
  IF NOT v_parse_ok THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Invalid boolean value for allowPauseRequests');
  END IF;

  v_winner_method := COALESCE(NULLIF(trim(p_config->>'winnerMethod'), ''), 'total_points');
  IF v_winner_method NOT IN ('total_points', 'average_points') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Winner determination method must be total_points or average_points');
  END IF;

  SELECT ok, val INTO v_parse_ok, v_min_rated_players FROM public._safe_jsonb_int(p_config, 'minRatedPlayers', 0);
  IF NOT v_parse_ok OR v_min_rated_players < 0 OR v_min_rated_players > v_max_squad THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Minimum players with recorded points must be between 0 and maxSquadSize');
  END IF;

  IF jsonb_typeof(p_config->'enabledSets') = 'array' THEN
    v_enabled_sets := p_config->'enabledSets';
  END IF;

  -- Pre-validate teams array
  FOR v_team IN SELECT * FROM jsonb_array_elements(p_teams)
  LOOP
    v_team_name := trim(COALESCE(v_team->>'name', ''));
    IF length(v_team_name) < 1 OR length(v_team_name) > 40 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Each team name must be between 1 and 40 characters');
    END IF;
    IF lower(v_team_name) = ANY(v_seen_teams) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', format('Duplicate team name: %s', v_team_name));
    END IF;
    v_seen_teams := array_append(v_seen_teams, lower(v_team_name));
    IF lower(v_team_name) = lower(trim(p_host_team_name)) THEN
      v_host_team_matched := true;
    END IF;
  END LOOP;

  IF NOT v_host_team_matched THEN
    RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', 'Host team must match one of the configured teams');
  END IF;

  -- Pre-validate players array
  FOR v_player IN SELECT * FROM jsonb_array_elements(p_players)
  LOOP
    v_p_idx := v_p_idx + 1;
    IF jsonb_typeof(v_player) <> 'object' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', format('Player #%s must be a JSON object', v_p_idx));
    END IF;
    v_player_name := trim(COALESCE(v_player->>'name', ''));
    IF length(v_player_name) < 1 OR length(v_player_name) > 80 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', format('Player #%s has invalid name', v_p_idx));
    END IF;
    SELECT ok, val INTO v_parse_ok, v_base_price FROM public._safe_jsonb_numeric(v_player, 'basePrice', 1);
    IF NOT v_parse_ok OR v_base_price <= 0 OR v_base_price > 10000 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', format('Player "%s" has invalid base price', v_player_name));
    END IF;
    SELECT ok, val INTO v_parse_ok, v_rating FROM public._safe_jsonb_numeric(v_player, 'rating', NULL);
    IF NOT v_parse_ok OR (v_rating IS NOT NULL AND (v_rating < 0 OR v_rating > 1000)) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'validation_error', 'error', format('Player "%s" has invalid rating', v_player_name));
    END IF;
  END LOOP;
  v_p_idx := 0;

  v_room_code := public._generate_playzone_room_code();
  v_raw_host_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_host_token_hash := public._hash_token(v_raw_host_token);
  v_realtime_secret := encode(extensions.gen_random_bytes(16), 'hex');

  INSERT INTO public.rooms (
    room_code, game_type, status, host_token_hash, host_display_name,
    realtime_secret, has_pin, allow_custom_teams, max_teams
  ) VALUES (
    v_room_code, p_game_type, 'lobby', v_host_token_hash, trim(p_host_display_name),
    v_realtime_secret, v_has_pin, COALESCE(p_allow_custom_teams, false), p_max_teams
  )
  RETURNING id INTO v_room_id;

  IF v_has_pin THEN
    v_pin_hash := extensions.crypt(v_pin_trimmed, extensions.gen_salt('bf', 10));
    INSERT INTO public.room_secrets (room_id, join_pin_hash)
    VALUES (v_room_id, v_pin_hash);
  END IF;

  FOR v_team IN SELECT * FROM jsonb_array_elements(p_teams)
  LOOP
    v_idx := v_idx + 1;
    v_team_name := trim(COALESCE(v_team->>'name', ''));
    v_team_color := COALESCE(NULLIF(trim(v_team->>'color'), ''), '#45C4A1');
    IF v_team_color !~ '^#[0-9A-Fa-f]{6}$' THEN
      v_team_color := '#45C4A1';
    END IF;

    INSERT INTO public.room_teams (
      room_id, team_index, name, color, starting_purse, remaining_purse, is_custom
    ) VALUES (
      v_room_id, v_idx, v_team_name, v_team_color, v_starting_purse, v_starting_purse, false
    )
    RETURNING id INTO v_team_id;

    IF lower(v_team_name) = lower(trim(p_host_team_name)) THEN
      v_host_team_id := v_team_id;
    END IF;
  END LOOP;

  INSERT INTO public.room_members (
    room_id, member_token_hash, display_name, team_id, team_name, role, is_ready, connection_status
  ) VALUES (
    v_room_id, v_host_token_hash, trim(p_host_display_name), v_host_team_id,
    trim(p_host_team_name), 'host', true, 'online'
  )
  RETURNING id INTO v_host_member_id;

  INSERT INTO public.room_game_config (
    room_id, game_type, auction_format, starting_purse, min_squad_size, max_squad_size,
    max_overseas, players_per_team, match_lineup_size, timer_duration, reveal_duration,
    shuffle_players, anti_self_bidding, unsold_round_enabled, allow_pause_requests,
    winner_method, min_rated_players, enabled_sets, settings
  ) VALUES (
    v_room_id,
    p_game_type,
    v_auction_format,
    v_starting_purse,
    v_min_squad,
    v_max_squad,
    v_max_overseas,
    v_players_per_team,
    v_match_lineup,
    v_timer_duration,
    v_reveal_duration,
    v_shuffle_players,
    v_anti_self_bidding,
    v_unsold_round,
    v_allow_pause_requests,
    v_winner_method,
    v_min_rated_players,
    v_enabled_sets,
    COALESCE(p_config, '{}'::jsonb)
  );

  FOR v_player IN SELECT * FROM jsonb_array_elements(p_players)
  LOOP
    v_p_idx := v_p_idx + 1;
    v_player_name := trim(COALESCE(v_player->>'name', ''));
    SELECT ok, val INTO v_parse_ok, v_base_price FROM public._safe_jsonb_numeric(v_player, 'basePrice', 1);
    SELECT ok, val INTO v_parse_ok, v_rating FROM public._safe_jsonb_numeric(v_player, 'rating', NULL);
    SELECT ok, val INTO v_parse_ok, v_is_overseas FROM public._safe_jsonb_bool(v_player, 'isOverseas', false);
    IF NOT v_parse_ok THEN v_is_overseas := false; END IF;
    SELECT ok, val INTO v_parse_ok, v_is_capped FROM public._safe_jsonb_bool(v_player, 'isCapped', true);
    IF NOT v_parse_ok THEN v_is_capped := true; END IF;

    INSERT INTO public.room_players (
      room_id, player_order, external_id, name, role, category,
      nationality, is_overseas, is_capped, auction_set,
      base_price, rating, metadata
    ) VALUES (
      v_room_id,
      v_p_idx,
      COALESCE(NULLIF(trim(v_player->>'id'), ''), 'p_' || v_p_idx),
      v_player_name,
      v_player->>'role',
      v_player->>'category',
      NULLIF(trim(COALESCE(v_player->>'nationality', '')), ''),
      v_is_overseas,
      v_is_capped,
      NULLIF(trim(COALESCE(v_player->>'auctionSet', '')), ''),
      v_base_price,
      v_rating,
      v_player - 'id' - 'name' - 'role' - 'category' - 'nationality' - 'isOverseas' - 'isCapped' - 'auctionSet' - 'basePrice' - 'rating'
    );
  END LOOP;

  INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
  VALUES (
    v_room_id,
    v_host_member_id,
    'room_created',
    jsonb_build_object('host', trim(p_host_display_name), 'gameType', p_game_type, 'playerCount', v_p_idx)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'roomId', v_room_id,
    'roomCode', v_room_code,
    'memberId', v_host_member_id,
    'memberToken', v_raw_host_token
  );
END;
$$;

-- =====================================================================
-- 5. GATEWAY-ONLY RPC 2: GET ROOM PREVIEW (service_role only)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.get_room_preview(
  p_room_code text,
  p_source_ip_hash text DEFAULT 'unattributed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ip_key text := COALESCE(NULLIF(trim(p_source_ip_hash), ''), 'unattributed');
  v_attempts public.room_preview_attempts%ROWTYPE;
  v_room public.rooms%ROWTYPE;
  v_member_count integer;
  v_teams jsonb;
BEGIN
  IF random() < 0.05 THEN
    PERFORM public._cleanup_expired_rate_limits();
  END IF;

  INSERT INTO public.room_preview_attempts (attempt_key, request_count, window_started_at)
  VALUES (v_ip_key, 1, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET
    request_count = CASE
      WHEN public.room_preview_attempts.window_started_at < now() - interval '1 minute' THEN 1
      ELSE public.room_preview_attempts.request_count + 1
    END,
    window_started_at = CASE
      WHEN public.room_preview_attempts.window_started_at < now() - interval '1 minute' THEN now()
      ELSE public.room_preview_attempts.window_started_at
    END
  RETURNING * INTO v_attempts;

  IF v_attempts.request_count > 20 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'rate_limited',
      'error', 'Too many room lookups. Please wait a minute and try again.'
    );
  END IF;

  IF p_room_code IS NULL OR length(trim(p_room_code)) < 4 THEN
    RETURN jsonb_build_object('ok', true, 'preview', NULL);
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE upper(room_code) = upper(trim(p_room_code))
    AND expires_at > now()
    AND status <> 'closed';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'preview', NULL);
  END IF;

  SELECT count(*) INTO v_member_count
  FROM public.room_members
  WHERE room_id = v_room.id AND admission_status = 'approved';

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'name', t.name,
      'color', t.color,
      'isClaimed', EXISTS (
        SELECT 1 FROM public.room_members m
        WHERE m.room_id = v_room.id AND m.team_id = t.id AND m.admission_status = 'approved'
      ),
      'claimedBy', (
        SELECT m.display_name FROM public.room_members m
        WHERE m.room_id = v_room.id AND m.team_id = t.id AND m.admission_status = 'approved'
        LIMIT 1
      ),
      'pendingCount', (
        SELECT count(*) FROM public.room_members m
        WHERE m.room_id = v_room.id AND m.team_id = t.id AND m.admission_status = 'pending'
      )
    )
    ORDER BY t.team_index ASC
  ), '[]'::jsonb)
  INTO v_teams
  FROM public.room_teams t
  WHERE t.room_id = v_room.id;

  RETURN jsonb_build_object(
    'ok', true,
    'preview', jsonb_build_object(
      'roomCode', v_room.room_code,
      'gameType', v_room.game_type,
      'status', v_room.status,
      'hasPin', v_room.has_pin,
      'allowCustomTeams', v_room.allow_custom_teams,
      'maxTeams', v_room.max_teams,
      'memberCount', v_member_count,
      'teams', v_teams
    )
  );
END;
$$;

-- =====================================================================
-- 6. GATEWAY-ONLY RPC 3: JOIN PLAYZONE ROOM (service_role only)
-- Returns { ok: false, ... } on invalid PIN / lockout so PostgreSQL
-- COMMITS the failed attempt increments durably!
-- =====================================================================
CREATE OR REPLACE FUNCTION public.join_playzone_room(
  p_room_code text,
  p_display_name text DEFAULT NULL,
  p_team_name text DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_pin text DEFAULT NULL,
  p_existing_token text DEFAULT NULL,
  p_source_ip_hash text DEFAULT 'unattributed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_existing_token_hash text;
  v_existing_member public.room_members%ROWTYPE;
  v_pin_hash text;
  v_ip_key text := COALESCE(NULLIF(trim(p_source_ip_hash), ''), 'unattributed');
  v_global_join public.room_join_attempts%ROWTYPE;
  v_ip_attempt public.room_pin_attempts%ROWTYPE;
  v_global_attempt public.room_pin_attempts%ROWTYPE;
  v_target_team public.room_teams%ROWTYPE;
  v_team_id uuid;
  v_team_name text;
  v_team_count integer;
  v_starting_purse numeric(10,2);
  v_raw_member_token text;
  v_member_token_hash text;
  v_member_id uuid;
BEGIN
  IF random() < 0.05 THEN
    PERFORM public._cleanup_expired_rate_limits();
  END IF;

  -- Durable per-IP global join rate limit across ALL room codes (30 attempts / 15 min)
  INSERT INTO public.room_join_attempts (attempt_key, request_count, window_started_at)
  VALUES (v_ip_key, 1, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET
    request_count = CASE
      WHEN public.room_join_attempts.window_started_at < now() - interval '15 minutes' THEN 1
      ELSE public.room_join_attempts.request_count + 1
    END,
    window_started_at = CASE
      WHEN public.room_join_attempts.window_started_at < now() - interval '15 minutes' THEN now()
      ELSE public.room_join_attempts.window_started_at
    END
  RETURNING * INTO v_global_join;

  IF v_global_join.request_count > GREATEST(1, COALESCE(NULLIF(current_setting('playzone.global_join_limit', true), '')::integer, 30)) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'rate_limited',
      'error', 'Too many join attempts. Please wait before trying again.'
    );
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE upper(room_code) = upper(trim(COALESCE(p_room_code, '')))
    AND expires_at > now()
    AND status <> 'closed'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found', 'error', 'Room not found, closed, or expired');
  END IF;

  IF p_existing_token IS NOT NULL AND length(trim(p_existing_token)) >= 32 THEN
    v_existing_token_hash := public._hash_token(p_existing_token);
    SELECT * INTO v_existing_member
    FROM public.room_members
    WHERE room_id = v_room.id AND member_token_hash = v_existing_token_hash;

    IF FOUND THEN
      IF v_existing_member.admission_status = 'rejected' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'rejected', 'error', 'Your join request was declined by the host');
      END IF;

      UPDATE public.room_members
      SET connection_status = 'online', last_seen_at = now()
      WHERE id = v_existing_member.id;

      RETURN jsonb_build_object(
        'ok', true,
        'roomId', v_room.id,
        'roomCode', v_room.room_code,
        'memberId', v_existing_member.id,
        'memberToken', trim(p_existing_token),
        'admissionStatus', v_existing_member.admission_status,
        'realtimeTopic', CASE WHEN v_existing_member.admission_status = 'approved' THEN ('playzone_room_' || v_room.id || '_' || v_room.realtime_secret) ELSE NULL END,
        'reconnected', true
      );
    END IF;
  END IF;

  IF v_room.status <> 'lobby' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_started', 'error', 'Game has already started in this room');
  END IF;

  -- Durable PIN rate limiting (commits even on failure)
  IF v_room.has_pin THEN
    SELECT * INTO v_ip_attempt
    FROM public.room_pin_attempts
    WHERE room_id = v_room.id AND attempt_key = v_ip_key;

    SELECT * INTO v_global_attempt
    FROM public.room_pin_attempts
    WHERE room_id = v_room.id AND attempt_key = '__room_global__';

    IF (v_global_attempt.locked_until IS NOT NULL AND v_global_attempt.locked_until > now())
       OR (v_ip_attempt.locked_until IS NOT NULL AND v_ip_attempt.locked_until > now()) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'pin_locked', 'error', 'Too many failed PIN attempts. Please try again later.');
    END IF;

    SELECT join_pin_hash INTO v_pin_hash FROM public.room_secrets WHERE room_id = v_room.id;

    IF p_pin IS NULL OR length(trim(p_pin)) = 0 OR v_pin_hash IS NULL
       OR extensions.crypt(trim(p_pin), v_pin_hash) <> v_pin_hash THEN
      INSERT INTO public.room_pin_attempts (room_id, attempt_key, failed_attempts, locked_until, last_attempt_at)
      VALUES (v_room.id, v_ip_key, 1, NULL, now())
      ON CONFLICT (room_id, attempt_key) DO UPDATE
      SET
        failed_attempts = CASE
          WHEN public.room_pin_attempts.last_attempt_at < now() - interval '15 minutes' THEN 1
          ELSE public.room_pin_attempts.failed_attempts + 1
        END,
        locked_until = CASE
          WHEN (CASE WHEN public.room_pin_attempts.last_attempt_at < now() - interval '15 minutes' THEN 1 ELSE public.room_pin_attempts.failed_attempts + 1 END) >= 5
          THEN now() + interval '15 minutes'
          ELSE NULL
        END,
        last_attempt_at = now();

      INSERT INTO public.room_pin_attempts (room_id, attempt_key, failed_attempts, locked_until, last_attempt_at)
      VALUES (v_room.id, '__room_global__', 1, NULL, now())
      ON CONFLICT (room_id, attempt_key) DO UPDATE
      SET
        failed_attempts = CASE
          WHEN public.room_pin_attempts.last_attempt_at < now() - interval '15 minutes' THEN 1
          ELSE public.room_pin_attempts.failed_attempts + 1
        END,
        locked_until = CASE
          WHEN (CASE WHEN public.room_pin_attempts.last_attempt_at < now() - interval '15 minutes' THEN 1 ELSE public.room_pin_attempts.failed_attempts + 1 END) >= 10
          THEN now() + interval '15 minutes'
          ELSE NULL
        END,
        last_attempt_at = now();

      -- Return structured failure so PostgreSQL commits the attempt increments!
      RETURN jsonb_build_object('ok', false, 'code', 'invalid_pin', 'error', 'Unable to join room with provided credentials');
    END IF;

    DELETE FROM public.room_pin_attempts
    WHERE room_id = v_room.id AND attempt_key IN (v_ip_key, '__room_global__');
  END IF;

  IF p_display_name IS NULL OR length(trim(p_display_name)) < 1 OR length(trim(p_display_name)) > 32 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_name', 'error', 'Display name must be between 1 and 32 characters');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = v_room.id AND lower(display_name) = lower(trim(p_display_name))
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'name_taken', 'error', 'Participant name is already taken in this room');
  END IF;

  IF (
    SELECT count(*) FROM public.room_members
    WHERE room_id = v_room.id AND admission_status IN ('approved', 'pending')
  ) >= v_room.max_teams THEN
    RETURN jsonb_build_object('ok', false, 'code', 'room_full', 'error', format('Room is full (%s/%s participants)', v_room.max_teams, v_room.max_teams));
  END IF;

  IF p_team_id IS NOT NULL THEN
    SELECT * INTO v_target_team
    FROM public.room_teams
    WHERE id = p_team_id AND room_id = v_room.id;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'code', 'team_not_found', 'error', 'Selected team does not exist in this room');
    END IF;

    v_team_id := v_target_team.id;
    v_team_name := v_target_team.name;
  ELSE
    IF p_team_name IS NULL OR length(trim(p_team_name)) < 1 OR length(trim(p_team_name)) > 40 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'invalid_team', 'error', 'Team name must be between 1 and 40 characters');
    END IF;

    SELECT * INTO v_target_team
    FROM public.room_teams
    WHERE room_id = v_room.id AND lower(name) = lower(trim(p_team_name));

    IF FOUND THEN
      v_team_id := v_target_team.id;
      v_team_name := v_target_team.name;
    ELSE
      IF NOT (v_room.allow_custom_teams OR v_room.game_type = 'auction') THEN
        RETURN jsonb_build_object('ok', false, 'code', 'custom_teams_disabled', 'error', 'Please select one of the host-configured teams');
      END IF;

      SELECT count(*) INTO v_team_count FROM public.room_teams WHERE room_id = v_room.id;
      IF v_team_count >= v_room.max_teams THEN
        RETURN jsonb_build_object('ok', false, 'code', 'max_teams_reached', 'error', format('Maximum team limit (%s) reached for this room', v_room.max_teams));
      END IF;

      SELECT starting_purse INTO v_starting_purse FROM public.room_game_config WHERE room_id = v_room.id;

      INSERT INTO public.room_teams (
        room_id, team_index, name, color, starting_purse, remaining_purse, is_custom
      ) VALUES (
        v_room.id,
        v_team_count + 1,
        trim(p_team_name),
        (ARRAY['#45C4A1','#2563EB','#D97858','#D6A568','#8B5CF6','#06B6D4','#22C55E','#EC4899'])[(v_team_count % 8) + 1],
        COALESCE(v_starting_purse, 100),
        COALESCE(v_starting_purse, 100),
        true
      )
      RETURNING id, name INTO v_team_id, v_team_name;
    END IF;
  END IF;

  v_raw_member_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_member_token_hash := public._hash_token(v_raw_member_token);

  BEGIN
    INSERT INTO public.room_members (
      room_id, member_token_hash, display_name, team_id, team_name, role, admission_status, is_ready, connection_status
    ) VALUES (
      v_room.id, v_member_token_hash, trim(p_display_name), v_team_id, v_team_name, 'player', 'pending', false, 'online'
    )
    RETURNING id INTO v_member_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'code', 'conflict', 'error', 'Display name or selected team is already claimed in this room');
  END;

  INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
  VALUES (
    v_room.id,
    v_member_id,
    'join_requested',
    jsonb_build_object('displayName', trim(p_display_name), 'teamName', v_team_name)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'roomId', v_room.id,
    'roomCode', v_room.room_code,
    'memberId', v_member_id,
    'memberToken', v_raw_member_token,
    'admissionStatus', 'pending',
    'realtimeTopic', ('playzone_room_' || v_room.id || '_' || v_room.realtime_secret),
    'reconnected', false
  );
END;
$$;

-- =====================================================================
-- 7. MEMBER-AUTHENTICATED RPC 4: GET AUTHENTICATED ROOM SNAPSHOT
-- =====================================================================
CREATE OR REPLACE FUNCTION public.get_room_snapshot(
  p_room_code text,
  p_member_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_token_hash text;
  v_caller public.room_members%ROWTYPE;
  v_teams jsonb;
  v_members jsonb;
  v_config jsonb;
  v_players jsonb;
  v_events jsonb;
  v_auction_state jsonb;
  v_is_host boolean;
BEGIN
  IF p_member_token IS NULL OR length(trim(p_member_token)) < 32 THEN
    RAISE EXCEPTION 'Unauthorized: valid room session token required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE upper(room_code) = upper(trim(COALESCE(p_room_code, '')))
    AND expires_at > now()
    AND status <> 'closed';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found, closed, or expired';
  END IF;

  v_token_hash := public._hash_token(p_member_token);

  SELECT * INTO v_caller
  FROM public.room_members
  WHERE room_id = v_room.id AND member_token_hash = v_token_hash;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: you are not a member of this room';
  END IF;

  IF v_caller.admission_status = 'rejected' THEN
    RAISE EXCEPTION 'Your join request was declined by the host';
  END IF;

  -- Pending players receive ONLY minimal waiting-room status (no game data, no player pool, no realtime_topic)
  IF v_caller.admission_status = 'pending' THEN
    RETURN jsonb_build_object(
      'room', jsonb_build_object(
        'id', v_room.id,
        'room_code', v_room.room_code,
        'game_type', v_room.game_type,
        'status', v_room.status,
        'is_host', false,
        'admission_status', 'pending'
      ),
      'currentMemberId', v_caller.id,
      'admissionStatus', 'pending',
      'teams', '[]'::jsonb,
      'members', jsonb_build_array(jsonb_build_object(
        'id', v_caller.id,
        'display_name', v_caller.display_name,
        'team_name', v_caller.team_name,
        'admission_status', 'pending',
        'is_self', true
      )),
      'config', NULL,
      'players', '[]'::jsonb,
      'auctionState', NULL,
      'events', '[]'::jsonb
    );
  END IF;

  v_is_host := (v_room.host_token_hash = v_token_hash AND v_caller.role = 'host');

  -- If an auction reveal ceremony or lot deadline has expired, advance atomically on snapshot fetch
  IF v_room.game_type = 'auction' AND v_room.status = 'in_progress' THEN
    PERFORM public._advance_reveal_if_expired(v_room.id, v_caller.id);
    PERFORM public._auto_settle_expired_lot(v_room.id, v_caller.id);
    SELECT * INTO v_room FROM public.rooms WHERE id = v_room.id;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.team_index ASC), '[]'::jsonb)
  INTO v_teams
  FROM public.room_teams t
  WHERE t.room_id = v_room.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'room_id', m.room_id,
      'display_name', m.display_name,
      'team_id', m.team_id,
      'team_name', m.team_name,
      'role', m.role,
      'admission_status', m.admission_status,
      'is_ready', m.is_ready,
      'connection_status', m.connection_status,
      'last_seen_at', m.last_seen_at,
      'joined_at', m.joined_at,
      'is_self', (m.id = v_caller.id)
    )
    ORDER BY m.joined_at ASC
  ), '[]'::jsonb)
  INTO v_members
  FROM public.room_members m
  WHERE m.room_id = v_room.id
    AND (m.admission_status = 'approved' OR (v_is_host AND m.admission_status = 'pending'));

  SELECT to_jsonb(c)
  INTO v_config
  FROM public.room_game_config c
  WHERE c.room_id = v_room.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'room_id', p.room_id,
      'player_order', p.player_order,
      'external_id', p.external_id,
      'name', p.name,
      'role', p.role,
      'category', p.category,
      'base_price', p.base_price,
      'rating', CASE WHEN v_room.status = 'completed' THEN p.rating ELSE NULL END,
      'nationality', p.nationality,
      'is_overseas', p.is_overseas,
      'is_capped', p.is_capped,
      'auction_set', p.auction_set,
      'metadata', p.metadata,
      'status', p.status,
      'sold_to_team_id', p.sold_to_team_id,
      'sold_price', p.sold_price
    )
    ORDER BY p.player_order ASC
  ), '[]'::jsonb)
  INTO v_players
  FROM public.room_players p
  WHERE p.room_id = v_room.id;

  SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT id, room_id, actor_member_id, event_type, payload, created_at
    FROM public.room_events
    WHERE room_id = v_room.id
    ORDER BY created_at DESC
    LIMIT 25
  ) e;

  SELECT to_jsonb(a)
  INTO v_auction_state
  FROM public.room_auction_state a
  WHERE a.room_id = v_room.id;

  RETURN jsonb_build_object(
    'room', jsonb_build_object(
      'id', v_room.id,
      'room_code', v_room.room_code,
      'game_type', v_room.game_type,
      'status', v_room.status,
      'host_display_name', v_room.host_display_name,
      'has_pin', v_room.has_pin,
      'allow_custom_teams', v_room.allow_custom_teams,
      'max_teams', v_room.max_teams,
      'expires_at', v_room.expires_at,
      'created_at', v_room.created_at,
      'updated_at', v_room.updated_at,
      'is_host', v_is_host,
      'admission_status', 'approved',
      'realtime_topic', 'playzone_room_' || v_room.id || '_' || v_room.realtime_secret
    ),
    'currentMemberId', v_caller.id,
    'admissionStatus', 'approved',
    'teams', v_teams,
    'members', v_members,
    'config', v_config,
    'players', v_players,
    'auctionState', v_auction_state,
    'events', v_events,
    'serverTime', now()
  );
END;
$$;

-- =====================================================================
-- 8. MEMBER-AUTHENTICATED RPC 5: UPDATE MEMBER STATE
-- =====================================================================
CREATE OR REPLACE FUNCTION public.update_room_member_state(
  p_room_id uuid,
  p_member_token text,
  p_display_name text DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_is_ready boolean DEFAULT NULL,
  p_connection_status text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_token_hash text;
  v_member public.room_members%ROWTYPE;
  v_team public.room_teams%ROWTYPE;
BEGIN
  IF p_member_token IS NULL OR length(trim(p_member_token)) < 32 THEN
    RAISE EXCEPTION 'Unauthorized: valid session token required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.expires_at <= now() OR v_room.status IN ('closed', 'completed') THEN
    RAISE EXCEPTION 'Room not found, closed, completed, or expired';
  END IF;

  v_token_hash := public._hash_token(p_member_token);

  SELECT * INTO v_member FROM public.room_members WHERE room_id = p_room_id AND member_token_hash = v_token_hash;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unauthorized: not a member of this room'; END IF;
  IF v_member.admission_status <> 'approved' THEN
    RAISE EXCEPTION 'Waiting for host approval before updating profile or ready status';
  END IF;

  IF p_display_name IS NOT NULL THEN
    IF length(trim(p_display_name)) < 1 OR length(trim(p_display_name)) > 32 THEN
      RAISE EXCEPTION 'Display name must be between 1 and 32 characters';
    END IF;
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot change display name after game starts'; END IF;
    BEGIN
      UPDATE public.room_members SET display_name = trim(p_display_name) WHERE id = v_member.id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Display name is already taken';
    END;
  END IF;

  IF p_team_id IS NOT NULL THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot change team after game starts'; END IF;
    SELECT * INTO v_team FROM public.room_teams WHERE id = p_team_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
    BEGIN
      UPDATE public.room_members SET team_id = v_team.id, team_name = v_team.name WHERE id = v_member.id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Team already claimed by another participant';
    END;
  END IF;

  IF p_is_ready IS NOT NULL THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot change ready status after game starts'; END IF;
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
-- 9. MEMBER-AUTHENTICATED RPC 6: LEAVE ROOM
-- =====================================================================
CREATE OR REPLACE FUNCTION public.leave_playzone_room(
  p_room_id uuid,
  p_member_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_token_hash text;
  v_member public.room_members%ROWTYPE;
BEGIN
  IF p_member_token IS NULL OR length(trim(p_member_token)) < 32 THEN
    RAISE EXCEPTION 'Unauthorized: valid session token required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.expires_at <= now() OR v_room.status IN ('closed', 'completed') THEN
    RAISE EXCEPTION 'Room not found, closed, completed, or expired';
  END IF;

  v_token_hash := public._hash_token(p_member_token);

  SELECT * INTO v_member FROM public.room_members WHERE room_id = p_room_id AND member_token_hash = v_token_hash;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unauthorized: not a member of this room'; END IF;
  IF v_member.admission_status <> 'approved' THEN
    RAISE EXCEPTION 'Waiting for host approval before updating profile or ready status';
  END IF;

  IF v_member.role = 'host' THEN
    RAISE EXCEPTION 'Host cannot leave without closing the room';
  END IF;

  DELETE FROM public.room_members WHERE id = v_member.id;

  INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
  VALUES (p_room_id, NULL, 'member_left', jsonb_build_object('displayName', v_member.display_name));
END;
$$;

-- =====================================================================
-- 10. HOST-AUTHENTICATED RPC 7: HOST MANAGE ROOM
-- =====================================================================
CREATE OR REPLACE FUNCTION public.host_manage_room(
  p_room_id uuid,
  p_member_token text,
  p_action text,
  p_target_member_id uuid DEFAULT NULL,
  p_team_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_token_hash text;
  v_host_member public.room_members%ROWTYPE;
  v_member_count integer;
  v_target_member public.room_members%ROWTYPE;
  v_team public.room_teams%ROWTYPE;
  v_config public.room_game_config%ROWTYPE;
  v_first_player public.room_players%ROWTYPE;
  v_player_count integer;
  v_total_batches integer;
BEGIN
  IF p_member_token IS NULL OR length(trim(p_member_token)) < 32 THEN
    RAISE EXCEPTION 'Unauthorized: valid host token required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.expires_at <= now() THEN
    RAISE EXCEPTION 'Room not found or expired';
  END IF;
  IF v_room.status IN ('closed', 'completed') THEN
    RAISE EXCEPTION 'Cannot manage a closed or completed room';
  END IF;

  v_token_hash := public._hash_token(p_member_token);

  IF v_room.host_token_hash <> v_token_hash THEN
    RAISE EXCEPTION 'Unauthorized: only the room host can perform this action';
  END IF;

  SELECT * INTO v_host_member
  FROM public.room_members
  WHERE room_id = p_room_id AND member_token_hash = v_token_hash AND role = 'host';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: host membership not found';
  END IF;

  IF p_action = 'approve_member' THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot approve participants after game starts'; END IF;
    SELECT * INTO v_target_member FROM public.room_members WHERE id = p_target_member_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;
    IF v_target_member.admission_status = 'rejected' THEN RAISE EXCEPTION 'Participant was already rejected'; END IF;
    IF v_target_member.admission_status <> 'approved' THEN
      SELECT count(*) INTO v_member_count
      FROM public.room_members
      WHERE room_id = p_room_id AND admission_status = 'approved';
      IF v_member_count >= v_room.max_teams THEN
        RAISE EXCEPTION 'Maximum participant limit (%) reached for this room', v_room.max_teams;
      END IF;
    END IF;

    IF p_team_id IS NOT NULL THEN
      SELECT * INTO v_team FROM public.room_teams WHERE id = p_team_id AND room_id = p_room_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
    ELSIF v_target_member.team_id IS NOT NULL THEN
      SELECT * INTO v_team FROM public.room_teams WHERE id = v_target_member.team_id AND room_id = p_room_id;
    END IF;

    BEGIN
      UPDATE public.room_members
      SET
        admission_status = 'approved',
        team_id = COALESCE(v_team.id, team_id),
        team_name = COALESCE(v_team.name, team_name)
      WHERE id = v_target_member.id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'That team is already claimed by an approved participant. Assign an open team first.';
    END;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_host_member.id, 'member_approved', jsonb_build_object('displayName', v_target_member.display_name));

  ELSIF p_action = 'reject_member' THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot reject participants after game starts'; END IF;
    SELECT * INTO v_target_member FROM public.room_members WHERE id = p_target_member_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;
    IF v_target_member.role = 'host' THEN RAISE EXCEPTION 'Cannot reject host'; END IF;

    UPDATE public.room_members
    SET admission_status = 'rejected', team_id = NULL, is_ready = false
    WHERE id = v_target_member.id;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_host_member.id, 'member_rejected', jsonb_build_object('displayName', v_target_member.display_name));

  ELSIF p_action = 'remove_member' THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot remove participants after game starts'; END IF;
    SELECT * INTO v_target_member FROM public.room_members WHERE id = p_target_member_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;
    IF v_target_member.role = 'host' THEN RAISE EXCEPTION 'Cannot remove host'; END IF;

    DELETE FROM public.room_members WHERE id = v_target_member.id;
    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_host_member.id, 'member_removed', jsonb_build_object('displayName', v_target_member.display_name));

  ELSIF p_action = 'assign_team' THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Cannot reassign teams after game starts'; END IF;
    SELECT * INTO v_target_member FROM public.room_members WHERE id = p_target_member_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;
    SELECT * INTO v_team FROM public.room_teams WHERE id = p_team_id AND room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
    BEGIN
      UPDATE public.room_members SET team_id = v_team.id, team_name = v_team.name WHERE id = v_target_member.id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Team is already assigned to another participant';
    END;

  ELSIF p_action = 'start_game' THEN
    IF v_room.status <> 'lobby' THEN RAISE EXCEPTION 'Room is not in lobby state'; END IF;
    SELECT count(*) INTO v_member_count
    FROM public.room_members
    WHERE room_id = p_room_id AND admission_status = 'approved';
    IF v_member_count < 2 THEN
      RAISE EXCEPTION 'At least 2 approved participants are required to start the game';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.room_members
      WHERE room_id = p_room_id AND admission_status = 'approved' AND is_ready IS NOT TRUE
    ) THEN
      RAISE EXCEPTION 'All approved participants, including the host, must be marked ready before starting the game';
    END IF;

    -- Initialize authoritative server-side game state for Auction rooms
    IF v_room.game_type = 'auction' THEN
      SELECT * INTO v_config FROM public.room_game_config WHERE room_id = p_room_id;

      -- Shuffle player order ONCE on the server if configured (preserving IPL set order when sets exist)
      IF COALESCE(v_config.shuffle_players, false) THEN
        WITH set_ordered AS (
          SELECT
            id,
            MIN(player_order) OVER (PARTITION BY COALESCE(auction_set, '')) AS set_rank
          FROM public.room_players
          WHERE room_id = p_room_id
        ),
        shuffled AS (
          SELECT id, row_number() OVER (ORDER BY set_rank ASC, random()) AS new_order
          FROM set_ordered
        )
        UPDATE public.room_players p
        SET player_order = s.new_order
        FROM shuffled s
        WHERE p.id = s.id;
      END IF;

      SELECT * INTO v_first_player
      FROM public.room_players
      WHERE room_id = p_room_id AND status = 'pending'
      ORDER BY player_order ASC
      LIMIT 1;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'No pending players found in room pool';
      END IF;

      SELECT count(*) INTO v_player_count
      FROM public.room_players
      WHERE room_id = p_room_id AND status = 'pending';

      v_total_batches := GREATEST(1, CEIL(v_player_count::numeric / 10.0)::integer);

      INSERT INTO public.room_auction_state (
        room_id, phase, current_player_id, current_lot_index, current_bid,
        highest_bidder_team_id, highest_bidder_member_id, bid_count,
        timer_seconds, timer_expires_at,
        reveal_started_at, reveal_batch_seconds, reveal_total_batches,
        lot_participant_statuses, last_settlement,
        pause_requested_by_member_id, pause_requested_by_name, pause_requested_by_team, paused_by_name,
        version, updated_at
      ) VALUES (
        p_room_id,
        'reveal',
        v_first_player.id,
        1,
        v_first_player.base_price,
        NULL,
        NULL,
        0,
        COALESCE(v_config.timer_duration, 20),
        now() + make_interval(secs => (v_total_batches * GREATEST(5, COALESCE(v_config.reveal_duration, 30)))),
        now(),
        GREATEST(5, COALESCE(v_config.reveal_duration, 30)),
        v_total_batches,
        '{}'::jsonb,
        NULL,
        NULL, NULL, NULL, NULL,
        1,
        now()
      )
      ON CONFLICT (room_id) DO UPDATE SET
        phase = EXCLUDED.phase,
        current_player_id = EXCLUDED.current_player_id,
        current_lot_index = EXCLUDED.current_lot_index,
        current_bid = EXCLUDED.current_bid,
        highest_bidder_team_id = NULL,
        highest_bidder_member_id = NULL,
        bid_count = 0,
        timer_seconds = EXCLUDED.timer_seconds,
        timer_expires_at = EXCLUDED.timer_expires_at,
        reveal_started_at = EXCLUDED.reveal_started_at,
        reveal_batch_seconds = EXCLUDED.reveal_batch_seconds,
        reveal_total_batches = EXCLUDED.reveal_total_batches,
        lot_participant_statuses = '{}'::jsonb,
        last_settlement = NULL,
        pause_requested_by_member_id = NULL,
        pause_requested_by_name = NULL,
        pause_requested_by_team = NULL,
        paused_by_name = NULL,
        version = public.room_auction_state.version + 1,
        updated_at = now();
    END IF;

    UPDATE public.rooms SET status = 'in_progress', updated_at = now() WHERE id = p_room_id;
    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_host_member.id, 'game_started', jsonb_build_object('memberCount', v_member_count));

  ELSIF p_action = 'close_room' THEN
    UPDATE public.rooms SET status = 'closed', updated_at = now() WHERE id = p_room_id;
    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_host_member.id, 'room_closed', '{}'::jsonb);

  ELSE
    RAISE EXCEPTION 'Unknown host action: %', p_action;
  END IF;
END;
$$;

-- =====================================================================
-- 10b. AUTHORITATIVE ONLINE AUCTION ENGINE RPC
-- Validates all bids, withdrawals, not-interested states, settlements,
-- reveal ceremony transitions, server-deadline auto-settlement, and host controls.
-- =====================================================================
CREATE OR REPLACE FUNCTION public._advance_reveal_if_expired(
  p_room_id uuid,
  p_actor_member_id uuid DEFAULT NULL
)
RETURNS public.room_auction_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_state public.room_auction_state%ROWTYPE;
BEGIN
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.status <> 'in_progress' OR v_room.game_type <> 'auction' OR v_room.expires_at <= now() THEN
    SELECT * INTO v_state FROM public.room_auction_state WHERE room_id = p_room_id;
    RETURN v_state;
  END IF;

  SELECT * INTO v_state FROM public.room_auction_state WHERE room_id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_state.phase <> 'reveal' OR v_state.timer_expires_at IS NULL OR now() < v_state.timer_expires_at THEN
    RETURN v_state;
  END IF;

  UPDATE public.room_auction_state
  SET
    phase = 'live',
    timer_expires_at = now() + make_interval(secs => COALESCE(v_state.timer_seconds, 20)),
    paused_remaining_seconds = NULL,
    version = v_state.version + 1,
    updated_at = now()
  WHERE room_id = p_room_id
  RETURNING * INTO v_state;

  INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
  VALUES (p_room_id, p_actor_member_id, 'reveal_completed', '{}'::jsonb);

  RETURN v_state;
END;
$$;

CREATE OR REPLACE FUNCTION public._settle_current_lot_and_advance(
  p_room_id uuid,
  p_actor_member_id uuid DEFAULT NULL,
  p_auto_settled boolean DEFAULT true,
  p_reason text DEFAULT NULL
)
RETURNS public.room_auction_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state public.room_auction_state%ROWTYPE;
  v_config public.room_game_config%ROWTYPE;
  v_player public.room_players%ROWTYPE;
  v_next_player public.room_players%ROWTYPE;
  v_winning_team public.room_teams%ROWTYPE;
  v_settle_price numeric(10,2);
  v_settlement jsonb;
  v_has_unsold boolean;
BEGIN
  SELECT * INTO v_state FROM public.room_auction_state WHERE room_id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_state.phase <> 'live' THEN
    RETURN v_state;
  END IF;

  SELECT * INTO v_config FROM public.room_game_config WHERE room_id = p_room_id;

  SELECT * INTO v_player FROM public.room_players WHERE id = v_state.current_player_id FOR UPDATE;
  IF NOT FOUND OR v_player.status <> 'pending' THEN
    RETURN v_state;
  END IF;

  IF v_state.highest_bidder_team_id IS NOT NULL AND v_state.bid_count > 0 THEN
    v_settle_price := v_state.current_bid;
    SELECT * INTO v_winning_team FROM public.room_teams WHERE id = v_state.highest_bidder_team_id FOR UPDATE;
    IF FOUND AND v_winning_team.remaining_purse >= v_settle_price THEN
      UPDATE public.room_teams
      SET remaining_purse = round((remaining_purse - v_settle_price)::numeric, 2)
      WHERE id = v_winning_team.id;

      UPDATE public.room_players
      SET status = 'sold', sold_to_team_id = v_winning_team.id, sold_price = v_settle_price
      WHERE id = v_player.id;

      v_settlement := jsonb_build_object(
        'type', 'sold',
        'autoSettled', p_auto_settled,
        'reason', p_reason,
        'playerId', v_player.id,
        'playerName', v_player.name,
        'teamId', v_winning_team.id,
        'teamName', v_winning_team.name,
        'teamColor', v_winning_team.color,
        'price', v_settle_price,
        'settledAt', now()
      );
    ELSE
      UPDATE public.room_players
      SET status = 'unsold', sold_to_team_id = NULL, sold_price = NULL
      WHERE id = v_player.id;

      v_settlement := jsonb_build_object(
        'type', 'unsold',
        'autoSettled', p_auto_settled,
        'reason', p_reason,
        'playerId', v_player.id,
        'playerName', v_player.name,
        'teamId', NULL,
        'teamName', NULL,
        'teamColor', NULL,
        'price', NULL,
        'settledAt', now()
      );
    END IF;
  ELSE
    UPDATE public.room_players
    SET status = 'unsold', sold_to_team_id = NULL, sold_price = NULL
    WHERE id = v_player.id;

    v_settlement := jsonb_build_object(
      'type', 'unsold',
      'autoSettled', p_auto_settled,
      'reason', p_reason,
      'playerId', v_player.id,
      'playerName', v_player.name,
      'teamId', NULL,
      'teamName', NULL,
      'teamColor', NULL,
      'price', NULL,
      'settledAt', now()
    );
  END IF;

  INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
  VALUES (p_room_id, p_actor_member_id, 'lot_settled', v_settlement);

  SELECT * INTO v_next_player
  FROM public.room_players
  WHERE room_id = p_room_id AND status = 'pending'
  ORDER BY player_order ASC
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT EXISTS (
      SELECT 1 FROM public.room_players WHERE room_id = p_room_id AND status = 'unsold'
    ) INTO v_has_unsold;

    IF COALESCE(v_config.unsold_round_enabled, false) AND v_has_unsold THEN
      UPDATE public.room_auction_state
      SET
        phase = 'unsold_ready',
        current_player_id = NULL,
        highest_bidder_team_id = NULL,
        highest_bidder_member_id = NULL,
        bid_count = 0,
        timer_expires_at = NULL,
        paused_remaining_seconds = NULL,
        pause_requested_by_member_id = NULL,
        pause_requested_by_name = NULL,
        pause_requested_by_team = NULL,
        paused_by_name = NULL,
        last_settlement = v_settlement,
        version = v_state.version + 1,
        updated_at = now()
      WHERE room_id = p_room_id
      RETURNING * INTO v_state;
    ELSE
      UPDATE public.room_auction_state
      SET
        phase = 'completed',
        current_player_id = NULL,
        highest_bidder_team_id = NULL,
        highest_bidder_member_id = NULL,
        bid_count = 0,
        timer_expires_at = NULL,
        paused_remaining_seconds = NULL,
        pause_requested_by_member_id = NULL,
        pause_requested_by_name = NULL,
        pause_requested_by_team = NULL,
        paused_by_name = NULL,
        last_settlement = v_settlement,
        version = v_state.version + 1,
        updated_at = now()
      WHERE room_id = p_room_id
      RETURNING * INTO v_state;

      UPDATE public.rooms SET status = 'completed', updated_at = now() WHERE id = p_room_id;

      INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
      VALUES (p_room_id, p_actor_member_id, 'auction_completed', '{}'::jsonb);
    END IF;
  ELSE
    UPDATE public.room_auction_state
    SET
      phase = 'live',
      current_player_id = v_next_player.id,
      current_lot_index = v_state.current_lot_index + 1,
      current_bid = v_next_player.base_price,
      highest_bidder_team_id = NULL,
      highest_bidder_member_id = NULL,
      bid_count = 0,
      lot_participant_statuses = '{}'::jsonb,
      last_settlement = v_settlement,
      timer_expires_at = now() + make_interval(secs => COALESCE(v_state.timer_seconds, 20)),
      paused_remaining_seconds = NULL,
      pause_requested_by_member_id = NULL,
      pause_requested_by_name = NULL,
      pause_requested_by_team = NULL,
      paused_by_name = NULL,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;
  END IF;

  RETURN v_state;
END;
$$;

CREATE OR REPLACE FUNCTION public._auto_settle_expired_lot(
  p_room_id uuid,
  p_actor_member_id uuid DEFAULT NULL
)
RETURNS public.room_auction_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_state public.room_auction_state%ROWTYPE;
BEGIN
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.status <> 'in_progress' OR v_room.game_type <> 'auction' OR v_room.expires_at <= now() THEN
    SELECT * INTO v_state FROM public.room_auction_state WHERE room_id = p_room_id;
    RETURN v_state;
  END IF;

  SELECT * INTO v_state FROM public.room_auction_state WHERE room_id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_state.phase <> 'live' OR v_state.timer_expires_at IS NULL OR now() < v_state.timer_expires_at THEN
    RETURN v_state;
  END IF;

  RETURN public._settle_current_lot_and_advance(p_room_id, p_actor_member_id, true, 'timer_expired');
END;
$$;

CREATE OR REPLACE FUNCTION public.auction_room_action(
  p_room_id uuid,
  p_member_token text,
  p_action text,
  p_expected_version bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_token_hash text;
  v_caller public.room_members%ROWTYPE;
  v_state public.room_auction_state%ROWTYPE;
  v_config public.room_game_config%ROWTYPE;
  v_team public.room_teams%ROWTYPE;
  v_player public.room_players%ROWTYPE;
  v_next_player public.room_players%ROWTYPE;
  v_squad_count integer;
  v_overseas_count integer;
  v_remaining_active integer;
  v_team_status text;
  v_next_bid numeric(10,2);
  v_is_host boolean;
  v_settlement jsonb;
  v_winning_team public.room_teams%ROWTYPE;
  v_settle_price numeric(10,2);
BEGIN
  IF p_member_token IS NULL OR length(trim(p_member_token)) < 32 THEN
    RAISE EXCEPTION 'Unauthorized: valid session token required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.expires_at <= now() OR v_room.status = 'closed' THEN
    RAISE EXCEPTION 'Room not found, closed, or expired';
  END IF;
  IF v_room.game_type <> 'auction' THEN
    RAISE EXCEPTION 'This room is not an Auction room';
  END IF;
  IF v_room.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Auction is not currently in progress';
  END IF;

  v_token_hash := public._hash_token(p_member_token);

  SELECT * INTO v_caller
  FROM public.room_members
  WHERE room_id = p_room_id AND member_token_hash = v_token_hash;

  IF NOT FOUND OR v_caller.admission_status <> 'approved' THEN
    RAISE EXCEPTION 'Unauthorized: approved room membership required';
  END IF;

  v_is_host := (v_room.host_token_hash = v_token_hash AND v_caller.role = 'host');

  SELECT * INTO v_state FROM public.room_auction_state WHERE room_id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction state not initialized';
  END IF;

  SELECT * INTO v_config FROM public.room_game_config WHERE room_id = p_room_id;

  IF p_action = 'bid' THEN
    IF v_state.phase <> 'live' THEN
      RAISE EXCEPTION 'Bidding is only allowed while the lot is live';
    END IF;
    IF v_state.timer_expires_at IS NOT NULL AND now() >= v_state.timer_expires_at THEN
      RAISE EXCEPTION 'Timer expired — settling current player';
    END IF;
    IF p_expected_version IS NOT NULL AND v_state.version <> p_expected_version THEN
      RAISE EXCEPTION 'Auction state changed — please review the latest bid and try again';
    END IF;
    IF v_caller.team_id IS NULL THEN
      RAISE EXCEPTION 'You must be assigned to a team to place a bid';
    END IF;

    SELECT * INTO v_team FROM public.room_teams WHERE id = v_caller.team_id AND room_id = p_room_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Team not found';
    END IF;

    v_team_status := COALESCE(v_state.lot_participant_statuses ->> v_team.id::text, 'active');
    IF v_team_status = 'withdrawn' THEN
      RAISE EXCEPTION 'You have withdrawn from bidding on this player';
    END IF;
    IF v_team_status = 'not_interested' THEN
      RAISE EXCEPTION 'You marked Not Interested for this player';
    END IF;

    IF COALESCE(v_config.anti_self_bidding, true) AND v_state.highest_bidder_team_id = v_team.id THEN
      RAISE EXCEPTION 'Your team already holds the highest bid';
    END IF;

    SELECT count(*) INTO v_squad_count
    FROM public.room_players
    WHERE room_id = p_room_id AND sold_to_team_id = v_team.id AND status = 'sold';

    IF v_squad_count >= COALESCE(v_config.max_squad_size, 8) THEN
      RAISE EXCEPTION 'Your team has reached maximum squad size';
    END IF;

    SELECT * INTO v_player FROM public.room_players WHERE id = v_state.current_player_id;
    IF NOT FOUND OR v_player.status <> 'pending' THEN
      RAISE EXCEPTION 'Current player is not available for bidding';
    END IF;

    IF COALESCE(v_config.auction_format, 'cinema') IN ('ipl_full', 'ipl_quick')
       AND COALESCE(v_player.is_overseas, false)
       AND v_config.max_overseas IS NOT NULL THEN
      SELECT count(*) INTO v_overseas_count
      FROM public.room_players
      WHERE room_id = p_room_id
        AND sold_to_team_id = v_team.id
        AND status = 'sold'
        AND is_overseas = true;

      IF v_overseas_count >= v_config.max_overseas THEN
        RAISE EXCEPTION 'Overseas player limit reached (% of % overseas slots filled)', v_overseas_count, v_config.max_overseas;
      END IF;
    END IF;

    IF v_state.bid_count = 0 THEN
      v_next_bid := v_player.base_price;
    ELSE
      v_next_bid := round((v_state.current_bid + public._auction_increment(v_state.current_bid))::numeric, 2);
    END IF;

    IF v_team.remaining_purse < v_next_bid THEN
      RAISE EXCEPTION 'Insufficient purse (₹% Cr remaining, need ₹% Cr)', v_team.remaining_purse, v_next_bid;
    END IF;

    UPDATE public.room_auction_state
    SET
      current_bid = v_next_bid,
      highest_bidder_team_id = v_team.id,
      highest_bidder_member_id = v_caller.id,
      bid_count = v_state.bid_count + 1,
      lot_participant_statuses = jsonb_set(COALESCE(v_state.lot_participant_statuses, '{}'::jsonb), ARRAY[v_team.id::text], '"active"'::jsonb, true),
      timer_expires_at = now() + make_interval(secs => COALESCE(v_state.timer_seconds, 20)),
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (
      p_room_id,
      v_caller.id,
      'bid_placed',
      jsonb_build_object('teamId', v_team.id, 'teamName', v_team.name, 'amount', v_next_bid, 'playerName', v_player.name)
    );

  ELSIF p_action IN ('withdraw', 'not_interested') THEN
    IF v_state.phase <> 'live' THEN
      RAISE EXCEPTION 'Status can only be changed while the lot is live';
    END IF;
    IF v_caller.team_id IS NULL THEN
      RAISE EXCEPTION 'Team assignment required';
    END IF;
    IF v_state.highest_bidder_team_id = v_caller.team_id THEN
      RAISE EXCEPTION 'Cannot % while your team holds the highest bid', replace(p_action, '_', ' ');
    END IF;

    UPDATE public.room_auction_state
    SET
      lot_participant_statuses = jsonb_set(
        COALESCE(v_state.lot_participant_statuses, '{}'::jsonb),
        ARRAY[v_caller.team_id::text],
        to_jsonb(CASE WHEN p_action = 'withdraw' THEN 'withdrawn' ELSE 'not_interested' END),
        true
      ),
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (
      p_room_id,
      v_caller.id,
      CASE WHEN p_action = 'withdraw' THEN 'team_withdrawn' ELSE 'team_not_interested' END,
      jsonb_build_object('teamId', v_caller.team_id, 'teamName', v_caller.team_name)
    );

    -- Count remaining active teams for this lot (approved participants with a team who are neither withdrawn nor not_interested)
    SELECT count(DISTINCT m.team_id) INTO v_remaining_active
    FROM public.room_members m
    WHERE m.room_id = p_room_id
      AND m.admission_status = 'approved'
      AND m.team_id IS NOT NULL
      AND COALESCE(v_state.lot_participant_statuses ->> m.team_id::text, 'active') = 'active';

    -- Case A: Zero bids and all teams have opted out (withdrawn / not_interested) -> immediate UNSOLD & advance
    IF v_state.highest_bidder_team_id IS NULL AND v_remaining_active = 0 THEN
      v_state := public._settle_current_lot_and_advance(p_room_id, v_caller.id, true, 'all_not_interested');
    -- Case B: At least one bid exists and only 1 active bidder remains -> immediate SOLD & advance
    ELSIF v_state.highest_bidder_team_id IS NOT NULL AND v_state.bid_count > 0 AND v_remaining_active <= 1 THEN
      v_state := public._settle_current_lot_and_advance(p_room_id, v_caller.id, true, 'single_bidder_remaining');
    END IF;

  ELSIF p_action = 'start_live_after_reveal' THEN
    IF v_state.phase <> 'reveal' OR v_state.timer_expires_at IS NULL OR now() < v_state.timer_expires_at THEN
      RETURN to_jsonb(v_state);
    END IF;
    v_state := public._advance_reveal_if_expired(p_room_id, v_caller.id);

  ELSIF p_action = 'skip_reveal' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    IF v_state.phase <> 'reveal' THEN
      RETURN to_jsonb(v_state);
    END IF;
    UPDATE public.room_auction_state
    SET
      phase = 'live',
      timer_expires_at = now() + make_interval(secs => COALESCE(v_state.timer_seconds, 20)),
      paused_remaining_seconds = NULL,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'auto_settle' THEN
    IF v_state.phase <> 'live' OR v_state.timer_expires_at IS NULL OR now() < v_state.timer_expires_at THEN
      RETURN to_jsonb(v_state);
    END IF;
    IF p_expected_version IS NOT NULL AND v_state.version <> p_expected_version THEN
      RETURN to_jsonb(v_state);
    END IF;
    v_state := public._auto_settle_expired_lot(p_room_id, v_caller.id);

  ELSIF p_action = 'pause' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: only the host can pause directly; participants may request a pause'; END IF;
    IF v_state.phase <> 'live' THEN RAISE EXCEPTION 'Auction is not live'; END IF;
    UPDATE public.room_auction_state
    SET
      phase = 'paused',
      paused_remaining_seconds = GREATEST(
        1,
        LEAST(
          COALESCE(v_state.timer_seconds, 20),
          CEIL(EXTRACT(EPOCH FROM (COALESCE(v_state.timer_expires_at, now()) - now())))::integer
        )
      ),
      timer_expires_at = NULL,
      pause_requested_by_member_id = NULL,
      pause_requested_by_name = NULL,
      pause_requested_by_team = NULL,
      paused_by_name = v_caller.display_name,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'auction_paused', jsonb_build_object('pausedBy', v_caller.display_name));

  ELSIF p_action = 'resume' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    IF v_state.phase <> 'paused' THEN RAISE EXCEPTION 'Auction is not paused'; END IF;
    UPDATE public.room_auction_state
    SET
      phase = 'live',
      timer_expires_at = now() + make_interval(secs => COALESCE(v_state.paused_remaining_seconds, v_state.timer_seconds, 20)),
      paused_remaining_seconds = NULL,
      pause_requested_by_member_id = NULL,
      pause_requested_by_name = NULL,
      pause_requested_by_team = NULL,
      paused_by_name = NULL,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'auction_resumed', jsonb_build_object('resumedBy', v_caller.display_name));

  ELSIF p_action = 'request_pause' THEN
    IF v_state.phase <> 'live' THEN RAISE EXCEPTION 'Pause can only be requested while the auction is live'; END IF;
    IF NOT COALESCE(v_config.allow_pause_requests, true) THEN
      RAISE EXCEPTION 'Pause requests are disabled for this room';
    END IF;
    IF v_state.pause_requested_by_member_id IS NOT NULL THEN
      RAISE EXCEPTION 'A pause request is already pending host approval';
    END IF;
    UPDATE public.room_auction_state
    SET
      pause_requested_by_member_id = v_caller.id,
      pause_requested_by_name = v_caller.display_name,
      pause_requested_by_team = v_caller.team_name,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'pause_requested', jsonb_build_object('requestedBy', v_caller.display_name, 'teamName', v_caller.team_name));

  ELSIF p_action = 'approve_pause' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    IF v_state.phase <> 'live' THEN RAISE EXCEPTION 'Auction is not live'; END IF;
    UPDATE public.room_auction_state
    SET
      phase = 'paused',
      paused_remaining_seconds = GREATEST(
        1,
        LEAST(
          COALESCE(v_state.timer_seconds, 20),
          CEIL(EXTRACT(EPOCH FROM (COALESCE(v_state.timer_expires_at, now()) - now())))::integer
        )
      ),
      timer_expires_at = NULL,
      paused_by_name = COALESCE(v_state.pause_requested_by_name, v_caller.display_name),
      pause_requested_by_member_id = NULL,
      pause_requested_by_name = NULL,
      pause_requested_by_team = NULL,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'pause_approved', jsonb_build_object('pausedBy', v_state.paused_by_name));

  ELSIF p_action = 'reject_pause' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    UPDATE public.room_auction_state
    SET
      pause_requested_by_member_id = NULL,
      pause_requested_by_name = NULL,
      pause_requested_by_team = NULL,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'pause_rejected', jsonb_build_object('rejectedBy', v_caller.display_name));

  ELSIF p_action = 'start_unsold_round' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    IF NOT COALESCE(v_config.unsold_round_enabled, false) THEN
      RAISE EXCEPTION 'Unsold round is not enabled for this room';
    END IF;
    IF v_state.phase <> 'unsold_ready' THEN
      RAISE EXCEPTION 'Unsold round can only be started after the main pool completes';
    END IF;

    UPDATE public.room_players
    SET status = 'pending'
    WHERE room_id = p_room_id AND status = 'unsold';

    SELECT * INTO v_next_player
    FROM public.room_players
    WHERE room_id = p_room_id AND status = 'pending'
    ORDER BY player_order ASC
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No unsold players remaining for the unsold round';
    END IF;

    UPDATE public.room_auction_state
    SET
      phase = 'live',
      current_player_id = v_next_player.id,
      current_lot_index = v_state.current_lot_index + 1,
      current_bid = v_next_player.base_price,
      highest_bidder_team_id = NULL,
      highest_bidder_member_id = NULL,
      bid_count = 0,
      lot_participant_statuses = '{}'::jsonb,
      last_settlement = NULL,
      timer_expires_at = now() + make_interval(secs => COALESCE(v_state.timer_seconds, 20)),
      paused_remaining_seconds = NULL,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'unsold_round_started', '{}'::jsonb);

  ELSIF p_action IN ('settle_sold', 'settle_unsold') THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    IF v_state.phase NOT IN ('live', 'paused') THEN
      RAISE EXCEPTION 'Current lot is already settled';
    END IF;

    SELECT * INTO v_player FROM public.room_players WHERE id = v_state.current_player_id FOR UPDATE;
    IF NOT FOUND OR v_player.status <> 'pending' THEN
      RAISE EXCEPTION 'Current player is already settled';
    END IF;

    IF p_action = 'settle_sold' THEN
      IF v_state.highest_bidder_team_id IS NULL OR v_state.bid_count = 0 THEN
        RAISE EXCEPTION 'Cannot mark SOLD without an accepted bid';
      END IF;
      v_settle_price := v_state.current_bid;
      SELECT * INTO v_winning_team FROM public.room_teams WHERE id = v_state.highest_bidder_team_id FOR UPDATE;
      IF v_winning_team.remaining_purse < v_settle_price THEN
        RAISE EXCEPTION 'Winning team has insufficient purse';
      END IF;

      UPDATE public.room_teams SET remaining_purse = round((remaining_purse - v_settle_price)::numeric, 2) WHERE id = v_winning_team.id;
      UPDATE public.room_players SET status = 'sold', sold_to_team_id = v_winning_team.id, sold_price = v_settle_price WHERE id = v_player.id;

      v_settlement := jsonb_build_object(
        'type', 'sold',
        'playerId', v_player.id,
        'playerName', v_player.name,
        'teamId', v_winning_team.id,
        'teamName', v_winning_team.name,
        'teamColor', v_winning_team.color,
        'price', v_settle_price
      );

    ELSE
      -- settle_unsold: if >= 1 bid accepted, enforce mandatory last-bidder base-price settlement
      IF v_state.highest_bidder_team_id IS NOT NULL AND v_state.bid_count > 0 THEN
        v_settle_price := v_player.base_price;
        SELECT * INTO v_winning_team FROM public.room_teams WHERE id = v_state.highest_bidder_team_id FOR UPDATE;
        IF v_winning_team.remaining_purse < v_settle_price THEN
          RAISE EXCEPTION 'Last bidder has insufficient purse for base-price settlement';
        END IF;

        UPDATE public.room_teams SET remaining_purse = round((remaining_purse - v_settle_price)::numeric, 2) WHERE id = v_winning_team.id;
        UPDATE public.room_players SET status = 'sold', sold_to_team_id = v_winning_team.id, sold_price = v_settle_price WHERE id = v_player.id;

        v_settlement := jsonb_build_object(
          'type', 'last_bidder_base_price',
          'playerId', v_player.id,
          'playerName', v_player.name,
          'teamId', v_winning_team.id,
          'teamName', v_winning_team.name,
          'teamColor', v_winning_team.color,
          'price', v_settle_price
        );
      ELSE
        UPDATE public.room_players SET status = 'unsold', sold_to_team_id = NULL, sold_price = NULL WHERE id = v_player.id;
        v_settlement := jsonb_build_object(
          'type', 'unsold',
          'playerId', v_player.id,
          'playerName', v_player.name,
          'teamId', NULL,
          'teamName', NULL,
          'teamColor', NULL,
          'price', NULL
        );
      END IF;
    END IF;

    UPDATE public.room_auction_state
    SET
      phase = 'lot_settled',
      last_settlement = v_settlement,
      version = v_state.version + 1,
      updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'lot_settled', v_settlement);

  ELSIF p_action = 'next_lot' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    IF v_state.phase <> 'lot_settled' THEN
      RAISE EXCEPTION 'Settle the current player before advancing';
    END IF;

    SELECT * INTO v_next_player
    FROM public.room_players
    WHERE room_id = p_room_id AND status = 'pending'
    ORDER BY player_order ASC
    LIMIT 1;

    IF NOT FOUND THEN
      UPDATE public.room_auction_state
      SET phase = 'completed', current_player_id = NULL, version = v_state.version + 1, updated_at = now()
      WHERE room_id = p_room_id
      RETURNING * INTO v_state;

      UPDATE public.rooms SET status = 'completed', updated_at = now() WHERE id = p_room_id;
    ELSE
      UPDATE public.room_auction_state
      SET
        phase = 'live',
        current_player_id = v_next_player.id,
        current_lot_index = v_state.current_lot_index + 1,
        current_bid = v_next_player.base_price,
        highest_bidder_team_id = NULL,
        highest_bidder_member_id = NULL,
        bid_count = 0,
        lot_participant_statuses = '{}'::jsonb,
        last_settlement = NULL,
        timer_expires_at = now() + make_interval(secs => COALESCE(v_state.timer_seconds, 20)),
        version = v_state.version + 1,
        updated_at = now()
      WHERE room_id = p_room_id
      RETURNING * INTO v_state;
    END IF;

  ELSIF p_action = 'end_auction' THEN
    IF NOT v_is_host THEN RAISE EXCEPTION 'Unauthorized: host only'; END IF;
    UPDATE public.room_auction_state
    SET phase = 'completed', version = v_state.version + 1, updated_at = now()
    WHERE room_id = p_room_id
    RETURNING * INTO v_state;

    UPDATE public.rooms SET status = 'completed', updated_at = now() WHERE id = p_room_id;
    INSERT INTO public.room_events (room_id, actor_member_id, event_type, payload)
    VALUES (p_room_id, v_caller.id, 'auction_completed', '{}'::jsonb);

  ELSE
    RAISE EXCEPTION 'Unknown auction action: %', p_action;
  END IF;

  RETURN to_jsonb(v_state);
END;
$$;

-- =====================================================================
-- 11. STRICT FUNCTION EXECUTION GRANTS
-- Gateway-only RPCs: service_role ONLY (revoked from anon & authenticated)
-- Member-token RPCs: anon & authenticated
-- =====================================================================

REVOKE ALL ON FUNCTION public.create_playzone_room(text, text, text, integer, boolean, text, jsonb, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_room_preview(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.join_playzone_room(text, text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._advance_reveal_if_expired(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._settle_current_lot_and_advance(uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._auto_settle_expired_lot(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_playzone_room(text, text, text, integer, boolean, text, jsonb, jsonb, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_room_preview(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.join_playzone_room(text, text, text, uuid, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.get_room_snapshot(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_room_member_state(uuid, text, text, uuid, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.leave_playzone_room(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.host_manage_room(uuid, text, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auction_room_action(uuid, text, text, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_room_snapshot(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_room_member_state(uuid, text, text, uuid, boolean, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_playzone_room(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.host_manage_room(uuid, text, text, uuid, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auction_room_action(uuid, text, text, bigint) TO anon, authenticated;

-- =====================================================================
-- 12. REVOKE & DROP OBSOLETE OVERLOADS FROM EARLIER DRAFTS
-- Uses to_regprocedure() OID comparison (type-based, never parameter-name strings).
-- Safe on both fresh databases and databases with prior draft migrations.
-- =====================================================================
DO $$
DECLARE
  v_create_oid oid := to_regprocedure('public.create_playzone_room(text,text,text,integer,boolean,text,jsonb,jsonb,jsonb,text)');
  v_preview_oid oid := to_regprocedure('public.get_room_preview(text,text)');
  v_join_oid oid := to_regprocedure('public.join_playzone_room(text,text,text,uuid,text,text,text)');
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS reg_proc
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (
        (p.proname = 'create_playzone_room' AND p.oid IS DISTINCT FROM v_create_oid)
        OR (p.proname = 'get_room_preview' AND p.oid IS DISTINCT FROM v_preview_oid)
        OR (p.proname = 'join_playzone_room' AND p.oid IS DISTINCT FROM v_join_oid)
        OR (p.proname = 'generate_playzone_room_code')
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.reg_proc);
    EXECUTE format('DROP FUNCTION IF EXISTS %s', r.reg_proc);
  END LOOP;
END $$;
