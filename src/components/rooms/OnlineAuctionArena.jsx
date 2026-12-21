import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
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
  Sparkles,
  TrendingUp,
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
import { AuctionResultsDashboard } from '../results/AuctionResultsDashboard';
import { PlayerRevealCeremony } from '../auction/PlayerRevealCeremony';
import { SoldBucketAnimation } from '../auction/SoldBucketAnimation';

const ACTION_FEEDBACK = {
  bid: 'Bid placed!',
  withdraw: 'Withdrew from this lot',
  not_interested: 'Marked Not Interested',
  pause: 'Auction paused',
  resume: 'Auction resumed',
  settle_sold: 'Player marked SOLD',
  settle_unsold: 'Lot settled',
  next_lot: 'Moved to next player',
  end_auction: 'Auction completed',
};

export const OnlineAuctionArena = ({ roomCode, onExitRoom }) => {
  const prefersReducedMotion = useReducedMotion();
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [onlineMemberIds, setOnlineMemberIds] = useState(new Set());
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [activeBucketSettlement, setActiveBucketSettlement] = useState(null);
  const [isNewBidFlash, setIsNewBidFlash] = useState(false);
  const notifyPeersRef = useRef(() => {});
  const clockOffsetMsRef = useRef(0);
  const autoSettleVersionRef = useRef(null);
  const lastAnnouncedLotRef = useRef(null);
  const lastAnimatedSettlementRef = useRef(null);
  const prevBidCountRef = useRef(0);
  const refreshInFlightRef = useRef(false);
  const pendingRefreshRef = useRef(false);

  const refreshState = useCallback(async () => {
    if (refreshInFlightRef.current) {
      pendingRefreshRef.current = true;
      return;
    }
    refreshInFlightRef.current = true;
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
      if (data.serverTime) {
        clockOffsetMsRef.current = new Date(data.serverTime).getTime() - Date.now();
      }
      setSnapshot((prev) => {
        const prevVer = Number(prev?.auctionState?.version || 0);
        const nextVer = Number(data?.auctionState?.version || 0);
        if (prev && prevVer > nextVer && data?.room?.status !== 'completed') {
          return prev;
        }
        return data;
      });
    } catch (err) {
      toast.error(err?.message || 'Failed to sync auction state.');
    } finally {
      refreshInFlightRef.current = false;
      setLoading(false);
      if (pendingRefreshRef.current) {
        pendingRefreshRef.current = false;
        refreshState();
      }
    }
  }, [roomCode, onExitRoom]);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  // Re-sync automatically when browser regains focus, visibility, or network reconnects
  useEffect(() => {
    const handleReconnect = () => {
      if (document.visibilityState === 'hidden') return;
      refreshState();
    };
    window.addEventListener('online', handleReconnect);
    window.addEventListener('focus', handleReconnect);
    document.addEventListener('visibilitychange', handleReconnect);
    return () => {
      window.removeEventListener('online', handleReconnect);
      window.removeEventListener('focus', handleReconnect);
      document.removeEventListener('visibilitychange', handleReconnect);
    };
  }, [refreshState]);

  // Stable room-scoped Realtime Broadcast + Presence subscription (does NOT tear down on JWT refresh)
  useEffect(() => {
    const realtimeTopic = snapshot?.room?.realtime_topic;
    const memberId = snapshot?.currentMemberId;
    if (!realtimeTopic || !memberId) return undefined;

    const sub = subscribeToRoom(realtimeTopic, memberId, {
      roomCode,
      onRoomUpdate: (payload) => {
        if (payload?.auctionState?.version) {
          setSnapshot((prev) => {
            if (!prev) return prev;
            const prevVer = Number(prev?.auctionState?.version || 0);
            if (Number(payload.auctionState.version) > prevVer) {
              return { ...prev, auctionState: payload.auctionState };
            }
            return prev;
          });
        }
        refreshState();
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
  }, [snapshot?.room?.realtime_topic, snapshot?.currentMemberId, roomCode, refreshState]);

  // Lightweight safety resync ONLY while Realtime channel is not SUBSCRIBED
  useEffect(() => {
    if (realtimeConnected || !snapshot?.room?.id) return undefined;
    const fallbackId = setInterval(() => {
      refreshState();
    }, 3000);
    return () => clearInterval(fallbackId);
  }, [realtimeConnected, snapshot?.room?.id, refreshState]);

  // Trigger authoritative SOLD/UNSOLD bucket animation & toast once per unique settlement
  useEffect(() => {
    const settlement = snapshot?.auctionState?.last_settlement;
    if (!settlement?.playerId) return;
    const key = `${settlement.playerId}_${settlement.settledAt || settlement.type}`;
    if (lastAnimatedSettlementRef.current !== key) {
      lastAnimatedSettlementRef.current = key;
      setActiveBucketSettlement(settlement);
    }

    if (settlement.autoSettled && lastAnnouncedLotRef.current !== key) {
      lastAnnouncedLotRef.current = key;
      if (settlement.type === 'unsold') {
        toast.info(`UNSOLD: ${settlement.playerName} received no bids.`);
      } else {
        toast.success(`SOLD: ${settlement.playerName} → ${settlement.teamName} (₹${Number(settlement.price).toFixed(2)} Cr)`);
      }
    }
  }, [snapshot?.auctionState?.last_settlement]);

  // Flash "NEW BID" indicator when bid_count increases
  useEffect(() => {
    const count = Number(snapshot?.auctionState?.bid_count || 0);
    if (count > prevBidCountRef.current) {
      setIsNewBidFlash(true);
      const t = setTimeout(() => setIsNewBidFlash(false), 1400);
      prevBidCountRef.current = count;
      return () => clearTimeout(t);
    }
    prevBidCountRef.current = count;
    return undefined;
  }, [snapshot?.auctionState?.bid_count, snapshot?.auctionState?.current_player_id]);

  // Live synced countdown display derived from server timer_expires_at + server clock offset
  // Triggers server-authoritative auto_settle when deadline expires (works even if host disconnects)
  useEffect(() => {
    const state = snapshot?.auctionState;
    const roomId = snapshot?.room?.id;
    if (!state || !roomId) return undefined;

    const updateClock = () => {
      if (state.phase === 'paused') {
        setSecondsLeft(state.paused_remaining_seconds ?? state.timer_seconds ?? 0);
        return;
      }
      if (state.phase !== 'live' || !state.timer_expires_at) {
        setSecondsLeft(state.timer_seconds ?? 0);
        return;
      }

      const serverNow = Date.now() + clockOffsetMsRef.current;
      const diffMs = new Date(state.timer_expires_at).getTime() - serverNow;
      const remaining = Math.max(0, Math.ceil(diffMs / 1000));
      setSecondsLeft(remaining);

      if (diffMs <= 0 && autoSettleVersionRef.current !== state.version) {
        autoSettleVersionRef.current = state.version;
        auctionRoomAction(roomId, roomCode, 'auto_settle', state.version)
          .then(() => {
            notifyPeersRef.current();
            return refreshState();
          })
          .catch(() => {
            refreshState();
          });
      }
    };

    updateClock();
    const id = setInterval(updateClock, 350);
    return () => clearInterval(id);
  }, [snapshot?.auctionState, snapshot?.room?.id, roomCode, refreshState]);

  const runAction = async (action, expectedVersion = null) => {
    if (!snapshot?.room?.id || busy) return;
    setBusy(true);
    try {
      await auctionRoomAction(snapshot.room.id, roomCode, action, expectedVersion);
      if (ACTION_FEEDBACK[action]) {
        toast.success(ACTION_FEEDBACK[action]);
      }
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
      <div className="min-h-screen bg-[#0B1220] flex flex-col items-center justify-center px-4 py-16 text-center space-y-4 text-[#F8FAFC]">
        <Loader2 className="w-10 h-10 animate-spin text-[#06B6D4]" />
        <p className="text-sm text-[#94A3B8]">Syncing authoritative auction state for Room {roomCode}...</p>
      </div>
    );
  }

  const auctionFormat = config?.auction_format || 'cinema';
  const isIpl = auctionFormat === 'ipl_full' || auctionFormat === 'ipl_quick';
  const minSquadSize = Number(config?.min_squad_size || 1);
  const maxSquadSize = Number(config?.max_squad_size || 8);
  const maxOverseas = isIpl ? Number(config?.max_overseas ?? (auctionFormat === 'ipl_full' ? 8 : 3)) : null;
  const antiSelfBidding = config?.anti_self_bidding ?? true;
  const allowPauseRequests = config?.allow_pause_requests ?? true;
  const phase = auctionState?.phase || 'completed';
  const lotStatuses = auctionState?.lot_participant_statuses || {};
  const myLotStatus = myTeam ? lotStatuses[myTeam.id] || 'active' : 'active';

  const mySoldCount = myTeam
    ? players.filter((p) => p.status === 'sold' && p.sold_to_team_id === myTeam.id).length
    : 0;
  const myOverseasCount = myTeam
    ? players.filter((p) => p.status === 'sold' && p.sold_to_team_id === myTeam.id && p.is_overseas).length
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
  const isOverseasFull = isIpl && Boolean(currentPlayer?.is_overseas) && maxOverseas !== null && myOverseasCount >= maxOverseas;
  const canAffordNext = myTeam ? Number(myTeam.remaining_purse) >= nextBid : false;

  const canBid =
    phase === 'live' &&
    secondsLeft > 0 &&
    Boolean(myTeam) &&
    myLotStatus === 'active' &&
    !(antiSelfBidding && isHoldingHighestBid) &&
    !isSquadFull &&
    !isOverseasFull &&
    canAffordNext &&
    !busy;

  const canWithdrawOrPass =
    phase === 'live' &&
    secondsLeft > 0 &&
    Boolean(myTeam) &&
    myLotStatus === 'active' &&
    !isHoldingHighestBid &&
    !busy;

  let bidDisabledReason = '';
  if (phase === 'paused') bidDisabledReason = `Auction paused${auctionState?.paused_by_name ? ` (${auctionState.paused_by_name})` : ' by host'}`;
  else if (phase === 'lot_settled') bidDisabledReason = 'Waiting for host to advance';
  else if (phase === 'live' && secondsLeft <= 0) bidDisabledReason = 'Timer expired — settling lot...';
  else if (myLotStatus === 'withdrawn') bidDisabledReason = 'You withdrew from this player';
  else if (myLotStatus === 'not_interested') bidDisabledReason = 'Marked Not Interested';
  else if (antiSelfBidding && isHoldingHighestBid) bidDisabledReason = 'You currently hold the highest bid';
  else if (isSquadFull) bidDisabledReason = `Squad full (${maxSquadSize}/${maxSquadSize})`;
  else if (isOverseasFull) bidDisabledReason = `Overseas quota full (${myOverseasCount}/${maxOverseas})`;
  else if (!canAffordNext) bidDisabledReason = `Insufficient purse (need ₹${nextBid.toFixed(2)} Cr)`;

  const pendingPool = players.filter((p) => p.status === 'pending');
  const upcomingPlayers = pendingPool.filter((p) => p.id !== currentPlayer?.id).slice(0, 4);
  const soldPlayers = players.filter((p) => p.status === 'sold');
  const unsoldPlayers = players.filter((p) => p.status === 'unsold');
  const totalLots = players.length || 1;
  const settledCount = soldPlayers.length + unsoldPlayers.length;
  const progressPct = Math.round((settledCount / totalLots) * 100);
  const lastSettlement = auctionState?.last_settlement;

  const timerUrgent = phase === 'live' && secondsLeft <= 5;
  const timerWarning = phase === 'live' && secondsLeft > 5 && secondsLeft <= 10;

  return (
    <div className="min-h-screen bg-[#0B1220] text-[#F8FAFC]">
      <SoldBucketAnimation
        settlement={activeBucketSettlement}
        onDone={() => setActiveBucketSettlement(null)}
      />
      <div className="max-w-[1580px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* TOP HEADER & PROGRESS */}
        <div className="rounded-2xl border border-[#1E3258] bg-[#111C33] px-4 py-3.5 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-xs font-mono font-bold text-white shadow-sm">
                <Gavel className="w-3.5 h-3.5" />
                ROOM {room.room_code}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-heading font-bold uppercase border ${
                  auctionFormat === 'ipl_full'
                    ? 'bg-[#06B6D4]/15 border-[#06B6D4]/40 text-[#06B6D4]'
                    : auctionFormat === 'ipl_quick'
                    ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                    : 'bg-[#8B5CF6]/15 border-[#8B5CF6]/40 text-[#C4B5FD]'
                }`}
              >
                {auctionFormat === 'ipl_full' ? '🏏 IPL Full' : auctionFormat === 'ipl_quick' ? '⚡ IPL Quick' : '🎬 Cinema'}
              </span>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/40 text-xs font-medium text-[#22C55E]">
                <Wifi className="w-3.5 h-3.5" />
                <span>Live Sync</span>
              </span>

              {myTeam && (
                <span
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-heading font-bold"
                  style={{
                    backgroundColor: `${myTeam.color}22`,
                    borderColor: myTeam.color,
                    color: '#F8FAFC',
                  }}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: myTeam.color }} />
                  <span>{myTeam.name}</span>
                  <span className="font-mono text-[11px] text-[#06B6D4]">
                    ₹{Number(myTeam.remaining_purse).toFixed(2)} Cr
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-mono text-[#94A3B8]">
                Lot <strong className="text-[#F8FAFC]">{Math.min(auctionState?.current_lot_index || 1, totalLots)}</strong> / {totalLots}
                {' • '}
                <span className="text-[#22C55E]">{soldPlayers.length} Sold</span>
                {' • '}
                <span className="text-[#F59E0B]">{unsoldPlayers.length} Unsold</span>
              </span>

              <button
                type="button"
                onClick={onExitRoom}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#1E3258] bg-[#172542] text-xs font-heading font-semibold text-[#94A3B8] hover:text-white hover:border-[#2563EB] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Exit View</span>
              </button>
            </div>
          </div>

          <div className="w-full h-1.5 rounded-full bg-[#0B1220] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#06B6D4] to-[#8B5CF6] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* LAST AUTO-SETTLEMENT ANNOUNCEMENT BANNER */}
        <AnimatePresence mode="wait">
          {lastSettlement && phase === 'live' && (
            <motion.div
              key={`${lastSettlement.playerId}_${lastSettlement.settledAt || ''}`}
              initial={prefersReducedMotion ? false : { opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-all shadow-lg"
              style={{
                backgroundColor: lastSettlement.type === 'unsold' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(34, 197, 94, 0.12)',
                borderColor: lastSettlement.type === 'unsold' ? 'rgba(245, 158, 11, 0.55)' : 'rgba(34, 197, 94, 0.55)',
              }}
            >
              <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                {lastSettlement.type === 'unsold' ? (
                  <XCircle className="w-5 h-5 text-[#F59E0B] shrink-0" />
                ) : (
                  <Sparkles className="w-5 h-5 text-[#22C55E] shrink-0" />
                )}
                <span>
                  <strong className={lastSettlement.type === 'unsold' ? 'text-[#F59E0B]' : 'text-[#22C55E]'}>
                    {lastSettlement.type === 'unsold' ? 'PREVIOUS LOT UNSOLD:' : 'PREVIOUS LOT SOLD:'}
                  </strong>{' '}
                  <strong className="text-[#F8FAFC]">{lastSettlement.playerName}</strong>
                  {lastSettlement.type !== 'unsold' && (
                    <>
                      {' → '}
                      <span
                        className="inline-flex items-center gap-1.5 font-bold px-2 py-0.5 rounded-md mx-1"
                        style={{
                          backgroundColor: `${lastSettlement.teamColor}26`,
                          border: `1px solid ${lastSettlement.teamColor}`,
                          color: '#F8FAFC',
                        }}
                      >
                        {lastSettlement.teamName}
                      </span>
                      <span className="font-mono font-bold text-[#22C55E]">
                        ₹{Number(lastSettlement.price).toFixed(2)} Cr
                      </span>
                    </>
                  )}
                </span>
              </div>
              <span className="text-[11px] font-mono text-[#94A3B8]">Auto-settled on timer expiry</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* PAUSE REQUEST APPROVAL BANNER */}
        {auctionState?.pause_requested_by_member_id && phase === 'live' && (
          <div className="rounded-2xl border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-[#F8FAFC]">
              <strong className="text-[#F59E0B]">⏸ Pause Requested</strong> by{' '}
              <strong>{auctionState.pause_requested_by_name}</strong>
              {auctionState.pause_requested_by_team ? ` (${auctionState.pause_requested_by_team})` : ''}.
            </div>
            {isHost ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('approve_pause')}
                  className="px-3 py-1.5 rounded-xl bg-[#22C55E] text-[#0B1220] text-xs font-heading font-bold cursor-pointer"
                >
                  Approve Pause
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('reject_pause')}
                  className="px-3 py-1.5 rounded-xl border border-[#EF4444]/50 bg-[#EF4444]/15 text-[#FCA5A5] text-xs font-heading font-bold cursor-pointer"
                >
                  Reject
                </button>
              </div>
            ) : (
              <span className="text-xs font-mono text-[#F59E0B]">Waiting for host approval...</span>
            )}
          </div>
        )}

        {/* COMPLETED AUCTION RESULTS DASHBOARD */}
        {phase === 'completed' || room.status === 'completed' ? (
          <AuctionResultsDashboard
            title={`Room ${room.room_code} Auction`}
            subtitle={
              auctionFormat === 'ipl_full'
                ? 'IPL Full Auction • Official Results & Squad Audit'
                : auctionFormat === 'ipl_quick'
                ? 'IPL Quick Auction • Official Results & Squad Audit'
                : 'Cinema Auction • Official Results & Universe Breakdown'
            }
            auctionFormat={auctionFormat}
            minSquadSize={minSquadSize}
            maxOverseas={maxOverseas}
            teams={teams.map((t) => ({
              id: t.id,
              name: t.name,
              color: t.color,
              startingPurse: Number(t.starting_purse || 100),
              remainingPurse: Number(t.remaining_purse ?? t.starting_purse ?? 100),
            }))}
            players={players.map((p) => ({
              id: p.id,
              name: p.name,
              role: p.role,
              category: p.category,
              nationality: p.nationality,
              isOverseas: Boolean(p.is_overseas),
              isCapped: p.is_capped !== false,
              auctionSet: p.auction_set || '',
              universe: p.metadata?.universe || '',
              basePrice: Number(p.base_price || 0),
              rating: p.rating,
              status: p.status,
              soldToTeamId: p.sold_to_team_id,
              soldPrice: Number(p.sold_price || 0),
              image: p.metadata?.image || p.metadata?.imageUrl || null,
            }))}
            maxSquadSize={maxSquadSize}
            onReturnHome={onExitRoom}
          />
        ) : phase === 'unsold_ready' ? (
          <div className="rounded-3xl border border-[#F59E0B]/45 bg-[#111C33] p-8 text-center space-y-4 max-w-2xl mx-auto my-8">
            <div className="text-xs font-mono uppercase tracking-widest text-[#F59E0B]">Main Pool Complete</div>
            <h2 className="font-heading font-extrabold text-2xl text-[#F8FAFC]">
              {unsoldPlayers.length} Unsold Player{unsoldPlayers.length === 1 ? '' : 's'} Ready for Accelerated Round
            </h2>
            <p className="text-sm text-[#94A3B8]">
              {isHost
                ? 'Start the Unsold Re-Auction Round to bring unsold lots back, or finish the auction now.'
                : 'Waiting for the host to start the Unsold Round or finalize the auction.'}
            </p>
            {isHost && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('start_unsold_round')}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white text-xs font-heading font-bold uppercase tracking-wider cursor-pointer"
                >
                  Start Unsold Round ({unsoldPlayers.length})
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('end_auction')}
                  className="px-5 py-2.5 rounded-xl border border-[#1E3258] bg-[#172542] text-[#F8FAFC] text-xs font-heading font-bold uppercase tracking-wider cursor-pointer"
                >
                  Finish Auction Now
                </button>
              </div>
            )}
          </div>
        ) : phase === 'reveal' ? (
          <PlayerRevealCeremony
            players={players.map((p) => ({
              id: p.id,
              name: p.name,
              role: p.role,
              category: p.category,
              basePrice: Number(p.base_price || 0),
              image: p.metadata?.image || p.metadata?.imageUrl || null,
            }))}
            revealStartedAt={auctionState?.reveal_started_at}
            batchSeconds={auctionState?.reveal_batch_seconds || 30}
            serverClockOffsetMs={clockOffsetMsRef.current}
            isHost={isHost}
            onRevealComplete={() => runAction('start_live_after_reveal', auctionState?.version)}
            onSkipReveal={() => runAction('skip_reveal', auctionState?.version)}
          />
        ) : (
          /* LIVE AUCTION 3-COLUMN RESPONSIVE GRID */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: PARTICIPATING TEAMS, PURSES & STATUS */}
            <div className="lg:col-span-4 rounded-3xl border border-[#1E3258] bg-[#111C33] p-4 space-y-3 shadow-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#06B6D4]" />
                  <h2 className="font-heading font-bold text-sm uppercase tracking-wider text-[#F8FAFC]">
                    Franchises &amp; Scoreboard
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-[#94A3B8]">Max {maxSquadSize}</span>
              </div>

              <div className="space-y-2.5">
                {teams.map((team) => {
                  const owner = members.find((m) => m.team_id === team.id);
                  const teamSold = players.filter(
                    (p) => p.status === 'sold' && p.sold_to_team_id === team.id
                  );
                  const teamSquadCount = teamSold.length;
                  const teamOverseasCount = teamSold.filter((p) => p.is_overseas).length;
                  const teamIndianCount = teamSquadCount - teamOverseasCount;
                  const isTeamSquadComplete = teamSquadCount >= maxSquadSize;
                  const isTopBidder = highestBidderTeam?.id === team.id;
                  const lotStatus = lotStatuses[team.id] || 'active';
                  const isOnline = owner && (owner.is_self || onlineMemberIds.has(owner.id));

                  let statusLabel = 'Active';
                  let statusBg = 'rgba(6, 182, 212, 0.14)';
                  let statusColor = '#06B6D4';

                  if (isTopBidder) {
                    statusLabel = 'Highest Bidder';
                    statusBg = 'rgba(34, 197, 94, 0.20)';
                    statusColor = '#22C55E';
                  } else if (lotStatus === 'withdrawn') {
                    statusLabel = 'Withdrawn';
                    statusBg = 'rgba(239, 68, 68, 0.18)';
                    statusColor = '#EF4444';
                  } else if (lotStatus === 'not_interested') {
                    statusLabel = 'Not Interested';
                    statusBg = 'rgba(148, 163, 184, 0.16)';
                    statusColor = '#94A3B8';
                  }

                  return (
                    <div
                      key={team.id}
                      className="rounded-2xl border p-3 transition-all"
                      style={{
                        backgroundColor: isTopBidder ? `${team.color}1E` : '#172542',
                        borderColor: isTopBidder ? team.color : '#1E3258',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white/15"
                            style={{ backgroundColor: team.color }}
                          />
                          <div className="min-w-0">
                            <div className="font-heading font-bold text-sm truncate text-[#F8FAFC]">
                              {team.name}
                            </div>
                            <div className="text-[11px] text-[#94A3B8] truncate">
                              {owner ? owner.display_name : 'Unassigned'}{' '}
                              {owner && (
                                <span className={isOnline ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                                  • {isOnline ? 'Online' : 'Away'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <span
                          className="px-2.5 py-0.5 rounded-full text-[10px] font-heading font-bold uppercase shrink-0 border"
                          style={{
                            backgroundColor: statusBg,
                            borderColor: isTopBidder ? '#22C55E' : 'transparent',
                            color: statusColor,
                          }}
                        >
                          {statusLabel}
                        </span>
                      </div>

                      <div className="mt-2 pt-2 border-t border-[#1E3258] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                        <span className="text-[#06B6D4] font-bold">
                          ₹{Number(team.remaining_purse).toFixed(2)} Cr
                        </span>
                        <div className="flex items-center gap-2 text-[#94A3B8]">
                          {isIpl && maxOverseas !== null && (
                            <span className="text-[10px]">
                              🇮🇳 {teamIndianCount} • ✈ <strong className={teamOverseasCount >= maxOverseas ? 'text-[#F59E0B]' : 'text-[#F8FAFC]'}>{teamOverseasCount}/{maxOverseas}</strong>
                            </span>
                          )}
                          <span>
                            Squad: <strong className="text-[#F8FAFC]">{teamSquadCount}</strong>/{maxSquadSize}
                          </span>
                          {isTeamSquadComplete && (
                            <span className="px-1.5 py-0.5 rounded bg-[#22C55E]/20 text-[#22C55E] text-[9px] font-bold">
                              COMPLETE
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Team Collection Bucket Pills */}
                      {teamSquadCount > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {players
                            .filter((p) => p.status === 'sold' && p.sold_to_team_id === team.id)
                            .map((sp) => (
                              <span
                                key={sp.id}
                                className="px-2 py-0.5 rounded-md text-[10px] font-medium truncate max-w-[120px] border"
                                style={{
                                  backgroundColor: `${team.color}20`,
                                  borderColor: `${team.color}66`,
                                  color: '#F8FAFC',
                                }}
                              >
                                {sp.name}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CENTRE: CURRENT PLAYER SPOTLIGHT + TIMER + ACTIONS */}
            <div className="lg:col-span-5 rounded-3xl border border-[#2563EB]/40 bg-[#111C33] p-5 sm:p-6 space-y-5 shadow-xl">
              {phase === 'lot_settled' && auctionState?.last_settlement ? (
                <div className="py-8 text-center space-y-4">
                  {auctionState.last_settlement.type === 'unsold' ? (
                    <>
                      <XCircle className="w-16 h-16 text-[#F59E0B] mx-auto" />
                      <div className="font-heading font-extrabold text-3xl text-[#F59E0B]">UNSOLD</div>
                      <p className="text-sm text-[#94A3B8]">
                        No bids placed for <strong className="text-[#F8FAFC]">{auctionState.last_settlement.playerName}</strong>.
                      </p>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-16 h-16 text-[#22C55E] mx-auto" />
                      <div className="font-heading font-extrabold text-3xl text-[#22C55E]">
                        {auctionState.last_settlement.type === 'last_bidder_base_price'
                          ? 'BASE-PRICE SETTLEMENT'
                          : 'SOLD!'}
                      </div>
                      <p className="text-sm text-[#94A3B8]">
                        <strong className="text-[#F8FAFC]">{auctionState.last_settlement.playerName}</strong> acquired by{' '}
                        <span
                          className="font-bold px-2.5 py-0.5 rounded-md"
                          style={{
                            backgroundColor: `${auctionState.last_settlement.teamColor}25`,
                            color: '#F8FAFC',
                            border: `1px solid ${auctionState.last_settlement.teamColor}`,
                          }}
                        >
                          {auctionState.last_settlement.teamName}
                        </span>{' '}
                        for <strong className="font-mono text-[#22C55E]">₹{Number(auctionState.last_settlement.price).toFixed(2)} Cr</strong>
                      </p>
                    </>
                  )}

                  {isHost ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction('next_lot')}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-heading font-bold text-xs uppercase tracking-wider bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white cursor-pointer disabled:opacity-50 shadow-lg"
                    >
                      <span>Next Player</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <p className="text-xs text-[#94A3B8]">Waiting for host to introduce the next player...</p>
                  )}
                </div>
              ) : currentPlayer ? (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentPlayer.id}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-5"
                  >
                  {/* Player Header + Countdown Timer */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <motion.div
                        initial={prefersReducedMotion ? false : { scale: 0.88, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.25 }}
                        className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#172542] to-[#0B1220] border border-[#2563EB]/40 flex items-center justify-center font-heading font-black text-2xl text-[#06B6D4] shrink-0 overflow-hidden shadow-inner"
                      >
                        {currentPlayer.metadata?.image ? (
                          <img
                            src={currentPlayer.metadata.image}
                            alt={currentPlayer.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          currentPlayer.name.slice(0, 2).toUpperCase()
                        )}
                      </motion.div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 text-[10px] font-mono font-semibold text-[#C4B5FD] uppercase">
                            {currentPlayer.role || currentPlayer.category || 'Player'}
                          </span>
                          {isIpl && currentPlayer.auction_set && (
                            <span className="px-2 py-0.5 rounded-md bg-[#06B6D4]/15 border border-[#06B6D4]/40 text-[10px] font-mono font-semibold text-[#06B6D4]">
                              {currentPlayer.auction_set}
                            </span>
                          )}
                          {isIpl && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border ${
                                currentPlayer.is_overseas
                                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]'
                                  : 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                              }`}
                            >
                              {currentPlayer.is_overseas ? `✈ Overseas (${currentPlayer.nationality || 'OS'})` : `🇮🇳 ${currentPlayer.nationality || 'India'}`}
                            </span>
                          )}
                          {!isIpl && currentPlayer.metadata?.universe && (
                            <span className="px-2 py-0.5 rounded-md bg-[#2563EB]/20 border border-[#2563EB]/40 text-[10px] font-mono font-semibold text-[#93C5FD]">
                              🎬 {currentPlayer.metadata.universe}
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-[#94A3B8]">
                            Base: <strong className="text-[#F8FAFC]">₹{Number(currentPlayer.base_price).toFixed(2)} Cr</strong>
                          </span>
                        </div>
                        <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-[#F8FAFC] truncate mt-1">
                          {currentPlayer.name}
                        </h1>
                        {currentPlayer.category && currentPlayer.role && (
                          <p className="text-xs text-[#94A3B8] truncate">{currentPlayer.category}</p>
                        )}
                      </div>
                    </div>

                    <div
                      className={`px-4 py-2.5 rounded-2xl border text-center shrink-0 transition-colors ${
                        phase === 'paused'
                          ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#F59E0B]'
                          : timerUrgent
                          ? 'bg-[#EF4444]/15 border-[#EF4444] text-[#EF4444] animate-pulse'
                          : timerWarning
                          ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#F59E0B]'
                          : 'bg-[#0B1220] border-[#06B6D4]/50 text-[#06B6D4]'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1 text-[10px] font-mono uppercase opacity-90">
                        <Clock className="w-3 h-3" />
                        <span>{phase === 'paused' ? 'PAUSED' : secondsLeft === 0 ? 'SETTLING' : 'CLOCK'}</span>
                      </div>
                      <div className="font-mono font-black text-2xl sm:text-3xl leading-tight">
                        {secondsLeft}s
                      </div>
                    </div>
                  </div>

                  {/* Current Bid & Highest Bidder */}
                  <div className="rounded-2xl bg-gradient-to-b from-[#0B1220] to-[#172542]/70 border border-[#1E3258] p-5 text-center space-y-2.5 relative">
                    <div className="flex items-center justify-center gap-2 text-[11px] font-heading font-bold uppercase tracking-widest text-[#94A3B8]">
                      <span>{bidCount === 0 ? 'Opening Base Price' : 'Current Highest Bid'}</span>
                      {isNewBidFlash && bidCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#22C55E]/20 border border-[#22C55E] text-[#22C55E] text-[10px] font-mono animate-pulse">
                          NEW BID!
                        </span>
                      )}
                    </div>
                    <motion.div
                      key={`${currentPlayer.id}_${currentBid}`}
                      initial={prefersReducedMotion ? false : { scale: 0.92, opacity: 0.7 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                      className="font-mono font-black text-4xl sm:text-5xl text-[#F8FAFC] tracking-tight"
                    >
                      ₹{currentBid.toFixed(2)} Cr
                    </motion.div>

                    {highestBidderTeam ? (
                      <motion.div
                        key={highestBidderTeam.id}
                        initial={prefersReducedMotion ? false : { scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs font-heading font-bold shadow-sm"
                        style={{
                          backgroundColor: `${highestBidderTeam.color}28`,
                          borderColor: highestBidderTeam.color,
                          color: '#F8FAFC',
                        }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: highestBidderTeam.color }}
                        />
                        <span>{highestBidderTeam.name}</span>
                        <span className="text-[10px] font-mono uppercase text-[#22C55E]">Leading</span>
                      </motion.div>
                    ) : (
                      <div className="text-xs text-[#94A3B8] italic">
                        No bids yet — auto-marks UNSOLD if timer reaches 0s
                      </div>
                    )}

                    <div className="pt-2 border-t border-[#1E3258] flex items-center justify-center gap-2 text-[11px] font-mono text-[#06B6D4]">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>{tierLabel}</span>
                    </div>
                  </div>

                  {/* THREE CLEAR PARTICIPANT ACTIONS: BID / WITHDRAW / NOT INTERESTED */}
                  <div className="space-y-3">
                    <motion.button
                      type="button"
                      whileHover={canBid && !prefersReducedMotion ? { scale: 1.01, y: -1 } : undefined}
                      whileTap={canBid && !prefersReducedMotion ? { scale: 0.98 } : undefined}
                      disabled={!canBid}
                      onClick={() => runAction('bid', auctionState?.version)}
                      className="w-full py-4 px-5 rounded-2xl font-heading font-extrabold text-base sm:text-lg uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer bg-gradient-to-r from-[#2563EB] to-[#06B6D4] hover:from-[#1D4ED8] hover:to-[#0891B2] text-white shadow-lg shadow-[#2563EB]/25 disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none"
                    >
                      <Gavel className="w-5 h-5" />
                      <span>
                        {bidCount === 0
                          ? `BID BASE PRICE ₹${nextBid.toFixed(2)} Cr`
                          : `BID ₹${nextBid.toFixed(2)} Cr`}
                      </span>
                    </motion.button>

                    {bidDisabledReason && (
                      <div className="text-center text-xs text-[#F59E0B] font-medium">
                        {bidDisabledReason}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <motion.button
                        type="button"
                        whileHover={canWithdrawOrPass && !prefersReducedMotion ? { scale: 1.01 } : undefined}
                        whileTap={canWithdrawOrPass && !prefersReducedMotion ? { scale: 0.98 } : undefined}
                        disabled={!canWithdrawOrPass}
                        onClick={() => runAction('withdraw')}
                        className="py-3 px-4 rounded-xl border border-[#EF4444]/60 bg-[#EF4444]/15 hover:bg-[#EF4444]/25 text-[#FCA5A5] hover:text-white font-heading font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Hand className="w-4 h-4 text-[#EF4444]" />
                        <span>Withdraw</span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={canWithdrawOrPass && !prefersReducedMotion ? { scale: 1.01 } : undefined}
                        whileTap={canWithdrawOrPass && !prefersReducedMotion ? { scale: 0.98 } : undefined}
                        disabled={!canWithdrawOrPass}
                        onClick={() => runAction('not_interested')}
                        className="py-3 px-4 rounded-xl border border-[#334155] bg-[#1E293B] hover:bg-[#334155] text-[#CBD5E1] hover:text-white font-heading font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Ban className="w-4 h-4 text-[#94A3B8]" />
                        <span>Not Interested</span>
                      </motion.button>
                    </div>
                  </div>
                  </motion.div>
                </AnimatePresence>
              ) : null}
            </div>

            {/* RIGHT: HOST CONTROLS, UP NEXT & REMAINING POOL */}
            <div className="lg:col-span-3 space-y-4">
              {!isHost && allowPauseRequests && phase === 'live' && !auctionState?.pause_requested_by_member_id && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('request_pause')}
                  className="w-full py-2.5 px-4 rounded-2xl border border-[#F59E0B]/45 bg-[#F59E0B]/10 hover:bg-[#F59E0B]/20 text-[#F59E0B] text-xs font-heading font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Request Pause (Host Approval)</span>
                </button>
              )}

              {isHost && (
                <div className="rounded-3xl border border-[#8B5CF6]/45 bg-[#111C33] p-4 space-y-3 shadow-lg">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-heading font-bold uppercase tracking-wider text-[#C4B5FD]">
                      <Crown className="w-4 h-4 text-[#F59E0B]" />
                      <span>Host Controls</span>
                    </div>
                    <span className="text-[10px] font-mono text-[#94A3B8]">Auto-settle ON</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy || phase === 'lot_settled'}
                      onClick={() => runAction(phase === 'paused' ? 'resume' : 'pause')}
                      className="py-2 px-3 rounded-xl border border-[#1E3258] bg-[#172542] hover:border-[#F59E0B] text-xs font-heading font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
                    >
                      {phase === 'paused' ? (
                        <Play className="w-3.5 h-3.5 text-[#22C55E]" />
                      ) : (
                        <Pause className="w-3.5 h-3.5 text-[#F59E0B]" />
                      )}
                      <span>{phase === 'paused' ? 'Resume' : 'Pause'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy || !highestBidderTeam || phase === 'lot_settled'}
                      onClick={() => runAction('settle_sold')}
                      className="py-2 px-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-[#0B1220] text-xs font-heading font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
                    >
                      <Gavel className="w-3.5 h-3.5" />
                      <span>SOLD!</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy || phase === 'lot_settled'}
                    onClick={() => runAction('settle_unsold')}
                    className="w-full py-2 px-3 rounded-xl border border-[#1E3258] bg-[#172542] hover:border-[#F59E0B] text-xs font-heading font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
                  >
                    {bidCount > 0 ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>Settle @ Base (₹{Number(currentPlayer?.base_price || 0).toFixed(2)} Cr)</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-3.5 h-3.5 text-[#94A3B8]" />
                        <span>Mark Unsold</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction('end_auction')}
                    className="w-full py-2 px-3 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#FCA5A5] text-xs font-heading font-bold cursor-pointer disabled:opacity-40 transition-colors"
                  >
                    End Auction
                  </button>
                </div>
              )}

              {/* Up Next Preview */}
              {upcomingPlayers.length > 0 && (
                <div className="rounded-3xl border border-[#1E3258] bg-[#111C33] p-4 space-y-2.5 shadow-lg">
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading font-bold text-xs uppercase tracking-wider text-[#06B6D4]">
                      Up Next
                    </h3>
                    <span className="text-[11px] font-mono text-[#94A3B8]">
                      Next {upcomingPlayers.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {upcomingPlayers.map((p, idx) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 rounded-xl bg-[#172542] border border-[#1E3258] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#F8FAFC] truncate">
                            {idx + 1}. {p.name}
                          </div>
                          <div className="text-[10px] text-[#94A3B8] truncate">
                            {p.role || p.category || 'Player'}
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-[#06B6D4] shrink-0">
                          ₹{Number(p.base_price).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Authoritative Remaining Player Pool */}
              <div className="rounded-3xl border border-[#1E3258] bg-[#111C33] p-4 space-y-3 shadow-lg">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading font-bold text-xs uppercase tracking-wider text-[#F8FAFC]">
                    Remaining Pool ({pendingPool.length})
                  </h3>
                  <span className="text-[11px] font-mono text-[#94A3B8]">
                    {soldPlayers.length} Sold • {unsoldPlayers.length} Unsold
                  </span>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                  {pendingPool.map((p) => {
                    const isCurrent = p.id === currentPlayer?.id;
                    return (
                      <div
                        key={p.id}
                        className="px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: isCurrent ? 'rgba(37, 99, 235, 0.18)' : '#172542',
                          borderColor: isCurrent ? '#2563EB' : '#1E3258',
                        }}
                      >
                        <span className="truncate font-semibold">
                          {isCurrent ? '▶ ' : ''}
                          {p.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#06B6D4] shrink-0">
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
    </div>
  );
};
