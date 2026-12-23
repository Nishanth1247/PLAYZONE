import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Copy,
  Share2,
  Crown,
  Users,
  CheckCircle2,
  Circle,
  Play,
  LogOut,
  XCircle,
  UserMinus,
  Edit3,
  Gavel,
  Swords,
  Wifi,
  WifiOff,
  Loader2,
  Check,
} from 'lucide-react';
import { useTheme } from '../../theme/ThemeProvider';
import {
  buildRoomInviteUrl,
  fetchRoomSnapshot,
  hostManageRoom,
  leaveRoom,
  saveActiveRoomCode,
  saveMemberToken,
  subscribeToRoom,
  syncUrlRoomCode,
  updateMemberState,
} from '../../services/roomService';

export const RoomLobby = ({ roomCode, onLaunchGame, onExitLobby }) => {
  const { theme } = useTheme();

  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [onlineMemberIds, setOnlineMemberIds] = useState(new Set());
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [copied, setCopied] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const notifyPeersRef = useRef(() => {});
  const loadSnapshotRef = useRef(async () => {});

  const loadSnapshot = useCallback(async () => {
    try {
      const data = await fetchRoomSnapshot(roomCode);
      if (!data) {
        setError('Room session not found, expired, or unauthorized.');
        saveActiveRoomCode(null);
        syncUrlRoomCode(null);
        return;
      }
      setSnapshot(data);
      setError('');

      if (data.room.status === 'closed') {
        toast.info('This room was closed by the host.');
        saveMemberToken(roomCode, null);
        saveActiveRoomCode(null);
        syncUrlRoomCode(null);
        onExitLobby();
        return;
      }

      if (
        data.admissionStatus === 'approved' &&
        (data.room.status === 'in_progress' || data.room.status === 'completed')
      ) {
        onLaunchGame?.(data);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load room.');
    } finally {
      setLoading(false);
    }
  }, [roomCode, onExitLobby, onLaunchGame]);

  useEffect(() => {
    loadSnapshotRef.current = loadSnapshot;
  }, [loadSnapshot]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  // Poll automatically while waiting for host approval (pending users have no Realtime channel access)
  useEffect(() => {
    if (snapshot?.admissionStatus !== 'pending') return undefined;
    const id = setInterval(() => {
      loadSnapshotRef.current();
    }, 2000);
    return () => clearInterval(id);
  }, [snapshot?.admissionStatus]);

  // Background safety sync ONLY while Realtime channel is not SUBSCRIBED
  useEffect(() => {
    if (realtimeConnected || !snapshot?.room?.id || snapshot?.admissionStatus === 'pending') return undefined;
    const id = setInterval(() => {
      loadSnapshotRef.current();
    }, 2500);
    return () => clearInterval(id);
  }, [realtimeConnected, snapshot?.room?.id, snapshot?.admissionStatus]);

  // Auto-resync on network reconnect, tab focus, or visibility change
  useEffect(() => {
    const handleFocusOrOnline = () => {
      if (document.visibilityState === 'hidden') return;
      loadSnapshotRef.current();
    };
    window.addEventListener('online', handleFocusOrOnline);
    window.addEventListener('focus', handleFocusOrOnline);
    document.addEventListener('visibilitychange', handleFocusOrOnline);
    return () => {
      window.removeEventListener('online', handleFocusOrOnline);
      window.removeEventListener('focus', handleFocusOrOnline);
      document.removeEventListener('visibilitychange', handleFocusOrOnline);
    };
  }, []);

  useEffect(() => {
    const realtimeTopic = snapshot?.room?.realtime_topic;
    const currentMemberId = snapshot?.currentMemberId;
    if (!realtimeTopic || !currentMemberId) return undefined;

    const sub = subscribeToRoom(realtimeTopic, currentMemberId, {
      roomCode,
      realtimeJwt: snapshot?.realtimeJwt,
      onRoomUpdate: () => {
        loadSnapshotRef.current();
      },
      onPresenceSync: (ids) => {
        setOnlineMemberIds(ids);
      },
      onStatusChange: (status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      },
    });

    notifyPeersRef.current = sub.notifyPeers;

    return () => {
      setRealtimeConnected(false);
      notifyPeersRef.current = () => {};
      sub.unsubscribe();
    };
  }, [snapshot?.room?.realtime_topic, snapshot?.currentMemberId, roomCode]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-3">
        <Loader2 className="w-8 h-8 animate-spin mx-auto" style={{ color: theme.colors.accentPrimary }} />
        <p className="text-sm" style={{ color: theme.colors.textSecondary }}>
          Connecting to room <span className="font-mono font-bold">{roomCode}</span>...
        </p>
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="max-w-lg mx-auto px-4 py-14">
        <div
          className="rounded-3xl border p-6 text-center space-y-4"
          style={{ backgroundColor: theme.colors.card, borderColor: theme.colors.border }}
        >
          <p className="text-sm text-red-300">{error || 'Unable to load room.'}</p>
          <button
            type="button"
            onClick={onExitLobby}
            className="px-5 py-2.5 rounded-xl font-heading font-bold text-xs uppercase cursor-pointer"
            style={{ backgroundColor: theme.colors.accentPrimary, color: '#101418' }}
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  const { room, teams, members, config, players, currentMemberId, admissionStatus } = snapshot;
  const isHost = Boolean(room.is_host);
  const currentMember = members.find((m) => m.id === currentMemberId || m.is_self);

  // Pending admission waiting screen (auto-updates via polling until host approves or rejects)
  if (admissionStatus === 'pending' || currentMember?.admission_status === 'pending') {
    return (
      <div className="max-w-lg mx-auto px-4 py-14">
        <div
          className="rounded-3xl border p-6 sm:p-8 text-center space-y-5"
          style={{ backgroundColor: theme.colors.card, borderColor: theme.colors.border }}
        >
          <Loader2 className="w-10 h-10 animate-spin mx-auto" style={{ color: theme.colors.accentPrimary }} />
          <div className="space-y-2">
            <span
              className="inline-block px-3 py-1 rounded-full text-[11px] font-heading font-bold uppercase tracking-wider"
              style={{ backgroundColor: 'rgba(245, 158, 11, 0.16)', color: '#F59E0B' }}
            >
              Pending Host Approval
            </span>
            <h2 className="font-heading font-extrabold text-xl" style={{ color: theme.colors.text }}>
              Waiting to enter Room <span className="font-mono" style={{ color: theme.colors.accentPrimary }}>{room.room_code}</span>
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: theme.colors.textSecondary }}>
              Your request as <strong>{currentMember?.display_name}</strong> ({currentMember?.team_name}) has been sent to the host. You will enter automatically once approved.
            </p>
          </div>

          <button
            type="button"
            disabled={busyAction}
            onClick={async () => {
              setBusyAction(true);
              try {
                await leaveRoom(room.id, room.room_code);
                onExitLobby();
              } catch (err) {
                toast.error(err?.message || 'Unable to cancel request.');
              } finally {
                setBusyAction(false);
              }
            }}
            className="px-5 py-2.5 rounded-xl border text-xs font-heading font-bold cursor-pointer"
            style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
          >
            Cancel Request
          </button>
        </div>
      </div>
    );
  }

  const approvedMembers = members.filter((m) => (m.admission_status || 'approved') === 'approved');
  const pendingMembers = members.filter((m) => m.admission_status === 'pending');
  const inviteUrl = buildRoomInviteUrl(room.room_code);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const claimedTeamIds = new Set(approvedMembers.map((m) => m.team_id).filter(Boolean));
  const isSharedTeamRoom = room.game_type === 'auction' || Boolean(room.allow_custom_teams);
  const availableTeams = isSharedTeamRoom ? teams : teams.filter((t) => !claimedTeamIds.has(t.id));

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success('Invitation link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link. Copy it manually from the box.');
    }
  };

  const handleNativeShare = async () => {
    if (!canShare) return;
    try {
      await navigator.share({
        title: `Join PLAYZONE ${room.game_type === 'battle' ? 'Battle' : 'Auction'} Room`,
        text: `Join my PLAYZONE room (${room.room_code})!`,
        url: inviteUrl,
      });
    } catch {
      // User cancelled share
    }
  };

  const handleToggleReady = async () => {
    if (!currentMember) return;
    setBusyAction(true);
    try {
      await updateMemberState(room.id, room.room_code, { isReady: !currentMember.is_ready });
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Failed to update ready status.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveName = async () => {
    if (!draftName.trim()) {
      toast.error('Display name cannot be empty.');
      return;
    }
    setBusyAction(true);
    try {
      await updateMemberState(room.id, room.room_code, { displayName: draftName.trim() });
      setIsEditingName(false);
      toast.success('Display name updated!');
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Failed to update display name.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleParticipantChangeTeam = async (newTeamId) => {
    if (!newTeamId) return;
    setBusyAction(true);
    try {
      await updateMemberState(room.id, room.room_code, { teamId: newTeamId });
      toast.success('Team updated!');
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Failed to change team.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostAssignTeam = async (memberId, newTeamId) => {
    if (!isHost || !newTeamId) return;
    setBusyAction(true);
    try {
      await hostManageRoom(room.id, room.room_code, 'assign_team', { targetMemberId: memberId, teamId: newTeamId });
      toast.success('Team assigned.');
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Failed to assign team.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostRemoveMember = async (member) => {
    if (!isHost) return;
    setBusyAction(true);
    try {
      await hostManageRoom(room.id, room.room_code, 'remove_member', { targetMemberId: member.id });
      toast.success(`Removed ${member.display_name} from lobby.`);
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Failed to remove participant.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostApproveMember = async (member) => {
    if (!isHost) return;
    setBusyAction(true);
    try {
      await hostManageRoom(room.id, room.room_code, 'approve_member', {
        targetMemberId: member.id,
        teamId: member.team_id || null,
      });
      toast.success(`Approved ${member.display_name}!`);
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Failed to approve participant.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostRejectMember = async (member) => {
    if (!isHost) return;
    setBusyAction(true);
    try {
      await hostManageRoom(room.id, room.room_code, 'reject_member', { targetMemberId: member.id });
      toast.info(`Declined ${member.display_name}.`);
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Failed to reject participant.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleStartGame = async () => {
    if (!isHost) return;
    if (approvedMembers.length < 2) {
      toast.error('At least 2 approved participants must join before starting the game.');
      return;
    }
    if (approvedMembers.some((m) => !m.is_ready)) {
      toast.error('All approved participants must be marked Ready before starting.');
      return;
    }
    setBusyAction(true);
    try {
      await hostManageRoom(room.id, room.room_code, 'start_game');
      toast.success('Game started! Launching arena...');
      notifyPeersRef.current();
      await loadSnapshot();
    } catch (err) {
      toast.error(err?.message || 'Could not start game.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCloseRoom = async () => {
    if (!isHost) return;
    setBusyAction(true);
    try {
      notifyPeersRef.current();
      await hostManageRoom(room.id, room.room_code, 'close_room');
      toast.info('Room closed.');
      onExitLobby();
    } catch (err) {
      toast.error(err?.message || 'Failed to close room.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveRoom = async () => {
    setBusyAction(true);
    try {
      await leaveRoom(room.id, room.room_code);
      notifyPeersRef.current();
      toast.info('Left the room.');
      onExitLobby();
    } catch (err) {
      toast.error(err?.message || 'Could not leave room.');
    } finally {
      setBusyAction(false);
    }
  };

  const isBattle = room.game_type === 'battle';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Room Header + Share Card */}
      <div
        className="rounded-3xl border p-5 sm:p-7 space-y-5"
        style={{ backgroundColor: theme.colors.card, borderColor: theme.colors.border }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: isBattle ? '#172744' : '#193B33',
                color: isBattle ? '#6198E8' : '#C5A46D',
              }}
            >
              {isBattle ? <Swords className="w-6 h-6" /> : <Gavel className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-heading font-bold uppercase tracking-wider"
                  style={{ backgroundColor: theme.colors.elevated, color: theme.colors.accentPrimary }}
                >
                  {isBattle ? 'Battle Arena Lobby' : 'Auction Arena Lobby'}
                </span>
                <span className="text-xs" style={{ color: theme.colors.textSecondary }}>
                  Host: <strong style={{ color: theme.colors.text }}>{room.host_display_name}</strong>
                </span>
              </div>
              <h1 className="font-heading font-extrabold text-2xl sm:text-3xl mt-1" style={{ color: theme.colors.text }}>
                Room Code:{' '}
                <span className="font-mono tracking-widest" style={{ color: theme.colors.accentPrimary }}>
                  {room.room_code}
                </span>
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={busyAction || approvedMembers.length < 2 || approvedMembers.some((m) => !m.is_ready)}
                  onClick={handleStartGame}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: theme.colors.accentPrimary, color: '#101418' }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Game</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleCloseRoom}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-heading font-bold text-red-300 border-red-500/40 bg-red-500/10 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Close Room</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleLeaveRoom}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-heading font-bold cursor-pointer"
                style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
              >
                <LogOut className="w-4 h-4" />
                <span>Leave Room</span>
              </button>
            )}
          </div>
        </div>

        {/* Shareable Invitation URL */}
        <div
          className="p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-3"
          style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border }}
        >
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-heading font-bold uppercase tracking-wider mb-0.5" style={{ color: theme.colors.textMuted }}>
              Shareable Invitation Link
            </div>
            <div className="font-mono text-xs truncate" style={{ color: theme.colors.text }}>
              {inviteUrl}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-heading font-bold cursor-pointer"
              style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
            {canShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-heading font-bold cursor-pointer"
                style={{ backgroundColor: theme.colors.accentPrimary, color: '#101418' }}
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Host Pending Join Requests Panel */}
      {isHost && pendingMembers.length > 0 && (
        <div
          className="rounded-3xl border p-5 space-y-3"
          style={{ backgroundColor: 'rgba(245, 158, 11, 0.08)', borderColor: 'rgba(245, 158, 11, 0.45)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-heading font-bold text-sm uppercase tracking-wider" style={{ color: '#F59E0B' }}>
              Pending Join Requests ({pendingMembers.length})
            </h2>
            <span className="text-[11px]" style={{ color: theme.colors.textSecondary }}>
              Approve or reject players before they can enter
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            {pendingMembers.map((reqMember) => (
              <div
                key={reqMember.id}
                className="p-3.5 rounded-2xl border flex items-center justify-between gap-3"
                style={{ backgroundColor: theme.colors.card, borderColor: theme.colors.border }}
              >
                <div className="min-w-0">
                  <div className="font-heading font-bold text-sm truncate" style={{ color: theme.colors.text }}>
                    {reqMember.display_name}
                  </div>
                  <div className="text-xs truncate" style={{ color: theme.colors.textSecondary }}>
                    Requested Team: <strong>{reqMember.team_name}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleHostApproveMember(reqMember)}
                    className="px-3 py-1.5 rounded-xl text-xs font-heading font-bold cursor-pointer"
                    style={{ backgroundColor: '#22C55E', color: '#080F1E' }}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleHostRejectMember(reqMember)}
                    className="px-3 py-1.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs font-heading font-bold cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div
          className="lg:col-span-2 rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{ backgroundColor: theme.colors.card, borderColor: theme.colors.border }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4" style={{ color: theme.colors.accentPrimary }} />
              <h2 className="font-heading font-bold text-base" style={{ color: theme.colors.text }}>
                Approved Participants ({approvedMembers.length}/{room.max_teams})
              </h2>
            </div>

            {currentMember && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleToggleReady}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-heading font-bold cursor-pointer border"
                style={{
                  backgroundColor: currentMember.is_ready ? 'rgba(34, 197, 94, 0.16)' : theme.colors.surface,
                  borderColor: currentMember.is_ready ? '#22C55E' : theme.colors.border,
                  color: currentMember.is_ready ? '#22C55E' : theme.colors.text,
                }}
              >
                {currentMember.is_ready ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                <span>{currentMember.is_ready ? 'Ready' : 'Mark Ready'}</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {approvedMembers.map((member) => {
              const memberTeam = teams.find((t) => t.id === member.team_id);
              const isSelf = Boolean(member.is_self) || member.id === currentMemberId;
              const isOnline = isSelf || onlineMemberIds.has(member.id) || member.connection_status === 'online';

              return (
                <div
                  key={member.id}
                  className="p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{
                    backgroundColor: theme.colors.surface,
                    borderColor: isSelf ? theme.colors.accentPrimary : theme.colors.border,
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: memberTeam?.color || theme.colors.accentPrimary }}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading font-bold text-sm truncate" style={{ color: theme.colors.text }}>
                          {member.display_name}
                        </span>
                        {member.role === 'host' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-heading font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <Crown className="w-3 h-3" />
                            HOST
                          </span>
                        )}
                        {isSelf && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10" style={{ color: theme.colors.textSecondary }}>
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: theme.colors.textSecondary }}>
                        Team: <strong style={{ color: theme.colors.text }}>{member.team_name}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-mono"
                      style={{ color: isOnline ? '#22C55E' : theme.colors.textMuted }}
                    >
                      {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                      {isOnline ? 'Online' : 'Away'}
                    </span>

                    <span
                      className="px-2.5 py-0.5 rounded-full text-[10px] font-heading font-bold uppercase"
                      style={{
                        backgroundColor: member.is_ready ? 'rgba(34, 197, 94, 0.16)' : 'rgba(148, 163, 184, 0.12)',
                        color: member.is_ready ? '#22C55E' : theme.colors.textSecondary,
                      }}
                    >
                      {member.is_ready ? 'Ready' : 'Waiting'}
                    </span>

                    {isHost && room.status === 'lobby' && availableTeams.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => handleHostAssignTeam(member.id, e.target.value)}
                        className="rounded-lg border px-2 py-1 text-[11px] focus:outline-none"
                        style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                        title="Assign to another open team"
                      >
                        <option value="">Move Team...</option>
                        {availableTeams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {isHost && member.role !== 'host' && (
                      <button
                        type="button"
                        onClick={() => handleHostRemoveMember(member)}
                        title="Remove participant"
                        className="p-1.5 rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {currentMember && (
            <div
              className="pt-4 border-t flex flex-wrap items-center justify-between gap-3"
              style={{ borderColor: theme.colors.border }}
            >
              {isEditingName ? (
                <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="New display name"
                    maxLength={32}
                    className="flex-1 rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                    style={{ backgroundColor: theme.colors.bg, borderColor: theme.colors.border, color: theme.colors.text }}
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    className="px-3 py-1.5 rounded-xl text-xs font-heading font-bold cursor-pointer"
                    style={{ backgroundColor: theme.colors.accentPrimary, color: '#101418' }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingName(false)}
                    className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer"
                    style={{ borderColor: theme.colors.border, color: theme.colors.textSecondary }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(currentMember.display_name);
                    setIsEditingName(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-heading font-semibold cursor-pointer"
                  style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit My Name</span>
                </button>
              )}

              {availableTeams.length > 0 && (
                <select
                  value=""
                  onChange={(e) => handleParticipantChangeTeam(e.target.value)}
                  className="rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                  style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.text }}
                >
                  <option value="">Switch to Open Team...</option>
                  {availableTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        <div
          className="rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{ backgroundColor: theme.colors.card, borderColor: theme.colors.border }}
        >
          <h2 className="font-heading font-bold text-base" style={{ color: theme.colors.text }}>
            Room Settings
          </h2>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: theme.colors.border }}>
              <span style={{ color: theme.colors.textSecondary }}>Game Mode</span>
              <span className="font-heading font-bold" style={{ color: theme.colors.text }}>
                {isBattle ? 'Battle Arena' : 'Auction Arena'}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: theme.colors.border }}>
              <span style={{ color: theme.colors.textSecondary }}>Starting Purse</span>
              <span className="font-mono font-bold" style={{ color: theme.colors.accentPrimary }}>
                ₹{config?.starting_purse ?? 100} Cr
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: theme.colors.border }}>
              <span style={{ color: theme.colors.textSecondary }}>
                {isBattle ? 'Players / Team' : 'Max Squad Size'}
              </span>
              <span className="font-mono font-bold" style={{ color: theme.colors.text }}>
                {isBattle ? config?.players_per_team : config?.max_squad_size}
              </span>
            </div>
            {isBattle && (
              <div className="flex justify-between py-1.5 border-b" style={{ borderColor: theme.colors.border }}>
                <span style={{ color: theme.colors.textSecondary }}>Match Lineup Size</span>
                <span className="font-mono font-bold" style={{ color: theme.colors.text }}>
                  {config?.match_lineup_size}
                </span>
              </div>
            )}
            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: theme.colors.border }}>
              <span style={{ color: theme.colors.textSecondary }}>Imported Pool</span>
              <span className="font-mono font-bold" style={{ color: theme.colors.text }}>
                {players.length} {isBattle ? 'Fighters' : 'Players'}
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span style={{ color: theme.colors.textSecondary }}>Bid Timer</span>
              <span className="font-mono font-bold" style={{ color: theme.colors.text }}>
                {config?.timer_duration ?? 20}s
              </span>
            </div>
          </div>

          {!isHost && (
            <div
              className="p-3 rounded-xl border text-[11px]"
              style={{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border, color: theme.colors.textSecondary }}
            >
              Waiting for host <strong>{room.host_display_name}</strong> to start the game.
            </div>
          )}
          {isHost && members.length < 2 && (
            <div
              className="p-3 rounded-xl border text-[11px]"
              style={{ backgroundColor: 'rgba(214, 165, 104, 0.12)', borderColor: 'rgba(214, 165, 104, 0.35)', color: '#D6A568' }}
            >
              Share the invitation link above. At least 2 participants must join to enable Start Game.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
