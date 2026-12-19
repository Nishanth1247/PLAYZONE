import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Swords,
  Users,
  Shield,
  Upload,
  Sliders,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Lock,
  Loader2,
} from 'lucide-react';
import { useTheme } from '../../theme/ThemeProvider';
import { RoomPlayerImporter } from './RoomPlayerImporter';
import { createRoom } from '../../services/roomService';

const BATTLE_TEAM_COLORS = [
  '#6198E8',
  '#D97858',
  '#45C4A1',
  '#D6A568',
  '#A18BC2',
  '#58B68C',
  '#E2AE61',
  '#F472B6',
  '#38BDF8',
  '#FBBF24',
];

const STEPS = [
  { id: 1, title: 'Host Info', icon: Users },
  { id: 2, title: 'Teams & Squads', icon: Shield },
  { id: 3, title: 'Fighter Import', icon: Upload },
  { id: 4, title: 'Battle Rules', icon: Sliders },
  { id: 5, title: 'Review & Create', icon: CheckCircle2 },
];

export const CreateBattleRoomWizard = ({ onRoomCreated, onCancel }) => {
  const { theme } = useTheme();
  const [step, setStep] = useState(1);
  const [isCreating, setIsCreating] = useState(false);

  // Step A: Host info
  const [hostDisplayName, setHostDisplayName] = useState('');
  const [hostTeamName, setHostTeamName] = useState('');

  // Step B: Team config
  const [teamCount, setTeamCount] = useState(4);
  const [teams, setTeams] = useState([
    { name: 'Team 1', color: BATTLE_TEAM_COLORS[0] },
    { name: 'Team 2', color: BATTLE_TEAM_COLORS[1] },
    { name: 'Team 3', color: BATTLE_TEAM_COLORS[2] },
    { name: 'Team 4', color: BATTLE_TEAM_COLORS[3] },
  ]);
  const [playersPerTeam, setPlayersPerTeam] = useState(3);
  const [matchLineupSize, setMatchLineupSize] = useState(3);
  const [startingPurse, setStartingPurse] = useState(100);
  const [allowCustomTeams, setAllowCustomTeams] = useState(false);
  const [joinPin, setJoinPin] = useState('');

  // Step C: Fighter import
  const [importResult, setImportResult] = useState(null);

  // Step D: Battle rules
  const [timerDuration, setTimerDuration] = useState(20);

  const requiredFighters = Number(teamCount) * Number(playersPerTeam);

  const handleTeamCountChange = (count) => {
    const clamped = Math.max(2, Math.min(10, Number(count) || 2));
    setTeamCount(clamped);
    setTeams((prev) => {
      const next = [...prev];
      while (next.length < clamped) {
        const idx = next.length;
        next.push({
          name: `Squad ${idx + 1}`,
          color: BATTLE_TEAM_COLORS[idx % BATTLE_TEAM_COLORS.length],
        });
      }
      return next.slice(0, clamped);
    });
  };

  const goToStep = (targetStep) => {
    if (step === 1 && targetStep > 1) {
      if (!hostDisplayName.trim()) {
        toast.error('Please enter your host display name.');
        return;
      }
      if (!hostTeamName.trim()) {
        toast.error('Please enter your team name.');
        return;
      }
      setTeams((prev) => {
        const copy = [...prev];
        copy[0] = { ...copy[0], name: hostTeamName.trim() };
        return copy;
      });
    }

    if (step === 2 && targetStep > 2) {
      const names = teams.map((t) => t.name.trim()).filter(Boolean);
      if (names.length !== teams.length) {
        toast.error('Every team must have a name.');
        return;
      }
      const uniqueNames = new Set(names.map((n) => n.toLowerCase()));
      if (uniqueNames.size !== names.length) {
        toast.error('Team names must be unique within the room.');
        return;
      }
      if (Number(playersPerTeam) < 1) {
        toast.error('Players per team must be at least 1.');
        return;
      }
      if (Number(matchLineupSize) > Number(playersPerTeam)) {
        toast.error('Match lineup size cannot exceed players per team.');
        return;
      }
      if (Number(startingPurse) <= 0) {
        toast.error('Starting purse must be greater than 0.');
        return;
      }
    }

    if (step === 3 && targetStep > 3) {
      const validCount = importResult?.items?.length || 0;
      if (validCount < requiredFighters) {
        toast.error(
          `Only ${validCount} valid fighters imported. You need at least ${requiredFighters} for ${teamCount} teams × ${playersPerTeam} players.`
        );
        return;
      }
    }

    setStep(targetStep);
  };

  const handleCreateRoom = async () => {
    setIsCreating(true);
    try {
      const players = (importResult?.items || []).map((p, idx) => ({
        id: p.id || `f_${idx + 1}`,
        name: p.name,
        role: p.role || 'Fighter',
        category: p.category || p.role || 'Arena',
        basePrice: Number(p.basePrice || 1),
        rating: p.rating ?? null,
      }));

      const formattedTeams = teams.map((t) => ({
        name: t.name.trim(),
        color: t.color,
        startingPurse: Number(startingPurse),
      }));

      const created = await createRoom({
        hostDisplayName: hostDisplayName.trim(),
        hostTeamName: teams[0].name.trim(),
        gameType: 'battle',
        maxTeams: teamCount,
        allowCustomTeams,
        joinPin: joinPin.trim() || null,
        teams: formattedTeams,
        config: {
          startingPurse: Number(startingPurse),
          minSquadSize: Number(playersPerTeam),
          maxSquadSize: Number(playersPerTeam),
          playersPerTeam: Number(playersPerTeam),
          squadSize: Number(playersPerTeam),
          matchLineupSize: Number(matchLineupSize),
          timerDuration: Number(timerDuration),
          scoring: { win: 3, draw: 1, loss: 0 },
          tacticalDraftPrivacy: true,
          sequentialMatchReveal: true,
        },
        players,
      });

      toast.success(`Battle Room ${created.roomCode} created!`);
      onRoomCreated(created.roomCode);
    } catch (err) {
      toast.error(err?.message || 'Failed to create battle room.');
    } finally {
      setIsCreating(false);
    }
  };

  const totalRoundRobinMatches = (teamCount * (teamCount - 1)) / 2;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl flex items-center justify-center bg-[#172744] border border-[#233B5C] text-[#568BE0]">
            <Swords className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-heading font-extrabold text-xl sm:text-2xl" style={{ color: theme.colors.text }}>
              Create Battle Room
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: theme.colors.textSecondary }}>
              Round 1 Auction + Round 2 Tactical Draft &amp; Matchups with friends.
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
                borderColor: isActive ? '#6198E8' : isDone ? 'rgba(88, 182, 140, 0.45)' : theme.colors.border,
              }}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Icon
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: isActive ? '#8B5CF6' : isDone ? '#22C55E' : theme.colors.textMuted }}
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
          <div className="space-y-4">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step A — Host Information
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                The host competes as a player in Battle Arena while retaining room management controls.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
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
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Your Team Name *
                </label>
                <input
                  type="text"
                  value={hostTeamName}
                  onChange={(e) => setHostTeamName(e.target.value)}
                  placeholder="e.g. Cobalt Titans"
                  maxLength={36}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step B — Team &amp; Squad Configuration
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Configure teams, players per team (squad size), match lineup size, and Round 1 starting purse.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Teams (2–10)
                </label>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={teamCount}
                  onChange={(e) => handleTeamCountChange(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Players / Team
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={playersPerTeam}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(12, Number(e.target.value) || 1));
                    setPlayersPerTeam(val);
                    if (matchLineupSize > val) setMatchLineupSize(val);
                  }}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Match Lineup Size
                </label>
                <input
                  type="number"
                  min={1}
                  max={playersPerTeam}
                  value={matchLineupSize}
                  onChange={(e) => setMatchLineupSize(Math.max(1, Math.min(playersPerTeam, Number(e.target.value) || 1)))}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                  Round 1 Purse (₹ Cr)
                </label>
                <input
                  type="number"
                  min={10}
                  max={1000}
                  step={5}
                  value={startingPurse}
                  onChange={(e) => setStartingPurse(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>
            </div>

            <div
              className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"
              style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.textSecondary }}
            >
              <span>
                Required fighters for full squads: <strong className="font-mono" style={{ color: '#6198E8' }}>{requiredFighters}</strong> ({teamCount} × {playersPerTeam})
              </span>
              <span>
                Each match selects <strong className="font-mono" style={{ color: theme.colors.text }}>{matchLineupSize}</strong> fighter(s) per team
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {teams.map((t, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border flex items-center gap-3"
                  style={{
                    backgroundColor: theme.colors.surface,
                    borderColor: idx === 0 ? '#6198E8' : theme.colors.border,
                  }}
                >
                  <input
                    type="color"
                    value={t.color}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTeams((prev) => prev.map((item, i) => (i === idx ? { ...item, color: val } : item)));
                    }}
                    className="w-9 h-9 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] font-heading uppercase tracking-wider mb-1" style={{ color: theme.colors.textMuted }}>
                      {idx === 0 ? 'Host Team' : `Team Slot #${idx + 1}`}
                    </div>
                    <input
                      type="text"
                      value={t.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTeams((prev) => prev.map((item, i) => (i === idx ? { ...item, name: val } : item)));
                      }}
                      className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                      style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-4 items-center">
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
                  className="w-full rounded-xl border px-3.5 py-2 text-xs font-mono focus:outline-none"
                  style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs cursor-pointer pt-4" style={{ color: theme.colors.textSecondary }}>
                <input
                  type="checkbox"
                  checked={allowCustomTeams}
                  onChange={(e) => setAllowCustomTeams(e.target.checked)}
                />
                <span>Allow joining friends to create custom team names</span>
              </label>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step C — Fighter / Character Import
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Import fighters for Round 1 Auction &amp; Round 2 Battles. Configured squad size ({playersPerTeam} per team) is strictly preserved.
              </p>
            </div>
            <RoomPlayerImporter
              gameType="battle"
              teamCount={teamCount}
              playersPerTeam={playersPerTeam}
              minPlayersRequired={requiredFighters}
              importResult={importResult}
              onImportParsed={setImportResult}
            />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step D — Battle Arena Rules
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Existing Battle Arena rules are preserved cleanly across both rounds.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl border space-y-2 text-xs" style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}>
                <div className="font-heading font-bold uppercase tracking-wider" style={{ color: '#6198E8' }}>
                  Round 1 — Fighter Auction
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  • Progressive bid increments active<br />
                  • Fighter ratings hidden during auction<br />
                  • Mandatory last-bidder base-price settlement enforced
                </div>
                <div className="pt-2">
                  <label className="text-[11px] font-heading font-semibold block mb-1" style={{ color: theme.colors.textSecondary }}>
                    Round 1 Bid Timer (seconds)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={timerDuration}
                    onChange={(e) => setTimerDuration(Math.max(5, Number(e.target.value) || 20))}
                    className="w-32 rounded-lg border px-3 py-1.5 text-xs font-mono focus:outline-none"
                    style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl border space-y-2 text-xs" style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}>
                <div className="font-heading font-bold uppercase tracking-wider" style={{ color: '#6198E8' }}>
                  Round 2 — Tactical Draft &amp; Battles
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  • Round-robin schedule: <strong className="font-mono" style={{ color: theme.colors.text }}>{totalRoundRobinMatches} matches</strong><br />
                  • Private tactical fighter selection &amp; dual lineup locking<br />
                  • Sequential 3-2-1 match reveal<br />
                  • Scoring: Win 3 pts • Draw 1 pt • Loss 0 pts
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-heading font-bold text-lg" style={{ color: theme.colors.text }}>
                Step E — Review &amp; Create Battle Room
              </h2>
              <p className="text-xs mt-1" style={{ color: theme.colors.textSecondary }}>
                Confirm your Battle Arena configuration before generating the room code and invite link.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-2xl border space-y-2" style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}>
                <div className="font-heading font-bold uppercase tracking-wider" style={{ color: '#6198E8' }}>
                  Host &amp; Teams
                </div>
                <div style={{ color: theme.colors.text }}>
                  Host: <strong>{hostDisplayName}</strong> ({teams[0]?.name})
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  Teams: {teamCount} • Players/Team: <span className="font-mono">{playersPerTeam}</span> • Match Lineup: <span className="font-mono">{matchLineupSize}</span>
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
                <div className="font-heading font-bold uppercase tracking-wider" style={{ color: '#6198E8' }}>
                  Fighters &amp; Schedule
                </div>
                <div style={{ color: theme.colors.text }}>
                  Imported Fighters: <strong className="font-mono">{importResult?.items?.length || 0}</strong> (Required: {requiredFighters})
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  Round 1 Purse: <span className="font-mono">₹{startingPurse} Cr</span> • Timer: <span className="font-mono">{timerDuration}s</span>
                </div>
                <div style={{ color: theme.colors.textSecondary }}>
                  Round 2 Matches: <span className="font-mono">{totalRoundRobinMatches}</span> • Tactical Draft Privacy Enforced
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
            style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{step > 1 ? 'Back' : 'Cancel'}</span>
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => goToStep(step + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider cursor-pointer"
              style={{ backgroundColor: '#6198E8', color: '#0A1224' }}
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
              style={{ backgroundColor: '#6198E8', color: '#0A1224' }}
            >
              {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Swords className="w-4 h-4" />}
              <span>{isCreating ? 'Creating Room...' : 'Create Battle Room'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
