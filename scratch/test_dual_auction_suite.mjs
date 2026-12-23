import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  AUCTION_FORMAT_PRESETS,
  IPL_FULL_SETS,
  IPL_QUICK_SETS,
  classifyIplPlayer,
  orderPlayersByAuctionSets,
  buildQuickAuctionSmartPool,
} from '../src/services/auctionFormatService.js';
import { parseBattleTournamentInput } from '../src/services/battleImportService.js';
import { validateBid } from '../src/services/auctionEngine.js';

const migrationPath = path.resolve('supabase/migrations/001_playzone_rooms.sql');
const migrationSql = fs.readFileSync(migrationPath, 'utf8');

function toPgSqlWithCryptoShim(sql) {
  return `
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS realtime;
    CREATE SCHEMA IF NOT EXISTS extensions;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    CREATE OR REPLACE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS $$ SELECT ''::text $$;
    CREATE TABLE IF NOT EXISTS realtime.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), topic text);
    CREATE PUBLICATION supabase_realtime;
    CREATE OR REPLACE FUNCTION extensions.digest(data bytea, type text) RETURNS bytea
      LANGUAGE sql IMMUTABLE AS $$ SELECT pg_catalog.sha256(data) $$;
    CREATE OR REPLACE FUNCTION extensions.gen_random_bytes(len int) RETURNS bytea
      LANGUAGE sql VOLATILE AS $$ SELECT decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex') $$;
    CREATE OR REPLACE FUNCTION extensions.gen_salt(type text, iter int DEFAULT 10) RETURNS text
      LANGUAGE sql VOLATILE AS $$ SELECT '$2a$10$' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 22) $$;
    CREATE OR REPLACE FUNCTION extensions.crypt(password text, salt text) RETURNS text
      LANGUAGE sql IMMUTABLE AS $$ SELECT substr(salt, 1, 29) || encode(pg_catalog.sha256(convert_to(substr(salt, 1, 29) || ':' || password, 'UTF8')), 'hex') $$;
    ${sql.replace(/DO \$\$[\s\S]*?CREATE EXTENSION pgcrypto[\s\S]*?END \$\$;/, '-- pgcrypto shimmed')}
  `;
}

async function run() {
  console.log('=== PLAYZONE DUAL AUCTION TEST SUITE ===\n');

  // 1. Format presets & classification tests
  assert.equal(AUCTION_FORMAT_PRESETS.ipl_full.maxSquadSize, 25);
  assert.equal(AUCTION_FORMAT_PRESETS.ipl_full.maxOverseas, 8);
  assert.equal(AUCTION_FORMAT_PRESETS.ipl_quick.maxSquadSize, 8);
  assert.equal(AUCTION_FORMAT_PRESETS.ipl_quick.maxOverseas, 3);
  assert.equal(AUCTION_FORMAT_PRESETS.cinema.maxOverseas, null);
  assert.equal(IPL_FULL_SETS.length, 10);
  assert.equal(IPL_QUICK_SETS.length, 5);

  const indPlayer = classifyIplPlayer({ name: 'Virat Kohli', role: 'Batsman', nationality: 'India', basePrice: 2 });
  assert.equal(indPlayer.role, 'Batter');
  assert.equal(indPlayer.isOverseas, false);
  assert.equal(indPlayer.auctionSet, 'Capped Indian Batters');

  const osPlayer = classifyIplPlayer({ name: 'Pat Cummins', role: 'Bowler', nationality: 'Australia', basePrice: 2, auctionSet: 'Fast Bowlers' });
  assert.equal(osPlayer.role, 'Bowler');
  assert.equal(osPlayer.isOverseas, true);
  assert.equal(osPlayer.auctionSet, 'Fast Bowlers');

  const ordered = orderPlayersByAuctionSets([
    { name: 'Bowler 1', auctionSet: 'Bowlers', role: 'Bowler' },
    { name: 'Batter 1', auctionSet: 'Batters', role: 'Batter' },
  ], { enabledSets: IPL_QUICK_SETS, shuffleWithinSet: false });
  assert.equal(ordered[0].name, 'Batter 1');
  assert.equal(ordered[1].name, 'Bowler 1');

  // Quick Smart Pool test
  const bigPool = Array.from({ length: 40 }, (_, i) => ({
    name: `Player ${i + 1}`,
    role: i % 4 === 0 ? 'Batter' : i % 4 === 1 ? 'Bowler' : i % 4 === 2 ? 'All-Rounder' : 'Wicketkeeper',
    nationality: i % 3 === 0 ? 'Australia' : 'India',
    isOverseas: i % 3 === 0,
    basePrice: 2,
    rating: 90 - (i % 20),
    auctionSet: IPL_QUICK_SETS[i % IPL_QUICK_SETS.length],
  }));
  const quickPool = buildQuickAuctionSmartPool(bigPool, { teamCount: 2, maxSquadSize: 8, maxOverseas: 3, targetCount: 16 });
  assert.equal(quickPool.length, 16);
  console.log('✓ 1. Format presets, IPL classification, set ordering, and Quick Smart Pool passed');

  // 2. Import parser tests (IPL JSON + Cinema CSV)
  const iplImport = parseBattleTournamentInput(JSON.stringify({
    players: [
      { name: 'Rohit Sharma', role: 'Batter', nationality: 'India', isOverseas: false, isCapped: true, auctionSet: 'Marquee', basePrice: 2, rating: 96 },
      { name: 'Jos Buttler', role: 'Wicketkeeper', nationality: 'England', isOverseas: true, isCapped: true, auctionSet: 'Wicketkeepers', basePrice: 2, rating: 95 },
    ],
  }), { fileName: 'ipl.json' });
  assert.equal(iplImport.items.length, 2);
  assert.equal(iplImport.items[0].nationality, 'India');
  assert.equal(iplImport.items[1].isOverseas, true);
  assert.equal(iplImport.items[1].auctionSet, 'Wicketkeepers');

  const cinemaImport = parseBattleTournamentInput(
    'name,role,universe,basePrice,rating\nVikram,Hero,LCU,2,96\nThanos,Villain,Marvel,2,98',
    { fileName: 'cinema.csv' }
  );
  assert.equal(cinemaImport.items.length, 2);
  assert.equal(cinemaImport.items[0].universe, 'LCU');
  console.log('✓ 2. IPL JSON and Cinema CSV import parsing passed');

  // 3. Local auctionEngine overseas cap vs Cinema flexibility
  const iplAuction = {
    status: 'in_progress',
    auctionFormat: 'ipl_quick',
    highestBidder: null,
    currentBid: 2,
    currentItemIndex: 3,
    currency: { symbol: '₹', unit: 'Cr' },
    rules: { maxSquadSize: 8, maxOverseas: 3, antiSelfBidding: true },
    teams: [{ id: 't1', name: 'CSK', purse: 50 }],
    items: [
      { id: '1', soldTo: 't1', isOverseas: true },
      { id: '2', soldTo: 't1', isOverseas: true },
      { id: '3', soldTo: 't1', isOverseas: true },
      { id: '4', name: 'Mitchell Starc', basePrice: 2, isOverseas: true },
    ],
  };
  const osBlocked = validateBid({ auction: iplAuction, teamId: 't1', targetAmount: 2 });
  assert.equal(osBlocked.valid, false);
  assert.equal(osBlocked.code, 'OVERSEAS_LIMIT');

  const cinemaAuction = {
    ...iplAuction,
    auctionFormat: 'cinema',
    rules: { maxSquadSize: 8, maxOverseas: null, antiSelfBidding: true },
  };
  const cinemaAllowed = validateBid({ auction: cinemaAuction, teamId: 't1', targetAmount: 2 });
  assert.equal(cinemaAllowed.valid, true);
  console.log('✓ 3. Local auctionEngine enforces IPL overseas cap and allows unrestricted Cinema squads');

  // 4. Live PostgreSQL Dual Auction tests (Overseas Cap, Case A, Case B, Pause Request/Approve/Reject, Unsold Round)
  const db = new PGlite();
  await db.exec(toPgSqlWithCryptoShim(migrationSql));

  // Create IPL Quick room (maxSquadSize: 8, maxOverseas: 1, unsoldRoundEnabled: true, allowPauseRequests: true)
  const createRes = await db.query(
    `SELECT public.create_playzone_room($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS res`,
    [
      'Host',
      'Team Alpha',
      'auction',
      2,
      false,
      null,
      JSON.stringify([
        { name: 'Team Alpha', color: '#2563EB', startingPurse: 100 },
        { name: 'Team Beta', color: '#22C55E', startingPurse: 100 },
      ]),
      JSON.stringify({
        auctionFormat: 'ipl_quick',
        startingPurse: 100,
        minSquadSize: 1,
        maxSquadSize: 8,
        maxOverseas: 1,
        timerDuration: 20,
        revealDuration: 5,
        unsoldRoundEnabled: true,
        allowPauseRequests: true,
        winnerMethod: 'average_points',
        minRatedPlayers: 1,
      }),
      JSON.stringify([
        { id: 'p1', name: 'Overseas 1', role: 'Bowler', category: 'Fast Bowlers', nationality: 'Australia', isOverseas: true, isCapped: true, auctionSet: 'Fast Bowlers', basePrice: 2, rating: 92 },
        { id: 'p2', name: 'Overseas 2', role: 'Batter', category: 'Marquee', nationality: 'England', isOverseas: true, isCapped: true, auctionSet: 'Marquee', basePrice: 2, rating: 94 },
        { id: 'p3', name: 'Indian Star', role: 'Batter', category: 'Marquee', nationality: 'India', isOverseas: false, isCapped: true, auctionSet: 'Marquee', basePrice: 2, rating: 95 },
      ]),
      'dual-test-ip',
    ]
  );
  const created = createRes.rows[0].res;
  assert.equal(created.ok, true);
  const roomId = created.roomId;
  const hostToken = created.memberToken;

  // Verify get_room_preview returns claimedBy for Team Alpha (host) and open status for Team Beta
  const previewRes = await db.query(`SELECT public.get_room_preview($1, 'dual-test-ip') AS res`, [created.roomCode]);
  const previewTeams = previewRes.rows[0].res.preview.teams;
  assert.equal(previewTeams[0].isClaimed, true);
  assert.equal(previewTeams[0].claimedBy, 'Host');
  assert.equal(previewTeams[1].isClaimed, false);
  assert.equal(previewTeams[1].claimedBy, null);

  // Verify winner_method & min_rated_players stored in snapshot config
  const snapRes = await db.query(`SELECT public.get_room_snapshot($1, $2) AS snap`, [created.roomCode, hostToken]);
  assert.equal(snapRes.rows[0].snap.config.winner_method, 'average_points');
  assert.equal(snapRes.rows[0].snap.config.min_rated_players, 1);

  // Join second player & approve
  const teamsRes = await db.query(`SELECT id FROM public.room_teams WHERE room_id = $1 ORDER BY team_index ASC`, [roomId]);
  const teamBetaId = teamsRes.rows[1].id;
  const joinRes = await db.query(
    `SELECT public.join_playzone_room($1,$2,$3,$4,$5,$6,$7) AS res`,
    [created.roomCode, 'Player Two', null, teamBetaId, null, null, 'dual-test-ip-2']
  );
  const p2 = joinRes.rows[0].res;
  assert.equal(p2.ok, true);

  await db.query(`SELECT public.host_manage_room($1,$2,'approve_member',$3,NULL)`, [roomId, hostToken, p2.memberId]);
  await db.query(`SELECT public.update_room_member_state($1,$2,NULL,NULL,true,NULL)`, [roomId, hostToken]);
  await db.query(`SELECT public.update_room_member_state($1,$2,NULL,NULL,true,NULL)`, [roomId, p2.memberToken]);
  await db.query(`SELECT public.host_manage_room($1,$2,'start_game',NULL,NULL)`, [roomId, hostToken]);
  await db.query(`SELECT public.auction_room_action($1,$2,'skip_reveal',NULL)`, [roomId, hostToken]);

  // Pause permission test: non-host direct pause MUST fail
  await assert.rejects(
    () => db.query(`SELECT public.auction_room_action($1,$2,'pause',NULL)`, [roomId, p2.memberToken]),
    /Unauthorized: only the host can pause directly/
  );

  // Non-host requests pause -> host rejects -> non-host requests again -> host approves -> host resumes
  const reqPause1 = await db.query(`SELECT public.auction_room_action($1,$2,'request_pause',NULL) AS st`, [roomId, p2.memberToken]);
  assert.equal(reqPause1.rows[0].st.pause_requested_by_name, 'Player Two');
  const rejPause = await db.query(`SELECT public.auction_room_action($1,$2,'reject_pause',NULL) AS st`, [roomId, hostToken]);
  assert.equal(rejPause.rows[0].st.pause_requested_by_member_id, null);

  await db.query(`SELECT public.auction_room_action($1,$2,'request_pause',NULL)`, [roomId, p2.memberToken]);
  const appPause = await db.query(`SELECT public.auction_room_action($1,$2,'approve_pause',NULL) AS st`, [roomId, hostToken]);
  assert.equal(appPause.rows[0].st.phase, 'paused');
  assert.ok(appPause.rows[0].st.paused_remaining_seconds >= 1);
  const resumed = await db.query(`SELECT public.auction_room_action($1,$2,'resume',NULL) AS st`, [roomId, hostToken]);
  assert.equal(resumed.rows[0].st.phase, 'live');
  console.log('✓ 4. Pause permission system (non-host request, host reject/approve, timer preservation) passed in PostgreSQL');

  // Case B: Team Alpha bids on Overseas 1 -> Team Beta withdraws -> immediate SOLD & advance to Overseas 2!
  await db.query(`SELECT public.auction_room_action($1,$2,'bid',NULL)`, [roomId, hostToken]);
  const caseB = await db.query(`SELECT public.auction_room_action($1,$2,'withdraw',NULL) AS st`, [roomId, p2.memberToken]);
  assert.equal(caseB.rows[0].st.last_settlement.type, 'sold');
  assert.equal(caseB.rows[0].st.last_settlement.reason, 'single_bidder_remaining');
  assert.equal(caseB.rows[0].st.current_lot_index, 2);
  console.log('✓ 5. Case B (single active bidder remaining after withdraw -> immediate SOLD & advance) passed in PostgreSQL');

  // IPL Overseas Cap test: Team Alpha now has 1/1 overseas -> bidding on Overseas 2 MUST fail!
  await assert.rejects(
    () => db.query(`SELECT public.auction_room_action($1,$2,'bid',NULL)`, [roomId, hostToken]),
    /Overseas player limit reached/
  );
  console.log('✓ 6. IPL server-authoritative Overseas Cap (1/1) blocked second overseas bid in PostgreSQL');

  // Case A: Both teams mark not_interested on Overseas 2 -> immediate UNSOLD & advance to Indian Star!
  await db.query(`SELECT public.auction_room_action($1,$2,'not_interested',NULL)`, [roomId, hostToken]);
  const caseA = await db.query(`SELECT public.auction_room_action($1,$2,'not_interested',NULL) AS st`, [roomId, p2.memberToken]);
  assert.equal(caseA.rows[0].st.last_settlement.type, 'unsold');
  assert.equal(caseA.rows[0].st.last_settlement.reason, 'all_not_interested');
  assert.equal(caseA.rows[0].st.current_lot_index, 3);
  console.log('✓ 7. Case A (all teams not_interested -> immediate UNSOLD & advance) passed in PostgreSQL');

  // Indian Star: Team Alpha CAN still bid (not overseas!), then Case A/B finishes main pool -> unsold_ready -> start_unsold_round!
  await db.query(`SELECT public.auction_room_action($1,$2,'bid',NULL)`, [roomId, hostToken]);
  const poolDone = await db.query(`SELECT public.auction_room_action($1,$2,'not_interested',NULL) AS st`, [roomId, p2.memberToken]);
  assert.equal(poolDone.rows[0].st.phase, 'unsold_ready');

  const unsoldRound = await db.query(`SELECT public.auction_room_action($1,$2,'start_unsold_round',NULL) AS st`, [roomId, hostToken]);
  assert.equal(unsoldRound.rows[0].st.phase, 'live');
  console.log('✓ 8. Unsold Re-Auction Round transition (unsold_ready -> start_unsold_round -> live) passed in PostgreSQL');

  // 9. Participant registration: host-only team, minSquadSize=0, shared team name, max participants cap, and post-start team lock
  const regRoomRes = await db.query(
    `SELECT public.create_playzone_room($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS res`,
    [
      'NISHANTH',
      'CSK',
      'auction',
      3,
      true,
      null,
      JSON.stringify([{ name: 'CSK', color: '#F59E0B', startingPurse: 100 }]),
      JSON.stringify({ auctionFormat: 'ipl_full', startingPurse: 100, minSquadSize: 0, maxSquadSize: 25, maxOverseas: 8 }),
      JSON.stringify([
        { id: 'r1', name: 'Player One', role: 'Batter', basePrice: 2, rating: 90 },
        { id: 'r2', name: 'Player Two', role: 'Bowler', basePrice: 2, rating: 88 },
      ]),
      'reg-test-ip',
    ]
  );
  const regRoom = regRoomRes.rows[0].res;
  assert.equal(regRoom.ok, true);

  const regSnap = await db.query(`SELECT public.get_room_snapshot($1, $2) AS snap`, [regRoom.roomCode, regRoom.memberToken]);
  assert.equal(regSnap.rows[0].snap.config.min_squad_size, 0);

  // Participant 2 joins with the SAME team name 'CSK'
  const j2 = await db.query(
    `SELECT public.join_playzone_room($1,$2,$3,NULL,NULL,NULL,$4) AS res`,
    [regRoom.roomCode, 'AJMAL', 'CSK', 'reg-ip-2']
  );
  assert.equal(j2.rows[0].res.ok, true);

  // Participant 3 joins with a new team name 'MI'
  const j3 = await db.query(
    `SELECT public.join_playzone_room($1,$2,$3,NULL,NULL,NULL,$4) AS res`,
    [regRoom.roomCode, 'PRANEETH', 'MI', 'reg-ip-3']
  );
  assert.equal(j3.rows[0].res.ok, true);

  // Participant 4 exceeds max participants (3) -> rejected with room_full
  const j4 = await db.query(
    `SELECT public.join_playzone_room($1,$2,$3,NULL,NULL,NULL,$4) AS res`,
    [regRoom.roomCode, 'NAGULAN', 'RCB', 'reg-ip-4']
  );
  assert.equal(j4.rows[0].res.ok, false);
  assert.equal(j4.rows[0].res.code, 'room_full');

  // Approve AJMAL & PRANEETH, mark all ready, start game, then verify team change is blocked after start
  await db.query(`SELECT public.host_manage_room($1,$2,'approve_member',$3,NULL)`, [regRoom.roomId, regRoom.memberToken, j2.rows[0].res.memberId]);
  await db.query(`SELECT public.host_manage_room($1,$2,'approve_member',$3,NULL)`, [regRoom.roomId, regRoom.memberToken, j3.rows[0].res.memberId]);
  await db.query(`SELECT public.update_room_member_state($1,$2,NULL,NULL,true,NULL)`, [regRoom.roomId, regRoom.memberToken]);
  await db.query(`SELECT public.update_room_member_state($1,$2,NULL,NULL,true,NULL)`, [regRoom.roomId, j2.rows[0].res.memberToken]);
  await db.query(`SELECT public.update_room_member_state($1,$2,NULL,NULL,true,NULL)`, [regRoom.roomId, j3.rows[0].res.memberToken]);
  await db.query(`SELECT public.host_manage_room($1,$2,'start_game',NULL,NULL)`, [regRoom.roomId, regRoom.memberToken]);

  const regTeams = await db.query(`SELECT id FROM public.room_teams WHERE room_id = $1 ORDER BY team_index ASC`, [regRoom.roomId]);
  await assert.rejects(
    () => db.query(`SELECT public.update_room_member_state($1,$2,NULL,$3,NULL,NULL)`, [regRoom.roomId, j2.rows[0].res.memberToken, regTeams.rows[1].id]),
    /Cannot change team after game starts/
  );
  console.log('✓ 9. Participant registration (host-only team, shared team names, max participants cap, minSquadSize=0, post-start team lock) passed in PostgreSQL');

  console.log('\n=== ALL DUAL AUCTION TESTS PASSED! ===');
  await db.close();
}

run().catch((err) => {
  console.error('\nFAILED:', err);
  process.exit(1);
});
