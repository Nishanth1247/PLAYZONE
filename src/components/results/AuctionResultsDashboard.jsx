import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  Trophy,
  Crown,
  Download,
  Printer,
  Home,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Users,
  Gavel,
  Sparkles,
  BarChart3,
  XCircle,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { toast } from 'sonner';

const escapeCsv = (val) => {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const AuctionResultsDashboard = ({
  title = 'Auction Results',
  subtitle = 'Official Completed Auction Summary',
  auctionFormat = 'cinema',
  minSquadSize = 1,
  minRatedPlayers = 0,
  winnerMethod = 'total_points',
  maxOverseas = null,
  teams = [],
  players = [],
  maxSquadSize = 8,
  currency = { symbol: '₹', unit: 'Cr' },
  onReturnHome,
  onNewAuction,
  extraActions = null,
}) => {
  const isIpl = auctionFormat === 'ipl_full' || auctionFormat === 'ipl_quick';
  const prefersReducedMotion = useReducedMotion();
  const [expandedTeamIds, setExpandedTeamIds] = useState(() => new Set(teams.map((t) => t.id)));
  const [showUnsold, setShowUnsold] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion) return;
    confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 } });
  }, [prefersReducedMotion]);

  const fmt = (val) => `${currency.symbol}${Number(val || 0).toFixed(2)} ${currency.unit}`.trim();

  const soldPlayers = useMemo(
    () => players.filter((p) => p.status === 'sold'),
    [players]
  );
  const unsoldPlayers = useMemo(
    () => players.filter((p) => p.status === 'unsold'),
    [players]
  );

  const highestBids = useMemo(
    () =>
      [...soldPlayers].sort((a, b) => Number(b.soldPrice || 0) - Number(a.soldPrice || 0)),
    [soldPlayers]
  );

  const highestSale = highestBids[0] || null;
  const highestBuyer = highestSale
    ? teams.find((t) => t.id === highestSale.soldToTeamId) || null
    : null;

  const totalAuctionValue = useMemo(
    () => soldPlayers.reduce((sum, p) => sum + Number(p.soldPrice || 0), 0),
    [soldPlayers]
  );

  const hasRatings = useMemo(
    () => soldPlayers.some((p) => p.rating !== null && p.rating !== undefined && !Number.isNaN(Number(p.rating))),
    [soldPlayers]
  );

  const teamRows = useMemo(() => {
    const rows = teams.map((team) => {
      const squad = soldPlayers.filter((p) => p.soldToTeamId === team.id);
      const totalSpent = squad.reduce((s, p) => s + Number(p.soldPrice || 0), 0);
      const remainingPurse =
        team.remainingPurse !== undefined && team.remainingPurse !== null
          ? Number(team.remainingPurse)
          : Math.max(0, Number(team.startingPurse || 100) - totalSpent);
      const ratedSquad = squad.filter(
        (p) => p.rating !== null && p.rating !== undefined && !Number.isNaN(Number(p.rating))
      );
      const totalRating = ratedSquad.reduce((s, p) => s + Number(p.rating), 0);
      const averageRating = ratedSquad.length > 0 ? totalRating / ratedSquad.length : 0;
      const overseasCount = squad.filter((p) => Boolean(p.isOverseas)).length;
      const indianCount = squad.length - overseasCount;
      const remainingSlots = Math.max(0, maxSquadSize - squad.length);
      const meetsMinSquad = squad.length >= minSquadSize;
      const meetsMinRated = minRatedPlayers <= 0 || ratedSquad.length >= minRatedPlayers;
      const isEligible = meetsMinSquad && meetsMinRated;
      const ineligibleReasons = [];
      if (!meetsMinSquad) {
        ineligibleReasons.push(`Purchased ${squad.length}/${minSquadSize} minimum required players`);
      }
      if (!meetsMinRated) {
        ineligibleReasons.push(`Only ${ratedSquad.length}/${minRatedPlayers} players have recorded points`);
      }

      return {
        ...team,
        squad,
        playersBought: squad.length,
        ratedCount: ratedSquad.length,
        indianCount,
        overseasCount,
        remainingSlots,
        meetsMinSquad,
        meetsMinRated,
        isEligible,
        ineligibleReason: ineligibleReasons.join(' • '),
        totalSpent: Number(totalSpent.toFixed(2)),
        remainingPurse: Number(remainingPurse.toFixed(2)),
        totalRating: Number(totalRating.toFixed(2)),
        averageRating: Number(averageRating.toFixed(2)),
      };
    });

    rows.sort((a, b) => {
      if (a.isEligible !== b.isEligible) {
        return a.isEligible ? -1 : 1;
      }
      if (hasRatings) {
        if (winnerMethod === 'average_points') {
          if (Math.abs(b.averageRating - a.averageRating) > 0.0001) {
            return b.averageRating - a.averageRating;
          }
          if (Math.abs(b.totalRating - a.totalRating) > 0.0001) {
            return b.totalRating - a.totalRating;
          }
        } else {
          if (Math.abs(b.totalRating - a.totalRating) > 0.0001) {
            return b.totalRating - a.totalRating;
          }
          if (Math.abs(b.averageRating - a.averageRating) > 0.0001) {
            return b.averageRating - a.averageRating;
          }
        }
      }
      if (b.playersBought !== a.playersBought) {
        return b.playersBought - a.playersBought;
      }
      return b.totalSpent - a.totalSpent;
    });

    return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [teams, soldPlayers, hasRatings, winnerMethod, minSquadSize, minRatedPlayers, maxSquadSize]);

  const eligibleRows = teamRows.filter((r) => r.isEligible);
  const topEligible = eligibleRows[0] || null;
  const tiedWinners = useMemo(() => {
    if (!topEligible) return [];
    return eligibleRows.filter((r) => {
      if (hasRatings) {
        return (
          Math.abs(r.totalRating - topEligible.totalRating) < 0.0001 &&
          Math.abs(r.averageRating - topEligible.averageRating) < 0.0001
        );
      }
      return r.playersBought === topEligible.playersBought;
    });
  }, [eligibleRows, topEligible, hasRatings]);
  const isDraw = tiedWinners.length > 1;
  const winningTeam = !isDraw ? topEligible : null;

  const toggleTeam = (teamId) => {
    setExpandedTeamIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) next.delete(teamId);
      else next.add(teamId);
      return next;
    });
  };

  const handleDownloadCSV = () => {
    const lines = [
      ['Section', 'Rank', 'Name', 'Team', 'Category/Role', 'Final Bid', 'Remaining Purse', 'Rating'].join(','),
    ];

    teamRows.forEach((t) => {
      lines.push(
        [
          'Team Standings',
          t.rank,
          escapeCsv(t.name),
          escapeCsv(t.name),
          `${t.playersBought}/${maxSquadSize} Players`,
          t.totalSpent,
          t.remainingPurse,
          hasRatings ? t.totalRating : 'N/A',
        ].join(',')
      );
    });

    highestBids.forEach((p, idx) => {
      const buyer = teams.find((t) => t.id === p.soldToTeamId);
      lines.push(
        [
          'Highest Bids',
          idx + 1,
          escapeCsv(p.name),
          escapeCsv(buyer?.name || 'Unknown'),
          escapeCsv(p.role || p.category || 'Player'),
          Number(p.soldPrice || 0),
          '',
          p.rating ?? '',
        ].join(',')
      );
    });

    unsoldPlayers.forEach((p) => {
      lines.push(
        ['Unsold', '', escapeCsv(p.name), 'UNSOLD', escapeCsv(p.role || p.category || 'Player'), 0, '', p.rating ?? ''].join(',')
      );
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}_auction_results.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Auction results exported as CSV!');
  };

  const soldPct = players.length ? Math.round((soldPlayers.length / players.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header + Actions */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl border border-[#2563EB]/45 bg-gradient-to-br from-[#111C33] via-[#172541] to-[#111C33] p-6 sm:p-8 shadow-2xl space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#F59E0B] to-[#D97706] flex items-center justify-center text-[#080F1E] shadow-lg shrink-0">
              <Trophy className="w-7 h-7" />
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-[#06B6D4]">
                {subtitle}
              </div>
              <h1 className="font-heading font-extrabold text-2xl sm:text-4xl text-[#F8FAFC]">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden">
            <button
              type="button"
              onClick={handleDownloadCSV}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white font-heading font-bold text-xs uppercase tracking-wider shadow-md cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#1E3258] bg-[#172541] hover:border-[#06B6D4] text-[#F8FAFC] font-heading font-bold text-xs uppercase tracking-wider cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#06B6D4]" />
              <span>Print</span>
            </button>

            {extraActions}

            {onNewAuction && (
              <button
                type="button"
                onClick={onNewAuction}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#22C55E]/50 bg-[#22C55E]/15 hover:bg-[#22C55E]/25 text-[#22C55E] font-heading font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>New Auction</span>
              </button>
            )}

            {onReturnHome && (
              <button
                type="button"
                onClick={onReturnHome}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#1E3258] bg-[#0B1220] hover:border-[#2563EB] text-[#94A3B8] hover:text-white font-heading font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>Return Home</span>
              </button>
            )}
          </div>
        </div>

        {/* A. AUCTION SUMMARY */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="rounded-2xl border border-[#1E3258] bg-[#0B1220]/80 p-3.5">
            <div className="text-[11px] font-mono uppercase text-[#94A3B8]">Total Auctioned</div>
            <div className="font-mono font-black text-2xl text-[#F8FAFC] mt-0.5">{players.length}</div>
          </div>
          <div className="rounded-2xl border border-[#1E3258] bg-[#0B1220]/80 p-3.5">
            <div className="text-[11px] font-mono uppercase text-[#94A3B8]">Sold / Unsold</div>
            <div className="font-mono font-black text-2xl mt-0.5">
              <span className="text-[#22C55E]">{soldPlayers.length}</span>
              <span className="text-[#64748B] mx-1">/</span>
              <span className="text-[#F59E0B]">{unsoldPlayers.length}</span>
            </div>
          </div>
          <div className="rounded-2xl border border-[#1E3258] bg-[#0B1220]/80 p-3.5">
            <div className="text-[11px] font-mono uppercase text-[#94A3B8]">Total Value</div>
            <div className="font-mono font-black text-2xl text-[#06B6D4] mt-0.5">{fmt(totalAuctionValue)}</div>
          </div>
          <div className="rounded-2xl border border-[#1E3258] bg-[#0B1220]/80 p-3.5">
            <div className="text-[11px] font-mono uppercase text-[#94A3B8]">Teams</div>
            <div className="font-mono font-black text-2xl text-[#8B5CF6] mt-0.5">{teams.length}</div>
          </div>
          <div className="rounded-2xl border border-[#1E3258] bg-[#0B1220]/80 p-3.5 col-span-2">
            <div className="text-[11px] font-mono uppercase text-[#94A3B8]">Highest Bid &amp; Player</div>
            <div className="font-heading font-bold text-base sm:text-lg text-[#F8FAFC] mt-0.5 truncate">
              {highestSale ? (
                <>
                  <span className="text-[#22C55E] font-mono">{fmt(highestSale.soldPrice)}</span> • {highestSale.name}{' '}
                  {highestBuyer && <span className="text-xs text-[#94A3B8]">({highestBuyer.name})</span>}
                </>
              ) : (
                <span className="text-[#94A3B8] text-sm">No players sold</span>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3.5 col-span-2">
            <div className="text-[11px] font-mono uppercase text-[#F59E0B] flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5" />
              <span>
                {isDraw
                  ? 'Championship Draw (Tied)'
                  : hasRatings
                  ? winnerMethod === 'average_points'
                    ? 'Winner (Average Points)'
                    : 'Winner (Total Points)'
                  : 'Leading Team (By Squad Acquired)'}
              </span>
            </div>
            <div className="font-heading font-extrabold text-base sm:text-lg text-[#F8FAFC] mt-0.5 flex flex-wrap items-center gap-2">
              {isDraw ? (
                <>
                  <span>{tiedWinners.map((w) => w.name).join(' & ')}</span>
                  <span className="text-xs font-mono text-[#06B6D4]">
                    {hasRatings
                      ? `Tied at ${topEligible.totalRating} total • ${topEligible.averageRating} avg`
                      : `${topEligible.playersBought} players`}
                  </span>
                </>
              ) : winningTeam ? (
                <>
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: winningTeam.color }} />
                  <span>{winningTeam.name}</span>
                  <span className="text-xs font-mono text-[#06B6D4]">
                    {hasRatings
                      ? `${winningTeam.totalRating} total • ${winningTeam.averageRating} avg`
                      : `${winningTeam.playersBought} players`}
                  </span>
                </>
              ) : (
                <span className="text-[#F59E0B] text-sm">No Eligible Winner (Min {minSquadSize} players required)</span>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* B & C: HIGHEST BIDS TABLE + TEAM PERFORMANCE TABLE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Highest Bids Table */}
        <div className="lg:col-span-6 rounded-3xl border border-[#1E3258] bg-[#111C33] p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gavel className="w-4 h-4 text-[#06B6D4]" />
              <h2 className="font-heading font-bold text-base text-[#F8FAFC]">Highest Bids</h2>
            </div>
            <span className="text-[11px] font-mono text-[#94A3B8]">Sorted by Final Bid</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E3258] text-[#94A3B8] font-mono text-[11px] uppercase">
                  <th className="pb-2.5 pr-2">Rank</th>
                  <th className="pb-2.5 px-2">Player</th>
                  <th className="pb-2.5 px-2">Team</th>
                  <th className="pb-2.5 px-2 text-right">Final Bid</th>
                  <th className="pb-2.5 pl-2 text-right">Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3258]/60">
                {highestBids.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#94A3B8] italic">
                      No sold players recorded.
                    </td>
                  </tr>
                ) : (
                  highestBids.slice(0, 12).map((p, idx) => {
                    const buyer = teams.find((t) => t.id === p.soldToTeamId);
                    const isTop = idx === 0;
                    return (
                      <tr
                        key={p.id || idx}
                        className={isTop ? 'bg-[#F59E0B]/10' : 'hover:bg-[#172541]/60'}
                      >
                        <td className="py-2.5 pr-2 font-mono font-bold text-[#94A3B8]">
                          {isTop ? '👑 #1' : `#${idx + 1}`}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2">
                            {p.image ? (
                              <img src={p.image} alt={p.name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                            ) : (
                              <span className="w-6 h-6 rounded-full bg-[#172541] border border-[#1E3258] flex items-center justify-center text-[10px] font-bold text-[#06B6D4] shrink-0">
                                {p.name.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <span className="font-semibold text-[#F8FAFC] truncate max-w-[130px]">{p.name}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#F8FAFC]">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: buyer?.color || '#06B6D4' }} />
                            <span className="truncate max-w-[110px]">{buyer?.name || '—'}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-[#22C55E]">
                          {fmt(p.soldPrice)}
                        </td>
                        <td className="py-2.5 pl-2 text-right text-[#94A3B8]">
                          {p.role || p.category || 'Player'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Team Performance Table */}
        <div className="lg:col-span-6 rounded-3xl border border-[#1E3258] bg-[#111C33] p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#8B5CF6]" />
              <h2 className="font-heading font-bold text-base text-[#F8FAFC]">Team Performance</h2>
            </div>
            <span className="text-[11px] font-mono text-[#94A3B8]">
              {hasRatings ? 'Ranked by Total Rating' : 'Ranked by Players Bought'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E3258] text-[#94A3B8] font-mono text-[11px] uppercase">
                  <th className="pb-2.5 pr-2">Rank</th>
                  <th className="pb-2.5 px-2">Team</th>
                  <th className="pb-2.5 px-2 text-right">Bought</th>
                  {isIpl && <th className="pb-2.5 px-2 text-right">IND / OS</th>}
                  <th className="pb-2.5 px-2 text-right">Spent</th>
                  <th className="pb-2.5 px-2 text-right">Remaining</th>
                  {hasRatings && <th className="pb-2.5 px-2 text-right">Total</th>}
                  {hasRatings && <th className="pb-2.5 pl-2 text-right">Avg</th>}
                  {!hasRatings && <th className="pb-2.5 pl-2 text-right">Cap</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3258]/60 font-mono">
                {teamRows.map((t) => (
                  <tr
                    key={t.id}
                    className={!t.isEligible ? 'opacity-65 bg-[#EF4444]/5' : t.rank === 1 ? 'bg-[#2563EB]/10' : 'hover:bg-[#172541]/60'}
                  >
                    <td className="py-2.5 pr-2 font-bold text-[#94A3B8]">
                      {t.isEligible ? `#${t.rank}` : '—'}
                    </td>
                    <td className="py-2.5 px-2 font-sans">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                        <span className="font-semibold text-[#F8FAFC] truncate max-w-[130px]">{t.name}</span>
                        {!t.isEligible && (
                          <span
                            title={t.ineligibleReason}
                            className="px-1.5 py-0.5 rounded bg-[#EF4444]/20 text-[#FCA5A5] text-[9px] font-bold uppercase"
                          >
                            Not Eligible
                          </span>
                        )}
                      </div>
                      {!t.isEligible && t.ineligibleReason && (
                        <div className="text-[10px] text-[#FCA5A5] mt-0.5">{t.ineligibleReason}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right text-[#F8FAFC] font-bold">{t.playersBought}</td>
                    {isIpl && (
                      <td className="py-2.5 px-2 text-right text-[#94A3B8]">
                        {t.indianCount} / <span className="text-[#06B6D4]">{t.overseasCount}{maxOverseas !== null ? `/${maxOverseas}` : ''}</span>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-right text-[#06B6D4]">{fmt(t.totalSpent)}</td>
                    <td className="py-2.5 px-2 text-right text-[#22C55E]">{fmt(t.remainingPurse)}</td>
                    {hasRatings && <td className="py-2.5 px-2 text-right font-bold text-[#F59E0B]">{t.totalRating}</td>}
                    {hasRatings && <td className="py-2.5 pl-2 text-right font-bold text-[#C4B5FD]">{t.averageRating}</td>}
                    {!hasRatings && <td className="py-2.5 pl-2 text-right font-bold text-[#F59E0B]">{t.playersBought}/{maxSquadSize}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* D. VISUAL STATISTICS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-3xl border border-[#1E3258] bg-[#111C33] p-5 space-y-3 shadow-xl">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#06B6D4]" />
            <h3 className="font-heading font-bold text-sm uppercase tracking-wider text-[#F8FAFC]">
              Team Spending Comparison
            </h3>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamRows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1220', borderColor: '#1E3258', borderRadius: 12, color: '#F8FAFC' }}
                  formatter={(v) => [fmt(v), 'Total Spent']}
                />
                <Bar dataKey="totalSpent" radius={[8, 8, 0, 0]}>
                  {teamRows.map((entry) => (
                    <Cell key={entry.id} fill={entry.color || '#2563EB'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-3xl border border-[#1E3258] bg-[#111C33] p-5 space-y-4 shadow-xl flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
              <h3 className="font-heading font-bold text-sm uppercase tracking-wider text-[#F8FAFC]">
                Players Purchased &amp; Clearance Distribution
              </h3>
            </div>

            <div className="space-y-2.5">
              {teamRows.map((t) => {
                const pct = Math.min(100, Math.round((t.playersBought / Math.max(1, maxSquadSize)) * 100));
                return (
                  <div key={t.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#F8FAFC] flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                        {t.name}
                      </span>
                      <span className="font-mono text-[#94A3B8]">
                        {t.playersBought} / {maxSquadSize}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#0B1220] overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: t.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#1E3258] space-y-2">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-[#22C55E]">Sold: {soldPlayers.length} ({soldPct}%)</span>
              <span className="text-[#F59E0B]">Unsold: {unsoldPlayers.length} ({100 - soldPct}%)</span>
            </div>
            <div className="h-2.5 rounded-full bg-[#F59E0B]/35 overflow-hidden">
              <div className="h-full bg-[#22C55E] transition-all" style={{ width: `${soldPct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* E. EXPANDABLE TEAM-WISE PLAYER LISTS */}
      <div className="space-y-3">
        <h2 className="font-heading font-bold text-lg text-[#F8FAFC]">Team-Wise Player Lists</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teamRows.map((team) => {
            const isOpen = expandedTeamIds.has(team.id);
            return (
              <div
                key={team.id}
                className="rounded-2xl border bg-[#111C33] overflow-hidden shadow-md"
                style={{ borderColor: team.color || '#1E3258' }}
              >
                <button
                  type="button"
                  onClick={() => toggleTeam(team.id)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[#172541]/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: team.color }} />
                    <div className="min-w-0">
                      <div className="font-heading font-bold text-base text-[#F8FAFC] truncate">{team.name}</div>
                      <div className="text-[11px] font-mono text-[#94A3B8]">
                        Spent: <span className="text-[#06B6D4]">{fmt(team.totalSpent)}</span> • Left:{' '}
                        <span className="text-[#22C55E]">{fmt(team.remainingPurse)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2.5 py-0.5 rounded-md bg-[#172541] font-mono text-xs text-[#06B6D4]">
                      {team.playersBought}/{maxSquadSize}
                    </span>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-[#94A3B8]" /> : <ChevronDown className="w-4 h-4 text-[#94A3B8]" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-[#1E3258] space-y-2">
                    {team.squad.length === 0 ? (
                      <div className="text-xs text-[#94A3B8] italic py-2">No players purchased.</div>
                    ) : (
                      team.squad.map((p) => (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-xl bg-[#0B1220] border border-[#1E3258] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#F8FAFC] truncate">{p.name}</div>
                            <div className="text-[10px] text-[#94A3B8]">{p.role || p.category || 'Player'}</div>
                          </div>
                          <div className="text-right font-mono shrink-0">
                            <span className="text-[#22C55E] font-bold">{fmt(p.soldPrice)}</span>
                            {p.rating != null && (
                              <span className="text-[#F59E0B] ml-2">★ {p.rating}</span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {unsoldPlayers.length > 0 && (
          <div className="rounded-2xl border border-[#F59E0B]/40 bg-[#111C33] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowUnsold(!showUnsold)}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-[#172541]/60 cursor-pointer"
            >
              <div className="flex items-center gap-2 text-sm font-heading font-bold text-[#F59E0B]">
                <XCircle className="w-4 h-4" />
                <span>Unsold Players ({unsoldPlayers.length})</span>
              </div>
              {showUnsold ? <ChevronUp className="w-4 h-4 text-[#94A3B8]" /> : <ChevronDown className="w-4 h-4 text-[#94A3B8]" />}
            </button>
            {showUnsold && (
              <div className="px-4 pb-4 pt-2 border-t border-[#1E3258] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {unsoldPlayers.map((p) => (
                  <div key={p.id} className="p-2.5 rounded-xl bg-[#0B1220] border border-[#1E3258] flex items-center justify-between text-xs">
                    <span className="truncate font-medium text-[#F8FAFC]">{p.name}</span>
                    <span className="font-mono text-[#94A3B8] shrink-0">Base {fmt(p.basePrice)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
