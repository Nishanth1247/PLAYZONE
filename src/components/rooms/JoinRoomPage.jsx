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
  fetchRoomPreview,
  getMemberToken,
  joinRoom,
} from '../../services/roomService';

export const JoinRoomPage = ({ initialRoomCode = '', onJoinedRoom, onBackHome }) => {
  const { theme } = useTheme();
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomCode.toUpperCase());
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [preview, setPreview] = useState(null);

  // Join form fields
  const [displayName, setDisplayName] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [customTeamName, setCustomTeamName] = useState('');
  const [useCustomTeam, setUseCustomTeam] = useState(false);
  const [pin, setPin] = useState('');

  const handleLookup = async (codeToFetch = roomCodeInput) => {
    const code = String(codeToFetch || '').trim().toUpperCase();
    if (!code) {
      setLookupError('Enter a 6-character room code.');
      return;
    }

    setIsLookingUp(true);
    setLookupError('');
    try {
      // If this browser already holds a server-issued token for this room, try reconnecting
      const existingToken = getMemberToken(code);
      if (existingToken) {
        try {
          const reconn = await joinRoom({ roomCode: code });
          if (reconn?.reconnected) {
            toast.success(`Reconnected to room ${code}!`);
            onJoinedRoom(code);
            return;
          }
        } catch {
          // Token expired or member removed; fall through to preview
        }
      }

      const data = await fetchRoomPreview(code);
      if (!data) {
        setPreview(null);
        setLookupError(`No active room found with code "${code}".`);
        return;
      }

      setPreview(data);

      const isAuctionOrOpen = data.gameType === 'auction' || Boolean(data.allowCustomTeams);
      if (isAuctionOrOpen) {
        setSelectedTeamId('');
        setUseCustomTeam(true);
      } else {
        const availableTeams = (data.teams || []).filter((t) => !t.isClaimed);
        if (availableTeams.length > 0) {
          setSelectedTeamId(availableTeams[0].id);
          setUseCustomTeam(false);
        } else {
          setSelectedTeamId('');
        }
      }
    } catch (err) {
      setPreview(null);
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
    if (!preview) return;

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      toast.error('Please enter your display name.');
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

    if (preview.hasPin && !pin.trim()) {
      toast.error('This room requires a PIN.');
      return;
    }

    setIsJoining(true);
    try {
      const res = await joinRoom({
        roomCode: preview.roomCode,
        displayName: trimmedName,
        teamId: useCustomTeam ? null : selectedTeamId,
        teamName: useCustomTeam ? customTeamName.trim() : null,
        pin: preview.hasPin ? pin.trim() : null,
      });

      if (res.admissionStatus === 'pending') {
        toast.info(`Join request sent for ${preview.roomCode}. Waiting for host approval.`);
      } else {
        toast.success(`Joined ${preview.roomCode} successfully!`);
      }
      onJoinedRoom(res.roomCode);
    } catch (err) {
      toast.error(err?.message || 'Could not join room.');
    } finally {
      setIsJoining(false);
    }
  };

  const isRoomFull = (preview?.memberCount || 0) >= (preview?.maxTeams || 16);
  const isOpenTeamRegistration = preview?.gameType === 'auction' || Boolean(preview?.allowCustomTeams);
  const availableTeams = (preview?.teams || []).filter((t) => !t.isClaimed);
  const canCreateCustom =
    Boolean(preview?.allowCustomTeams) &&
    (preview?.teams?.length || 0) < (preview?.maxTeams || 0);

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

        {preview && (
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
                    backgroundColor: preview.gameType === 'battle' ? 'rgba(139, 92, 246, 0.18)' : 'rgba(37, 99, 235, 0.18)',
                    color: preview.gameType === 'battle' ? '#C4B5FD' : '#06B6D4',
                  }}
                >
                  {preview.gameType === 'battle' ? <Swords className="w-5 h-5" /> : <Gavel className="w-5 h-5" />}
                </div>
                <div>
                  <div className="font-heading font-bold text-sm" style={{ color: theme.colors.text }}>
                    {preview.gameType === 'battle' ? 'Battle Arena Room' : 'Auction Arena Room'} •{' '}
                    <span className="font-mono" style={{ color: theme.colors.accentPrimary }}>
                      {preview.roomCode}
                    </span>
                  </div>
                  <div className="text-xs" style={{ color: theme.colors.textSecondary }}>
                    {preview.memberCount}/{preview.maxTeams} participants joined
                  </div>
                </div>
              </div>

              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-heading font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: preview.status === 'lobby' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                  color: preview.status === 'lobby' ? '#22C55E' : '#EF4444',
                }}
              >
                {preview.status === 'lobby' ? 'Open Lobby' : preview.status}
              </span>
            </div>

            {preview.status !== 'lobby' ? (
              <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200">
                This room is no longer accepting new participants ({preview.status}).
              </div>
            ) : isRoomFull ? (
              <div className="p-4 rounded-2xl border border-red-500/40 bg-red-500/10 text-xs text-red-300">
                This room has reached its maximum participant limit ({preview.memberCount}/{preview.maxTeams}).
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                    Participant Name *
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. NISHANTH"
                    maxLength={32}
                    required
                    className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                    style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                  />
                </div>

                {isOpenTeamRegistration ? (
                  <div className="space-y-2.5">
                    <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
                      Team Name *
                    </label>
                    <input
                      type="text"
                      value={customTeamName}
                      onChange={(e) => setCustomTeamName(e.target.value)}
                      placeholder="e.g. CSK"
                      maxLength={40}
                      required
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                      style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                    />
                    {(preview.teams || []).length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px]" style={{ color: theme.colors.textMuted }}>
                          Existing teams in room (click to join same team, or type a new team name above):
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(preview.teams || []).map((team) => (
                            <button
                              key={team.id}
                              type="button"
                              onClick={() => setCustomTeamName(team.name)}
                              className="px-2.5 py-1 rounded-lg border text-[11px] font-heading font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
                              style={{
                                backgroundColor:
                                  customTeamName.trim().toLowerCase() === team.name.toLowerCase()
                                    ? `${team.color}25`
                                    : theme.colors.surface,
                                borderColor:
                                  customTeamName.trim().toLowerCase() === team.name.toLowerCase()
                                    ? team.color
                                    : theme.colors.border,
                                color: theme.colors.text,
                              }}
                            >
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: team.color }} />
                              <span>{team.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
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
                    (preview.teams || []).length > 0 ? (
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {(preview.teams || []).map((team) => {
                          const isFull = Boolean(team.isClaimed);
                          const isSelected = !isFull && selectedTeamId === team.id;
                          return (
                            <button
                              key={team.id}
                              type="button"
                              disabled={isFull}
                              onClick={() => !isFull && setSelectedTeamId(team.id)}
                              className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-all ${
                                isFull ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                              }`}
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
                                <div className="min-w-0">
                                  <div className="font-heading font-bold text-xs truncate" style={{ color: theme.colors.text }}>
                                    {team.name}
                                  </div>
                                  <div className="text-[10px] truncate" style={{ color: isFull ? '#F59E0B' : '#22C55E' }}>
                                    {isFull
                                      ? `Full • ${team.claimedBy || 'Claimed'}`
                                      : team.pendingCount > 0
                                      ? `Open • ${team.pendingCount} pending`
                                      : 'Available slot'}
                                  </div>
                                </div>
                              </div>
                              {isFull ? (
                                <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 text-[10px] font-mono font-bold uppercase shrink-0">
                                  Full
                                </span>
                              ) : isSelected ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: team.color }} />
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-mono font-bold uppercase shrink-0">
                                  Open
                                </span>
                              )}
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
                      maxLength={40}
                      required
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                      style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                    />
                  )}
                </div>
                )}

                {preview.hasPin && (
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
                  disabled={isJoining || isRoomFull || (!isOpenTeamRegistration && !useCustomTeam && availableTeams.length === 0)}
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
