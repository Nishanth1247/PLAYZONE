import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  LogIn,
  Search,
  Gavel,
  Swords,
  Lock,
  Users,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { useTheme } from '../../theme/ThemeProvider';
import {
  fetchRoomSnapshot,
  joinRoom,
  getOrCreateSessionId,
} from '../../services/roomService';

export const JoinRoomPage = ({ initialRoomCode = '', onJoinedRoom, onBackHome }) => {
  const { theme } = useTheme();
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomCode.toUpperCase());
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [snapshot, setSnapshot] = useState(null);

  // Join form fields
  const [displayName, setDisplayName] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [customTeamName, setCustomTeamName] = useState('');
  const [useCustomTeam, setUseCustomTeam] = useState(false);
  const [pin, setPin] = useState('');

  const sessionId = getOrCreateSessionId();

  const handleLookup = async (codeToFetch = roomCodeInput) => {
    const code = String(codeToFetch || '').trim().toUpperCase();
    if (!code) {
      setLookupError('Enter a 6-character room code.');
      return;
    }

    setIsLookingUp(true);
    setLookupError('');
    try {
      const data = await fetchRoomSnapshot(code);
      if (!data) {
        setSnapshot(null);
        setLookupError(`No active room found with code "${code}".`);
        return;
      }

      // If this browser session is already a member, take them straight to the lobby
      const alreadyMember = data.members.find((m) => m.session_id === sessionId);
      if (alreadyMember) {
        await joinRoom({ roomCode: code, displayName: alreadyMember.display_name, teamName: alreadyMember.team_name });
        toast.success(`Reconnected to room ${code}!`);
        onJoinedRoom(code);
        return;
      }

      setSnapshot(data);

      // Auto-select first unclaimed team if available
      const claimedTeamIds = new Set(data.members.map((m) => m.team_id).filter(Boolean));
      const availableTeams = data.teams.filter((t) => !claimedTeamIds.has(t.id));
      if (availableTeams.length > 0) {
        setSelectedTeamId(availableTeams[0].id);
        setUseCustomTeam(false);
      } else if (data.room.allow_custom_teams && data.teams.length < data.room.max_teams) {
        setSelectedTeamId('');
        setUseCustomTeam(true);
      } else {
        setSelectedTeamId('');
      }
    } catch (err) {
      setSnapshot(null);
      setLookupError(err?.message || 'Unable to fetch room details.');
    } finally {
      setIsLookingUp(false);
    }
  };

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCodeInput(initialRoomCode.toUpperCase());
      handleLookup(initialRoomCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomCode]);

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    if (!snapshot) return;

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      toast.error('Please enter your display name.');
      return;
    }

    if (snapshot.members.some((m) => m.display_name.toLowerCase() === trimmedName.toLowerCase())) {
      toast.error('That display name is already taken in this room. Choose another.');
      return;
    }

    if (useCustomTeam) {
      if (!customTeamName.trim()) {
        toast.error('Please enter your custom team name.');
        return;
      }
    } else if (!selectedTeamId) {
      toast.error('Please select an available team.');
      return;
    }

    if (snapshot.room.has_pin && !pin.trim()) {
      toast.error('This room requires a PIN.');
      return;
    }

    setIsJoining(true);
    try {
      const res = await joinRoom({
        roomCode: snapshot.room.room_code,
        displayName: trimmedName,
        teamId: useCustomTeam ? null : selectedTeamId,
        teamName: useCustomTeam ? customTeamName.trim() : '',
        pin: snapshot.room.has_pin ? pin.trim() : null,
      });

      toast.success(`Joined ${snapshot.room.room_code} successfully!`);
      onJoinedRoom(res.roomCode);
    } catch (err) {
      toast.error(err?.message || 'Could not join room.');
    } finally {
      setIsJoining(false);
    }
  };

  const claimedTeamIds = new Set((snapshot?.members || []).map((m) => m.team_id).filter(Boolean));
  const availableTeams = (snapshot?.teams || []).filter((t) => !claimedTeamIds.has(t.id));
  const canCreateCustom =
    Boolean(snapshot?.room?.allow_custom_teams) &&
    (snapshot?.teams?.length || 0) < (snapshot?.room?.max_teams || 0);

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center border"
            style={{ backgroundColor: theme.colors.elevated, borderColor: theme.colors.border, color: theme.colors.accentPrimary }}
          >
            <LogIn className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-heading font-extrabold text-xl sm:text-2xl" style={{ color: theme.colors.text }}>
              Join Room
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: theme.colors.textSecondary }}>
              Enter a room code or open an invite link — no account required.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-heading font-semibold cursor-pointer"
          style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.textSecondary }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Home</span>
        </button>
      </div>

      {/* Room Code Lookup */}
      <div
        className="rounded-3xl border p-5 sm:p-6 space-y-5"
        style={{ backgroundColor: theme.colors.card, borderColor: theme.colors.border }}
      >
        <div className="space-y-2">
          <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
            Room Code
          </label>
          <div className="flex gap-2.5">
            <input
              type="text"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g. PZ7K9M"
              maxLength={12}
              className="flex-1 rounded-xl border px-4 py-2.5 text-base font-mono font-bold tracking-widest uppercase focus:outline-none"
              style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
            />
            <button
              type="button"
              disabled={isLookingUp}
              onClick={() => handleLookup()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: theme.colors.accentPrimary, color: '#101418' }}
            >
              {isLookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>Find Room</span>
            </button>
          </div>
        </div>

        {lookupError && (
          <div className="p-3.5 rounded-2xl border border-red-500/40 bg-red-500/10 flex items-start gap-2.5 text-xs text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{lookupError}</span>
          </div>
        )}

        {snapshot && (
          <form onSubmit={handleJoinSubmit} className="space-y-5 pt-2 border-t" style={{ borderColor: theme.colors.border }}>
            {/* Room Summary */}
            <div
              className="p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
              style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }}
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{
                    backgroundColor: snapshot.room.game_type === 'battle' ? '#172744' : '#193B33',
                    color: snapshot.room.game_type === 'battle' ? '#6198E8' : '#C5A46D',
                  }}
                >
                  {snapshot.room.game_type === 'battle' ? <Swords className="w-5 h-5" /> : <Gavel className="w-5 h-5" />}
                </div>
                <div>
                  <div className="font-heading font-bold text-sm" style={{ color: theme.colors.text }}>
                    {snapshot.room.game_type === 'battle' ? 'Battle Arena Room' : 'Auction Arena Room'} •{' '}
                    <span className="font-mono" style={{ color: theme.colors.accentPrimary }}>
                      {snapshot.room.room_code}
                    </span>
                  </div>
                  <div className="text-xs" style={{ color: theme.colors.textSecondary }}>
                    Host: <strong>{snapshot.room.host_display_name}</strong> • {snapshot.members.length}/{snapshot.room.max_teams} joined
                  </div>
                </div>
              </div>

              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-heading font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: snapshot.room.status === 'lobby' ? 'rgba(69, 196, 161, 0.15)' : 'rgba(216, 120, 120, 0.15)',
                  color: snapshot.room.status === 'lobby' ? '#45C4A1' : '#D87878',
                }}
              >
                {snapshot.room.status === 'lobby' ? 'Open Lobby' : snapshot.room.status}
              </span>
            </div>

            {snapshot.room.status !== 'lobby' ? (
              <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200">
                This room is no longer accepting new participants ({snapshot.room.status}).
              </div>
            ) : (
              <>
                {/* Player Display Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                    Your Display Name *
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter your name"
                    maxLength={32}
                    required
                    className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                    style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                  />
                </div>

                {/* Team Selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-heading font-semibold" style={{ color: theme.colors.textSecondary }}>
                      Select Your Team / Franchise *
                    </label>
                    {canCreateCustom && availableTeams.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setUseCustomTeam((v) => !v)}
                        className="text-[11px] font-heading font-bold underline cursor-pointer"
                        style={{ color: theme.colors.accentPrimary }}
                      >
                        {useCustomTeam ? 'Pick Configured Team' : 'Enter Custom Team Name'}
                      </button>
                    )}
                  </div>

                  {!useCustomTeam ? (
                    availableTeams.length > 0 ? (
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {availableTeams.map((team) => {
                          const isSelected = selectedTeamId === team.id;
                          return (
                            <button
                              key={team.id}
                              type="button"
                              onClick={() => setSelectedTeamId(team.id)}
                              className="p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer"
                              style={{
                                backgroundColor: isSelected ? `${team.color}20` : theme.colors.surface,
                                borderColor: isSelected ? team.color : theme.colors.border,
                              }}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="w-3.5 h-3.5 rounded-full shrink-0"
                                  style={{ backgroundColor: team.color }}
                                />
                                <span className="font-heading font-bold text-xs truncate" style={{ color: theme.colors.text }}>
                                  {team.name}
                                </span>
                              </div>
                              {isSelected && <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: team.color }} />}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl border text-xs" style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.textSecondary }}>
                        All host-configured team slots are currently claimed.
                      </div>
                    )
                  ) : (
                    <input
                      type="text"
                      value={customTeamName}
                      onChange={(e) => setCustomTeamName(e.target.value)}
                      placeholder="Enter your custom team name"
                      maxLength={36}
                      required
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                      style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                    />
                  )}
                </div>

                {/* Optional Room PIN */}
                {snapshot.room.has_pin && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-heading font-semibold flex items-center gap-1.5" style={{ color: theme.colors.textSecondary }}>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Room PIN Required *</span>
                    </label>
                    <input
                      type="password"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="Enter room PIN"
                      maxLength={12}
                      required
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                      style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isJoining || (!useCustomTeam && availableTeams.length === 0)}
                  className="w-full py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: theme.colors.accentPrimary, color: '#101418' }}
                >
                  {isJoining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}
                  <span>{isJoining ? 'Joining Room...' : 'Join Room Lobby'}</span>
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
