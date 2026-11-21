const battleEngine = require('../src/services/battleEngine.js');

const testCases = [
  { teams: 2, squad: 2 },
  { teams: 2, squad: 3 },
  { teams: 2, squad: 5 },
  { teams: 3, squad: 4 },
  { teams: 4, squad: 5 },
  { teams: 4, squad: 6 },
  { teams: 6, squad: 4 },
  { teams: 8, squad: 5 },
];

testCases.forEach(({ teams, squad }) => {
  const teamList = Array.from({ length: teams }, (_, i) => ({ id: `t${i+1}`, name: `Team ${i+1}` }));
  const sched = battleEngine.generateBattleSchedule(teamList, squad);
  const val = battleEngine.validateSchedule(sched, teamList, squad);
  console.log(`Teams: ${teams}, Squad: ${squad} -> Matches: ${sched.length}, Valid: ${val.valid}, MatchesPerTeam: ${val.matchesPerTeam}`);
});
