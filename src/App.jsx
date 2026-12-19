import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { AuctionProvider, useAuction } from './context/AuctionContext';
import { PartyGameProvider, usePartyGame } from './context/PartyGameContext';
import { BattleArenaProvider, useBattleArena } from './context/BattleArenaContext';
import { ThemeProvider, useTheme } from './theme/ThemeProvider';
import { Navbar } from './components/common/Navbar';
import { Home } from './components/landing/Home';
import { SetupWizard } from './components/setup/SetupWizard';
import { LiveAuction } from './components/auction/LiveAuction';
import { TeamDashboard } from './components/teams/TeamDashboard';
import { UnsoldManager } from './components/unsold/UnsoldManager';
import { ResultsScreen } from './components/results/ResultsScreen';
import { PartyArenaHome } from './components/party/PartyArenaHome';
import { PartyGameLobby } from './components/party/PartyGameLobby';
import { PartyGameRunner } from './components/party/PartyGameRunner';
import { PartyResultsScreen } from './components/party/PartyResultsScreen';
import { BattleArenaManager } from './components/battle/BattleArenaManager';
import { GameRules } from './components/rules/GameRules';
import { FranchiseManager } from './components/franchise/FranchiseManager';
import { TournamentHub } from './components/tournaments/TournamentHub';
import { BroadcastMode } from './components/broadcast/BroadcastMode';
import { StatisticsDashboard } from './components/statistics/StatisticsDashboard';
import { CreateAuctionRoomWizard } from './components/rooms/CreateAuctionRoomWizard';
import { CreateBattleRoomWizard } from './components/rooms/CreateBattleRoomWizard';
import { JoinRoomPage } from './components/rooms/JoinRoomPage';
import { RoomLobby } from './components/rooms/RoomLobby';
import { OnlineAuctionArena } from './components/rooms/OnlineAuctionArena';
import {
  extractRoomCodeFromUrl,
  fetchRoomSnapshot,
  getMemberToken,
  saveActiveRoomCode,
  syncUrlRoomCode,
} from './services/roomService';
import { GAME_REGISTRY } from './services/party/gameRegistry';
import { Toaster } from './components/ui/Toaster';
import { WifiOff, Heart, BookOpen } from 'lucide-react';

const MainContent = ({
  platformMode,
  setPlatformMode,
  rulesTab,
  setRulesTab,
  previousMode,
  activeRoomCode,
  setActiveRoomCode,
  pendingJoinCode,
  setPendingJoinCode,
}) => {
  const { activePage, setActivePage, launchHubTournament, createNewAuction } = useAuction();
  const { launchBattleHubTournament, initializeBattleTournament } = useBattleArena();
  const { partyView, openGameLobby } = usePartyGame();

  const handleOpenDumbCharades = () => {
    setPlatformMode('party');
    const charadesGame = GAME_REGISTRY.find((g) => g.id === 'party_dumb_charades');
    if (charadesGame) openGameLobby(charadesGame);
  };

  const handleLaunchRoomGame = (snapshot) => {
    if (!snapshot?.room) return;
    const { room, teams, config, players } = snapshot;

    const mappedTeams = (teams || []).map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color || '#45C4A1',
      initialPurse: Number(t.starting_purse ?? config?.starting_purse ?? 100),
      purse: Number(t.remaining_purse ?? t.starting_purse ?? config?.starting_purse ?? 100),
      itemsPurchased: [],
    }));

    const mappedItems = (players || []).map((p, idx) => ({
      id: p.external_id || p.id || `p_${idx + 1}`,
      name: p.name,
      role: p.role || 'Player',
      category: p.category || p.role || 'General',
      basePrice: Number(p.base_price ?? 1),
      rating: p.rating ?? null,
      status: p.status || 'pending',
    }));

    if (room.game_type === 'auction') {
      setActiveRoomCode(room.room_code);
      setPlatformMode('online-auction');
    } else if (room.game_type === 'battle') {
      const perTeam = Number(config?.players_per_team) || 3;
      initializeBattleTournament({
        preset: {
          id: `room_${room.room_code}`,
          name: `Battle Room ${room.room_code}`,
          items: mappedItems,
        },
        teamCount: mappedTeams.length,
        selectedTeams: mappedTeams,
        squadSize: perTeam,
        playersPerTeam: perTeam,
        startingPurse: Number(config?.starting_purse) || 100,
        countdownDuration: Number(config?.timer_duration) || 20,
        customTournament: {
          id: room.id,
          name: `Battle Room ${room.room_code}`,
          items: mappedItems,
        },
      });
      setPlatformMode('battle');
    }
  };

  const prefersReducedMotion = useReducedMotion();

  return (
    <main className="flex-1 pb-12">
      <AnimatePresence mode="wait">
        <motion.div
          key={platformMode}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
      {platformMode === 'home' ? (
        <div key="website_home" className="transition-opacity duration-300">
          <Home
            onCreateAuction={() => setPlatformMode('create-auction')}
            onCreateBattle={() => setPlatformMode('create-battle')}
            onJoinRoom={() => {
              setPendingJoinCode('');
              setPlatformMode('join-room');
            }}
            onOpenDumbCharades={handleOpenDumbCharades}
            onResumeRoom={(code) => {
              setActiveRoomCode(code);
              syncUrlRoomCode(code);
              setPlatformMode('room-lobby');
            }}
            onOpenOfflineAuction={() => {
              setActivePage('setup');
              setPlatformMode('auction');
            }}
            onOpenOfflineBattle={() => setPlatformMode('battle')}
          />
        </div>
      ) : platformMode === 'create-auction' ? (
        <div key="create_auction_room" className="transition-opacity duration-300">
          <CreateAuctionRoomWizard
            onRoomCreated={(code) => {
              setActiveRoomCode(code);
              setPlatformMode('room-lobby');
            }}
            onCancel={() => setPlatformMode('home')}
          />
        </div>
      ) : platformMode === 'create-battle' ? (
        <div key="create_battle_room" className="transition-opacity duration-300">
          <CreateBattleRoomWizard
            onRoomCreated={(code) => {
              setActiveRoomCode(code);
              setPlatformMode('room-lobby');
            }}
            onCancel={() => setPlatformMode('home')}
          />
        </div>
      ) : platformMode === 'join-room' ? (
        <div key="join_room" className="transition-opacity duration-300">
          <JoinRoomPage
            initialRoomCode={pendingJoinCode}
            onJoinedRoom={(code) => {
              setActiveRoomCode(code);
              setPendingJoinCode('');
              setPlatformMode('room-lobby');
            }}
            onBackHome={() => setPlatformMode('home')}
          />
        </div>
      ) : platformMode === 'room-lobby' && activeRoomCode ? (
        <div key={`room_lobby_${activeRoomCode}`} className="transition-opacity duration-300">
          <RoomLobby
            roomCode={activeRoomCode}
            onLaunchGame={handleLaunchRoomGame}
            onExitLobby={() => {
              setActiveRoomCode('');
              saveActiveRoomCode(null);
              syncUrlRoomCode(null);
              setPlatformMode('home');
            }}
          />
        </div>
      ) : platformMode === 'online-auction' && activeRoomCode ? (
        <div key={`online_auction_${activeRoomCode}`} className="transition-opacity duration-300">
          <OnlineAuctionArena
            roomCode={activeRoomCode}
            onExitRoom={() => {
              setActiveRoomCode('');
              saveActiveRoomCode(null);
              syncUrlRoomCode(null);
              setPlatformMode('home');
            }}
          />
        </div>
      ) : platformMode === 'statistics' ? (
        <div key="statistics_dashboard" className="transition-opacity duration-300">
          <StatisticsDashboard
            onNavigateToGame={(game) => {
              if (game === 'auction') {
                setPlatformMode('auction');
                setActivePage('setup');
              } else if (game === 'battle') {
                setPlatformMode('battle');
              } else if (game === 'party') {
                setPlatformMode('party');
              } else if (game === 'tournaments') {
                setPlatformMode('tournaments');
              }
            }}
          />
        </div>
      ) : platformMode === 'tournaments' ? (
        <div key="tournament_hub" className="transition-opacity duration-300">
          <TournamentHub
            onNavigateToArena={(arena, tournament) => {
              if (arena === 'auction') {
                if (tournament) {
                  launchHubTournament(tournament);
                } else {
                  setActivePage('setup');
                }
                setPlatformMode('auction');
              } else if (arena === 'battle') {
                if (tournament) {
                  launchBattleHubTournament(tournament);
                }
                setPlatformMode('battle');
              } else if (arena === 'party') {
                setPlatformMode('party');
              }
            }}
          />
        </div>
      ) : platformMode === 'rules' ? (
        <div key={`rules_${rulesTab}`} className="transition-opacity duration-300">
          <GameRules
            initialTab={rulesTab}
            onClose={() => setPlatformMode(previousMode || 'home')}
            onNavigateToGame={(game) => {
              if (game === 'auction') {
                setPlatformMode('auction');
                setActivePage('setup');
              } else if (game === 'battle') {
                setPlatformMode('battle');
              } else if (game === 'charades') {
                setPlatformMode('party');
                const charadesGame = GAME_REGISTRY.find(g => g.id === 'party_dumb_charades');
                if (charadesGame) openGameLobby(charadesGame);
              } else if (game === 'whoami') {
                setPlatformMode('party');
                const whoAmIGame = GAME_REGISTRY.find(g => g.id === 'party_who_am_i');
                if (whoAmIGame) openGameLobby(whoAmIGame);
              }
            }}
          />
        </div>
      ) : platformMode === 'franchises' ? (
        <div key="franchise_manager" className="transition-opacity duration-300">
          <FranchiseManager onNavigateToArena={(arena) => setPlatformMode(arena || 'auction')} />
        </div>
      ) : platformMode === 'party' ? (
        <div key={`party_${partyView}`} className="transition-opacity duration-300">
          {partyView === 'arena' && (
            <PartyArenaHome onSwitchToAuction={() => setPlatformMode('auction')} />
          )}
          {partyView === 'lobby' && <PartyGameLobby />}
          {partyView === 'playing' && <PartyGameRunner />}
          {partyView === 'results' && <PartyResultsScreen />}
        </div>
      ) : platformMode === 'battle' ? (
        <div key="battle_arena" className="transition-opacity duration-300">
          <BattleArenaManager
            onSwitchToAuction={() => setPlatformMode('auction')}
            onSwitchToParty={() => setPlatformMode('party')}
          />
        </div>
      ) : (
        <div key={`auction_${activePage}`} className="transition-opacity duration-300">
          {activePage === 'home' && (
            <Home onSwitchToParty={() => setPlatformMode('party')} />
          )}
          {activePage === 'setup' && <SetupWizard />}
          {activePage === 'live' && <LiveAuction />}
          {activePage === 'teams' && <TeamDashboard />}
          {activePage === 'unsold' && <UnsoldManager />}
          {activePage === 'results' && <ResultsScreen />}
        </div>
      )}
        </motion.div>
      </AnimatePresence>
    </main>
  );
};

export function AppContent() {
  const [platformMode, setPlatformMode] = useState('home'); // Start at Home (Midnight Obsidian)
  const [previousMode, setPreviousMode] = useState('home');
  const [rulesTab, setRulesTab] = useState('auction');
  const [activeRoomCode, setActiveRoomCode] = useState('');
  const [pendingJoinCode, setPendingJoinCode] = useState('');
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);
  const [broadcastConfig, setBroadcastConfig] = useState({
    tournamentId: null,
    mode: 'live',
    arena: null,
  });

  const { activePage } = useAuction();
  const { openGameLobby } = usePartyGame();

  // Deep-link & browser refresh recovery for ?room=CODE
  React.useEffect(() => {
    const urlCode = extractRoomCodeFromUrl();
    if (!urlCode) return;

    const existingToken = getMemberToken(urlCode);
    if (!existingToken) {
      setPendingJoinCode(urlCode);
      setPlatformMode('join-room');
      return;
    }

    fetchRoomSnapshot(urlCode)
      .then((snapshot) => {
        if (snapshot && snapshot.room?.status !== 'closed') {
          setActiveRoomCode(urlCode);
          if (
            snapshot.room?.game_type === 'auction' &&
            (snapshot.room?.status === 'in_progress' || snapshot.room?.status === 'completed') &&
            (snapshot.admissionStatus === 'approved' ||
              snapshot.members?.find((m) => m.is_self)?.admission_status === 'approved')
          ) {
            setPlatformMode('online-auction');
          } else {
            setPlatformMode('room-lobby');
          }
        } else {
          setPendingJoinCode(urlCode);
          setPlatformMode('join-room');
        }
      })
      .catch(() => {
        setPendingJoinCode(urlCode);
        setPlatformMode('join-room');
      });
  }, []);

  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [platformMode]);

  React.useEffect(() => {
    const handleOpenRules = (e) => {
      if (platformMode !== 'rules' && platformMode !== 'franchises') {
        setPreviousMode(platformMode);
      }
      setRulesTab(e.detail?.tab || 'auction');
      setPlatformMode('rules');
    };

    const handleOpenFranchises = () => {
      if (platformMode !== 'rules' && platformMode !== 'franchises') {
        setPreviousMode(platformMode);
      }
      setPlatformMode('franchises');
    };

    const handleOpenTournaments = () => {
      if (platformMode !== 'rules' && platformMode !== 'tournaments') {
        setPreviousMode(platformMode);
      }
      setPlatformMode('tournaments');
    };

    const handleOpenStatistics = () => {
      if (platformMode !== 'rules' && platformMode !== 'statistics') {
        setPreviousMode(platformMode);
      }
      setPlatformMode('statistics');
    };

    const handleOpenBroadcast = (e) => {
      const detail = e.detail || {};
      setBroadcastConfig({
        tournamentId: detail.tournamentId || null,
        mode: detail.mode || 'live',
        arena: detail.arena || (platformMode === 'auction' || platformMode === 'battle' || platformMode === 'party' ? platformMode : null),
      });
      setIsBroadcastOpen(true);
    };

    window.addEventListener('bidbattle_open_rules', handleOpenRules);
    window.addEventListener('bidbattle_open_franchises', handleOpenFranchises);
    window.addEventListener('bidbattle_open_tournaments', handleOpenTournaments);
    window.addEventListener('bidbattle_open_statistics', handleOpenStatistics);
    window.addEventListener('bidbattle_open_broadcast', handleOpenBroadcast);
    return () => {
      window.removeEventListener('bidbattle_open_rules', handleOpenRules);
      window.removeEventListener('bidbattle_open_franchises', handleOpenFranchises);
      window.removeEventListener('bidbattle_open_tournaments', handleOpenTournaments);
      window.removeEventListener('bidbattle_open_statistics', handleOpenStatistics);
      window.removeEventListener('bidbattle_open_broadcast', handleOpenBroadcast);
    };
  }, [platformMode]);

  const handleModeChange = (mode) => {
    if (mode === 'dumb-charades') {
      setPlatformMode('party');
      const charadesGame = GAME_REGISTRY.find((g) => g.id === 'party_dumb_charades');
      if (charadesGame) openGameLobby(charadesGame);
      return;
    }
    if (mode === 'rules') {
      if (platformMode !== 'rules') {
        setPreviousMode(platformMode);
      }
      setPlatformMode('rules');
    } else {
      setPlatformMode(mode);
    }
  };

  return (
    <ThemeProvider 
      platformMode={platformMode} 
      activePage={activePage} 
      broadcastArena={isBroadcastOpen ? broadcastConfig.arena : null}
    >
      <div className="min-h-screen flex flex-col font-sans relative selection:bg-[#45C4A1] selection:text-[#101418]">
        <Navbar 
          platformMode={platformMode} 
          setPlatformMode={handleModeChange} 
        />
        <MainContent 
          platformMode={platformMode} 
          setPlatformMode={handleModeChange}
          rulesTab={rulesTab}
          setRulesTab={setRulesTab}
          previousMode={previousMode}
          activeRoomCode={activeRoomCode}
          setActiveRoomCode={setActiveRoomCode}
          pendingJoinCode={pendingJoinCode}
          setPendingJoinCode={setPendingJoinCode}
        />
        <BroadcastMode
          isOpen={isBroadcastOpen}
          onClose={() => setIsBroadcastOpen(false)}
          initialTournamentId={broadcastConfig.tournamentId}
          initialMode={broadcastConfig.mode}
          initialArena={broadcastConfig.arena}
        />
        <Toaster />

        {/* Adaptive Global Footer */}
        <AdaptiveFooter onOpenRules={() => handleModeChange('rules')} />
      </div>
    </ThemeProvider>
  );
}

const AdaptiveFooter = ({ onOpenRules }) => {
  const { theme, isDark } = useTheme();

  return (
    <footer 
      className="border-t py-4 px-6 text-center text-xs print:hidden transition-colors duration-200"
      style={{
        backgroundColor: theme.colors.card,
        borderColor: theme.colors.border,
        color: theme.colors.textSecondary,
      }}
    >
      <div className="max-w-[1700px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-heading tracking-wide">
          <span className="font-bold" style={{ color: theme.colors.text }}>PLAYZONE</span>
          <span>•</span>
          <span>Auction, Battle & Party Tournament Hub</span>
          <span>•</span>
          <span className="font-mono text-[11px] opacity-75">{theme.name}</span>
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={onOpenRules}
            className="flex items-center gap-1.5 text-[11px] font-semibold font-heading tracking-wider transition-colors hover:underline"
            style={{ color: theme.colors.accentPrimary }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            OFFICIAL RULEBOOKS
          </button>
          <span>•</span>
          <span className="flex items-center gap-1.5 text-[11px] font-semibold font-heading tracking-wider">
            <WifiOff className="w-3.5 h-3.5" />
            100% PASS-AND-PLAY OFFLINE
          </span>
          <span>•</span>
          <span>1 Laptop • 2–10+ Franchises • Zero Login</span>
        </div>
      </div>
    </footer>
  );
};

export function App() {
  return (
    <AuctionProvider>
      <PartyGameProvider>
        <BattleArenaProvider>
          <AppContent />
        </BattleArenaProvider>
      </PartyGameProvider>
    </AuctionProvider>
  );
}

export default App;
