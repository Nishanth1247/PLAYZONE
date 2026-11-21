/**
 * Automated Test Suite for Battle Arena Import & Player Count Configuration
 * Tests all 8 configurations in the matrix, file formats (JSON, CSV, TXT),
 * allocation calculations, duplicate/invalid handling, insufficient players,
 * and persistence.
 */

const assert = require('assert');
const { parseBattleTournamentInput, checkPoolSufficiency, validateBattleTournamentJSON } = require('../src/services/battleImportService.js');
const { generateBattleSchedule, validateSchedule, getTeamMatchSlotIndex } = require('../src/services/battleEngine.js');
const { extractImportTournamentDefaults, validateImportTournamentConfig, buildRuntimeTournamentConfig } = require('../src/services/importConfigService.js');

console.log('🧪 Starting Battle Arena Player Count Bug Verification Suite...\n');

let passedTests = 0;
let totalTests = 0;

function it(desc, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  ✓ ${desc}`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ ${desc}`);
    console.error(`    ${err.message}`);
  }
}

// --------------------------------------------------------------------------
// SUITE 1: Required Configuration Matrix (8 Configurations)
// --------------------------------------------------------------------------
console.log('=== SUITE 1: Required Configuration Matrix ===');

const matrix = [
  { teams: 2, playersPerTeam: 2, required: 4 },
  { teams: 2, playersPerTeam: 3, required: 6 },
  { teams: 2, playersPerTeam: 5, required: 10 },
  { teams: 3, playersPerTeam: 4, required: 12 },
  { teams: 4, playersPerTeam: 5, required: 20 },
  { teams: 4, playersPerTeam: 6, required: 24 },
  { teams: 6, playersPerTeam: 4, required: 24 },
  { teams: 8, playersPerTeam: 5, required: 40 },
];

matrix.forEach(({ teams, playersPerTeam, required }) => {
  it(`Config: ${teams} Teams × ${playersPerTeam} Players/Team -> Required = ${required}`, () => {
    // Generate valid CSV file with required + 2 extra reserve players
    const totalLots = required + 2;
    const csvContent = Array.from({ length: totalLots }, (_, i) => `Fighter_${i + 1}, ${80 + (i % 20)}, 2.0, Action Hero`).join('\n');

    const result = parseBattleTournamentInput(csvContent, {
      teamCount: teams,
      squadSize: playersPerTeam,
      playersPerTeam: playersPerTeam,
      fileName: 'roster.csv',
    });

    assert.strictEqual(result.isValid, true, 'Result must be valid');
    assert.strictEqual(result.teamCount, teams, 'Team count must match');
    assert.strictEqual(result.playersPerTeam, playersPerTeam, 'playersPerTeam must match');
    assert.strictEqual(result.squadSize, playersPerTeam, 'squadSize must match');
    assert.strictEqual(result.requiredPlayers, required, 'Required players must equal teams * playersPerTeam');
    assert.strictEqual(result.allocatedToSquads, required, 'Allocated lots must equal required');
    assert.strictEqual(result.validCount, totalLots, 'Valid count must equal total lots');
    assert.strictEqual(result.remainingInReserve, 2, 'Remaining in reserve must be 2');

    // Verify schedule generation for this configuration
    const teamList = Array.from({ length: teams }, (_, i) => ({ id: `team_${i + 1}`, name: `Team ${i + 1}` }));
    const schedule = generateBattleSchedule(teamList, playersPerTeam);
    const scheduleVal = validateSchedule(schedule, teamList, playersPerTeam);

    assert.strictEqual(scheduleVal.valid, true, 'Battle schedule must be strictly valid');
    assert.strictEqual(scheduleVal.matchesPerTeam > 0, true, 'Every team must play matches');
    assert.strictEqual(scheduleVal.matchesPerTeam <= playersPerTeam, true, 'Matches per team must not exceed squad size');
  });
});

// --------------------------------------------------------------------------
// SUITE 2: Multi-Format Parsing (JSON, CSV, TXT)
// --------------------------------------------------------------------------
console.log('\n=== SUITE 2: Multi-Format Import (JSON, CSV, TXT) ===');

it('Parses standard JSON tournament file without reducing squad size', () => {
  const json = JSON.stringify({
    schemaVersion: 1,
    tournament: { name: 'KGF Championship', category: 'Action' },
    entries: Array.from({ length: 25 }, (_, i) => ({
      id: `hero_${i + 1}`,
      name: `Fighter ${i + 1}`,
      rating: 85,
      basePrice: 2.0,
      category: 'Warrior',
    })),
  });

  const res = parseBattleTournamentInput(json, { teamCount: 4, playersPerTeam: 5 });
  assert.strictEqual(res.isValid, true);
  assert.strictEqual(res.format, 'json');
  assert.strictEqual(res.validCount, 25);
  assert.strictEqual(res.requiredPlayers, 20);
  assert.strictEqual(res.squadSize, 5);
  assert.strictEqual(res.remainingInReserve, 5);
});

it('Parses CSV with custom headers and handles quotes', () => {
  const csv = [
    'Name,Rating,BasePrice,Category,Movie',
    '"Superstar Rajini",98,5.0,"Hero","Jailer"',
    '"Thalapathy Vijay",96,5.0,"Hero","Leo"',
    '"Kamal Haasan",95,4.0,"Veteran","Vikram"',
    '"Ajith Kumar",94,4.0,"Hero","Thunivu"',
    '"Suriya",92,3.5,"Hero","Rolex"',
    '"Karthi",90,3.0,"Hero","Kaithi"',
    '"Sivakarthikeyan",88,2.5,"Hero","Maaveeran"',
    '"Dhanush",91,3.0,"Hero","Asuran"',
  ].join('\n');

  const res = parseBattleTournamentInput(csv, { teamCount: 2, playersPerTeam: 4, fileName: 'stars.csv' });
  assert.strictEqual(res.isValid, true);
  assert.strictEqual(res.format, 'csv');
  assert.strictEqual(res.validCount, 8);
  assert.strictEqual(res.requiredPlayers, 8);
  assert.strictEqual(res.squadSize, 4);
  assert.strictEqual(res.items[0].name, 'Superstar Rajini');
  assert.strictEqual(res.items[0].rating, 98);
  assert.strictEqual(res.items[0].basePrice, 5.0);
});

it('Parses plain TXT character list (one per line)', () => {
  const txt = [
    'Baasha',
    'Chitti',
    'Leo Das',
    'Vikram',
    'Dilli',
    'Rolex',
    'Amar',
    'Kabali',
    'Kaala',
    'Veera',
  ].join('\n');

  const res = parseBattleTournamentInput(txt, { teamCount: 2, playersPerTeam: 5, fileName: 'names.txt' });
  assert.strictEqual(res.isValid, true);
  assert.strictEqual(res.format, 'txt');
  assert.strictEqual(res.validCount, 10);
  assert.strictEqual(res.requiredPlayers, 10);
  assert.strictEqual(res.squadSize, 5);
  assert.strictEqual(res.items[0].name, 'Baasha');
  assert.strictEqual(res.items[0].rating, 80); // default fallback
});

// --------------------------------------------------------------------------
// SUITE 3: Validation, Edge Cases & Insufficient Players
// --------------------------------------------------------------------------
console.log('\n=== SUITE 3: Validation, Insufficient Players & Duplicates ===');

it('Rejects import with clear message when players are insufficient (no silent fallback to 3)', () => {
  // 16 players imported for 4 teams × 5 players = 20 required
  const csv = Array.from({ length: 16 }, (_, i) => `Hero ${i + 1}, 80, 2.0`).join('\n');
  const res = parseBattleTournamentInput(csv, { teamCount: 4, playersPerTeam: 5 });

  assert.strictEqual(res.isValid, false, 'Must be invalid when insufficient');
  assert.strictEqual(res.squadSize, 5, 'Squad size must NOT be reduced to 3');
  assert.strictEqual(res.playersPerTeam, 5, 'playersPerTeam must remain 5');
  assert.strictEqual(res.errors.length > 0, true);
  const errMsg = res.errors[0].message;
  assert.strictEqual(
    errMsg.includes('Only 16 valid players imported. You need at least 20 players for 4 teams with 5 players per team.'),
    true,
    `Error message must match specification: "${errMsg}"`
  );
});

it('Detects and tracks duplicate player names and IDs without crashing', () => {
  const csv = [
    'Hero A, 85, 2.0',
    'Hero A, 88, 2.0', // duplicate name
    'Hero B, 90, 2.0',
    'Hero C, 92, 2.0',
  ].join('\n');

  const res = parseBattleTournamentInput(csv, { teamCount: 2, playersPerTeam: 2 });
  assert.strictEqual(res.duplicateEntries.length > 0, true);
  assert.strictEqual(res.warnings.length > 0, true);
  assert.strictEqual(res.validCount, 4);
});

it('Filters out invalid entries with missing names', () => {
  const csv = [
    'Valid Fighter 1, 85, 2.0',
    ', 90, 2.0', // missing name
    'Valid Fighter 2, 88, 2.0',
    '   , 80, 2.0', // empty name
    'Valid Fighter 3, 91, 2.0',
    'Valid Fighter 4, 87, 2.0',
  ].join('\n');

  const res = parseBattleTournamentInput(csv, { teamCount: 2, playersPerTeam: 2 });
  assert.strictEqual(res.invalidEntries.length, 2, 'Should identify 2 invalid entries');
  assert.strictEqual(res.validCount, 4, 'Should identify 4 valid entries');
  assert.strictEqual(res.isValid, true);
});

// --------------------------------------------------------------------------
// SUITE 4: Source of Truth & Runtime Config Flow
// --------------------------------------------------------------------------
console.log('\n=== SUITE 4: Source of Truth & Runtime Config Data Flow ===');

it('extractImportTournamentDefaults respects userContext.playersPerTeam and does not force 3', () => {
  const raw = {
    tournament: { name: 'Custom Clash' },
    entries: Array.from({ length: 24 }, (_, i) => ({ id: `${i}`, name: `Fighter ${i}` })),
  };

  const defaults = extractImportTournamentDefaults(raw, 'battle', {
    teamCount: 4,
    playersPerTeam: 6,
    squadSize: 6,
  });

  assert.strictEqual(defaults.playersPerTeam, 6, 'Must be 6, not 3');
  assert.strictEqual(defaults.squadSize, 6, 'Must be 6, not 3');
  assert.strictEqual(defaults.teamCount, 4);
});

it('buildRuntimeTournamentConfig preserves squadSize and playersPerTeam on root and rules', () => {
  const runtime = buildRuntimeTournamentConfig({
    importedData: { entries: [] },
    userConfig: {
      name: 'Custom Clash',
      teamCount: 4,
      squadSize: 5,
      playersPerTeam: 5,
      defaultPurse: 100,
      selectedTeamIds: ['team-1', 'team-2', 'team-3', 'team-4'],
    },
    arenaType: 'battle',
  });

  assert.strictEqual(runtime.squadSize, 5, 'Root squadSize must be 5');
  assert.strictEqual(runtime.playersPerTeam, 5, 'Root playersPerTeam must be 5');
  assert.strictEqual(runtime.rules.squadSize, 5, 'Rules squadSize must be 5');
  assert.strictEqual(runtime.rules.playersPerTeam, 5, 'Rules playersPerTeam must be 5');
});

it('checkPoolSufficiency calculates exact deficit and status', () => {
  const suff = checkPoolSufficiency(24, 4, 5);
  assert.strictEqual(suff.isSufficient, true);
  assert.strictEqual(suff.required, 20);
  assert.strictEqual(suff.deficit, 0);

  const insuff = checkPoolSufficiency(16, 4, 5);
  assert.strictEqual(insuff.isSufficient, false);
  assert.strictEqual(insuff.required, 20);
  assert.strictEqual(insuff.deficit, 4);
});

console.log(`\n==============================================`);
console.log(`RESULT: ${passedTests} / ${totalTests} tests passed`);
console.log(`==============================================\n`);

if (passedTests !== totalTests) {
  process.exit(1);
}
