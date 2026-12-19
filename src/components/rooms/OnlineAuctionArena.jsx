import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Gavel,
  Hand,
  Ban,
  Crown,
  Pause,
  Play,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  Wifi,
  Trophy,
  Loader2,
  LogOut,
  AlertTriangle,
} from 'lucide-react';
import {
  auctionRoomAction,
  fetchRoomSnapshot,
  saveActiveRoomCode,
  saveMemberToken,
  subscribeToRoom,
  syncUrlRoomCode,
} from '../../services/roomService';
import { getProgressiveIncrement, getProgressiveTierLabel } from '../../services/auctionEngine';

export const OnlineAuctionArena = ({ roomCode, onExitRoom }) => {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [onlineMemberIds, setOnlineMemberIds] = useState(new Set());
  const [secondsLeft, setSecondsLeft] = useState(0);
  const notifyPeersRef = useRef(() => {});

  const refreshState = useCallback(async () => {
    try {
      const data = await fetchRoomSnapshot(roomCode);
      if (!data) {
        toast.error('Room session expired or closed.');
        saveMemberToken(roomCode, null);
        saveActiveRoomCode(null);
        syncUrlRoomCode(null);
        onExitRoom?.();
        return;
      }
      setSnapshot(data);
    } catch (err) {
      toast.error(err?.message || 'Failed to sync auction state.');
    } finally {
      setLoading(false);
    }
  }, [roomCode, onExitRoom]);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  // Re-sync automatically when browser regains focus or network reconnects
  useEffect(() => {
    const handleReconnect = () => {
      refreshState();
    };
    window.addEventListener('online', handleReconnect);
    window.addEventListener('focus', handleReconnect);
    return () => {
      window.removeEventListener('online', handleReconnect);
      window.removeEventListener('focus', handleReconnect);
    };
  }, [refreshState]);

  // Private Realtime Broadcast + Presence subscription
  useEffect(() => {
    const realtimeTopic = snapshot?.room?.realtime_topic;
    const memberId = snapshot?.currentMemberId;
    if (!realtimeTopic || !memberId) return undefined;

    const sub = subscribeToRoom(realtimeTopic, memberId, {
      roomCode,
      realtimeJwt: snapshot?.realtimeJwt,
      onRoomUpdate: () => {
        refreshState();
      },
      onPresenceSync: (ids) => {
        setOnlineMemberIds(ids);
      },
    });

    notifyPeersRef.current = sub.notifyPeers;
    return () => {
      notifyPeersRef.current = () => {};
      sub.unsubscribe();
    };
  }, [snapshot?.room?.realtime_topic, snapshot?.currentMemberId, snapshot?.realtimeJwt, roomCode, refreshState]);

  // Live synced countdown display derived from server timer_expires_at
  useEffect(() => {
    const state = snapshot?.auctionState;
    if (!state) return undefined;

    const updateClock = () => {
      if (state.phase !== 'live' || !state.timer_expires_at) {
        setSecondsLeft(state.timer_seconds ?? 0);
        return;
      }
      const diffMs = new Date(state.timer_expires_at).getTime() - Date.now();
      setSecondsLeft(Math.max(0, Math.ceil(diffMs / 1000)));
    };

    updateClock();
    const id = setInterval(updateClock, 500);
    return () => clearInterval(id);
  }, [snapshot?.auctionState]);

  const runAction = async (action, expectedVersion = null) => {
    if (!snapshot?.room?.id || busy) return;
    setBusy(true);
    try {
      await auctionRoomAction(snapshot.room.id, roomCode, action, expectedVersion);
      notifyPeersRef.current();
      await refreshState();
    } catch (err) {
      toast.error(err?.message || `Action "${action}" failed`);
      await refreshState();
    } finally {
      setBusy(false);
    }
  };

  const auctionState = snapshot?.auctionState;
  const room = snapshot?.room;
  const teams = snapshot?.teams || [];
  const members = snapshot?.members || [];
  const players = snapshot?.players || [];
  const config = snapshot?.config || {};

  const isHost = Boolean(room?.is_host);
  const currentMember = members.find((m) => m.id === snapshot?.currentMemberId || m.is_self);
  const myTeam = teams.find((t) => t.id === currentMember?.team_id);

  const currentPlayer = useMemo(
    () => players.find((p) => p.id === auctionState?.current_player_id) || null,
    [players, auctionState?.current_player_id]
  );

  const highestBidderTeam = useMemo(
    () => teams.find((t) => t.id === auctionState?.highest_bidder_team_id) || null,
    [teams, auctionState?.highest_bidder_team_id]
  );

  if (loading || !snapshot) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-3 text-[#EDF2F3]">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-[#C5A46D]" />
        <p className="text-sm text-[#B6C5B5]">Syncing authoritative auction state for Room {roomCode}...</p>
      </div>
    );
  }

  const maxSquadSize = Number(config?.max_squad_size || 8);
  const antiSelfBidding = config?.anti_self_bidding ?? true;
  const phase = auctionState?.phase || 'completed';
  const lotStatuses = auctionState?.lot_participant_statuses || {};
  const myLotStatus = myTeam ? lotStatuses[myTeam.id] || 'active' : 'active';

  const mySoldCount = myTeam
    ? players.filter((p) => p.status === 'sold' && p.sold_to_team_id === myTeam.id).length
    : 0;

  const currentBid = Number(auctionState?.current_bid || currentPlayer?.base_price || 0);
  const bidCount = Number(auctionState?.bid_count || 0);
  const nextBid =
    bidCount === 0
      ? Number(currentPlayer?.base_price || 1)
      : Number((currentBid + getProgressiveIncrement(currentBid)).toFixed(2));
  const tierLabel = getProgressiveTierLabel(currentBid);

  const isHoldingHighestBid = Boolean(myTeam && highestBidderTeam && myTeam.id === highestBidderTeam.id);
  const isSquadFull = mySoldCount >= maxSquadSize;
  const canAffordNext = myTeam ? Number(myTeam.remaining_purse) >= nextBid : false;

  const canBid =
    phase === 'live' &&
    Boolean(myTeam) &&
    myLotStatus === 'active' &&
    !(antiSelfBidding && isHoldingHighestBid) &&
    !isSquadFull &&
    canAffordNext &&
    !busy;

  const canWithdrawOrPass =
    phase === 'live' &&
    Boolean(myTeam) &&
    myLotStatus === 'active' &&
    !isHoldingHighestBid &&
    !busy;

  let bidDisabledReason = '';
  if (phase === 'paused') bidDisabledReason = 'Auction paused by host';
  else if (phase === 'lot_settled') bidDisabledReason = 'Waiting for host to advance';
  else if (myLotStatus === 'withdrawn') bidDisabledReason = 'You withdrew from this player';
  else if (myLotStatus === 'not_interested') bidDisabledReason = 'Marked Not Interested';
  else if (antiSelfBidding && isHoldingHighestBid) bidDisabledReason = 'You hold the highest bid';
  else if (isSquadFull) bidDisabledReason = `Squad full (${maxSquadSize}/${maxSquadSize})`;
  else if (!canAffordNext) bidDisabledReason = `Insufficient purse (need ₹${nextBid.toFixed(2)} Cr)`;

  const pendingPool = players.filter((p) => p.status === 'pending');
  const soldPlayers = players.filter((p) => p.status === 'sold');
  const unsoldPlayers = players.filter((p) => p.status === 'unsold');

  return (
    <div className="max-w-[1550px] mx-auto px-4 sm:px-6 py-5 space-y-5 text-[#F5F0E5]">
      {/* Top Status Bar */}
      <div className="rounded-2xl border border-[#35574B] bg-[#193B33] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#102C27] border border-[#35574B] text-xs font-mono font-bold text-[#C5A46D]">
            <Gavel className="w-3.5 h-3.5" />
            ROOM {room.room_code}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#B6C5B5]">
            <Wifi className="w-3.5 h-3.5 text-[#58B68C]" />
            <span>Live Sync Active</span>
          </span>
          {myTeam && (
            <span
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-heading font-bold"
              style={{
                backgroundColor: `${myTeam.color}22`,
                borderColor: myTeam.color,
                color: '#F5F0E5',
              }}
            >
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: myTeam.color }} />
              <span>{myTeam.name}</span>
              <span className="font-mono text-[11px] opacity-90">₹{Number(myTeam.remaining_purse).toFixed(2)} Cr</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono text-[#B6C5B5]">
            Lot #{auctionState?.current_lot_index || 1} • {pendingPool.length} Remaining
          </span>
          <button
            type="button"
            onClick={onExitRoom}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#35574B] bg-[#102C27] text-xs font-heading font-semibold text-[#B6C5B5] hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit View</span>
          </button>
        </div>
      </div>

      {/* COMPLETED AUCTION SUMMARY */}
      {phase === 'completed' || room.status === 'completed' ? (
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#C5A46D]/40 bg-[#193B33] p-6 sm:p-8 text-center space-y-2">
            <Trophy className="w-10 h-10 text-[#C5A46D] mx-auto" />
            <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-[#F5F0E5]">
              Auction Complete
            </h1>
            <p className="text-xs sm:text-sm text-[#B6C5B5]">
              {soldPlayers.length} Sold • {unsoldPlayers.length} Unsold • Player ratings are now revealed.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((team) => {
              const squad = soldPlayers.filter((p) => p.sold_to_team_id === team.id);
              const spent = Number(team.starting_purse) - Number(team.remaining_purse);
              return (
                <div
                  key={team.id}
                  className="rounded-2xl border bg-[#193B33] p-4 space-y-3"
                  style={{ borderColor: team.color }}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: team.color }} />
                      <h3 className="font-heading font-bold text-base text-[#F5F0E5]">{team.name}</h3>
                    </div>
                    <span className="font-mono text-xs text-[#C5A46D]">
                      {squad.length}/{maxSquadSize}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs font-mono text-[#B6C5B5]">
                    <span>Spent: ₹{spent.toFixed(2)} Cr</span>
                    <span>Left: ₹{Number(team.remaining_purse).toFixed(2)} Cr</span>
                  </div>
                  <div className="space-y-1.5 pt-2 border-t border-[#35574B]">
                    {squad.length === 0 ? (
                      <div className="text-xs text-[#B6C5B5] italic">No players acquired</div>
                    ) : (
                      squad.map((p) => (
                        <div key={p.id} className="flex items-center justify-between text-xs">
                          <span className="truncate">{p.name}</span>
                          <span className="font-mono text-[#C5A46D] shrink-0">
                            ₹{Number(p.sold_price).toFixed(2)} Cr
                            {p.rating != null ? ` • OVR ${p.rating}` : ''}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* LIVE AUCTION 3-COLUMN RESPONSIVE GRID */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: PARTICIPATING TEAMS, PURSES & STATUS */}
          <div className="lg:col-span-4 rounded-3xl border border-[#35574B] bg-[#193B33] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#C5A46D]" />
                <h2 className="font-heading font-bold text-sm uppercase tracking-wider text-[#F5F0E5]">
                  Franchises &amp; Status
                </h2>
              </div>
              <span className="text-[11px] font-mono text-[#B6C5B5]">Cap: {maxSquadSize}</span>
            </div>

            <div className="space-y-2.5">
              {teams.map((team) => {
                const owner = members.find((m) => m.team_id === team.id);
                const teamSquadCount = players.filter(
                  (p) => p.status === 'sold' && p.sold_to_team_id === team.id
                ).length;
                const isTopBidder = highestBidderTeam?.id === team.id;
                const lotStatus = lotStatuses[team.id] || 'active';
                const isOnline = owner && (owner.is_self || onlineMemberIds.has(owner.id));

                let statusLabel = 'Active';
                let statusBg = 'rgba(88, 182, 140, 0.16)';
                let statusColor = '#58B68C';

                if (isTopBidder) {
                  statusLabel = 'Highest Bidder';
                  statusBg = `${team.color}30`;
                  statusColor = '#F5F0E5';
                } else if (lotStatus === 'withdrawn') {
                  statusLabel = 'Withdrawn';
                  statusBg = 'rgba(216, 120, 120, 0.16)';
                  statusColor = '#D87878';
                } else if (lotStatus === 'not_interested') {
                  statusLabel = 'Not Interested';
                  statusBg = 'rgba(182, 197, 181, 0.15)';
                  statusColor = '#B6C5B5';
                }

                return (
                  <div
                    key={team.id}
                    className="rounded-2xl border p-3 transition-all"
                    style={{
                      backgroundColor: isTopBidder ? `${team.color}18` : '#244A40',
                      borderColor: isTopBidder ? team.color : '#35574B',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: team.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-heading font-bold text-sm truncate text-[#F5F0E5]">
                            {team.name}
                          </div>
                          <div className="text-[11px] text-[#B6C5B5] truncate">
                            {owner ? owner.display_name : 'Unassigned'}{' '}
                            {owner && (isOnline ? '• Online' : '• Offline')}
                          </div>
                        </div>
                      </div>

                      <span
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-heading font-bold uppercase shrink-0 border"
                        style={{
                          backgroundColor: statusBg,
                          borderColor: isTopBidder ? team.color : 'transparent',
                          color: statusColor,
                        }}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    <div className="mt-2 pt-2 border-t border-[#35574B]/70 flex items-center justify-between text-xs font-mono">
                      <span className="text-[#C5A46D] font-bold">
                        Purse: ₹{Number(team.remaining_purse).toFixed(2)} Cr
                      </span>
                      <span className="text-[#B6C5B5]">
                        Squad: {teamSquadCount}/{maxSquadSize}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* CENTRE: CURRENT PLAYER SPOTLIGHT + BID / WITHDRAW / NOT INTERESTED */}
          <div className="lg:col-span-5 rounded-3xl border border-[#35574B] bg-[#193B33] p-5 sm:p-6 space-y-5">
            {phase === 'lot_settled' && auctionState?.last_settlement ? (
              <div className="py-8 text-center space-y-4">
                {auctionState.last_settlement.type === 'unsold' ? (
                  <>
                    <XCircle className="w-14 h-14 text-[#D77A54] mx-auto" />
                    <div className="font-heading font-extrabold text-3xl text-[#D77A54]">UNSOLD</div>
                    <p className="text-sm text-[#B6C5B5]">
                      No bids placed for <strong className="text-[#F5F0E5]">{auctionState.last_settlement.playerName}</strong>.
                    </p>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-14 h-14 text-[#58B68C] mx-auto" />
                    <div className="font-heading font-extrabold text-3xl text-[#C5A46D]">
                      {auctionState.last_settlement.type === 'last_bidder_base_price'
                        ? 'BASE-PRICE SETTLEMENT'
                        : 'SOLD!'}
                    </div>
                    <p className="text-sm text-[#B6C5B5]">
                      <strong className="text-[#F5F0E5]">{auctionState.last_settlement.playerName}</strong> acquired by{' '}
                      <span
                        className="font-bold px-2 py-0.5 rounded-md"
                        style={{
                          backgroundColor: `${auctionState.last_settlement.teamColor}25`,
                          color: '#F5F0E5',
                          border: `1px solid ${auctionState.last_settlement.teamColor}`,
                        }}
                      >
                        {auctionState.last_settlement.teamName}
                      </span>{' '}
                      for <strong className="font-mono text-[#C5A46D]">₹{Number(auctionState.last_settlement.price).toFixed(2)} Cr</strong>
                    </p>
                  </>
                )}

                {isHost ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction('next_lot')}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider bg-[#C5A46D] text-[#102C27] cursor-pointer disabled:opacity-50"
                  >
                    <span>Next Player</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <p className="text-xs text-[#B6C5B5]">Waiting for host to introduce the next player...</p>
                )}
              </div>
            ) : currentPlayer ? (
              <>
                {/* Player Header + Timer */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-16 h-16 rounded-2xl bg-[#244A40] border border-[#35574B] flex items-center justify-center font-heading font-black text-2xl text-[#C5A46D] shrink-0 overflow-hidden">
                      {currentPlayer.metadata?.image ? (
                        <img
                          src={currentPlayer.metadata.image}
                          alt={currentPlayer.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        currentPlayer.name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#244A40] text-[10px] font-mono text-[#C5A46D] uppercase">
                          {currentPlayer.role || currentPlayer.category || 'Player'}
                        </span>
                        <span className="text-[11px] font-mono text-[#B6C5B5]">
                          Base: ₹{Number(currentPlayer.base_price).toFixed(2)} Cr
                        </span>
                      </div>
                      <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-[#F5F0E5] truncate mt-1">
                        {currentPlayer.name}
                      </h1>
                    </div>
                  </div>

                  <div className="px-3 py-2 rounded-2xl bg-[#102C27] border border-[#35574B] text-center shrink-0">
                    <div className="flex items-center justify-center gap-1 text-[10px] font-mono text-[#B6C5B5]">
                      <Clock className="w-3 h-3" />
                      <span>{phase === 'paused' ? 'PAUSED' : 'TIMER'}</span>
                    </div>
                    <div className="font-mono font-bold text-xl text-[#C5A46D]">{secondsLeft}s</div>
                  </div>
                </div>

                {/* Current Bid & Highest Bidder */}
                <div className="rounded-2xl bg-[#102C27] border border-[#35574B] p-5 text-center space-y-2">
                  <div className="text-[11px] font-heading font-bold uppercase tracking-widest text-[#B6C5B5]">
                    {bidCount === 0 ? 'Opening Base Price' : 'Current Highest Bid'}
                  </div>
                  <div className="font-mono font-black text-4xl sm:text-5xl text-[#F5F0E5]">
                    ₹{currentBid.toFixed(2)} Cr
                  </div>

                  {highestBidderTeam ? (
                    <div
                      className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs font-heading font-bold"
                      style={{
                        backgroundColor: `${highestBidderTeam.color}25`,
                        borderColor: highestBidderTeam.color,
                        color: '#F5F0E5',
                      }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: highestBidderTeam.color }}
                      />
                      <span>{highestBidderTeam.name}</span>
                      <span className="text-[10px] font-mono uppercase opacity-80">Leading</span>
                    </div>
                  ) : (
                    <div className="text-xs text-[#B6C5B5] italic">No bids placed yet</div>
                  )}

                  <div className="pt-2 border-t border-[#35574B]/60 text-[11px] font-mono text-[#B6C5B5]">
                    {tierLabel}
                  </div>
                </div>

                {/* THREE CLEAR PARTICIPANT ACTIONS: BID / WITHDRAW / NOT INTERESTED */}
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={!canBid}
                    onClick={() => runAction('bid', auctionState?.version)}
                    className="w-full py-4 px-5 rounded-2xl font-heading font-extrabold text-base sm:text-lg uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-lg"
                    style={{
                      backgroundColor: myTeam?.color || '#C5A46D',
                      color: '#101418',
                    }}
                  >
                    <Gavel className="w-5 h-5" />
                    <span>{bidCount === 0 ? `BID BASE PRICE ₹${nextBid.toFixed(2)} Cr` : `BID ₹${nextBid.toFixed(2)} Cr`}</span>
                  </button>

                  {bidDisabledReason && (
                    <div className="text-center text-xs text-[#B6C5B5]">{bidDisabledReason}</div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={!canWithdrawOrPass}
                      onClick={() => runAction('withdraw')}
                      className="py-3 px-4 rounded-xl border border-[#D77A54]/60 bg-[#D77A54]/15 hover:bg-[#D77A54]/25 text-[#F5F0E5] font-heading font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Hand className="w-4 h-4 text-[#D77A54]" />
                      <span>Withdraw</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canWithdrawOrPass}
                      onClick={() => runAction('not_interested')}
                      className="py-3 px-4 rounded-xl border border-[#35574B] bg-[#244A40] hover:bg-[#2F5D50] text-[#F5F0E5] font-heading font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Ban className="w-4 h-4 text-[#B6C5B5]" />
                      <span>Not Interested</span>
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </div>

          {/* RIGHT: HOST CONTROLS & REMAINING POOL */}
          <div className="lg:col-span-3 space-y-4">
            {isHost && (
              <div className="rounded-3xl border border-[#C5A46D]/40 bg-[#193B33] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-heading font-bold uppercase tracking-wider text-[#C5A46D]">
                  <Crown className="w-4 h-4" />
                  <span>Host Controls</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || phase === 'lot_settled'}
                    onClick={() => runAction(phase === 'paused' ? 'resume' : 'pause')}
                    className="py-2 px-3 rounded-xl border border-[#35574B] bg-[#244A40] text-xs font-heading font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {phase === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    <span>{phase === 'paused' ? 'Resume' : 'Pause'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy || !highestBidderTeam || phase === 'lot_settled'}
                    onClick={() => runAction('settle_sold')}
                    className="py-2 px-3 rounded-xl bg-[#58B68C] text-[#102C27] text-xs font-heading font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Gavel className="w-3.5 h-3.5" />
                    <span>SOLD!</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy || phase === 'lot_settled'}
                  onClick={() => runAction('settle_unsold')}
                  className="w-full py-2 px-3 rounded-xl border border-[#35574B] bg-[#102C27] text-xs font-heading font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {bidCount > 0 ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-[#D77A54]" />
                      <span>Settle @ Base Price (₹{Number(currentPlayer?.base_price || 0).toFixed(2)} Cr)</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-[#B6C5B5]" />
                      <span>Mark Unsold</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('end_auction')}
                  className="w-full py-2 px-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-xs font-heading font-bold cursor-pointer disabled:opacity-40"
                >
                  End Auction
                </button>
              </div>
            )}

            {/* Authoritative Remaining Player Pool */}
            <div className="rounded-3xl border border-[#35574B] bg-[#193B33] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-heading font-bold text-xs uppercase tracking-wider text-[#F5F0E5]">
                  Remaining Pool ({pendingPool.length})
                </h3>
                <span className="text-[11px] font-mono text-[#B6C5B5]">
                  {soldPlayers.length} Sold • {unsoldPlayers.length} Unsold
                </span>
              </div>

              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {pendingPool.map((p) => {
                  const isCurrent = p.id === currentPlayer?.id;
                  return (
                    <div
                      key={p.id}
                      className="px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: isCurrent ? '#102C27' : '#244A40',
                        borderColor: isCurrent ? '#C5A46D' : '#35574B',
                      }}
                    >
                      <span className="truncate font-semibold">
                        {isCurrent ? '▶ ' : ''}
                        {p.name}
                      </span>
                      <span className="font-mono text-[11px] text-[#C5A46D] shrink-0">
                        ₹{Number(p.base_price).toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
