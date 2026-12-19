import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuction } from '../../context/AuctionContext';
import { usePartyGame } from '../../context/PartyGameContext';
import { useBattleArena } from '../../context/BattleArenaContext';
import { useTheme } from '../../theme/ThemeProvider';
import { toast } from 'sonner';
import {
  Gavel,
  Gamepad2,
  Swords,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Radio,
  Users,
  Archive,
  Trophy,
  PlusCircle,
  Sparkles,
  ChevronDown,
  BookOpen,
  ArrowLeft,
  Menu,
  X,
} from 'lucide-react';
import { tournamentHubService } from '../../services/tournamentHubService';

export const Navbar = ({ platformMode = 'home', setPlatformMode }) => {
  const {
    activePage,
    setActivePage,
    isMuted,
    setIsMuted,
    auction,
  } = useAuction();

  const {
    partyView,
    selectedGame,
    returnToArenaHome,
  } = usePartyGame();

  const { battleState } = useBattleArena();
  const { theme } = useTheme();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isArenasMenuOpen, setIsArenasMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const arenasMenuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (arenasMenuRef.current && !arenasMenuRef.current.contains(e.target)) {
        setIsArenasMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeTournId = tournamentHubService.getActiveTournamentId();
  const activeTournament = activeTournId ? tournamentHubService.getTournamentById(activeTournId) : null;

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleToggleSound = () => {
    const next = !isMuted;
    setIsMuted(next);
    toast(next ? '🔇 Sound effects muted' : '🔊 Sound effects active', {
      duration: 1800,
    });
  };

  const hasLiveAuction = auction && auction.items && auction.items.length > 0;
  const unsoldItemsCount = auction?.items?.filter((i) => i.status === 'unsold').length || 0;

  const isArenaMode =
    platformMode === 'auction' ||
    platformMode === 'online-auction' ||
    platformMode === 'battle' ||
    platformMode === 'party';

  const handleReturnToHub = () => {
    setPlatformMode('home');
  };

  return (
    <header
      className="sticky top-0 z-40 w-full border-b border-[#1E3258] bg-[#080F1E]/90 backdrop-blur-xl text-[#F8FAFC] transition-colors duration-200"
      style={{ borderColor: theme?.colors?.border || '#1E3258' }}
    >
      <div className="max-w-[1700px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* LEFT: PLAYZONE BRANDING */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setPlatformMode('home')}
            className="flex items-center gap-2.5 text-left group cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shadow-lg shadow-[#2563EB]/25 transition-transform group-hover:scale-105 bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white">
              {platformMode === 'auction' || platformMode === 'online-auction' ? (
                <Gavel className="w-4 h-4" />
              ) : platformMode === 'battle' ? (
                <Swords className="w-4 h-4" />
              ) : platformMode === 'party' ? (
                <Gamepad2 className="w-4 h-4" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
            </div>

            <div className="hidden sm:block">
              <div className="flex items-center">
                <span className="font-heading font-black text-lg tracking-wider leading-none text-[#F8FAFC]">
                  PLAY<span className="text-[#06B6D4]">ZONE</span>
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] ml-1.5 mb-1.5 animate-pulse" />
              </div>
              <span className="text-[9px] font-mono tracking-widest uppercase block text-[#94A3B8]">
                {platformMode === 'auction'
                  ? 'Auction Arena • Local Play'
                  : platformMode === 'online-auction'
                  ? 'Online Auction • Live'
                  : platformMode === 'battle'
                  ? 'Battle Arena'
                  : platformMode === 'party'
                  ? 'Party Arena'
                  : 'Multiplayer Gaming Platform'}
              </span>
            </div>
          </button>

          {activeTournament && (
            <div className="hidden md:flex items-center gap-2 pl-3 border-l border-[#1E3258]">
              <div className="px-2.5 py-1 rounded-lg text-xs font-heading font-semibold flex items-center gap-1.5 border border-[#1E3258] bg-[#111C33] text-[#F8FAFC]">
                <Trophy className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span className="truncate max-w-[150px]">{activeTournament.name}</span>
              </div>

              {isArenaMode && (
                <button
                  type="button"
                  onClick={handleReturnToHub}
                  className="text-[11px] font-heading font-bold px-2 py-1 rounded hover:underline flex items-center gap-1 transition-colors text-[#06B6D4] cursor-pointer"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Home</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* CENTRE: ADAPTIVE NAVIGATION */}
        <div className="hidden lg:flex items-center gap-1">
          {!isArenaMode ? (
            <nav className="flex items-center gap-1.5 font-heading text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPlatformMode('home')}
                className={`px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                  platformMode === 'home'
                    ? 'bg-[#2563EB]/20 text-[#60A5FA] border border-[#2563EB]/50 font-bold shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                }`}
              >
                Home
              </button>

              {/* CREATE ROOM DROPDOWN */}
              <div className="relative" ref={arenasMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsArenasMenuOpen(!isArenasMenuOpen)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                    platformMode === 'create-auction' || platformMode === 'create-battle'
                      ? 'bg-[#2563EB]/20 text-[#60A5FA] border border-[#2563EB]/50 font-bold shadow-sm'
                      : isArenasMenuOpen
                      ? 'bg-[#111C33] text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5 text-[#06B6D4]" />
                  <span>Create Room</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      isArenasMenuOpen ? 'rotate-180 text-[#06B6D4]' : ''
                    }`}
                  />
                </button>

                <AnimatePresence>
                  {isArenasMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute top-full left-0 mt-2 w-72 rounded-2xl shadow-2xl p-2 z-50 border bg-[#111C33] border-[#1E3258]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPlatformMode('create-auction');
                          setIsArenasMenuOpen(false);
                        }}
                        className="w-full text-left p-2.5 rounded-xl flex items-start gap-3 hover:bg-[#172541] transition-all border border-transparent hover:border-[#06B6D4]/50 cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-lg bg-[#2563EB]/20 border border-[#2563EB]/45 text-[#06B6D4] flex items-center justify-center shrink-0">
                          <Gavel className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-heading font-bold text-xs text-[#F8FAFC]">
                            Create Auction Room
                          </div>
                          <p className="text-[11px] leading-tight mt-0.5 text-[#94A3B8]">
                            Live multiplayer bidding with auto-settlement &amp; purses.
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPlatformMode('create-battle');
                          setIsArenasMenuOpen(false);
                        }}
                        className="w-full text-left p-2.5 rounded-xl flex items-start gap-3 hover:bg-[#172541] transition-all mt-1 border border-transparent hover:border-[#8B5CF6]/50 cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-lg bg-[#8B5CF6]/20 border border-[#8B5CF6]/45 text-[#C4B5FD] flex items-center justify-center shrink-0">
                          <Swords className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-heading font-bold text-xs text-[#F8FAFC]">
                            Create Battle Room
                          </div>
                          <p className="text-[11px] leading-tight mt-0.5 text-[#94A3B8]">
                            Round 1 auction + Round 2 tactical draft &amp; battles.
                          </p>
                        </div>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                onClick={() => setPlatformMode('join-room')}
                className={`px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                  platformMode === 'join-room' || platformMode === 'room-lobby'
                    ? 'bg-[#06B6D4]/15 text-[#06B6D4] border border-[#06B6D4]/45 font-bold shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                }`}
              >
                Join Room
              </button>

              <button
                type="button"
                onClick={() => setPlatformMode('dumb-charades')}
                className="px-3.5 py-1.5 rounded-xl transition-all text-[#C4B5FD] hover:text-white hover:bg-[#8B5CF6]/20 cursor-pointer"
              >
                Dumb Charades
              </button>
            </nav>
          ) : platformMode === 'auction' ? (
            /* OFFLINE AUCTION ARENA SUB-NAV */
            <nav className="flex items-center gap-1.5 font-heading text-xs">
              <button
                type="button"
                onClick={() => setActivePage('setup')}
                className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer ${
                  activePage === 'setup'
                    ? 'bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white font-bold shadow-md'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                }`}
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Setup</span>
              </button>

              {hasLiveAuction && (
                <>
                  <button
                    type="button"
                    onClick={() => setActivePage('live')}
                    className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer ${
                      activePage === 'live'
                        ? 'bg-[#22C55E] text-[#080F1E] font-bold shadow-md'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5 animate-pulse" />
                    <span>Live Arena</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePage('teams')}
                    className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer ${
                      activePage === 'teams'
                        ? 'bg-[#2563EB] text-white font-bold shadow-md'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Teams ({auction.teams?.length || 0})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePage('unsold')}
                    className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer ${
                      activePage === 'unsold'
                        ? 'bg-[#F59E0B] text-[#080F1E] font-bold shadow-md'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                    }`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Unsold ({unsoldItemsCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePage('results')}
                    className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer ${
                      activePage === 'results'
                        ? 'bg-[#8B5CF6] text-white font-bold shadow-md'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Podium</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleReturnToHub}
                className="ml-2 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 border border-[#1E3258] text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Exit Arena</span>
              </button>
            </nav>
          ) : platformMode === 'battle' ? (
            /* BATTLE ARENA SUB-NAV */
            <nav className="flex items-center gap-2 font-heading text-xs">
              <div className="px-3 py-1.5 rounded-xl border border-[#1E3258] bg-[#111C33] text-[#F8FAFC] flex items-center gap-2">
                <Swords className="w-3.5 h-3.5 text-[#8B5CF6]" />
                <span>
                  Stage: <strong className="uppercase text-[#06B6D4]">{battleState.phase.replace('_', ' ')}</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={handleReturnToHub}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 border border-[#1E3258] text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Exit Battle</span>
              </button>
            </nav>
          ) : platformMode === 'party' ? (
            /* PARTY ARENA SUB-NAV */
            <nav className="flex items-center gap-1.5 font-heading text-xs">
              <button
                type="button"
                onClick={returnToArenaHome}
                className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer ${
                  partyView === 'arena'
                    ? 'bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] text-white font-bold shadow-md'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33]'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>Party Games</span>
              </button>

              {partyView === 'playing' && (
                <div className="px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-sm bg-[#F59E0B] text-[#080F1E]">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  <span>{selectedGame?.title || 'Live Game'}</span>
                </div>
              )}

              {partyView === 'results' && (
                <div className="px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 bg-[#8B5CF6] text-white">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Results</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleReturnToHub}
                className="ml-2 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 border border-[#1E3258] text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C33] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Exit Party</span>
              </button>
            </nav>
          ) : null}
        </div>

        {/* RIGHT: UTILITIES & ACTIONS */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('bidbattle_open_rules', {
                  detail: { tab: isArenaMode ? platformMode : 'auction' },
                })
              );
            }}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-heading font-semibold transition-all border border-[#1E3258] bg-[#111C33] text-[#F8FAFC] hover:border-[#06B6D4]/60 cursor-pointer"
            title="Official Game Rulebooks"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#06B6D4]" />
            <span>RULES</span>
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            className="p-2 rounded-xl transition-all border border-[#1E3258] bg-[#111C33] hover:border-[#2563EB]/60 cursor-pointer"
            style={{ color: isMuted ? '#64748B' : '#06B6D4' }}
            title={isMuted ? 'Unmute Sound FX' : 'Mute Sound FX'}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl transition-all border border-[#1E3258] bg-[#111C33] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#2563EB]/60 hidden sm:flex cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-2 rounded-xl transition-all border border-[#1E3258] bg-[#111C33] text-[#F8FAFC] lg:hidden cursor-pointer"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* MOBILE EXPANDED MENU */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="lg:hidden border-t px-4 py-3 space-y-2 font-heading text-xs bg-[#080F1E] border-[#1E3258]"
          >
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlatformMode('home');
                  setIsMobileMenuOpen(false);
                }}
                className="p-2.5 rounded-xl font-bold text-left border border-[#1E3258] bg-[#111C33] text-[#F8FAFC] hover:border-[#2563EB]"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlatformMode('join-room');
                  setIsMobileMenuOpen(false);
                }}
                className="p-2.5 rounded-xl font-bold text-left border border-[#1E3258] bg-[#111C33] text-[#06B6D4] hover:border-[#06B6D4]"
              >
                Join Room
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlatformMode('create-auction');
                  setIsMobileMenuOpen(false);
                }}
                className="p-2.5 rounded-xl font-bold text-left border border-[#2563EB]/40 bg-[#111C33] text-[#60A5FA]"
              >
                Create Auction
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlatformMode('create-battle');
                  setIsMobileMenuOpen(false);
                }}
                className="p-2.5 rounded-xl font-bold text-left border border-[#8B5CF6]/40 bg-[#111C33] text-[#C4B5FD]"
              >
                Create Battle
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlatformMode('dumb-charades');
                  setIsMobileMenuOpen(false);
                }}
                className="col-span-2 p-2.5 rounded-xl font-bold text-left border border-[#F59E0B]/40 bg-[#111C33] text-[#F59E0B]"
              >
                Dumb Charades
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
