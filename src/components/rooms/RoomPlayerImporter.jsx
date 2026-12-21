import React, { useRef, useState } from 'react';
import { Upload, FileText, AlertTriangle, CheckCircle2, Users, Eye, EyeOff } from 'lucide-react';
import { parseBattleTournamentInput } from '../../services/battleImportService';
import { isIplFormat, classifyIplPlayer } from '../../services/auctionFormatService';
import { useTheme } from '../../theme/ThemeProvider';
import { ImportTemplateHelper } from '../common/ImportTemplateHelper';
import { ChatGPTImportGenerator } from '../common/ChatGPTImportGenerator';

export const RoomPlayerImporter = ({
  gameType = 'auction',
  auctionFormat = 'cinema',
  teamCount = 4,
  playersPerTeam = 3,
  minPlayersRequired = 4,
  importResult,
  onImportParsed,
}) => {
  const { theme } = useTheme();
  const fileInputRef = useRef(null);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [showList, setShowList] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const runParse = (content, name = '') => {
    const effectivePerTeam = gameType === 'battle' ? Number(playersPerTeam) || 3 : Math.max(1, Math.ceil(minPlayersRequired / Math.max(2, teamCount)));
    const parsed = parseBattleTournamentInput(content, {
      teamCount,
      playersPerTeam: effectivePerTeam,
      squadSize: effectivePerTeam,
      fileName: name,
    });
    onImportParsed(parsed);
  };

  const handleFile = (file) => {
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      setRawText(text);
      runParse(text, file.name);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e) => {
    handleFile(e.target.files?.[0]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    handleFile(e.dataTransfer?.files?.[0]);
  };

  const handleParseText = () => {
    runParse(rawText, fileName || 'pasted.txt');
  };

  const validItems = importResult?.items || [];
  const invalidEntries = importResult?.invalidEntries || [];
  const duplicateEntries = importResult?.duplicateEntries || [];
  const errors = importResult?.errors || [];
  const requiredCount = gameType === 'battle' ? Number(teamCount) * Number(playersPerTeam) : minPlayersRequired;
  const hasEnough = validItems.length >= requiredCount;
  const isIpl = gameType === 'auction' && isIplFormat(auctionFormat);
  const missingClassification = isIpl
    ? validItems.filter((p) => !p.role || (!p.nationality && p.isOverseas === undefined) || !p.auctionSet)
    : [];
  const overseasCount = isIpl ? validItems.filter((p) => classifyIplPlayer(p).isOverseas).length : 0;

  return (
    <div className="space-y-4">
      <ChatGPTImportGenerator
        defaultGameType={gameType === 'battle' ? 'battle' : isIpl ? 'ipl' : 'cinema'}
        defaultCount={Math.max(12, requiredCount)}
      />
      <ImportTemplateHelper mode="players" format={isIpl ? 'ipl' : 'cinema'} />

      <div
        onDragEnter={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={(e) => { e.preventDefault(); setDragActive(false); }}
        onDrop={handleDrop}
        className="rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors"
        style={{
          backgroundColor: theme.colors.surface,
          borderColor: dragActive ? '#06B6D4' : theme.colors.border,
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-heading font-bold text-sm sm:text-base" style={{ color: theme.colors.text }}>
              Import {gameType === 'battle' ? 'Fighters / Characters' : 'Auction Players'}
            </h4>
            <p className="text-xs mt-0.5" style={{ color: theme.colors.textSecondary }}>
              Supports JSON, CSV, or TXT files. Minimum required: <span className="font-mono font-bold" style={{ color: theme.colors.accentPrimary }}>{requiredCount}</span> valid entries.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,.txt"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-heading font-bold text-xs uppercase tracking-wider transition-all cursor-pointer shrink-0"
            style={{
              backgroundColor: theme.colors.accentPrimary,
              color: '#101418',
            }}
          >
            <Upload className="w-4 h-4" />
            <span>{fileName ? `Replace (${fileName})` : 'Upload JSON / CSV / TXT'}</span>
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-heading font-semibold block" style={{ color: theme.colors.textSecondary }}>
            Or paste JSON / CSV / TXT player data directly
          </label>
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={4}
            placeholder={'Example TXT/CSV:\nVirat Kohli, Batsman, 2.0, 95\nJasprit Bumrah, Bowler, 2.0, 94\nRohit Sharma, Batsman, 2.0, 92'}
            className="w-full rounded-xl border px-3 py-2.5 text-xs font-mono focus:outline-none"
            style={{
              backgroundColor: theme.colors.bg,
              borderColor: theme.colors.border,
              color: theme.colors.text,
            }}
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!rawText.trim()}
              onClick={handleParseText}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-heading font-bold transition-all disabled:opacity-40 cursor-pointer"
              style={{
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              }}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Validate Pasted Data</span>
            </button>
          </div>
        </div>
      </div>

      {/* Validation Summary */}
      {importResult && (
        <div
          className="rounded-2xl border p-4 space-y-3"
          style={{
            backgroundColor: theme.colors.card,
            borderColor: hasEnough ? 'rgba(88, 182, 140, 0.45)' : 'rgba(216, 120, 120, 0.45)',
          }}
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: theme.colors.surface }}>
              <div className="text-[11px] uppercase font-heading" style={{ color: theme.colors.textSecondary }}>Valid Players</div>
              <div className="font-mono text-lg font-bold" style={{ color: hasEnough ? '#58B68C' : '#D87878' }}>
                {validItems.length}
              </div>
            </div>
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: theme.colors.surface }}>
              <div className="text-[11px] uppercase font-heading" style={{ color: theme.colors.textSecondary }}>Required</div>
              <div className="font-mono text-lg font-bold" style={{ color: theme.colors.text }}>
                {requiredCount}
              </div>
            </div>
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: theme.colors.surface }}>
              <div className="text-[11px] uppercase font-heading" style={{ color: theme.colors.textSecondary }}>Duplicates</div>
              <div className="font-mono text-lg font-bold" style={{ color: duplicateEntries.length ? '#E2AE61' : theme.colors.text }}>
                {duplicateEntries.length}
              </div>
            </div>
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: theme.colors.surface }}>
              <div className="text-[11px] uppercase font-heading" style={{ color: theme.colors.textSecondary }}>Invalid Rows</div>
              <div className="font-mono text-lg font-bold" style={{ color: invalidEntries.length ? '#D87878' : theme.colors.text }}>
                {invalidEntries.length}
              </div>
            </div>
          </div>

          {hasEnough ? (
            <div className="flex items-center justify-between gap-2 text-xs" style={{ color: '#58B68C' }}>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {validItems.length} valid {gameType === 'battle' ? 'fighters' : 'players'} ready
                  {gameType === 'battle' && validItems.length > requiredCount
                    ? ` (${requiredCount} allocated to squads, ${validItems.length - requiredCount} in reserve)`
                    : ''}.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowList((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-heading font-semibold cursor-pointer"
                style={{
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                  backgroundColor: theme.colors.surface,
                }}
              >
                {showList ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showList ? 'Hide List' : 'Review List'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs" style={{ color: '#D87878' }}>
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Only {validItems.length} valid entries imported. You need at least {requiredCount} for {teamCount} teams
                {gameType === 'battle' ? ` with ${playersPerTeam} players per team` : ''}.
              </span>
            </div>
          )}

          {isIpl && validItems.length > 0 && (
            <div className="p-3 rounded-xl bg-[#2563EB]/10 border border-[#2563EB]/30 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#94A3B8]">
                🏏 IPL Pool: <strong className="text-[#F8FAFC]">{validItems.length - overseasCount} Indian</strong> •{' '}
                <strong className="text-[#06B6D4]">{overseasCount} Overseas</strong>
              </span>
              {missingClassification.length > 0 && (
                <span className="text-[#F59E0B] font-medium">
                  ⚠ {missingClassification.length} player(s) had missing role/nationality/set and were auto-classified.
                </span>
              )}
            </div>
          )}

          {errors.length > 0 && (
            <div className="text-xs space-y-1 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300">
              {errors.slice(0, 3).map((err, i) => (
                <div key={i}>{err.message || String(err)}</div>
              ))}
            </div>
          )}

          {invalidEntries.length > 0 && (
            <div className="text-xs space-y-1 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200">
              <div className="font-semibold">Invalid rows detected:</div>
              {invalidEntries.slice(0, 5).map((inv, i) => (
                <div key={i} className="font-mono text-[11px]">
                  Row {inv.row || inv.index || i + 1}: {inv.reason || inv.name || 'Invalid data'}
                </div>
              ))}
            </div>
          )}

          {showList && validItems.length > 0 && (
            <div
              className="max-h-56 overflow-y-auto rounded-xl border divide-y"
              style={{ borderColor: theme.colors.border, backgroundColor: theme.colors.bg }}
            >
              {validItems.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="px-3 py-2 flex items-center justify-between text-xs gap-2"
                  style={{ borderColor: theme.colors.border }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px]" style={{ color: theme.colors.textMuted }}>
                      #{idx + 1}
                    </span>
                    <span className="font-semibold truncate" style={{ color: theme.colors.text }}>
                      {item.name}
                    </span>
                    {(item.role || item.category) && (
                      <span
                        className="px-2 py-0.5 rounded-md text-[10px] font-heading"
                        style={{ backgroundColor: theme.colors.surface, color: theme.colors.textSecondary }}
                      >
                        {item.role || item.category}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                    <span style={{ color: theme.colors.accentPrimary }}>₹{Number(item.basePrice || 1).toFixed(2)} Cr</span>
                    {item.rating != null && (
                      <span style={{ color: theme.colors.textSecondary }}>OVR {item.rating}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
