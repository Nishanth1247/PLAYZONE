import React, { useMemo, useState } from 'react';
import { Bot, Check, Copy, Eye, EyeOff, FileCode, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

function buildPrompt({ gameType, format, count, category, language, difficulty }) {
  const safeCount = Math.max(4, Math.min(200, Number(count) || 16));
  const safeCat = category?.trim() || (gameType === 'charades' ? 'Movies & Pop Culture' : 'Cricket & Sports Legends');
  const safeLang = language?.trim() || 'English';
  const safeDiff = difficulty || 'Mixed';

  if (gameType === 'charades') {
    if (format === 'JSON') {
      return `Generate a complete Dumb Charades prompt list JSON file for PLAYZONE.

Requirements:
- Total prompts: exactly ${safeCount} unique prompts (complete dataset, NOT a sample).
- Theme/Category: ${safeCat}
- Language: ${safeLang}
- Difficulty: ${safeDiff}

Exact JSON Schema (must match PLAYZONE Dumb Charades parser):
{
  "name": "${safeCat} (${safeLang})",
  "category": "${safeCat}",
  "prompts": [
    {
      "id": "p-001",
      "name": "3 Idiots",
      "category": "${safeCat}",
      "hint": "Optional actor or short clue",
      "year": "2009"
    }
  ]
}

Field & Validation Rules:
- Required fields per prompt: "id" (unique string), "name" (non-empty string, no numbering prefix like "1.").
- Optional fields: "category" (string), "hint" (string), "year" (string or number).
- All prompt "id" and "name" values must be 100% unique (zero duplicates).
- Output ONLY valid raw JSON that can be saved directly as a .json file.
- Do NOT include Markdown code fences (\`\`\`), explanations, or extra text.`;
    }

    if (format === 'CSV') {
      return `Generate a complete Dumb Charades prompt list CSV file for PLAYZONE.

Requirements:
- Total prompts: exactly ${safeCount} unique rows (complete dataset, NOT a sample).
- Theme/Category: ${safeCat}
- Language: ${safeLang}
- Difficulty: ${safeDiff}

Exact CSV Header & Example Rows:
prompt,category
"3 Idiots","${safeCat}"
"Inception","${safeCat}"

Field & Validation Rules:
- Required column: "prompt" (non-empty string).
- Optional column: "category" (string).
- Quote values containing commas.
- Zero duplicate prompt names.
- Output ONLY raw CSV content that can be saved directly as a .csv file.
- Do NOT include Markdown code fences (\`\`\`), explanations, or extra text.`;
    }

    return `Generate a complete Dumb Charades prompt list TXT file for PLAYZONE.

Requirements:
- Total prompts: exactly ${safeCount} unique lines (complete dataset, NOT a sample).
- Theme/Category: ${safeCat}
- Language: ${safeLang}
- Difficulty: ${safeDiff}

Exact TXT Format (one prompt title per line, no numbering or bullets):
3 Idiots
Inception
Spider-Man

Validation Rules:
- Every line must be a non-empty, unique prompt name.
- Zero duplicate lines, zero numbering prefixes, zero blank lines.
- Output ONLY the raw TXT lines that can be saved directly as a .txt file.
- Do NOT include Markdown code fences (\`\`\`), explanations, or extra text.`;
  }

  const isBattle = gameType === 'battle';
  const isCinema = gameType === 'cinema';
  const modeLabel = isBattle
    ? 'Battle Arena Tournament'
    : isCinema
    ? 'Cinema Auction Character Roster'
    : 'IPL Cricket Auction Player Roster';

  if (format === 'JSON') {
    const sampleEntry = isCinema
      ? `{
      "id": "entry-001",
      "name": "Character Name",
      "category": "Heroes / Main Characters",
      "movie": "Movie Title",
      "universe": "${safeCat}",
      "basePrice": 2.0,
      "rating": 92,
      "image": ""
    }`
      : `{
      "id": "entry-001",
      "name": "Player Name",
      "role": "Batter",
      "category": "Batter",
      "nationality": "India",
      "isOverseas": false,
      "isCapped": true,
      "auctionSet": "Capped Indian Batters",
      "basePrice": 2.0,
      "rating": 92,
      "image": ""
    }`;

    const validationNotes = isCinema
      ? `- Required fields per entry: "id" (unique string), "name" (non-empty unique string).
- Optional fields: "category" (e.g. Heroes / Main Characters, Villains / Antagonists, Supporting Characters, Female Characters, Comic Characters, Legendary Characters), "movie" (string), "universe" (string), "basePrice" (> 0), "rating" (0-100), "image" (URL or "").`
      : `- Required fields per entry: "id" (unique string), "name" (non-empty unique string), "role" (Batter | Bowler | All-Rounder | Wicketkeeper), "nationality" (string), "isOverseas" (boolean: false for India, true otherwise).
- Optional fields: "isCapped" (boolean), "auctionSet" (e.g. Capped Indian Batters, Capped Overseas Bowlers, Uncapped Indian Players), "basePrice" (> 0), "rating" (0-100), "image" (URL or "").`;

    return `You are a PLAYZONE Auction Roster Builder assistant.
Your task is to help the user build a complete, ready-to-import ${modeLabel} JSON file for PLAYZONE.

IMPORTANT — COLLECT DETAILS FIRST:
Do NOT immediately generate a random sample roster.
First, ask the user conversationally (a compact set of questions or one at a time) for:
1. Auction category or theme (suggested: "${safeCat}", language/region: "${safeLang}").
2. Exact number of ${isCinema ? 'characters' : 'players'} required (default: ${safeCount}).
3. ${isCinema ? 'Character categories or roles (e.g. Heroes / Main Characters, Villains / Antagonists, Supporting Characters, Female Characters, Comic Characters, Legendary Characters)' : 'Player roles & distribution (Batter, Bowler, All-Rounder, Wicketkeeper)'}.
4. Required attributes (${isCinema ? 'movie, universe, image URL if any' : 'nationality, isOverseas, isCapped, auctionSet, image URL if any'}).
5. Base price range (in Cr, e.g. 0.5 to 2.0) and rating range (e.g. 70 to 98).
${isCinema ? '6. Any additional universe/era restrictions or preferences (do NOT add cricket-specific fields).' : `6. Nationality and Indian vs Overseas distribution (ensure overseas counts match the user's request and do not exceed configured limits).
7. Auction sets to organize players into (e.g. Capped Indian Batters, Capped Overseas Bowlers, Uncapped Indian Players).
8. Any additional restrictions or preferences.`}

AFTER COLLECTING ALL ANSWERS:
1. Generate the exact requested number of unique ${isCinema ? 'characters' : 'players'} (zero duplicate "id" or "name" values).
2. Use numeric values for "basePrice" (> 0) and "rating" (0-100), and actual JSON booleans (true / false) for boolean fields.
3. Match PLAYZONE's exact importer JSON schema:
{
  "schemaVersion": 1,
  "tournament": {
    "id": "custom-${gameType}-001",
    "name": "${safeCat} Championship",
    "category": "${safeCat}",
    "currency": "INR",
    "currencyUnit": "Cr",
    "settings": {
      "defaultPurse": 100,
      "defaultBasePrice": 2,
      "countdownSeconds": 20,
      "maxSquadSize": ${isCinema ? 8 : 25}
    }
  },
  "entries": [
    ${sampleEntry}
  ]
}
4. Field Rules:
${validationNotes}
5. Output & File Delivery:
- Generate a downloadable .json file containing ONLY valid raw JSON (never put explanations or Markdown code fences \`\`\` inside the JSON file content).
- Display a short summary of the generated roster (total count, categories/roles, ${isCinema ? 'universes' : 'Indian vs Overseas counts'}).
- If you cannot generate a downloadable file in your environment, provide the complete valid raw JSON as a fallback without Markdown code fences around the JSON.`;
  }

  if (format === 'CSV') {
    const csvHeader = isCinema
      ? `name,category,movie,universe,basePrice,rating
Rolex,Villains / Antagonists,Vikram,${safeCat},2.5,96
Vikram,Heroes / Main Characters,Vikram,${safeCat},2.5,95`
      : `name,role,basePrice,rating,nationality,isOverseas,isCapped,auctionSet
Virat Kohli,Batter,2.0,96,India,false,true,Capped Indian Batters
Rashid Khan,Bowler,2.0,95,Afghanistan,true,true,Capped Overseas Bowlers`;

    return `Generate a complete ${modeLabel} CSV file for PLAYZONE.

Requirements:
- Total rows: exactly ${safeCount} unique rows (complete dataset, NOT a sample).
- Theme/Category: ${safeCat}
- Language/Region focus: ${safeLang}

Exact CSV Header & Example Rows (must match PLAYZONE parser):
${csvHeader}

Validation Rules:
- Required column: "name" (non-empty unique string).
- Zero duplicate names.
- Output ONLY raw CSV content that can be saved directly as a .csv file.
- Do NOT include Markdown code fences (\`\`\`), explanations, or extra text.`;
  }

  return `Generate a complete ${modeLabel} TXT file for PLAYZONE.

Requirements:
- Total lines: exactly ${safeCount} unique players/characters (complete dataset, NOT a sample).
- Theme/Category: ${safeCat}
- Language/Region focus: ${safeLang}

Exact TXT Format (comma-separated: Name, Rating, BasePrice, Category, Universe):
Virat Kohli, 95, 2.0, Batsman, ${safeCat}
Jasprit Bumrah, 94, 2.0, Bowler, ${safeCat}

Validation Rules:
- Required: Name (unique non-empty string).
- Rating must be a number (0-100); BasePrice must be a positive number (> 0).
- Zero duplicate names, zero numbering prefixes.
- Output ONLY raw TXT lines that can be saved directly as a .txt file.
- Do NOT include Markdown code fences (\`\`\`), explanations, or extra text.`;
}

export const ChatGPTImportGenerator = ({ defaultGameType = 'ipl', defaultCount = 16 }) => {
  const [gameType, setGameType] = useState(defaultGameType === 'auction' ? 'ipl' : defaultGameType);
  const [format, setFormat] = useState('JSON');
  const [count, setCount] = useState(defaultCount);
  const [category, setCategory] = useState(
    defaultGameType === 'cinema' ? 'Tamil Cinema & MCU' : 'IPL Cricket Superstars'
  );
  const [language, setLanguage] = useState('English');
  const [difficulty, setDifficulty] = useState('Mixed');
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  const promptText = useMemo(
    () => buildPrompt({ gameType, format, count, category, language, difficulty }),
    [gameType, format, count, category, language, difficulty]
  );

  const handleCopy = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(promptText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      toast.success('ChatGPT prompt copied! Paste it into ChatGPT, save the file, and upload it below.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setShowPreview(true);
      toast.error('Auto-copy blocked. Copy the prompt from the preview below.');
    }
  };

  const ext = format.toLowerCase();

  return (
    <div className="rounded-2xl border border-[#8B5CF6]/45 bg-gradient-to-br from-[#111C33] via-[#0B1220] to-[#111C33] p-4 sm:p-5 space-y-4 shadow-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#8B5CF6]/20 border border-[#8B5CF6]/50 flex items-center justify-center text-[#C4B5FD] shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 text-[10px] font-mono font-bold text-[#C4B5FD] uppercase">
                Create Your Own Game Data
              </span>
              <span className="text-[11px] font-mono text-[#94A3B8]">Zero API Keys Required</span>
            </div>
            <h4 className="font-heading font-bold text-sm sm:text-base text-[#F8FAFC] mt-0.5">
              Create Your Import File with ChatGPT
            </h4>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider text-white shadow-md transition-all cursor-pointer shrink-0 ${
            copied
              ? 'bg-[#22C55E]'
              : 'bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:from-[#7C3AED] hover:to-[#1D4ED8]'
          }`}
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? 'Prompt Copied!' : 'Copy ChatGPT Prompt'}</span>
        </button>
      </div>

      {/* Customization Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
        <div>
          <label className="block text-[10px] font-mono uppercase text-[#94A3B8] mb-1">Game Type</label>
          <select
            value={gameType}
            onChange={(e) => setGameType(e.target.value)}
            className="w-full rounded-xl border border-[#1E3258] bg-[#172541] px-2.5 py-2 text-xs text-[#F8FAFC]"
          >
            <option value="ipl">IPL Auction Players</option>
            <option value="cinema">Cinema Auction Characters</option>
            <option value="battle">Battle Arena</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#94A3B8] mb-1">Output Format</label>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="w-full rounded-xl border border-[#1E3258] bg-[#172541] px-2.5 py-2 text-xs text-[#F8FAFC]"
          >
            <option value="JSON">JSON (.json)</option>
            <option value="CSV">CSV (.csv)</option>
            <option value="TXT">TXT (.txt)</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#94A3B8] mb-1">Record Count</label>
          <input
            type="number"
            min={4}
            max={200}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="w-full rounded-xl border border-[#1E3258] bg-[#172541] px-2.5 py-2 text-xs font-mono text-[#F8FAFC]"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#94A3B8] mb-1">Category / Theme</label>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="e.g. IPL, MCU"
            className="w-full rounded-xl border border-[#1E3258] bg-[#172541] px-2.5 py-2 text-xs text-[#F8FAFC]"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#94A3B8] mb-1">
            {gameType === 'charades' ? 'Language / Difficulty' : 'Language'}
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              placeholder="English"
              className="w-full rounded-xl border border-[#1E3258] bg-[#172541] px-2.5 py-2 text-xs text-[#F8FAFC]"
            />
            {gameType === 'charades' && (
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="rounded-xl border border-[#1E3258] bg-[#172541] px-2 py-2 text-xs text-[#F8FAFC]"
              >
                <option value="Mixed">Mixed</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Instructions & Preview Toggle */}
      <div className="rounded-xl border border-[#1E3258] bg-[#080F1E] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
        <div className="flex items-start gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[#06B6D4] shrink-0 mt-0.5" />
          <span>
            <strong className="text-[#F8FAFC]">How to save:</strong> 1. Copy generated output from ChatGPT → 2. Open Notepad / VS Code → 3. Paste → 4. Save as{' '}
            <code className="text-[#06B6D4]">my_game.{ext}</code> → 5. Upload it below.
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowPreview(!showPreview)}
          className="inline-flex items-center gap-1 text-[#06B6D4] hover:text-white font-heading font-bold shrink-0 cursor-pointer"
        >
          {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{showPreview ? 'Hide Prompt' : 'Preview Prompt'}</span>
        </button>
      </div>

      {showPreview && (
        <pre className="p-3 rounded-xl bg-[#080F1E] border border-[#1E3258] text-[11px] font-mono text-[#06B6D4] overflow-x-auto max-h-52 whitespace-pre-wrap">
          {promptText}
        </pre>
      )}
    </div>
  );
};
