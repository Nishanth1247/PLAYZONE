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
} from 'lucide-react';
import { useTheme } from '../../theme/ThemeProvider';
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
  const { theme } = useTheme();
  const savedRoomCode = getSavedActiveRoomCode();

  const cards = [
    {
      id: 'create-auction',
      title: 'Create Auction',
      subtitle: 'Host a live franchise auction room',
      description: 'Configure teams, import players (JSON/CSV/TXT), set purses and invite friends via link.',
      icon: Gavel,
      accent: '#C5A46D',
      surfaceBg: '#193B33',
      surfaceBorder: '#35574B',
      cta: 'Create Auction Room',
      onClick: onCreateAuction,
    },
    {
      id: 'create-battle',
      title: 'Create Battle',
      subtitle: 'Auction + Tactical Draft & Matchups',
      description: 'Import fighters, set squad sizes, run Round 1 bidding and Round 2 head-to-head battles.',
      icon: Swords,
      accent: '#6198E8',
      surfaceBg: '#172744',
      surfaceBorder: '#233B5C',
      cta: 'Create Battle Room',
      onClick: onCreateBattle,
    },
    {
      id: 'join-room',
      title: 'Join Room',
      subtitle: 'Enter a room code or invite link',
      description: 'Join your friend’s active lobby from any phone, tablet, or laptop — no account needed.',
      icon: LogIn,
      accent: '#45C4A1',
      surfaceBg: '#1C252D',
      surfaceBorder: '#34414A',
      cta: 'Join with Code',
      onClick: onJoinRoom,
    },
    {
      id: 'dumb-charades',
      title: 'Dumb Charades',
      subtitle: 'Local party acting & guessing',
      description: 'Classic pass-and-play acting game with custom prompts, timers, streaks and early-guess bonus.',
      icon: Theater,
      accent: '#C77B79',
      surfaceBg: '#302438',
      surfaceBorder: '#413148',
      cta: 'Play Dumb Charades',
      onClick: onOpenDumbCharades,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      {/* Hero */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="rounded-3xl border p-6 sm:p-10 relative overflow-hidden"
        style={{
          backgroundColor: theme.colors.bgSecondary,
          borderColor: theme.colors.border,
          backgroundImage: 'radial-gradient(circle at top right, rgba(69, 196, 161, 0.10), transparent 52%)',
        }}
      >
        <div className="max-w-2xl space-y-4">
          <div
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-heading font-bold uppercase tracking-widest"
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              color: theme.colors.accentPrimary,
            }}
          >
            <Wifi className="w-3.5 h-3.5" />
            <span>Room-Based Multiplayer • Zero Sign-Up</span>
          </div>

          <h1
            className="font-heading font-extrabold text-3xl sm:text-5xl tracking-tight leading-tight"
            style={{ color: theme.colors.text }}
          >
            Host a Room. Share the Link.{' '}
            <span style={{ color: theme.colors.accentPrimary }}>Play Together.</span>
          </h1>

          <p className="text-sm sm:text-base leading-relaxed" style={{ color: theme.colors.textSecondary }}>
            Launch a live Auction Arena or Battle Arena room in seconds, invite friends from their own devices,
            or jump straight into local Dumb Charades.
          </p>
        </div>

        {/* Active Room Resume Banner */}
        {savedRoomCode && (
          <div
            className="mt-6 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.accentPrimary,
            }}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'rgba(69, 196, 161, 0.15)', color: theme.colors.accentPrimary }}
              >
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-heading font-bold" style={{ color: theme.colors.text }}>
                  Active Room Session Found:{' '}
                  <span className="font-mono" style={{ color: theme.colors.accentPrimary }}>
                    {savedRoomCode}
                  </span>
                </div>
                <div className="text-[11px]" style={{ color: theme.colors.textSecondary }}>
                  Rejoin your lobby right where you left off.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onResumeRoom(savedRoomCode)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-heading font-bold text-xs uppercase tracking-wider cursor-pointer shrink-0"
              style={{ backgroundColor: theme.colors.accentPrimary, color: '#101418' }}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Resume Room</span>
            </button>
          </div>
        )}
      </motion.section>

      {/* 4 Primary Action Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
        {cards.map((card, index) => {
          const Icon = card.icon;
          return (
            <motion.button
              key={card.id}
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: index * 0.05 }}
              onClick={card.onClick}
              className="group text-left rounded-3xl border p-6 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between gap-5"
              style={{
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              }}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div
                    className="w-12 h-12 rounded-2xl border flex items-center justify-center"
                    style={{
                      backgroundColor: card.surfaceBg,
                      borderColor: card.surfaceBorder,
                      color: card.accent,
                    }}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <span
                    className="text-[11px] font-heading font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border"
                    style={{
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surface,
                      color: card.accent,
                    }}
                  >
                    {card.id === 'dumb-charades' ? 'Local Party' : 'Multiplayer'}
                  </span>
                </div>

                <div>
                  <h2 className="font-heading font-extrabold text-xl" style={{ color: theme.colors.text }}>
                    {card.title}
                  </h2>
                  <div className="text-xs font-semibold mt-0.5" style={{ color: card.accent }}>
                    {card.subtitle}
                  </div>
                  <p className="text-xs sm:text-sm mt-2 leading-relaxed" style={{ color: theme.colors.textSecondary }}>
                    {card.description}
                  </p>
                </div>
              </div>

              <div
                className="inline-flex items-center gap-2 text-xs font-heading font-bold uppercase tracking-wider"
                style={{ color: card.accent }}
              >
                <span>{card.cta}</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </div>
            </motion.button>
          );
        })}
      </section>

      {/* Compact Offline Pass-and-Play Strip */}
      <section
        className="rounded-2xl border px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{
          backgroundColor: theme.colors.bgSecondary,
          borderColor: theme.colors.border,
        }}
      >
        <div className="flex items-center gap-2.5 text-xs" style={{ color: theme.colors.textSecondary }}>
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: theme.colors.accentHighlight }} />
          <span>Playing on a single laptop offline? Launch standalone pass-and-play arenas directly:</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenOfflineAuction}
            className="px-3 py-1.5 rounded-xl border text-xs font-heading font-semibold cursor-pointer"
            style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
          >
            Offline Auction
          </button>
          <button
            type="button"
            onClick={onOpenOfflineBattle}
            className="px-3 py-1.5 rounded-xl border text-xs font-heading font-semibold cursor-pointer"
            style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
          >
            Offline Battle
          </button>
        </div>
      </section>
    </div>
  );
};
