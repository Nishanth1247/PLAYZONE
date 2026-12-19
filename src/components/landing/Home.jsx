import React from 'react';
import { motion } from 'framer-motion';
import {
  Gavel,
  Swords,
  LogIn,
  Theater,
  ArrowRight,
  Users,
  Wifi,
  Sparkles,
  Play,
  Zap,
} from 'lucide-react';
import { getSavedActiveRoomCode } from '../../services/roomService';

export const Home = ({
  onCreateAuction,
  onCreateBattle,
  onJoinRoom,
  onOpenDumbCharades,
  onResumeRoom,
  onOpenOfflineAuction,
  onOpenOfflineBattle,
}) => {
  const savedRoomCode = getSavedActiveRoomCode();

  const cards = [
    {
      id: 'create-auction',
      title: 'Create Auction',
      subtitle: 'Host a live franchise auction room',
      description: 'Configure teams, import players (JSON/CSV/TXT), set purses and invite friends via link.',
      icon: Gavel,
      accent: '#06B6D4',
      gradient: 'from-[#2563EB] to-[#06B6D4]',
      glow: 'hover:border-[#06B6D4]/70 hover:shadow-[0_14px_34px_-10px_rgba(6,182,212,0.35)]',
      iconBg: 'bg-[#2563EB]/20 border-[#2563EB]/45 text-[#06B6D4]',
      badgeText: 'Multiplayer',
      cta: 'Create Auction Room',
      onClick: onCreateAuction,
    },
    {
      id: 'create-battle',
      title: 'Create Battle',
      subtitle: 'Auction + Tactical Draft & Matchups',
      description: 'Import fighters, set squad sizes, run Round 1 bidding and Round 2 head-to-head battles.',
      icon: Swords,
      accent: '#8B5CF6',
      gradient: 'from-[#2563EB] to-[#8B5CF6]',
      glow: 'hover:border-[#8B5CF6]/70 hover:shadow-[0_14px_34px_-10px_rgba(139,92,246,0.35)]',
      iconBg: 'bg-[#8B5CF6]/20 border-[#8B5CF6]/45 text-[#C4B5FD]',
      badgeText: 'Multiplayer',
      cta: 'Create Battle Room',
      onClick: onCreateBattle,
    },
    {
      id: 'join-room',
      title: 'Join Room',
      subtitle: 'Enter a room code or invite link',
      description: 'Join your friend’s active lobby from any phone, tablet, or laptop — no account needed.',
      icon: LogIn,
      accent: '#22C55E',
      gradient: 'from-[#06B6D4] to-[#22C55E]',
      glow: 'hover:border-[#22C55E]/70 hover:shadow-[0_14px_34px_-10px_rgba(34,197,94,0.3)]',
      iconBg: 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]',
      badgeText: 'Instant Join',
      cta: 'Join with Code',
      onClick: onJoinRoom,
    },
    {
      id: 'dumb-charades',
      title: 'Dumb Charades',
      subtitle: 'Local party acting & guessing',
      description: 'Classic pass-and-play acting game with custom prompts, timers, streaks and early-guess bonus.',
      icon: Theater,
      accent: '#F59E0B',
      gradient: 'from-[#8B5CF6] to-[#F59E0B]',
      glow: 'hover:border-[#F59E0B]/70 hover:shadow-[0_14px_34px_-10px_rgba(245,158,11,0.3)]',
      iconBg: 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]',
      badgeText: 'Local Party',
      cta: 'Play Dumb Charades',
      onClick: onOpenDumbCharades,
    },
  ];

  return (
    <div className="relative overflow-hidden">
      {/* Ambient Gaming Glow Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#2563EB]/12 blur-3xl animate-pulse" />
        <div className="absolute top-1/3 -left-24 w-80 h-80 rounded-full bg-[#06B6D4]/10 blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-80 h-80 rounded-full bg-[#8B5CF6]/10 blur-3xl" />
      </div>

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Hero Section */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32 }}
          className="rounded-3xl border border-[#1E3258] bg-gradient-to-br from-[#0B1220] via-[#111C33] to-[#172541] p-6 sm:p-10 relative overflow-hidden shadow-2xl"
        >
          <div className="absolute top-0 right-0 w-72 h-72 bg-gradient-to-bl from-[#2563EB]/20 via-[#06B6D4]/10 to-transparent rounded-bl-full pointer-events-none" />

          <div className="relative max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#06B6D4]/40 bg-[#06B6D4]/10 text-[11px] font-heading font-bold uppercase tracking-widest text-[#06B6D4]">
                <Wifi className="w-3.5 h-3.5" />
                <span>Room-Based Multiplayer • Zero Sign-Up</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 text-[11px] font-heading font-bold uppercase tracking-widest text-[#C4B5FD]">
                <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Real-Time Sync</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-title font-black text-xs sm:text-sm tracking-[0.28em] uppercase text-[#06B6D4]">
                PLAYZONE ARENA PLATFORM
              </div>
              <h1 className="font-heading font-extrabold text-3xl sm:text-5xl lg:text-[54px] tracking-tight leading-[1.08] text-[#F8FAFC]">
                Host a Room. Share the Link.{' '}
                <span className="bg-gradient-to-r from-[#2563EB] via-[#06B6D4] to-[#8B5CF6] bg-clip-text text-transparent">
                  Play Together.
                </span>
              </h1>
            </div>

            <p className="text-sm sm:text-base leading-relaxed text-[#94A3B8] max-w-2xl">
              Launch a live Auction Arena or Battle Arena room in seconds, invite friends from their own devices,
              or jump straight into local pass-and-play Dumb Charades.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onCreateAuction}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-heading font-bold text-xs sm:text-sm uppercase tracking-wider bg-gradient-to-r from-[#2563EB] to-[#06B6D4] hover:from-[#1D4ED8] hover:to-[#0891B2] text-white shadow-lg shadow-[#2563EB]/30 transition-all hover:-translate-y-0.5 cursor-pointer"
              >
                <Gavel className="w-4 h-4" />
                <span>Host Auction</span>
              </button>
              <button
                type="button"
                onClick={onJoinRoom}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-heading font-bold text-xs sm:text-sm uppercase tracking-wider border border-[#1E3258] bg-[#172541] hover:border-[#06B6D4]/60 text-[#F8FAFC] transition-all hover:-translate-y-0.5 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-[#06B6D4]" />
                <span>Join with Code</span>
              </button>
            </div>
          </div>

          {/* Active Room Resume Banner */}
          {savedRoomCode && (
            <div className="relative mt-7 p-4 rounded-2xl border border-[#06B6D4]/50 bg-[#080F1E]/80 backdrop-blur-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[#06B6D4]/15 border border-[#06B6D4]/40 text-[#06B6D4]">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-heading font-bold text-[#F8FAFC]">
                    Active Room Session Found:{' '}
                    <span className="font-mono text-[#06B6D4]">{savedRoomCode}</span>
                  </div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Rejoin your lobby or live auction right where you left off.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onResumeRoom(savedRoomCode)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider cursor-pointer shrink-0 bg-gradient-to-r from-[#22C55E] to-[#06B6D4] text-[#080F1E] shadow-md hover:opacity-95 transition-all"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Resume Room</span>
              </button>
            </div>
          )}
        </motion.section>

        {/* 4 Primary Game Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          {cards.map((card, index) => {
            const Icon = card.icon;
            return (
              <motion.button
                key={card.id}
                type="button"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: index * 0.05 }}
                onClick={card.onClick}
                className={`group text-left rounded-3xl border border-[#1E3258] bg-[#111C33] p-6 transition-all duration-200 hover:-translate-y-1 cursor-pointer flex flex-col justify-between gap-5 shadow-xl ${card.glow}`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center transition-transform group-hover:scale-105 ${card.iconBg}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <span
                      className="text-[11px] font-heading font-bold uppercase tracking-wider px-3 py-1 rounded-full border border-[#1E3258] bg-[#172541]"
                      style={{ color: card.accent }}
                    >
                      {card.badgeText}
                    </span>
                  </div>

                  <div>
                    <h2 className="font-heading font-extrabold text-xl text-[#F8FAFC]">
                      {card.title}
                    </h2>
                    <div className="text-xs font-semibold mt-0.5" style={{ color: card.accent }}>
                      {card.subtitle}
                    </div>
                    <p className="text-xs sm:text-sm mt-2 leading-relaxed text-[#94A3B8]">
                      {card.description}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1E3258]/80 flex items-center justify-between">
                  <span
                    className="inline-flex items-center gap-2 text-xs font-heading font-bold uppercase tracking-wider"
                    style={{ color: card.accent }}
                  >
                    <span>{card.cta}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </span>
                  <span className={`w-8 h-1 rounded-full bg-gradient-to-r ${card.gradient} opacity-75 group-hover:opacity-100 transition-opacity`} />
                </div>
              </motion.button>
            );
          })}
        </section>

        {/* Compact Offline Pass-and-Play Strip */}
        <section className="rounded-2xl border border-[#1E3258] bg-[#0B1220] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2.5 text-xs text-[#94A3B8]">
            <Sparkles className="w-4 h-4 shrink-0 text-[#06B6D4]" />
            <span>Playing on a single laptop offline? Launch standalone pass-and-play arenas directly:</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenOfflineAuction}
              className="px-3.5 py-2 rounded-xl border border-[#1E3258] bg-[#172541] hover:border-[#2563EB] text-xs font-heading font-semibold text-[#F8FAFC] transition-colors cursor-pointer"
            >
              Offline Auction
            </button>
            <button
              type="button"
              onClick={onOpenOfflineBattle}
              className="px-3.5 py-2 rounded-xl border border-[#1E3258] bg-[#172541] hover:border-[#8B5CF6] text-xs font-heading font-semibold text-[#F8FAFC] transition-colors cursor-pointer"
            >
              Offline Battle
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
