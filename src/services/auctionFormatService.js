/**
 * PLAYZONE Dual Auction Format Service
 * Centralizes rules, sets, categories, and player classification for:
 * 1. IPL Auction (Full & Quick modes)
 * 2. Cinema Auction (Customizable movie/universe categories)
 */

export const IPL_ROLES = ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper'];

export const IPL_FULL_SETS = [
  'Capped Indian Batters',
  'Capped Overseas Batters',
  'Capped Indian All-Rounders',
  'Capped Overseas All-Rounders',
  'Capped Indian Wicketkeepers',
  'Capped Overseas Wicketkeepers',
  'Capped Indian Bowlers',
  'Capped Overseas Bowlers',
  'Uncapped Indian Players',
  'Uncapped Overseas Players',
];

export const IPL_QUICK_SETS = [
  'Batters',
  'Bowlers',
  'All-Rounders',
  'Wicketkeepers',
  'Uncapped Players',
];

export const CINEMA_DEFAULT_CATEGORIES = [
  'Heroes / Main Characters',
  'Villains / Antagonists',
  'Supporting Characters',
  'Female Characters',
  'Comic Characters',
  'Legendary Characters',
  'Special Characters',
];

export const AUCTION_FORMAT_PRESETS = {
  ipl_full: {
    id: 'ipl_full',
    family: 'ipl',
    label: 'IPL Auction (Full)',
    shortLabel: 'IPL Full',
    description: '25-player squad cap, max 8 overseas, 10 IPL sets, strategic 20s timer.',
    defaultPurse: 100,
    minSquadSize: 18,
    maxSquadSize: 25,
    maxOverseas: 8,
    timerDuration: 20,
    revealDuration: 30,
    defaultSets: IPL_FULL_SETS,
  },
  ipl_quick: {
    id: 'ipl_quick',
    family: 'ipl',
    label: 'IPL Quick Auction',
    shortLabel: 'IPL Quick',
    description: 'Fast 8-player squad cap, max 3 overseas, 5 quick sets, 12s timer.',
    defaultPurse: 100,
    minSquadSize: 5,
    maxSquadSize: 8,
    maxOverseas: 3,
    timerDuration: 12,
    revealDuration: 15,
    defaultSets: IPL_QUICK_SETS,
  },
  cinema: {
    id: 'cinema',
    family: 'cinema',
    label: 'Cinema Auction',
    shortLabel: 'Cinema',
    description: 'Movie characters & universes with customizable categories and zero overseas limits.',
    defaultPurse: 100,
    minSquadSize: 2,
    maxSquadSize: 8,
    maxOverseas: null,
    timerDuration: 20,
    revealDuration: 30,
    defaultSets: CINEMA_DEFAULT_CATEGORIES,
  },
};

export function isIplFormat(formatId) {
  return formatId === 'ipl_full' || formatId === 'ipl_quick';
}

export function normalizeIplRole(rawRole) {
  const s = String(rawRole || '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('wicket') || s === 'wk' || s.includes('keeper')) return 'Wicketkeeper';
  if (s.includes('all') || s === 'ar') return 'All-Rounder';
  if (s.includes('bowl') || s === 'pacer' || s === 'spinner') return 'Bowler';
  if (s.includes('bat') || s === 'opener') return 'Batter';
  return null;
}

export function parseBooleanFlag(val, fallback = null) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (['true', 'yes', '1', 'overseas', 'capped', 'foreign'].includes(low)) return true;
    if (['false', 'no', '0', 'indian', 'domestic', 'uncapped', 'local'].includes(low)) return false;
  }
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
  }
  return fallback;
}

export function deriveIplSetName({ role, isOverseas, isCapped }, formatId = 'ipl_full') {
  if (formatId === 'ipl_quick') {
    if (isCapped === false) return 'Uncapped Players';
    if (role === 'Batter') return 'Batters';
    if (role === 'Bowler') return 'Bowlers';
    if (role === 'All-Rounder') return 'All-Rounders';
    if (role === 'Wicketkeeper') return 'Wicketkeepers';
    return 'Uncapped Players';
  }
  if (isCapped === false) {
    return isOverseas ? 'Uncapped Overseas Players' : 'Uncapped Indian Players';
  }
  const origin = isOverseas ? 'Overseas' : 'Indian';
  const pluralRole =
    role === 'Wicketkeeper'
      ? 'Wicketkeepers'
      : role === 'All-Rounder'
      ? 'All-Rounders'
      : role === 'Bowler'
      ? 'Bowlers'
      : 'Batters';
  return `Capped ${origin} ${pluralRole}`;
}

/**
 * Validates and classifies an IPL player without silently fabricating missing classifications.
 */
export function classifyIplPlayer(raw, formatId = 'ipl_full') {
  const role = normalizeIplRole(raw.role || raw.category);
  const nationality = String(raw.nationality || '').trim();
  const explicitOverseas = parseBooleanFlag(raw.isOverseas ?? raw.is_overseas, null);
  const isOverseas =
    explicitOverseas !== null
      ? explicitOverseas
      : nationality
      ? nationality.toLowerCase() !== 'india' && nationality.toLowerCase() !== 'indian'
      : null;

  const isCapped = parseBooleanFlag(raw.isCapped ?? raw.is_capped, true);
  const missingFields = [];
  if (!role) missingFields.push('role (Batter/Bowler/All-Rounder/Wicketkeeper)');
  if (!nationality && explicitOverseas === null) missingFields.push('nationality or isOverseas');

  const computedSet =
    String(raw.auctionSet || raw.auction_set || '').trim() ||
    (role && isOverseas !== null ? deriveIplSetName({ role, isOverseas, isCapped }, formatId) : '');

  return {
    ...raw,
    role: role || raw.role || '',
    category: role || raw.category || '',
    nationality: nationality || (isOverseas === false ? 'India' : isOverseas === true ? 'Overseas' : ''),
    isOverseas: Boolean(isOverseas),
    isCapped: Boolean(isCapped),
    auctionSet: computedSet,
    isClassified: missingFields.length === 0,
    missingFields,
  };
}

/**
 * Groups and orders players strictly by their configured auction sets.
 * Never mixes players from different sets.
 */
export function orderPlayersByAuctionSets(players = [], setsOrOpts = [], shuffleWithinSetArg = false) {
  let orderedSets = IPL_FULL_SETS;
  let shuffleWithinSet = shuffleWithinSetArg;
  if (Array.isArray(setsOrOpts)) {
    orderedSets = setsOrOpts.length > 0 ? setsOrOpts : IPL_FULL_SETS;
  } else if (setsOrOpts && typeof setsOrOpts === 'object') {
    orderedSets = Array.isArray(setsOrOpts.enabledSets) && setsOrOpts.enabledSets.length > 0
      ? setsOrOpts.enabledSets
      : IPL_FULL_SETS;
    shuffleWithinSet = Boolean(setsOrOpts.shuffleWithinSet);
  }

  const buckets = new Map();
  orderedSets.forEach((s) => buckets.set(s, []));
  const overflow = [];

  players.forEach((p) => {
    const pSet = String(p.auctionSet || p.auction_set || p.category || '').trim();
    const matchedKey = orderedSets.find((s) => s.toLowerCase() === pSet.toLowerCase());
    if (matchedKey) {
      buckets.get(matchedKey).push(p);
    } else {
      overflow.push(p);
    }
  });

  const finalOrdered = [];
  for (const setKey of orderedSets) {
    const list = [...(buckets.get(setKey) || [])];
    if (shuffleWithinSet) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    }
    finalOrdered.push(...list);
  }

  if (overflow.length > 0) {
    finalOrdered.push(...overflow);
  }
  return finalOrdered;
}

/**
 * Smart Quick Auction Pool Builder:
 * Selects up to `targetCount` players while preserving category balance and
 * ensuring enough domestic (non-overseas) players for the team/squad configuration.
 */
export function buildQuickAuctionSmartPool(
  classifiedPlayers = [],
  { teamCount = 4, maxSquadSize = 8, maxOverseas = 3, maxPoolSize = 40, targetCount = null, enabledSets = IPL_QUICK_SETS, shuffle = true } = {}
) {
  const minDomesticNeeded = teamCount * Math.max(0, maxSquadSize - (maxOverseas ?? maxSquadSize));
  const minTotalNeeded = teamCount * maxSquadSize;
  const effectiveMax = Number(targetCount || maxPoolSize) || classifiedPlayers.length;
  const target = targetCount
    ? Math.min(classifiedPlayers.length, Number(targetCount))
    : Math.max(minTotalNeeded, Math.min(classifiedPlayers.length, effectiveMax));

  const domestic = classifiedPlayers.filter((p) => !p.isOverseas);
  const overseas = classifiedPlayers.filter((p) => p.isOverseas);

  const shuffleArr = (arr) => {
    const copy = [...arr];
    if (!shuffle) return copy;
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const domShuffled = shuffleArr(domestic);
  const ovsShuffled = shuffleArr(overseas);

  const picked = [];
  const takeDomestic = Math.min(domShuffled.length, Math.max(minDomesticNeeded, Math.ceil(target * 0.65)));
  picked.push(...domShuffled.slice(0, takeDomestic));

  const remainingSlots = Math.max(0, target - picked.length);
  const takeOverseas = Math.min(ovsShuffled.length, remainingSlots);
  picked.push(...ovsShuffled.slice(0, takeOverseas));

  if (picked.length < target) {
    picked.push(...domShuffled.slice(takeDomestic, takeDomestic + (target - picked.length)));
  }

  return orderPlayersByAuctionSets(picked, enabledSets, false);
}
