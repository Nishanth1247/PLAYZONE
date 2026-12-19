import React, { useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Trophy, Crown, Award, ArrowRight, RotateCcw, Star } from 'lucide-react';

export const BattlePodiumCeremony = ({
  tournamentName,
  leaderboard = [],
  mvpData = null,
  playerPerformanceRows = [],
  onViewDetails,
  onNewTournament,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const first = leaderboard[0] || null;
  const second = leaderboard[1] || null;
  const third = leaderboard[2] || null;
  const topScorer = playerPerformanceRows[0] || null;

  useEffect(() => {
    if (prefersReducedMotion) return;
    confetti({
      particleCount: 110,
      spread: 85,
      origin: { y: 0.55 },
    });
  }, [prefersReducedMotion]);

  if (!first) return null;

  const podiumSlots = [
    third ? { entry: third, rank: 3, label: '3RD PLACE', height: 'h-28 sm:h-36', delay: 0.35 } : null,
    { entry: first, rank: 1, label: 'CHAMPION', height: 'h-40 sm:h-52', delay: 0.1 },
    second ? { entry: second, rank: 2, label: 'RUNNER-UP', height: 'h-32 sm:h-44', delay: 0.22 } : null,
  ].filter(Boolean);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Winner Spotlight Header */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-3xl border border-[#2563EB]/50 bg-gradient-to-br from-[#0B1220] via-[#111C33] to-[#172541] p-6 sm:p-10 text-center space-y-4 shadow-2xl relative overflow-hidden"
      >
        <div
          className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 rounded-full blur-3xl opacity-25 pointer-events-none"
          style={{ backgroundColor: first.team.color || '#2563EB' }}
        />

        <motion.div
          initial={prefersReducedMotion ? false : { scale: 0.6, y: 12 }}
          animate={{ scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
          className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#F59E0B] to-[#D97706] flex items-center justify-center mx-auto text-[#080F1E] shadow-xl relative z-10"
        >
          <Trophy className="w-8 h-8" />
        </motion.div>

        <div className="relative z-10 space-y-1">
          <div className="text-xs font-mono uppercase tracking-[0.25em] text-[#06B6D4]">
            {tournamentName} • PODIUM OVATION
          </div>
          <h1 className="font-heading font-black text-3xl sm:text-5xl text-[#F8FAFC]">
            <span style={{ color: first.team.color }}>{first.team.name}</span> ARE CHAMPIONS!
          </h1>
          <p className="text-sm font-mono text-[#94A3B8]">
            {first.points} Pts • {first.won}W – {first.drawn}D – {first.lost}L
          </p>
        </div>

        {/* 3rd (Left) — 1st (Center Highest) — 2nd (Right) */}
        <div className="pt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end max-w-4xl mx-auto relative z-10">
          {podiumSlots.map(({ entry, rank, label, height, delay }) => {
            const isChamp = rank === 1;
            const teamColor = entry.team.color || '#2563EB';
            return (
              <motion.div
                key={entry.team.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay }}
                className={`flex flex-col items-center ${isChamp ? 'sm:order-2' : rank === 3 ? 'sm:order-1' : 'sm:order-3'}`}
              >
                <div className="mb-3 text-center space-y-1">
                  <div
                    className="w-14 h-14 rounded-2xl border-2 flex items-center justify-center mx-auto font-heading font-black text-lg shadow-lg overflow-hidden bg-[#080F1E]"
                    style={{ borderColor: teamColor, color: teamColor }}
                  >
                    {entry.team.logo && (entry.team.logo.startsWith('http') || entry.team.logo.startsWith('data:')) ? (
                      <img src={entry.team.logo} alt={entry.team.name} className="w-full h-full object-cover" />
                    ) : (
                      entry.team.logo || entry.team.name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="font-heading font-extrabold text-base text-[#F8FAFC] truncate max-w-[180px]">
                    {entry.team.name}
                  </div>
                  <div className="text-[11px] font-mono text-[#06B6D4] font-bold">
                    {entry.points} pts
                  </div>
                </div>

                <div
                  className={`w-full ${height} rounded-t-2xl border-t-4 border-x bg-gradient-to-b from-[#172541] to-[#0B1220] p-4 flex flex-col items-center justify-center gap-1 shadow-xl`}
                  style={{ borderColor: teamColor }}
                >
                  {isChamp && <Crown className="w-6 h-6 text-[#F59E0B] mb-1" />}
                  <span className="font-heading font-black text-2xl text-[#F8FAFC]">#{rank}</span>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#94A3B8]">
                    {label}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </motion.div>

      {/* Match-Data Supported Recognition Cards */}
      {(mvpData?.mvp || topScorer) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {mvpData?.mvp && (
            <div className="rounded-2xl border border-[#F59E0B]/45 bg-[#111C33] p-5 flex items-center gap-4 shadow-lg">
              <div className="w-12 h-12 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 flex items-center justify-center text-[#F59E0B] shrink-0">
                <Award className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#F59E0B]">
                  Tournament MVP
                </div>
                <div className="font-heading font-extrabold text-lg text-[#F8FAFC] truncate">
                  {mvpData.mvp.fighter.name}
                </div>
                <div className="text-xs text-[#94A3B8]">
                  {mvpData.mvp.team.name} • {mvpData.mvp.mvpPoints} MVP Pts ({mvpData.mvp.matchesWon} Wins)
                </div>
              </div>
            </div>
          )}

          {topScorer && (
            <div className="rounded-2xl border border-[#06B6D4]/45 bg-[#111C33] p-5 flex items-center gap-4 shadow-lg">
              <div className="w-12 h-12 rounded-xl bg-[#06B6D4]/15 border border-[#06B6D4]/40 flex items-center justify-center text-[#06B6D4] shrink-0">
                <Star className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#06B6D4]">
                  Top Performer
                </div>
                <div className="font-heading font-extrabold text-lg text-[#F8FAFC] truncate">
                  {topScorer.name}
                </div>
                <div className="text-xs text-[#94A3B8]">
                  {topScorer.teamName} • {topScorer.points} Total Pts • {topScorer.wins} Wins
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onViewDetails}
          className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl font-heading font-bold text-xs sm:text-sm uppercase tracking-wider bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white shadow-lg cursor-pointer"
        >
          <span>View Detailed Battle Results</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        {onNewTournament && (
          <button
            type="button"
            onClick={onNewTournament}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl font-heading font-bold text-xs sm:text-sm uppercase tracking-wider border border-[#1E3258] bg-[#111C33] hover:border-[#06B6D4] text-[#F8FAFC] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-[#06B6D4]" />
            <span>New Battle Tournament</span>
          </button>
        )}
      </div>
    </div>
  );
};
