/**
 * BIDBATTLE 8.6 - Battle Arena Tournament Import Service
 * Handles schema validation, JSON / CSV / TXT parsing, unique ID checks,
 * playersPerTeam sufficiency validation, and data normalization
 * specifically for Battle Arena tournaments without modifying Auction Arena or Party Arena.
 */

import { validateTournamentJSON } from './tournamentSchema.js';

/**
 * Tokenizes a single CSV line handling quotes and commas.
 */
function parseCSVLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' || char === "'") {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  values.push(current.trim());
  return values.map((v) => v.replace(/^["']|["']$/g, '').trim());
}

/**
 * Parses and validates tournament / player roster input for Battle Arena.
 * Supports:
 * - JSON (BIDBATTLE schema with schemaVersion: 1, flat tournament objects, or array of fighters)
 * - CSV (comma-separated with or without headers: Name, Rating, Base Price, Category, Movie/Role)
 * - TXT (one character per line, with optional comma-separated rating and basePrice)
 *
 * Enforces:
 * - Authoritative playersPerTeam and teamCount validation: requiredPlayers = teamCount * playersPerTeam
 * - Clear validation errors if insufficient players are imported
 * - Unique ID generation and duplicate detection
 * - Zero automatic reduction of configured squad size
 */
export function parseBattleTournamentInput(
  rawInput,
  { teamCount = 4, squadSize = 3, playersPerTeam, fileName = '' } = {}
) {
  const effectivePlayersPerTeam = Number(playersPerTeam ?? squadSize ?? 3);
  const effectiveTeamCount = Number(teamCount ?? 4);
  const requiredCount = effectiveTeamCount * effectivePlayersPerTeam;

  const errors = [];
  const warnings = [];
  const invalidEntries = [];
  const duplicateEntries = [];

  let detectedFormat = 'json';
  let rawEntries = [];
  let tName = 'Custom Battle Tournament';
  let tCategory = 'Custom Fighters';
  let parsed = null;

  if (rawInput === undefined || rawInput === null) {
    return {
      valid: false,
      isValid: false,
      errors: [{ field: 'input', message: 'No file content provided. Please upload or paste character data.' }],
      warnings: [],
      items: [],
      entries: [],
      entryCount: 0,
      totalImported: 0,
      validCount: 0,
      invalidCount: 0,
      invalidEntries: [],
      duplicateCount: 0,
      duplicateEntries: [],
      requiredCount,
      requiredPlayers: requiredCount,
      availableForAllocation: 0,
      allocatedToSquads: 0,
      remainingInReserve: 0,
      playersPerTeam: effectivePlayersPerTeam,
      squadSize: effectivePlayersPerTeam,
      teamCount: effectiveTeamCount,
      tournament: null,
      rawParsed: null,
    };
  }

  const isObject = typeof rawInput === 'object' && rawInput !== null;
  const contentStr = isObject ? '' : String(rawInput).trim();

  // Detect format
  const lowerFileName = String(fileName || '').toLowerCase();
  if (isObject) {
    detectedFormat = 'json';
    parsed = rawInput;
  } else if (lowerFileName.endsWith('.csv') || (!contentStr.startsWith('{') && !contentStr.startsWith('[') && contentStr.includes(',') && contentStr.includes('\n'))) {
    detectedFormat = 'csv';
  } else if (lowerFileName.endsWith('.txt') || (!contentStr.startsWith('{') && !contentStr.startsWith('['))) {
    detectedFormat = 'txt';
  } else {
    detectedFormat = 'json';
  }

  let totalImported = 0;

  if (detectedFormat === 'json') {
    if (!isObject) {
      if (!contentStr) {
        return {
          valid: false,
          isValid: false,
          errors: [{ field: 'JSON Syntax', message: 'Input cannot be empty. Please upload or paste a JSON, CSV, or TXT file.' }],
          warnings: [],
          items: [],
          entries: [],
          entryCount: 0,
          totalImported: 0,
          validCount: 0,
          invalidCount: 0,
          invalidEntries: [],
          duplicateCount: 0,
          duplicateEntries: [],
          requiredCount,
          requiredPlayers: requiredCount,
          availableForAllocation: 0,
          allocatedToSquads: 0,
          remainingInReserve: 0,
          playersPerTeam: effectivePlayersPerTeam,
          squadSize: effectivePlayersPerTeam,
          teamCount: effectiveTeamCount,
          tournament: null,
          rawParsed: null,
        };
      }
      try {
        parsed = JSON.parse(contentStr);
      } catch (e) {
        return {
          valid: false,
          isValid: false,
          errors: [{ field: 'JSON Syntax', message: `Invalid JSON syntax: ${e.message}` }],
          warnings: [],
          items: [],
          entries: [],
          entryCount: 0,
          totalImported: 0,
          validCount: 0,
          invalidCount: 0,
          invalidEntries: [],
          duplicateCount: 0,
          duplicateEntries: [],
          requiredCount,
          requiredPlayers: requiredCount,
          availableForAllocation: 0,
          allocatedToSquads: 0,
          remainingInReserve: 0,
          playersPerTeam: effectivePlayersPerTeam,
          squadSize: effectivePlayersPerTeam,
          teamCount: effectiveTeamCount,
          tournament: null,
          rawParsed: null,
        };
      }
    }

    const tInfo = parsed.tournament || parsed;
    tName = tInfo.name || 'Imported Battle Tournament';
    tCategory = tInfo.category || 'Custom Fighters';

    const entriesList = Array.isArray(parsed.entries)
      ? parsed.entries
      : Array.isArray(parsed.items)
        ? parsed.items
        : Array.isArray(parsed.players)
          ? parsed.players
          : Array.isArray(parsed)
            ? parsed
            : null;

    if (!entriesList || !Array.isArray(entriesList)) {
      errors.push({ field: 'entries', message: 'Missing "entries" array. A tournament must contain a list of entries/characters.' });
    } else {
      totalImported = entriesList.length;
      rawEntries = entriesList;
    }
  } else if (detectedFormat === 'csv') {
    const lines = contentStr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    totalImported = lines.length;
    if (lines.length === 0) {
      errors.push({ field: 'csv', message: 'The uploaded CSV file is empty.' });
    } else {
      let startIndex = 0;
      const firstRow = parseCSVLine(lines[0]);
      const lowerFirst = firstRow.map((c) => c.toLowerCase());
      const hasHeader = lowerFirst.some((c) =>
        ['name', 'player', 'hero', 'fighter', 'character', 'rating', 'score', 'baseprice', 'price'].includes(c)
      );

      let colMap = {
        name: 0,
        rating: -1,
        basePrice: -1,
        category: -1,
        role: -1,
        movie: -1,
        universe: -1,
        actor: -1,
        nationality: -1,
        isOverseas: -1,
        isCapped: -1,
        auctionSet: -1,
        image: -1,
      };
      if (hasHeader) {
        startIndex = 1;
        lowerFirst.forEach((h, idx) => {
          if (['name', 'player', 'hero', 'fighter', 'character'].includes(h)) colMap.name = idx;
          else if (['rating', 'score', 'combatrating', 'power'].includes(h)) colMap.rating = idx;
          else if (['baseprice', 'price', 'base_price', 'cost'].includes(h)) colMap.basePrice = idx;
          else if (['category', 'type'].includes(h)) colMap.category = idx;
          else if (['role', 'position'].includes(h)) colMap.role = idx;
          else if (['movie', 'film'].includes(h)) colMap.movie = idx;
          else if (['universe', 'franchise', 'world'].includes(h)) colMap.universe = idx;
          else if (['actor', 'star'].includes(h)) colMap.actor = idx;
          else if (['nationality', 'country', 'nation'].includes(h)) colMap.nationality = idx;
          else if (['isoverseas', 'is_overseas', 'overseas', 'foreign'].includes(h)) colMap.isOverseas = idx;
          else if (['iscapped', 'is_capped', 'capped'].includes(h)) colMap.isCapped = idx;
          else if (['auctionset', 'auction_set', 'set'].includes(h)) colMap.auctionSet = idx;
          else if (['image', 'imageurl', 'image_url', 'photo'].includes(h)) colMap.image = idx;
        });
      } else {
        colMap = { name: 0, rating: 1, basePrice: 2, category: 3, movie: 4, actor: 5, role: -1, universe: -1, nationality: -1, isOverseas: -1, isCapped: -1, auctionSet: -1, image: -1 };
      }

      for (let i = startIndex; i < lines.length; i++) {
        const row = parseCSVLine(lines[i]);
        if (!row || row.length === 0 || (row.length === 1 && !row[0])) continue;
        const entry = {
          id: `csv_fighter_${i}`,
          name: row[colMap.name] || '',
          rating: colMap.rating !== -1 && row[colMap.rating] !== undefined ? row[colMap.rating] : 80,
          basePrice: colMap.basePrice !== -1 && row[colMap.basePrice] !== undefined ? row[colMap.basePrice] : 2.0,
          category: colMap.category !== -1 && row[colMap.category] ? row[colMap.category] : (colMap.role !== -1 && row[colMap.role] ? row[colMap.role] : 'Superstar Fighter'),
          role: colMap.role !== -1 && row[colMap.role] ? row[colMap.role] : '',
          movie: colMap.movie !== -1 && row[colMap.movie] ? row[colMap.movie] : '',
          universe: colMap.universe !== -1 && row[colMap.universe] ? row[colMap.universe] : '',
          actor: colMap.actor !== -1 && row[colMap.actor] ? row[colMap.actor] : '',
          nationality: colMap.nationality !== -1 && row[colMap.nationality] ? row[colMap.nationality] : '',
          isOverseas: colMap.isOverseas !== -1 && row[colMap.isOverseas] !== undefined ? row[colMap.isOverseas] : undefined,
          isCapped: colMap.isCapped !== -1 && row[colMap.isCapped] !== undefined ? row[colMap.isCapped] : undefined,
          auctionSet: colMap.auctionSet !== -1 && row[colMap.auctionSet] ? row[colMap.auctionSet] : '',
          image: colMap.image !== -1 && row[colMap.image] ? row[colMap.image] : '',
        };
        rawEntries.push(entry);
      }
    }
  } else if (detectedFormat === 'txt') {
    const lines = contentStr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    totalImported = lines.length;
    if (lines.length === 0) {
      errors.push({ field: 'txt', message: 'The uploaded text file is empty.' });
    } else {
      lines.forEach((line, idx) => {
        if (!line) return;
        if (line.includes(',')) {
          const parts = parseCSVLine(line);
          rawEntries.push({
            id: `txt_fighter_${idx + 1}`,
            name: parts[0] || '',
            rating: parts[1] || 80,
            basePrice: parts[2] || 2.0,
            category: parts[3] || 'Superstar Fighter',
            movie: parts[4] || '',
            actor: parts[5] || '',
          });
        } else {
          rawEntries.push({
            id: `txt_fighter_${idx + 1}`,
            name: line,
            rating: 80,
            basePrice: 2.0,
            category: 'Superstar Fighter',
            movie: '',
            actor: '',
          });
        }
      });
    }
  }

  // Normalization and Validation of Entries
  const seenIds = new Set();
  const seenNames = new Set();
  const validEntries = [];

  rawEntries.forEach((raw, idx) => {
    const path = `entries[${idx}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      invalidEntries.push({ index: idx, field: path, reason: 'Entry is not a valid object.' });
      return;
    }

    const name = String(raw.name || '').trim();
    if (!name) {
      invalidEntries.push({ index: idx, field: `${path}.name`, reason: 'Missing lot/fighter name.' });
      return;
    }

    const lowerName = name.toLowerCase();
    if (seenNames.has(lowerName)) {
      duplicateEntries.push({ index: idx, name, field: `${path}.name`, reason: `Duplicate player name "${name}".` });
      warnings.push(`Duplicate player name "${name}" detected at index ${idx}.`);
    } else {
      seenNames.add(lowerName);
    }

    let id = raw.id !== undefined && raw.id !== null && String(raw.id).trim() !== ''
      ? String(raw.id).trim()
      : `battle_lot_${idx + 1}`;

    if (seenIds.has(id)) {
      duplicateEntries.push({ index: idx, id, name, field: `${path}.id`, reason: `Duplicate lot ID "${id}". Auto-resolving unique key.` });
      id = `${id}_${idx + 1}`;
    }
    seenIds.add(id);

    let basePrice = Number(raw.basePrice);
    if (isNaN(basePrice) || basePrice <= 0) {
      basePrice = 2.0;
    }

    const rawRating = raw.rating !== undefined ? raw.rating : (raw.score !== undefined ? raw.score : 80);
    let rating = Number(rawRating);
    if (isNaN(rating) || rating < 0 || rating > 100) {
      rating = 80;
    }

    validEntries.push({
      id,
      name,
      movie: raw.movie || raw.film || raw.universe || '',
      universe: raw.universe || raw.movie || raw.film || '',
      actor: raw.actor || raw.star || '',
      year: raw.year || '',
      role: raw.role || raw.category || 'Player',
      category: raw.category || raw.role || 'Superstar Fighter',
      nationality: raw.nationality || '',
      isOverseas: raw.isOverseas ?? raw.is_overseas,
      isCapped: raw.isCapped ?? raw.is_capped,
      auctionSet: raw.auctionSet || raw.auction_set || '',
      basePrice,
      rating,
      description: raw.description || '',
      imageUrl: raw.imageUrl || raw.image || '',
      image: raw.image || raw.imageUrl || '',
      metadata: raw.metadata || {},
      status: 'pending',
    });
  });

  if (validEntries.length === 0 && rawEntries.length > 0) {
    errors.push({ field: 'entries', message: 'No valid players found in the imported file.' });
  } else if (validEntries.length < requiredCount) {
    errors.push({
      field: 'entries.count',
      message: `Only ${validEntries.length} valid players imported. You need at least ${requiredCount} players for ${effectiveTeamCount} teams with ${effectivePlayersPerTeam} players per team.`,
    });
  }

  const isValid = errors.length === 0;

  const tournamentInfo = {
    id: `custom_battle_${Date.now()}`,
    name: tName,
    description: parsed?.tournament?.description || 'Custom Battle Tournament Roster',
    category: tCategory,
    currency: 'INR',
    currencyUnit: 'Cr',
    scoring: parsed?.tournament?.scoring || { metricName: 'Combat Rating', minScore: 0, maxScore: 100 },
    theme: {
      primary: '#6198E8',
      secondary: '#1C2D4B',
    },
    squadSize: effectivePlayersPerTeam,
    playersPerTeam: effectivePlayersPerTeam,
    items: validEntries,
    entries: validEntries,
  };

  return {
    valid: isValid,
    isValid,
    errors,
    warnings,
    format: detectedFormat,
    totalImported: totalImported || rawEntries.length,
    validCount: validEntries.length,
    invalidCount: invalidEntries.length,
    invalidEntries,
    duplicateCount: duplicateEntries.length,
    duplicateEntries,
    teamCount: effectiveTeamCount,
    playersPerTeam: effectivePlayersPerTeam,
    squadSize: effectivePlayersPerTeam,
    requiredCount,
    requiredPlayers: requiredCount,
    availableForAllocation: validEntries.length,
    allocatedToSquads: requiredCount,
    remainingInReserve: Math.max(0, validEntries.length - requiredCount),
    tournament: tournamentInfo,
    items: validEntries,
    entries: validEntries,
    entryCount: validEntries.length,
    rawParsed: parsed,
  };
}

/**
 * Validates a tournament JSON input specifically for Battle Arena.
 * Backward-compatible wrapper delegating to parseBattleTournamentInput.
 */
export function validateBattleTournamentJSON(rawInput, options = {}) {
  return parseBattleTournamentInput(rawInput, options);
}

/**
 * Checks if a given entry count satisfies teamCount * squadSize.
 */
export function checkPoolSufficiency(entryCount, teamCount, squadSize) {
  const effectiveSquad = Number(squadSize || 3);
  const effectiveTeams = Number(teamCount || 4);
  const required = effectiveTeams * effectiveSquad;
  const isSufficient = entryCount >= required;
  const deficit = Math.max(0, required - entryCount);
  return {
    isSufficient,
    required,
    entryCount,
    deficit,
    playersPerTeam: effectiveSquad,
    teamCount: effectiveTeams,
  };
}
