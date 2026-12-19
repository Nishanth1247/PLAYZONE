import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Upload, 
  FileText, 
  CheckCircle2, 
  AlertTriangle, 
  Sparkles, 
  ArrowRight, 
  Layers, 
  Coins, 
  EyeOff,
  Code2,
  Search,
  Users
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { validateBattleTournamentJSON } from '../../services/battleImportService';
import { CreateWithChatGPTCard } from '../common/CreateWithChatGPTCard';
import { ImportTemplateHelper } from '../common/ImportTemplateHelper';
import { ChatGPTImportGenerator } from '../common/ChatGPTImportGenerator';
import { BATTLE_ARENA_CHATGPT_PROMPT } from '../../services/chatGptPrompts';
import { ImportConfigForm } from '../custom/ImportConfigForm';
import { extractImportTournamentDefaults } from '../../services/importConfigService';
import { useBattleArena } from '../../context/BattleArenaContext';
import { toast } from 'sonner';

export const BattleImportModal = ({
  isOpen,
  onClose,
  teamCount = 4,
  squadSize = 3,
  playersPerTeam,
  onImportSuccess,
}) => {
  if (!isOpen) return null;

  const { initializeBattleTournament } = useBattleArena();

  // Authoritative players per team
  const effectivePlayersPerTeam = Number(playersPerTeam ?? squadSize ?? 3);
  const effectiveTeamCount = Number(teamCount ?? 4);
  const requiredLots = effectiveTeamCount * effectivePlayersPerTeam;

  const [modalStage, setModalStage] = useState('input'); // 'input' | 'config'
  const [activeTab, setActiveTab] = useState('upload'); // 'upload' | 'paste'
  const [jsonText, setJsonText] = useState('');
  const [fileName, setFileName] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [searchPreview, setSearchPreview] = useState('');

  const fileInputRef = useRef(null);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelected(e.target.files[0]);
    }
  };

  const handleFileSelected = (file) => {
    const lowerName = file.name.toLowerCase();
    const isSupported = lowerName.endsWith('.json') || lowerName.endsWith('.csv') || lowerName.endsWith('.txt');
    if (!isSupported) {
      toast.error('Please upload a valid .json, .csv, or .txt tournament/player file.');
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      setJsonText(content);
      runValidation(content, file.name);
    };
    reader.readAsText(file);
  };

  const runValidation = (rawContent, currentFileName = fileName) => {
    const result = validateBattleTournamentJSON(rawContent, {
      teamCount: effectiveTeamCount,
      squadSize: effectivePlayersPerTeam,
      playersPerTeam: effectivePlayersPerTeam,
      fileName: currentFileName,
    });
    setValidationResult(result);
  };

  const handleValidateClick = () => {
    if (!jsonText.trim()) {
      toast.error('Please paste JSON, CSV, or TXT content first.');
      return;
    }
    runValidation(jsonText);
  };

  const isValid = Boolean(validationResult && validationResult.isValid);
  const hasErrors = Boolean(validationResult && !validationResult.isValid);

  const extractedDefaults = React.useMemo(() => {
    if (!validationResult || !validationResult.isValid) return null;
    const raw = validationResult.rawParsed || validationResult.tournament;
    return extractImportTournamentDefaults(raw, 'battle', {
      teamCount: effectiveTeamCount,
      playersPerTeam: effectivePlayersPerTeam,
      squadSize: effectivePlayersPerTeam,
    });
  }, [validationResult, effectiveTeamCount, effectivePlayersPerTeam]);

  const handleLaunchBattle = (runtimeConfig) => {
    try {
      const finalSquad = Number(runtimeConfig.playersPerTeam || runtimeConfig.squadSize || effectivePlayersPerTeam);
      const success = initializeBattleTournament({
        teamCount: runtimeConfig.teams.length,
        selectedTeams: runtimeConfig.teams,
        squadSize: finalSquad,
        playersPerTeam: finalSquad,
        startingPurse: runtimeConfig.teamBudgets?.defaultPurse || 100,
        countdownDuration: runtimeConfig.rules?.countdownSeconds || 20,
        customItems: runtimeConfig.items,
        customTournament: runtimeConfig,
      });

      if (success) {
        toast.success(`Launched Battle Arena with "${runtimeConfig.name}"!`);
        if (onImportSuccess) {
          onImportSuccess({
            tournament: runtimeConfig,
            items: runtimeConfig.items,
            name: runtimeConfig.name,
            runtimeConfig,
            playersPerTeam: finalSquad,
            squadSize: finalSquad,
          });
        }
        onClose();
      }
    } catch (e) {
      toast.error(`Failed to launch battle tournament: ${e.message}`);
    }
  };

  const handleSaveToSetup = (runtimeConfig) => {
    const finalSquad = Number(runtimeConfig.playersPerTeam || runtimeConfig.squadSize || effectivePlayersPerTeam);
    if (onImportSuccess) {
      onImportSuccess({
        tournament: runtimeConfig,
        items: runtimeConfig.items,
        name: runtimeConfig.name,
        runtimeConfig,
        playersPerTeam: finalSquad,
        squadSize: finalSquad,
      });
    }
    toast.success(`Loaded "${runtimeConfig.name}" into Battle Arena setup!`);
    onClose();
  };

  const handleConfirmImport = () => {
    if (!isValid || !validationResult?.tournament) {
      toast.error('Cannot import invalid tournament file.');
      return;
    }

    const { tournament, items } = validationResult;
    onImportSuccess({
      tournament,
      items,
      name: tournament.name,
      fileName,
      playersPerTeam: effectivePlayersPerTeam,
      squadSize: effectivePlayersPerTeam,
    });
    toast.success(`Imported "${tournament.name}" into Battle Arena!`, {
      description: `${items.length} lots loaded. Ready for Round 1 auction (${effectiveTeamCount} teams × ${effectivePlayersPerTeam} players).`,
    });
    onClose();
  };

  const filteredPreviewItems = (validationResult?.items || []).filter((item) => {
    if (!searchPreview) return true;
    const q = searchPreview.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      (item.movie && item.movie.toLowerCase().includes(q)) ||
      (item.category && item.category.toLowerCase().includes(q)) ||
      (item.actor && item.actor.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-4xl rounded-3xl battle-panel border border-[#6198E8]/50 shadow-2xl p-6 sm:p-8 overflow-hidden my-8 bg-[#101B32] text-[#F0F3F8]"
      >
        {/* Glow ambient background halo */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 rounded-full blur-3xl opacity-20 pointer-events-none bg-[#6198E8]" />

        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 mb-5 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <Badge variant="cyan" pulse>
                BATTLE ARENA SETUP
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px] text-[#6198E8] border-[#6198E8]/40">
                {modalStage === 'config' ? 'UNIVERSAL CONFIG' : 'JSON • CSV • TXT COMPATIBLE'}
              </Badge>
            </div>
            <h2 className="text-xl sm:text-2xl font-broadcast font-black text-white tracking-wider uppercase">
              {modalStage === 'config' ? 'Configure Battle Tournament' : 'Import Tournament Roster'}
            </h2>
            <p className="text-xs text-[#B7C3D4] mt-0.5">
              {modalStage === 'config'
                ? 'Customize franchises, squad quotas, purses, and battle rules before entering the arena.'
                : 'Load a custom tournament JSON, CSV, or TXT file for Battle Arena. Entries will enter the Round 1 auction block.'}
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-[#1C2D4B] hover:bg-[#293D5C] border border-[#394C69] text-[#B7C3D4] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {modalStage === 'config' && extractedDefaults ? (
          <div className="relative z-10">
            <ImportConfigForm
              importedData={validationResult.rawParsed || validationResult.tournament}
              defaults={extractedDefaults}
              arenaType="battle"
              onBackToUpload={() => setModalStage('input')}
              onLaunch={handleLaunchBattle}
              onSaveOnly={handleSaveToSetup}
            />
          </div>
        ) : (
          <>
            {/* Section: Custom ChatGPT Import File Generator & Sample Templates */}
            <div className="mb-5 space-y-4 relative z-10">
              <ChatGPTImportGenerator defaultGameType="battle" defaultCount={Math.max(16, requiredLots)} />
              <ImportTemplateHelper mode="players" />
            </div>

            {/* Section: CREATE YOUR OWN BATTLE TOURNAMENT — Create with ChatGPT */}
            <div className="mb-5 relative z-10">
              <CreateWithChatGPTCard
                title="CREATE YOUR OWN BATTLE TOURNAMENT"
                description="Generate a custom Battle Arena tournament with ChatGPT. Copy our prompt, create characters with power ratings, and import them here."
                promptText={BATTLE_ARENA_CHATGPT_PROMPT}
                targetPlatform="Battle Arena"
                badgeText="BATTLE AI GENERATOR"
                accentColor="#6198E8"
              />
            </div>

            {/* Target Requirement Notice */}
            <div className="mb-5 p-3.5 rounded-2xl bg-[#1C2D4B] border border-[#394C69] flex flex-wrap items-center justify-between gap-3 text-xs font-mono relative z-10">
              <div className="flex items-center gap-2 text-[#F0F3F8]">
                <Layers className="w-4 h-4 text-[#6198E8] flex-shrink-0" />
                <span>
                  Target Requirement: <strong className="text-white">{effectiveTeamCount} Teams</strong> ×{' '}
                  <strong className="text-[#6198E8]">{effectivePlayersPerTeam} Players / Team</strong>
                </span>
              </div>
              <span className="font-bold text-[#6198E8] px-2.5 py-1 rounded-lg bg-[#6198E8]/10 border border-[#6198E8]/30">
                Min {requiredLots} Valid Players Required
              </span>
            </div>

            {/* Mode Selector Tabs */}
            <div className="flex gap-2 p-1 rounded-2xl bg-[#0B132B] border border-[#394C69] mb-5 relative z-10">
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-broadcast font-bold tracking-wider transition-all flex items-center justify-center gap-2 ${
                  activeTab === 'upload'
                    ? 'bg-[#1C2D4B] text-[#6198E8] border border-[#6198E8]/40 shadow-sm'
                    : 'text-[#B7C3D4] hover:text-white'
                }`}
              >
                <Upload className="w-4 h-4" />
                FILE UPLOAD (.JSON / .CSV / .TXT)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('paste')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-broadcast font-bold tracking-wider transition-all flex items-center justify-center gap-2 ${
                  activeTab === 'paste'
                    ? 'bg-[#1C2D4B] text-[#6198E8] border border-[#6198E8]/40 shadow-sm'
                    : 'text-[#B7C3D4] hover:text-white'
                }`}
              >
                <Code2 className="w-4 h-4" />
                PASTE TEXT (JSON / CSV / TXT)
              </button>
            </div>

            {/* TAB 1: FILE DRAG & DROP */}
            {activeTab === 'upload' && (
              <div className="space-y-4 relative z-10">
                <div
                  onDragEnter={handleDrag}
                  onDragLeave={handleDrag}
                  onDragOver={handleDrag}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`relative border-2 border-dashed rounded-3xl p-6 sm:p-8 text-center cursor-pointer transition-all ${
                    dragActive
                      ? 'border-[#6198E8] bg-[#6198E8]/10 scale-[1.01]'
                      : 'border-[#394C69] hover:border-[#6198E8]/60 bg-[#0B132B]/80'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.csv,.txt"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1C2D4B] border border-[#394C69] flex items-center justify-center text-[#6198E8] mb-3 shadow-lg">
                    <Upload className="w-7 h-7" />
                  </div>
                  <h3 className="font-broadcast font-bold text-sm text-white mb-1">
                    {fileName ? fileName : 'Drag & drop your tournament file here (.json, .csv, .txt)'}
                  </h3>
                  <p className="text-xs text-[#B7C3D4] max-w-sm mx-auto">
                    Supports BIDBATTLE JSON tournaments, CSV rosters (Name, Rating, BasePrice), or simple line-by-line TXT lists.
                  </p>
                  <div className="mt-3">
                    <Button size="sm" variant="secondary" className="text-xs pointer-events-none">
                      Browse File
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: PASTE CONTENT */}
            {activeTab === 'paste' && (
              <div className="space-y-3 relative z-10">
                <textarea
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder={`Paste content here:
• JSON format: { "schemaVersion": 1, "tournament": { ... }, "entries": [ ... ] }
• CSV format: Name, Rating, BasePrice, Category (e.g. Thalapathy Vijay, 95, 2.0, Action)
• TXT format: One player name per line`}
                  rows={6}
                  className="w-full rounded-2xl p-4 bg-[#0B132B] border border-[#394C69] font-mono text-xs text-[#F0F3F8] focus:outline-none focus:border-[#6198E8] transition-colors resize-none"
                />
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleValidateClick}
                    className="text-xs bg-[#6198E8] hover:bg-[#4d86db] text-[#101B32] font-broadcast font-bold"
                  >
                    Validate & Parse Content
                  </Button>
                </div>
              </div>
            )}

            {/* VALIDATION RESULTS SECTION */}
            {validationResult && (
              <div className="mt-5 space-y-4 relative z-10">
                {/* ERRORS BANNER */}
                {hasErrors && (
                  <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-800 text-rose-200 space-y-2">
                    <div className="flex items-center gap-2 text-rose-400 font-broadcast font-bold text-sm">
                      <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                      <span>Validation Failed ({validationResult.errors.length} Issue{validationResult.errors.length > 1 ? 's' : ''})</span>
                    </div>
                    <ul className="text-xs font-mono space-y-1 pl-6 list-disc max-h-36 overflow-y-auto">
                      {validationResult.errors.map((err, idx) => (
                        <li key={idx} className="text-rose-300">
                          <strong>{err.field || 'Error'}:</strong> {err.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* SUCCESS BANNER & PREVIEW */}
                {isValid && (
                  <div className="space-y-4">
                    {/* Verified Header & Allocation Breakdown */}
                    <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-800 space-y-2 text-emerald-200">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                          <div>
                            <h4 className="font-broadcast font-bold text-sm text-white">
                              {validationResult.tournament.name}
                            </h4>
                            <span className="text-xs text-emerald-300 font-mono">
                              Format: {validationResult.format?.toUpperCase()} • {validationResult.validCount} Valid Players Loaded
                            </span>
                          </div>
                        </div>
                        <Badge variant="neon" className="px-2.5 py-1 text-xs">
                          ✓ Verified for {effectiveTeamCount} Teams ({requiredLots} Required)
                        </Badge>
                      </div>

                      <div className="pt-2 border-t border-emerald-800/60 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                        <div>• Total Imported: <strong className="text-white">{validationResult.totalImported}</strong></div>
                        <div>• Valid Players: <strong className="text-white">{validationResult.validCount}</strong></div>
                        <div>• Required: <strong className="text-emerald-300">{requiredLots} ({effectiveTeamCount}×{effectivePlayersPerTeam})</strong></div>
                        <div>• In Reserve: <strong className="text-amber-300">{validationResult.remainingInReserve} Lots</strong></div>
                      </div>

                      {validationResult.duplicateEntries?.length > 0 && (
                        <div className="pt-2 text-[11px] text-amber-300 font-mono">
                          ℹ️ {validationResult.duplicateEntries.length} duplicate name(s) detected and uniquely assigned.
                        </div>
                      )}
                    </div>

                    {/* Entry Previews (Hidden ratings enforced) */}
                    <div className="rounded-2xl border border-[#394C69] bg-[#0B132B]/90 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="font-broadcast text-xs font-bold text-white uppercase tracking-wider">
                            Roster Preview ({validationResult.items.length} Lots Available)
                          </span>
                          <span className="text-[10px] text-[#B7C3D4] flex items-center gap-1 font-mono">
                            <EyeOff className="w-3 h-3 text-[#B7C3D4]" /> Ratings encrypted during auction
                          </span>
                        </div>
                        <div className="relative w-44">
                          <Search className="w-3.5 h-3.5 text-[#B7C3D4] absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchPreview}
                            onChange={(e) => setSearchPreview(e.target.value)}
                            placeholder="Search lots..."
                            className="w-full pl-8 pr-2 py-1 text-[11px] rounded-lg bg-[#1C2D4B] border border-[#394C69] text-white placeholder-[#B7C3D4] focus:outline-none focus:border-[#6198E8]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                        {filteredPreviewItems.slice(0, 30).map((lot, idx) => (
                          <div
                            key={lot.id || idx}
                            className="p-2.5 rounded-xl bg-[#1C2D4B]/80 border border-[#394C69]/80 text-left flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <h5 className="font-broadcast font-bold text-xs text-white truncate">
                                #{idx + 1} {lot.name}
                              </h5>
                              <span className="text-[10px] text-[#B7C3D4] font-mono block truncate">
                                {lot.movie ? `${lot.movie} • ` : ''}{lot.category}
                              </span>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <span className="text-xs font-mono font-bold text-[#6198E8]">
                                ₹{lot.basePrice} Cr
                              </span>
                              <span className="text-[9px] text-[#B7C3D4] block font-mono">
                                ★ Hidden
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                      {filteredPreviewItems.length > 30 && (
                        <p className="text-[10px] text-[#B7C3D4] text-center font-mono">
                          Showing first 30 of {filteredPreviewItems.length} entries
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-between gap-3 pt-5 mt-5 border-t border-[#394C69] relative z-10">
              <Button variant="ghost" size="sm" onClick={onClose} className="text-xs text-[#B7C3D4] hover:text-white">
                Cancel
              </Button>

              <div className="flex items-center gap-3">
                {isValid && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleConfirmImport}
                    className="text-xs border-[#394C69] hover:border-[#6198E8] text-[#F0F3F8] font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-400" />
                    <span>Apply to Setup ({effectivePlayersPerTeam} / Team)</span>
                  </Button>
                )}

                <Button
                  variant="primary"
                  size="sm"
                  disabled={!isValid}
                  onClick={() => {
                    if (isValid && extractedDefaults) {
                      setModalStage('config');
                    } else {
                      handleConfirmImport();
                    }
                  }}
                  className="text-xs bg-[#6198E8] hover:bg-[#4d86db] text-[#101B32] font-broadcast font-black flex items-center gap-1.5"
                >
                  <span>CONFIGURE TOURNAMENT</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
};
