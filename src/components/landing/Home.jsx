import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Gavel,
  Swords,
  LogIn,
  Theater,
  Gamepad2,
  ArrowRight,
  ChevronDown,
  Users,
  Wifi,
  Sparkles,
  Play,
  Zap,
  Trophy,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { getSavedActiveRoomCode } from '../../services/roomService';

const SECTION_IDS = [
  { id: 'hero-section', label: 'Hero' },
  { id: 'game-auction', label: 'Auction Arena' },
  { id: 'game-battle', label: 'Battle Arena' },
  { id: 'game-party', label: 'Party Arena' },
  { id: 'game-charades', label: 'Dumb Charades' },
  { id: 'final-cta', label: 'Get Started' },
];

export const Home = ({
  onCreateAuction,
  onCreateBattle,
  onJoinRoom,
  onOpenDumbCharades,
  onResumeRoom,
  onOpenOfflineAuction,
  onOpenOfflineBattle,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const savedRoomCode = getSavedActiveRoomCode();
  const [activeSection, setActiveSection] = useState('hero-section');

  useEffect(() => {
    const observers = [];
    SECTION_IDS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              setActiveSection(id);
            }
          });
        },
        { threshold: 0.35 }
      );
      obs.observe(el);
      observers.push(obs);
    });
    return () => observers.forEach((o) => o.disconnect());
  }, []);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const showcaseGames = [
    {
      id: 'game-auction',
      index: '01',
      title: 'Auction Arena',
      tagline: 'High-Stakes Real-Time Franchise Bidding',
      description:
        'Host a synchronized multiplayer auction room with custom team budgets, progressive bid increments, server-authoritative countdown auto-settlement, and live squad scoreboards.',
      features: [
        'Host-approved room admission & instant Realtime sync',
        'Server-verified BID, WITHDRAW & NOT INTERESTED actions',
        'Automatic SOLD / UNSOLD settlement when timer expires',
      ],
      icon: Gavel,
      accent: '#06B6D4',
      gradient: 'from-[#2563EB] to-[#06B6D4]',
      borderGlow: 'border-[#06B6D4]/40',
      badge: 'Online + Offline',
      ctaLabel: 'Play Auction Arena',
      onPrimary: onCreateAuction,
      secondaryLabel: 'Offline Pass-and-Play',
      onSecondary: onOpenOfflineAuction,
      visualStats: [
        { label: 'Bidding Mode', value: 'Real-Time' },
        { label: 'Settlement', value: 'Auto Timer' },
        { label: 'Imports', value: 'JSON / CSV / TXT' },
      ],
      align: 'left',
    },
    {
      id: 'game-battle',
      index: '02',
      title: 'Battle Arena',
      tagline: 'Round 1 Auction + Round 2 Tactical Draft',
      description:
        'Draft your dream roster in Round 1, secretly set your match lineup in Round 2, and clash head-to-head across round-robin or knockout brackets with full championship analytics.',
      features: [
        'Configurable teams, squad sizes & starting purses',
        'Private tactical draft with strict rating reveal rules',
        'Full tournament leaderboard, MVP & match history',
      ],
      icon: Swords,
      accent: '#8B5CF6',
      gradient: 'from-[#2563EB] to-[#8B5CF6]',
      borderGlow: 'border-[#8B5CF6]/40',
      badge: 'Online + Offline',
      ctaLabel: 'Play Battle Arena',
      onPrimary: onCreateBattle,
      secondaryLabel: 'Offline Battle Mode',
      onSecondary: onOpenOfflineBattle,
      visualStats: [
        { label: 'Stages', value: '2-Round Clash' },
        { label: 'Formats', value: 'League / Bracket' },
        { label: 'Rankings', value: 'Live MVP' },
      ],
      align: 'right',
    },
    {
      id: 'game-party',
      index: '03',
      title: 'Party Arena',
      tagline: 'Pass-the-Laptop Social Showdowns',
      description:
        'Built for living rooms, hostels, and watch parties. Rotate teams on a single device with privacy-shielded prompt reveals, live streak multipliers, and instant scoreboards.',
      features: [
        'Zero setup friction — play offline in seconds',
        'Pass-the-laptop privacy screen protects secret prompts',
        'Custom prompt collections & downloadable templates',
      ],
      icon: Gamepad2,
      accent: '#22C55E',
      gradient: 'from-[#06B6D4] to-[#22C55E]',
      borderGlow: 'border-[#22C55E]/40',
      badge: 'Local Multiplayer',
      ctaLabel: 'Open Party Arena',
      onPrimary: onOpenDumbCharades,
      secondaryLabel: 'Join Online Room',
      onSecondary: onJoinRoom,
      visualStats: [
        { label: 'Teams', value: '2–4 Franchises' },
        { label: 'Privacy', value: 'Shielded Turns' },
        { label: 'Prompts', value: '100% Unique' },
      ],
      align: 'left',
    },
    {
      id: 'game-charades',
      index: '04',
      title: 'Dumb Charades',
      tagline: 'Act Fast. Beat the 50% Early-Guess Bonus.',
      description:
        'Classic acting & guessing upgraded with custom movie/pop-culture packs, configurable timers, streak bonuses, and an automatic +1 Early Guess Bonus for lightning-fast teams.',
      features: [
        'Early Guess Bonus (+1 Pt within first 50% of timer)',
        'Streak bonuses (+2 at 3x, +5 at 5x) & custom penalties',
        'Supports JSON, CSV, and TXT prompt packs',
      ],
      icon: Theater,
      accent: '#F59E0B',
      gradient: 'from-[#8B5CF6] to-[#F59E0B]',
      borderGlow: 'border-[#F59E0B]/40',
      badge: 'Party Favorite',
      ctaLabel: 'Play Dumb Charades',
      onPrimary: onOpenDumbCharades,
      secondaryLabel: null,
      onSecondary: null,
      visualStats: [
        { label: 'Early Bonus', value: '+1 Pt (<50%)' },
        { label: 'Streaks', value: 'Up to +5 Pts' },
        { label: 'Templates', value: 'JSON / CSV / TXT' },
      ],
      align: 'right',
    },
  ];

  const motionReveal = (delay = 0) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 28, scale: 0.98 },
          whileInView: { opacity: 1, y: 0, scale: 1 },
          viewport: { once: true, amount: 0.22 },
          transition: { duration: 0.45, delay, ease: 'easeOut' },
        };

  return (
    <div className="relative overflow-hidden">
      {/* Floating Section Progress Indicator */}
      <nav
        aria-label="Homepage sections"
        className="hidden xl:flex fixed right-5 top-1/2 -translate-y-1/2 z-30 flex-col gap-2.5 p-2 rounded-2xl border border-[#1E3258] bg-[#0B1220]/85 backdrop-blur-md shadow-xl"
      >
        {SECTION_IDS.map((sec) => {
          const isActive = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              title={sec.label}
              className="group flex items-center gap-2 cursor-pointer"
            >
              <span
                className={`w-2.5 h-2.5 rounded-full transition-all ${
                  isActive
                    ? 'bg-[#06B6D4] scale-125 shadow-[0_0_10px_#06B6D4]'
                    : 'bg-[#1E3258] group-hover:bg-[#2563EB]'
                }`}
              />
            </button>
          );
        })}
      </nav>

      {/* Ambient Animated Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <motion.div
          animate={prefersReducedMotion ? undefined : { y: [0, -18, 0], x: [0, 12, 0] }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-24 -right-24 w-[28rem] h-[28rem] rounded-full bg-[#2563EB]/12 blur-3xl"
        />
        <motion.div
          animate={prefersReducedMotion ? undefined : { y: [0, 22, 0], x: [0, -14, 0] }}
          transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute top-1/3 -left-24 w-[24rem] h-[24rem] rounded-full bg-[#06B6D4]/10 blur-3xl"
        />
        <motion.div
          animate={prefersReducedMotion ? undefined : { y: [0, -15, 0] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute bottom-0 right-1/4 w-[24rem] h-[24rem] rounded-full bg-[#8B5CF6]/10 blur-3xl"
        />
      </div>

      {/* ========================================================= */}
      {/* 1. FULL-SCREEN HERO SECTION                               */}
      {/* ========================================================= */}
      <section
        id="hero-section"
        className="relative z-10 min-h-[calc(100vh-4.25rem)] flex flex-col justify-between max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12"
      >
        <div className="my-auto space-y-8">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="rounded-3xl border border-[#1E3258] bg-gradient-to-br from-[#0B1220] via-[#111C33] to-[#172541] p-6 sm:p-10 lg:p-12 relative overflow-hidden shadow-2xl"
          >
            <div className="absolute top-0 right-0 w-80 h-80 bg-gradient-to-bl from-[#2563EB]/25 via-[#06B6D4]/10 to-transparent rounded-bl-full pointer-events-none" />

            <div className="relative max-w-3xl space-y-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#06B6D4]/45 bg-[#06B6D4]/10 text-[11px] font-heading font-bold uppercase tracking-widest text-[#06B6D4]">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Room-Based Multiplayer • Zero Sign-Up</span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#8B5CF6]/45 bg-[#8B5CF6]/10 text-[11px] font-heading font-bold uppercase tracking-widest text-[#C4B5FD]">
                  <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Real-Time Sync</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 font-title font-black text-sm sm:text-base tracking-[0.3em] uppercase text-[#06B6D4]">
                  <Sparkles className="w-4 h-4 text-[#2563EB]" />
                  <span>PLAYZONE</span>
                </div>
                <h1 className="font-heading font-extrabold text-4xl sm:text-5xl lg:text-6xl tracking-tight leading-[1.06] text-[#F8FAFC]">
                  Host a Room. Share the Link.{' '}
                  <span className="bg-gradient-to-r from-[#2563EB] via-[#06B6D4] to-[#8B5CF6] bg-clip-text text-transparent">
                    Play Together.
                  </span>
                </h1>
              </div>

              <p className="text-sm sm:text-base lg:text-lg leading-relaxed text-[#94A3B8] max-w-2xl">
                Launch live Auction Arena &amp; Battle Arena rooms across devices with server-authoritative timers,
                or jump into pass-and-play Party Arena &amp; Dumb Charades.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('game-auction')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl font-heading font-bold text-xs sm:text-sm uppercase tracking-wider bg-gradient-to-r from-[#2563EB] to-[#06B6D4] hover:from-[#1D4ED8] hover:to-[#0891B2] text-white shadow-lg shadow-[#2563EB]/30 transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <span>Explore Games</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onCreateAuction}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl font-heading font-bold text-xs sm:text-sm uppercase tracking-wider border border-[#2563EB]/50 bg-[#172541] hover:border-[#06B6D4] text-[#F8FAFC] transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <Gavel className="w-4 h-4 text-[#06B6D4]" />
                  <span>Host Auction</span>
                </button>
                <button
                  type="button"
                  onClick={onJoinRoom}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl font-heading font-bold text-xs sm:text-sm uppercase tracking-wider border border-[#1E3258] bg-[#0B1220] hover:border-[#8B5CF6] text-[#F8FAFC] transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-[#8B5CF6]" />
                  <span>Join with Code</span>
                </button>
              </div>
            </div>

            {savedRoomCode && (
              <div className="relative mt-8 p-4 rounded-2xl border border-[#06B6D4]/50 bg-[#080F1E]/85 backdrop-blur-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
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
          </motion.div>
        </div>

        {/* Bottom Scroll Indicator */}
        <div className="pt-6 flex justify-center">
          <button
            type="button"
            onClick={() => scrollToSection('game-auction')}
            className="inline-flex flex-col items-center gap-1 text-[11px] font-mono uppercase tracking-widest text-[#94A3B8] hover:text-[#06B6D4] transition-colors cursor-pointer"
          >
            <span>Scroll to Explore Arenas</span>
            <ChevronDown className={`w-5 h-5 ${prefersReducedMotion ? '' : 'animate-bounce'}`} />
          </button>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 2. GAMES SHOWCASE — ONE BY ONE ON SCROLL                  */}
      {/* ========================================================= */}
      <div id="games-showcase" className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-16 sm:space-y-24">
        {showcaseGames.map((game) => {
          const Icon = game.icon;
          const isVisualRight = game.align === 'right';
          return (
            <motion.section
              key={game.id}
              id={game.id}
              {...motionReveal(0.05)}
              className={`rounded-3xl border ${game.borderGlow} bg-[#111C33]/95 p-6 sm:p-10 shadow-2xl relative overflow-hidden`}
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                {/* Visual Composition Card */}
                <div className={`lg:col-span-5 ${isVisualRight ? 'lg:order-2' : 'lg:order-1'}`}>
                  <div className="rounded-2xl border border-[#1E3258] bg-gradient-to-br from-[#080F1E] via-[#0B1220] to-[#172541] p-6 space-y-5 relative overflow-hidden">
                    <div
                      className="absolute -top-16 -right-16 w-48 h-48 rounded-full blur-3xl opacity-25 pointer-events-none"
                      style={{ backgroundColor: game.accent }}
                    />
                    <div className="flex items-center justify-between">
                      <div
                        className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${game.gradient} flex items-center justify-center text-white shadow-lg`}
                      >
                        <Icon className="w-7 h-7" />
                      </div>
                      <span className="font-mono font-black text-3xl text-[#1E3258]">
                        {game.index}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 pt-2">
                      {game.visualStats.map((stat) => (
                        <div
                          key={stat.label}
                          className="rounded-xl border border-[#1E3258] bg-[#111C33]/90 p-3 text-center"
                        >
                          <div className="text-[10px] font-mono uppercase text-[#94A3B8] truncate">
                            {stat.label}
                          </div>
                          <div className="text-xs font-heading font-bold text-[#F8FAFC] mt-1 truncate">
                            {stat.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Content Column */}
                <div className={`lg:col-span-7 space-y-4 ${isVisualRight ? 'lg:order-1' : 'lg:order-2'}`}>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="px-3 py-1 rounded-full text-[11px] font-heading font-bold uppercase tracking-wider border border-[#1E3258] bg-[#172541]"
                      style={{ color: game.accent }}
                    >
                      {game.badge}
                    </span>
                    <span className="text-xs font-mono text-[#94A3B8]">ARENA {game.index}</span>
                  </div>

                  <div>
                    <h2 className="font-heading font-extrabold text-2xl sm:text-4xl text-[#F8FAFC]">
                      {game.title}
                    </h2>
                    <p className="text-sm font-semibold mt-1" style={{ color: game.accent }}>
                      {game.tagline}
                    </p>
                  </div>

                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    {game.description}
                  </p>

                  <ul className="space-y-2 pt-1">
                    {game.features.map((feat) => (
                      <li key={feat} className="flex items-center gap-2.5 text-xs sm:text-sm text-[#F8FAFC]">
                        <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: game.accent }} />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center gap-3 pt-3">
                    <button
                      type="button"
                      onClick={game.onPrimary}
                      className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider bg-gradient-to-r ${game.gradient} text-white shadow-lg transition-all hover:-translate-y-0.5 cursor-pointer`}
                    >
                      <span>{game.ctaLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    {game.secondaryLabel && game.onSecondary && (
                      <button
                        type="button"
                        onClick={game.onSecondary}
                        className="inline-flex items-center gap-2 px-4 py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider border border-[#1E3258] bg-[#172541] hover:border-[#06B6D4] text-[#F8FAFC] transition-all cursor-pointer"
                      >
                        <span>{game.secondaryLabel}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.section>
          );
        })}

        {/* ========================================================= */}
        {/* 3. FINAL CTA SECTION                                      */}
        {/* ========================================================= */}
        <motion.section
          id="final-cta"
          {...motionReveal(0.05)}
          className="rounded-3xl border border-[#2563EB]/50 bg-gradient-to-r from-[#111C33] via-[#172541] to-[#111C33] p-8 sm:p-12 text-center space-y-5 shadow-2xl mb-12"
        >
          <Trophy className="w-10 h-10 text-[#F59E0B] mx-auto" />
          <h2 className="font-heading font-extrabold text-2xl sm:text-4xl text-[#F8FAFC]">
            Ready to Launch Your Next Tournament?
          </h2>
          <p className="text-sm text-[#94A3B8] max-w-xl mx-auto">
            Create a room in seconds and share the invite link, or enter a friend&apos;s room code to jump straight into live bidding.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onCreateAuction}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white shadow-lg cursor-pointer"
            >
              <Gavel className="w-4 h-4" />
              <span>Create Auction Room</span>
            </button>
            <button
              type="button"
              onClick={onCreateBattle}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider bg-gradient-to-r from-[#2563EB] to-[#8B5CF6] text-white shadow-lg cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              <span>Create Battle Room</span>
            </button>
            <button
              type="button"
              onClick={onJoinRoom}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider border border-[#1E3258] bg-[#0B1220] hover:border-[#06B6D4] text-[#F8FAFC] cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-[#06B6D4]" />
              <span>Join Room</span>
            </button>
          </div>
        </motion.section>
      </div>
    </div>
  );
};
