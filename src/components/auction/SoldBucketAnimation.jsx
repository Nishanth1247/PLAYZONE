import React, { useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { CheckCircle2, XCircle, PackageCheck } from 'lucide-react';

export const SoldBucketAnimation = ({ settlement, onDone }) => {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!settlement) return undefined;
    const t = setTimeout(() => {
      onDone?.();
    }, prefersReducedMotion ? 1100 : 2500);
    return () => clearTimeout(t);
  }, [settlement, onDone, prefersReducedMotion]);

  if (!settlement) return null;

  const isUnsold = settlement.type === 'unsold';
  const teamColor = settlement.teamColor || '#22C55E';

  return (
    <AnimatePresence>
      <motion.div
        key={`${settlement.playerId}_${settlement.settledAt || settlement.type}`}
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.25 }}
        onClick={onDone}
        className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center p-4"
      >
        <div
          className="pointer-events-auto max-w-md w-full rounded-3xl border-2 bg-[#080F1E]/95 backdrop-blur-xl p-6 sm:p-8 text-center space-y-4 shadow-2xl relative overflow-hidden"
          style={{
            borderColor: isUnsold ? '#F59E0B' : teamColor,
            boxShadow: `0 20px 60px -12px ${isUnsold ? 'rgba(245, 158, 11, 0.35)' : `${teamColor}66`}`,
          }}
        >
          {isUnsold ? (
            <>
              <motion.div
                initial={prefersReducedMotion ? false : { scale: 0.6, rotate: -12 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18 }}
              >
                <XCircle className="w-16 h-16 text-[#F59E0B] mx-auto" />
              </motion.div>
              <div className="font-heading font-black text-3xl sm:text-4xl text-[#F59E0B] tracking-wider">
                UNSOLD
              </div>
              <p className="text-sm text-[#94A3B8]">
                <strong className="text-[#F8FAFC]">{settlement.playerName}</strong> received no bids.
              </p>
            </>
          ) : (
            <>
              {/* Falling Player Card -> Team Bucket Impact */}
              <div className="relative h-28 flex flex-col items-center justify-end">
                <motion.div
                  initial={prefersReducedMotion ? false : { y: -64, scale: 1.08, opacity: 0 }}
                  animate={{ y: 4, scale: 0.92, opacity: 1 }}
                  transition={{ duration: 0.55, ease: 'easeIn' }}
                  className="px-4 py-2 rounded-xl border bg-[#111C33] text-xs font-heading font-bold text-[#F8FAFC] shadow-lg z-10"
                  style={{ borderColor: teamColor }}
                >
                  {settlement.playerName}
                </motion.div>

                <motion.div
                  initial={prefersReducedMotion ? false : { scale: 0.85, opacity: 0.6 }}
                  animate={{ scale: [0.95, 1.08, 1], opacity: 1 }}
                  transition={{ delay: 0.45, duration: 0.4 }}
                  className="mt-1 px-6 py-2.5 rounded-b-2xl rounded-t-md border-2 flex items-center gap-2 font-heading font-extrabold text-xs uppercase tracking-wider"
                  style={{
                    backgroundColor: `${teamColor}28`,
                    borderColor: teamColor,
                    color: '#F8FAFC',
                  }}
                >
                  <PackageCheck className="w-4 h-4" style={{ color: teamColor }} />
                  <span>{settlement.teamName} BUCKET</span>
                </motion.div>
              </div>

              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[#22C55E] font-heading font-black text-3xl sm:text-4xl tracking-wider">
                  <CheckCircle2 className="w-7 h-7" />
                  <span>SOLD!</span>
                </div>
                <div className="font-mono font-bold text-xl text-[#06B6D4]">
                  ₹{Number(settlement.price || 0).toFixed(2)} Cr
                </div>
              </div>

              <div
                className="px-3 py-1.5 rounded-full text-[11px] font-mono font-bold uppercase tracking-wider inline-block"
                style={{
                  backgroundColor: `${teamColor}22`,
                  color: '#F8FAFC',
                  border: `1px solid ${teamColor}`,
                }}
              >
                PLAYER ADDED TO {String(settlement.teamName || '').toUpperCase()}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
