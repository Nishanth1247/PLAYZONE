import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Clock, Sparkles, FastForward, Users, Gavel } from 'lucide-react';

const BATCH_SIZE = 10;

export const PlayerRevealCeremony = ({
  players = [],
  revealStartedAt,
  batchSeconds = 30,
  serverClockOffsetMs = 0,
  isHost = false,
  onRevealComplete,
  onSkipReveal,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [nowMs, setNowMs] = useState(() => Date.now() + serverClockOffsetMs);
  const completedRef = useRef(false);

  const batches = useMemo(() => {
    const list = [];
    for (let i = 0; i < players.length; i += BATCH_SIZE) {
      list.push(players.slice(i, i + BATCH_SIZE));
    }
    return list.length > 0 ? list : [[]];
  }, [players]);

  const totalBatches = batches.length;
  const startMs = useMemo(
    () => (revealStartedAt ? new Date(revealStartedAt).getTime() : Date.now()),
    [revealStartedAt]
  );

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now() + serverClockOffsetMs);
    }, 250);
    return () => clearInterval(id);
  }, [serverClockOffsetMs]);

  const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const totalCeremonySec = totalBatches * batchSeconds;
  const isFinished = elapsedSec >= totalCeremonySec;
  const currentBatchIndex = Math.min(totalBatches - 1, Math.floor(elapsedSec / batchSeconds));
  const batchSecondsLeft = isFinished
    ? 0
    : Math.max(0, batchSeconds - (elapsedSec % batchSeconds));
  const currentBatch = batches[currentBatchIndex] || [];

  useEffect(() => {
    if (isFinished && !completedRef.current) {
      completedRef.current = true;
      const timer = setTimeout(() => {
        onRevealComplete?.();
      }, prefersReducedMotion ? 200 : 1200);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isFinished, onRevealComplete, prefersReducedMotion]);

  if (isFinished) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        className="rounded-3xl border border-[#06B6D4]/60 bg-gradient-to-br from-[#0B1220] via-[#111C33] to-[#172541] p-10 sm:p-16 text-center space-y-4 shadow-2xl"
      >
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#06B6D4] flex items-center justify-center mx-auto text-white shadow-lg">
          <Gavel className="w-8 h-8" />
        </div>
        <div className="text-xs font-mono uppercase tracking-[0.25em] text-[#06B6D4]">
          All {players.length} Players Revealed
        </div>
        <h2 className="font-heading font-black text-3xl sm:text-5xl text-[#F8FAFC] tracking-tight">
          AUCTION STARTS NOW!
        </h2>
      </motion.div>
    );
  }

  const batchProgressPct = Math.round(((batchSeconds - batchSecondsLeft) / batchSeconds) * 100);

  return (
    <div className="rounded-3xl border border-[#2563EB]/50 bg-gradient-to-br from-[#0B1220] via-[#111C33] to-[#172541] p-5 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden">
      <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full bg-[#2563EB]/15 blur-3xl pointer-events-none" />

      {/* Ceremony Header */}
      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#06B6D4]/15 border border-[#06B6D4]/45 text-[11px] font-mono font-bold uppercase tracking-widest text-[#06B6D4]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>PLAYER REVEAL CEREMONY • REVEAL {currentBatchIndex + 1} OF {totalBatches}</span>
          </div>
          <h2 className="font-heading font-extrabold text-2xl sm:text-3xl text-[#F8FAFC]">
            Upcoming Auction Roster (Batch {currentBatchIndex + 1})
          </h2>
          <p className="text-xs text-[#94A3B8] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#06B6D4]" />
            <span>
              Showing players {currentBatchIndex * BATCH_SIZE + 1}–{Math.min((currentBatchIndex + 1) * BATCH_SIZE, players.length)} of {players.length}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="px-4 py-2.5 rounded-2xl border border-[#06B6D4]/50 bg-[#080F1E] text-center min-w-[84px]">
            <div className="flex items-center justify-center gap-1 text-[10px] font-mono uppercase text-[#94A3B8]">
              <Clock className="w-3 h-3 text-[#06B6D4]" />
              <span>NEXT BATCH</span>
            </div>
            <div className="font-mono font-black text-2xl text-[#06B6D4]">{batchSecondsLeft}s</div>
          </div>

          {isHost && onSkipReveal && (
            <button
              type="button"
              onClick={onSkipReveal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#1E3258] bg-[#172541] hover:border-[#06B6D4] text-xs font-heading font-bold text-[#F8FAFC] cursor-pointer transition-colors"
            >
              <FastForward className="w-3.5 h-3.5 text-[#06B6D4]" />
              <span>Skip Reveal</span>
            </button>
          )}
        </div>
      </div>

      {/* Batch Timer Bar */}
      <div className="w-full h-1.5 rounded-full bg-[#080F1E] overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#06B6D4] to-[#8B5CF6] transition-all duration-300"
          style={{ width: `${batchProgressPct}%` }}
        />
      </div>

      {/* Staggered Player Batch Grid */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentBatchIndex}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -12 }}
          transition={{ duration: 0.3 }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
        >
          {currentBatch.map((player, idx) => (
            <motion.div
              key={player.id || idx}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.25, delay: prefersReducedMotion ? 0 : idx * 0.05 }}
              className="rounded-2xl border border-[#1E3258] bg-[#0B1220]/90 p-3.5 flex flex-col justify-between gap-3 hover:border-[#06B6D4]/60 transition-colors shadow-md"
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#172541] to-[#080F1E] border border-[#2563EB]/40 flex items-center justify-center font-heading font-black text-sm text-[#06B6D4] overflow-hidden shrink-0">
                  {player.image ? (
                    <img src={player.image} alt={player.name} className="w-full h-full object-cover" />
                  ) : (
                    player.name.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-heading font-bold text-sm text-[#F8FAFC] truncate">
                    {player.name}
                  </div>
                  <div className="text-[11px] text-[#8B5CF6] font-semibold truncate">
                    {player.role || player.category || 'Player'}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#1E3258] flex items-center justify-between text-[11px] font-mono">
                <span className="text-[#94A3B8]">Base</span>
                <span className="text-[#22C55E] font-bold">₹{Number(player.basePrice || 1).toFixed(2)} Cr</span>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
