import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Gavel,
  Users,
  Upload,
  Sliders,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Lock,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { useTheme } from '../../theme/ThemeProvider';
import { RoomPlayerImporter } from './RoomPlayerImporter';
import { createRoom } from '../../services/roomService';
import {
  AUCTION_FORMAT_PRESETS,
  IPL_FULL_SETS,
  IPL_QUICK_SETS,
  CINEMA_DEFAULT_CATEGORIES,
  isIplFormat,
  classifyIplPlayer,
  orderPlayersByAuctionSets,
  buildQuickAuctionSmartPool,
} from '../../services/auctionFormatService';

const DEFAULT_TEAM_COLORS = [
  '#45C4A1',
  '#6198E8',
  '#D97858',
  '#D6A568',
  '#A18BC2',
  '#58B68C',
  '#E2AE61',
  '#D87878',
  '#38BDF8',
  '#F472B6',
  '#34D399',
  '#FBBF24',
];

const STEPS = [
  { id: 1, title: 'Host Info', icon: Users },
  { id: 2, title: 'Franchises', icon: Sparkles },
  { id: 3, title: 'Player Import', icon: Upload },
  { id: 4, title: 'Auction Rules', icon: Sliders },
  { id: 5, title: 'Review & Create', icon: CheckCircle2 },
];

export const CreateAuctionRoomWizard = ({ onRoomCreated, onCancel }) => {
  const { theme } = useTheme();
  const [step, setStep] = useState(1);
  const [isCreating, setIsCreating] = useState(false);

  // Step A: Format & Host info
  const [auctionFormat, setAuctionFormat] = useState('ipl_full');
  const [hostDisplayName, setHostDisplayName] = useState('');
  const [hostTeamName, setHostTeamName] = useState('');

  // Step B: Franchise config
  const [teamCount, setTeamCount] = useState(4);
  const [teams, setTeams] = useState([
    { name: 'Team 1', color: DEFAULT_TEAM_COLORS[0] },
    { name: 'Team 2', color: DEFAULT_TEAM_COLORS[1] },
    { name: 'Team 3', color: DEFAULT_TEAM_COLORS[2] },
    { name: 'Team 4', color: DEFAULT_TEAM_COLORS[3] },
  ]);
  const [startingPurse, setStartingPurse] = useState(100);
  const [allowCustomTeams, setAllowCustomTeams] = useState(false);
  const [joinPin, setJoinPin] = useState('');

  // Step C: Players
  const [importResult, setImportResult] = useState(null);
  const [enabledSets, setEnabledSets] = useState([...IPL_FULL_SETS]);
  const [useQuickSmartPool, setUseQuickSmartPool] = useState(true);
  const [cinemaCategories, setCinemaCategories] = useState([...CINEMA_DEFAULT_CATEGORIES]);
  const [newCinemaCat, setNewCinemaCat] = useState('');

  // Step D: Auction rules
  const [minSquadSize, setMinSquadSize] = useState(18);
  const [maxSquadSize, setMaxSquadSize] = useState(25);
  const [maxOverseas, setMaxOverseas] = useState(8);
  const [timerDuration, setTimerDuration] = useState(20);
  const [revealDuration, setRevealDuration] = useState(30);
  const [shufflePlayers, setShufflePlayers] = useState(false);
  const [antiSelfBidding, setAntiSelfBidding] = useState(true);
  const [unsoldRoundEnabled, setUnsoldRoundEnabled] = useState(true);
  const [allowPauseRequests, setAllowPauseRequests] = useState(true);
  const [winnerMethod, setWinnerMethod] = useState('total_points');
  const [minRatedPlayers, setMinRatedPlayers] = useState(0);

  const handleSelectFormat = (fmtId) => {
    const preset = AUCTION_FORMAT_PRESETS[fmtId] || AUCTION_FORMAT_PRESETS.ipl_full;
    setAuctionFormat(fmtId);
    setStartingPurse(preset.defaultPurse);
    setMinSquadSize(preset.minSquadSize);
    setMaxSquadSize(preset.maxSquadSize);
    setMaxOverseas(preset.maxOverseas ?? 0);
    setTimerDuration(preset.timerDuration);
    setRevealDuration(preset.revealDuration);
    if (fmtId === 'ipl_full') setEnabledSets([...IPL_FULL_SETS]);
    else if (fmtId === 'ipl_quick') setEnabledSets([...IPL_QUICK_SETS]);
  };

  const handleTeamCountChange = (count) => {
    const clamped = Math.max(2, Math.min(12, Number(count) || 2));
    setTeamCount(clamped);
    setTeams((prev) => {
      const next = [];
      for (let idx = 0; idx < clamped; idx++) {
        next.push({
          name: `Team ${idx + 1}`,
          color: prev[idx]?.color || DEFAULT_TEAM_COLORS[idx % DEFAULT_TEAM_COLORS.length],
        });
      }
      return next;
    });
  };

  const goToStep = (targetStep) => {
    if (step === 1 && targetStep > 1) {
      if (!hostDisplayName.trim()) {
        toast.error('Please enter your host display name.');
        return;
      }
    }

    if (step === 2 && targetStep > 2) {
      if (Number(startingPurse) <= 0) {
        toast.error('Starting purse must be greater than 0.');
        return;
      }
    }

    if (step === 3 && targetStep > 3) {
      const count = importResult?.items?.length || 0;
      if (count < teamCount) {
        toast.error(`Import at least ${teamCount} valid players to continue.`);
        return;
      }
    }

    if (step === 4 && targetStep > 4) {
      if (Number(maxSquadSize) < Number(minSquadSize)) {
        toast.error('Maximum squad size cannot be smaller than minimum squad size.');
        return;
      }
      if (Number(minRatedPlayers) > Number(maxSquadSize)) {
        toast.error('Minimum players with recorded points cannot exceed maximum squad size.');
        return;
      }
    }

    setStep(targetStep);
  };

  const handleCreateRoom = async () => {
    setIsCreating(true);
    try {
      let rawItems = (importResult?.items || []).map((p) => (isIplFormat(auctionFormat) ? classifyIplPlayer(p) : p));

      if (auctionFormat === 'ipl_quick' && useQuickSmartPool && rawItems.length > Math.max(teamCount * maxSquadSize, 12)) {
        rawItems = buildQuickAuctionSmartPool(rawItems, {
          targetCount: Math.max(teamCount * maxSquadSize + 4, 16),
          enabledSets,
        });
      } else if (isIplFormat(auctionFormat)) {
        rawItems = orderPlayersByAuctionSets(rawItems, {
          enabledSets,
          shuffleWithinSet: shufflePlayers,
        });
      }

      const players = rawItems.map((p, idx) => ({
        id: p.id || `p_${idx + 1}`,
        name: p.name,
        role: p.role || (isIplFormat(auctionFormat) ? 'Batter' : 'Hero'),
        category: p.category || p.role || (isIplFormat(auctionFormat) ? 'Marquee' : 'Heroes'),
        nationality: p.nationality || null,
        isOverseas: isIplFormat(auctionFormat) ? Boolean(p.isOverseas) : false,
        isCapped: p.isCapped !== false,
        auctionSet: p.auctionSet || null,
        basePrice: Number(p.basePrice || 1),
        rating: p.rating ?? null,
        metadata: {
          universe: p.universe || '',
          imageUrl: p.imageUrl || p.image || '',
        },
      }));

      const formattedTeams = teams.map((t) => ({
        name: t.name.trim(),
        color: t.color,
        startingPurse: Number(startingPurse),
      }));

      const created = await createRoom({
        hostDisplayName: hostDisplayName.trim(),
        hostTeamName: teams[0].name.trim(),
        gameType: 'auction',
        maxTeams: teamCount,
        allowCustomTeams,
        joinPin: joinPin.trim() || null,
        teams: formattedTeams,
        config: {
          auctionFormat,
          startingPurse: Number(startingPurse),
          minSquadSize: Number(minSquadSize),
          maxSquadSize: Number(maxSquadSize),
          maxOverseas: isIplFormat(auctionFormat) ? Number(maxOverseas) : null,
          timerDuration: Number(timerDuration),
          revealDuration: Number(revealDuration),
          shufflePlayers,
          antiSelfBidding,
          unsoldRoundEnabled,
          allowPauseRequests,
          winnerMethod,
          minRatedPlayers: Number(minRatedPlayers) || 0,
          enabledSets: isIplFormat(auctionFormat) ? enabledSets : cinemaCategories,
          progressiveIncrements: true,
        },
        players,
      });

      toast.success(`Auction Room ${created.roomCode} created!`);
      onRoomCreated(created.roomCode);
    } catch (err) {
      toast.error(err?.message || 'Failed to create auction room.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl flex items-center justify-center bg-[#2563EB]/20 border border-[#2563EB]/45 text-[#06B6D4]">
            <Gavel className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-heading font-extrabold text-xl sm:text-2xl" style={{ color: theme.colors.text }}>
              Create Auction Room
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: theme.colors.textSecondary }}>
              Set up your live multiplayer auction and invite friends via link.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-3.5 py-2 rounded-xl border text-xs font-heading font-semibold cursor-pointer"
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            color: theme.colors.textSecondary,
          }}
        >
          Cancel
        </button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-5 gap-2 mb-6">
        {STEPS.map((s) => {
          const Icon = s.icon;
          const isActive = step === s.id;
          const isDone = step > s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => (s.id < step ? setStep(s.id) : null)}
              className={`p-2.5 rounded-xl border text-left transition-all ${s.id < step ? 'cursor-pointer' : 'cursor-default'}`}
              style={{
                backgroundColor: isActive ? theme.colors.elevated : theme.colors.card,
                borderColor: isActive ? theme.colors.accentPrimary : isDone ? 'rgba(88, 182, 140, 0.45)' : theme.colors.border,
              }}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Icon
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: isActive ? '#06B6D4' : isDone ? '#22C55E' : theme.colors.textMuted }}
                />
                <span className="font-mono text-[10px]" style={{ color: theme.colors.textMuted }}>
                  0{s.id}
                </span>
              </div>
              <div className="font-heading font-bold text-[11px] sm:text-xs truncate" style={{ color: theme.colors.text }}>
                {s.title}
              </div>
            </button>
          );
        })}
      </div>

      {/* Step Panel */}
      <div
        className="rounded-3xl border p-5 sm:p-7 space-y-6"
        style={{
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
        }}
      >
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step A — Auction Format & Host Info
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Choose IPL Auction (Full or Quick) or Cinema Auction. Format rules and squad limits adjust automatically.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'ipl_full',
                  badge: '🏏 IPL FULL',
                  title: 'IPL Full Auction',
                  desc: 'Max 25 squad • Max 8 overseas • 10 IPL sets • 20s timer',
                  accent: '#06B6D4',
                },
                {
                  id: 'ipl_quick',
                  badge: '⚡ IPL QUICK',
                  title: 'IPL Quick Auction',
                  desc: 'Max 8 squad • Max 3 overseas • Smart Pool • 12s timer',
                  accent: '#22C55E',
                },
                {
                  id: 'cinema',
                  badge: '🎬 CINEMA',
                  title: 'Cinema Auction',
                  desc: 'Movie characters & universes • Flexible squad • No overseas cap',
                  accent: '#8B5CF6',
                },
              ].map((fmt) => {
                const selected = auctionFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => handleSelectFormat(fmt.id)}
                    className="p-4 rounded-2xl border text-left transition-all cursor-pointer"
                    style={{
                      backgroundColor: selected ? 'rgba(37,99,235,0.16)' : theme.colors.surface,
                      borderColor: selected ? fmt.accent : theme.colors.border,
                    }}
                  >
                    <div className="text-[11px] font-mono font-bold uppercase mb-1" style={{ color: fmt.accent }}>
                      {fmt.badge}
                    </div>
                    <div className="font-heading font-bold text-sm" style={{ color: theme.colors.text }}>
                      {fmt.title}
                    </div>
                    <p className="text-[11px] mt-1 leading-relaxed" style={{ color: theme.colors.textSecondary }}>
                      {fmt.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                Host Display Name *
              </label>
              <input
                type="text"
                value={hostDisplayName}
                onChange={(e) => setHostDisplayName(e.target.value)}
                placeholder="e.g. Nishanth"
                maxLength={32}
                className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                style={{
                  backgroundColor: theme.colors.bg,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                }}
              />
              <p className="text-[11px]" style={{ color: theme.colors.textMuted }}>
                You will automatically be assigned to <strong>Team 1</strong>. Friends joining via link will pick from the remaining team slots.
              </p>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                  Step B — Teams &amp; Purse
                </h2>
                <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                  Select the number of teams. Team slots (Team 1, Team 2, ...) are created automatically for members to join.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Number of Franchises (2–12)
                </label>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={teamCount}
                  onChange={(e) => handleTeamCountChange(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{
                    backgroundColor: theme.colors.bg,
                    borderColor: theme.colors.border,
                    color: theme.colors.text,
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Starting Purse (₹ Cr)
                </label>
                <input
                  type="number"
                  min={10}
                  max={1000}
                  step={5}
                  value={startingPurse}
                  onChange={(e) => setStartingPurse(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{
                    backgroundColor: theme.colors.bg,
                    borderColor: theme.colors.border,
                    color: theme.colors.text,
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold flex items-center gap-1" style={{ color: theme.colors.textSecondary }}>
                  <Lock className="w-3 h-3" />
                  <span>Room PIN (Optional)</span>
                </label>
                <input
                  type="text"
                  value={joinPin}
                  onChange={(e) => setJoinPin(e.target.value)}
                  placeholder="Leave blank for open invite"
                  maxLength={12}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{
                    backgroundColor: theme.colors.bg,
                    borderColor: theme.colors.border,
                    color: theme.colors.text,
                  }}
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {teams.map((t, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border flex items-center gap-3"
                  style={{
                    backgroundColor: theme.colors.surface,
                    borderColor: idx === 0 ? theme.colors.accentPrimary : theme.colors.border,
                  }}
                >
                  <input
                    type="color"
                    value={t.color}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTeams((prev) => prev.map((item, i) => (i === idx ? { ...item, color: val } : item)));
                    }}
                    className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
                    title="Select team colour"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-heading font-bold text-sm" style={{ color: theme.colors.text }}>
                      {t.name}
                    </div>
                    <div className="text-[11px]" style={{ color: idx === 0 ? theme.colors.accentPrimary : theme.colors.textMuted }}>
                      {idx === 0 ? 'Host Slot (Auto-assigned)' : 'Open for joining members'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step C — Player File Import
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Import the player pool for this auction room. Ratings stay hidden from bidders during active bidding.
              </p>
            </div>
            <RoomPlayerImporter
              gameType="auction"
              auctionFormat={auctionFormat}
              teamCount={teamCount}
              minPlayersRequired={teamCount}
              importResult={importResult}
              onImportParsed={setImportResult}
            />

            {isIplFormat(auctionFormat) ? (
              <div
                className="p-4 rounded-2xl border space-y-3"
                style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-heading font-bold uppercase tracking-wider text-[#06B6D4]">
                      IPL Auction Set Order
                    </div>
                    <div className="text-[11px]" style={{ color: theme.colors.textSecondary }}>
                      Players are presented in official IPL set sequence. Toggle sets to include.
                    </div>
                  </div>
                  {auctionFormat === 'ipl_quick' && (
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#22C55E] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useQuickSmartPool}
                        onChange={(e) => setUseQuickSmartPool(e.target.checked)}
                      />
                      <span>Use Smart Quick Pool (25–40 balanced stars)</span>
                    </label>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(auctionFormat === 'ipl_full' ? IPL_FULL_SETS : IPL_QUICK_SETS).map((setName) => {
                    const active = enabledSets.includes(setName);
                    return (
                      <button
                        key={setName}
                        type="button"
                        onClick={() =>
                          setEnabledSets((prev) =>
                            prev.includes(setName) ? prev.filter((s) => s !== setName) : [...prev, setName]
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border text-[11px] font-heading font-semibold cursor-pointer transition-all"
                        style={{
                          backgroundColor: active ? 'rgba(6,182,212,0.18)' : theme.colors.bg,
                          borderColor: active ? '#06B6D4' : theme.colors.border,
                          color: active ? '#F8FAFC' : theme.colors.textMuted,
                        }}
                      >
                        {setName}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div
                className="p-4 rounded-2xl border space-y-3"
                style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}
              >
                <div className="text-xs font-heading font-bold uppercase tracking-wider text-[#8B5CF6]">
                  Cinema Categories
                </div>
                <div className="flex flex-wrap gap-2">
                  {cinemaCategories.map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-heading font-semibold bg-[#8B5CF6]/15 border-[#8B5CF6]/40 text-[#F8FAFC]"
                    >
                      {cat}
                      <button
                        type="button"
                        onClick={() => setCinemaCategories((prev) => prev.filter((c) => c !== cat))}
                        className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCinemaCat}
                    onChange={(e) => setNewCinemaCat(e.target.value)}
                    placeholder="Add custom category (e.g. Sci-Fi Legends)"
                    className="flex-1 rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                    style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newCinemaCat.trim();
                      if (val && !cinemaCategories.includes(val)) {
                        setCinemaCategories((prev) => [...prev, val]);
                        setNewCinemaCat('');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#8B5CF6] text-white text-xs font-heading font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step D — Auction Configuration
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Configure squad bounds, timer, and sequence. Progressive bid increment tiers are automatically enforced.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Min Players / Team
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={minSquadSize}
                  onChange={(e) => setMinSquadSize(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Max Squad Size
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={maxSquadSize}
                  onChange={(e) => setMaxSquadSize(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>
              {isIplFormat(auctionFormat) && (
                <div className="space-y-1.5">
                  <label className="text-xs font-heading font-semibold block text-[#06B6D4]">
                    Max Overseas / Team
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={maxSquadSize}
                    value={maxOverseas}
                    onChange={(e) => setMaxOverseas(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                    style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Bid Timer (sec)
                </label>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={timerDuration}
                  onChange={(e) => setTimerDuration(Math.max(5, Number(e.target.value) || 20))}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Reveal Ceremony (sec/batch)
                </label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={revealDuration}
                  onChange={(e) => setRevealDuration(Math.max(5, Number(e.target.value) || 30))}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label
                className="p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer text-xs"
                style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
              >
                <input
                  type="checkbox"
                  checked={shufflePlayers}
                  onChange={(e) => setShufflePlayers(e.target.checked)}
                />
                <span>Shuffle player order {isIplFormat(auctionFormat) ? '(within each IPL set)' : 'before auction starts'}</span>
              </label>

              <label
                className="p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer text-xs"
                style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
              >
                <input
                  type="checkbox"
                  checked={antiSelfBidding}
                  onChange={(e) => setAntiSelfBidding(e.target.checked)}
                />
                <span>Enforce Anti-Self-Bidding rule (leading team cannot outbid self)</span>
              </label>

              <label
                className="p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer text-xs"
                style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
              >
                <input
                  type="checkbox"
                  checked={unsoldRoundEnabled}
                  onChange={(e) => setUnsoldRoundEnabled(e.target.checked)}
                />
                <span>Enable Accelerated / Unsold Re-Auction Round after main pool</span>
              </label>

              <label
                className="p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer text-xs"
                style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
              >
                <input
                  type="checkbox"
                  checked={allowPauseRequests}
                  onChange={(e) => setAllowPauseRequests(e.target.checked)}
                />
                <span>Allow non-host participants to request pause (requires host approval)</span>
              </label>
            </div>

            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-heading font-bold uppercase tracking-wider text-[#06B6D4]">
                    Winner Determination Method &amp; Eligibility
                  </div>
                  <p className="text-[11px] mt-0.5" style={{ color: theme.colors.textSecondary }}>
                    Choose how the winning team is decided and the minimum squad eligibility required to qualify.
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {[
                  {
                    id: 'total_points',
                    title: 'Total Points (Sum)',
                    desc: 'Sum of all purchased players’ points. Tie-breaker: Average Points → Draw.',
                  },
                  {
                    id: 'average_points',
                    title: 'Average Points (Mean)',
                    desc: 'Total Points ÷ eligible purchased players. Tie-breaker: Total Points → Draw.',
                  },
                ].map((opt) => {
                  const selected = winnerMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWinnerMethod(opt.id)}
                      className="p-3 rounded-xl border text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'rgba(6,182,212,0.14)' : theme.colors.bg,
                        borderColor: selected ? '#06B6D4' : theme.colors.border,
                      }}
                    >
                      <div className="font-heading font-bold text-xs" style={{ color: theme.colors.text }}>
                        {opt.title}
                      </div>
                      <p className="text-[11px] mt-1" style={{ color: theme.colors.textSecondary }}>
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="text-[11px] font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                    Min Players with Recorded Points (Optional, 0 = None)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={maxSquadSize}
                    value={minRatedPlayers}
                    onChange={(e) => setMinRatedPlayers(Math.max(0, Math.min(maxSquadSize, Number(e.target.value) || 0)))}
                    className="w-full rounded-xl border px-3 py-2 text-xs font-mono focus:outline-none"
                    style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                  />
                </div>
                <div className="p-3 rounded-xl border text-[11px] flex items-center" style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.textSecondary }}>
                  Teams below <strong className="mx-1 text-[#F8FAFC]">{minSquadSize}</strong> players{minRatedPlayers > 0 ? ` or < ${minRatedPlayers} rated` : ''} are marked <strong className="ml-1 text-[#F59E0B]">Not Eligible</strong> and cannot win.
                </div>
              </div>
            </div>

            <div
              className="p-4 rounded-2xl border space-y-2"
              style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border }}
            >
              <div className="text-xs font-heading font-bold uppercase tracking-wider" style={{ color: theme.colors.accentHighlight }}>
                Preserved Progressive Bid Increments
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono" style={{ color: theme.colors.textSecondary }}>
                <div>&lt; ₹5 Cr: +₹0.50</div>
                <div>₹5–10 Cr: +₹1.00</div>
                <div>₹10–25 Cr: +₹2.00</div>
                <div>₹25–50 Cr: +₹5.00</div>
                <div>≥ ₹50 Cr: +₹10.00</div>
              </div>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step E — Review & Create Auction Room
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Confirm your setup. Creating the room generates a shareable invite link and 6-character code.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-2xl border space-y-2" style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}>
                <div className="font-heading font-bold uppercase tracking-wider" style={{ color: theme.colors.accentPrimary }}>
                  Host & Franchises
                </div>
                <div style={{ color: theme.colors.text }}>
                  Host: <strong>{hostDisplayName}</strong> ({teams[0]?.name})
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  Teams: {teamCount} (auto-named Team 1–Team {teamCount}) • PIN: {joinPin ? 'Enabled' : 'None'} • Scoring: {winnerMethod === 'average_points' ? 'Average Points' : 'Total Points'}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {teams.map((t, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-md border text-[11px] font-semibold"
                      style={{ borderColor: t.color, color: theme.colors.text, backgroundColor: `${t.color}20` }}
                    >
                      {t.name}
                    </span>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-2xl border space-y-2" style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}>
                <div className="font-heading font-bold uppercase tracking-wider" style={{ color: theme.colors.accentPrimary }}>
                  Pool & Rules
                </div>
                <div style={{ color: theme.colors.text }}>
                  Imported Players: <strong className="font-mono">{importResult?.items?.length || 0}</strong>
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  Starting Purse: <span className="font-mono">₹{startingPurse} Cr</span>
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  Squad Limit: <span className="font-mono">{minSquadSize}–{maxSquadSize}</span> players • Timer: <span className="font-mono">{timerDuration}s</span>
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  Sequence: {shufflePlayers ? 'Shuffled' : 'File Order'} • Progressive Increments Active
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="flex items-center justify-between pt-4 border-t" style={{ borderColor: theme.colors.border }}>
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(step - 1) : onCancel())}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-heading font-bold cursor-pointer"
            style={{
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              color: theme.colors.text,
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{step > 1 ? 'Back' : 'Cancel'}</span>
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => goToStep(step + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider cursor-pointer"
              style={{
                backgroundColor: theme.colors.accentPrimary,
                color: '#101418',
              }}
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={isCreating}
              onClick={handleCreateRoom}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: theme.colors.accentPrimary,
                color: '#101418',
              }}
            >
              {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gavel className="w-4 h-4" />}
              <span>{isCreating ? 'Creating Room...' : 'Create Auction Room'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
