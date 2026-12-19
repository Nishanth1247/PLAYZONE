import React, { useState } from 'react';
import { Download, Eye, EyeOff, FileCode, FileSpreadsheet, FileText, Info } from 'lucide-react';
import { toast } from 'sonner';

const SAMPLE_PLAYERS = [
  { name: 'Virat Kohli', role: 'Batsman', basePrice: 2.0, rating: 95 },
  { name: 'Jasprit Bumrah', role: 'Bowler', basePrice: 2.0, rating: 94 },
  { name: 'Rohit Sharma', role: 'Batsman', basePrice: 2.0, rating: 92 },
  { name: 'Ravindra Jadeja', role: 'All-Rounder', basePrice: 1.5, rating: 90 },
  { name: 'Rashid Khan', role: 'Bowler', basePrice: 2.0, rating: 93 },
  { name: 'Hardik Pandya', role: 'All-Rounder', basePrice: 1.5, rating: 89 },
  { name: 'Jos Buttler', role: 'Wicketkeeper', basePrice: 2.0, rating: 91 },
  { name: 'Pat Cummins', role: 'Bowler', basePrice: 2.0, rating: 91 },
  { name: 'Shubman Gill', role: 'Batsman', basePrice: 1.5, rating: 88 },
  { name: 'Suryakumar Yadav', role: 'Batsman', basePrice: 1.5, rating: 90 },
  { name: 'Trent Boult', role: 'Bowler', basePrice: 1.5, rating: 88 },
  { name: 'KL Rahul', role: 'Wicketkeeper', basePrice: 1.5, rating: 87 },
];

const SAMPLE_CHARADES = [
  { title: '3 Idiots', category: 'Bollywood', difficulty: 'Easy' },
  { title: 'Inception', category: 'Hollywood', difficulty: 'Medium' },
  { title: 'Spider-Man', category: 'Superheroes', difficulty: 'Easy' },
  { title: 'Moonwalk', category: 'Actions', difficulty: 'Easy' },
  { title: 'Interstellar', category: 'Sci-Fi', difficulty: 'Hard' },
  { title: 'Baahubali', category: 'Indian Cinema', difficulty: 'Easy' },
  { title: 'Riding a Rollercoaster', category: 'Actions', difficulty: 'Medium' },
  { title: 'The Dark Knight', category: 'Hollywood', difficulty: 'Medium' },
];

const triggerDownload = (filename, content, mimeType) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast.success(`Downloaded ${filename}`);
};

export const ImportTemplateHelper = ({ mode = 'players' }) => {
  const [showExample, setShowExample] = useState(false);

  const isCharades = mode === 'charades';

  const sampleJson = isCharades
    ? JSON.stringify({ name: 'Sample Dumb Charades Pack', prompts: SAMPLE_CHARADES }, null, 2)
    : JSON.stringify({ name: 'Sample PLAYZONE Roster', players: SAMPLE_PLAYERS }, null, 2);

  const sampleCsv = isCharades
    ? ['title,category,difficulty', ...SAMPLE_CHARADES.map((p) => `${p.title},${p.category},${p.difficulty}`)].join('\n')
    : ['name,role,basePrice,rating', ...SAMPLE_PLAYERS.map((p) => `${p.name},${p.role},${p.basePrice},${p.rating}`)].join('\n');

  const sampleTxt = isCharades
    ? SAMPLE_CHARADES.map((p) => `${p.title} | ${p.category} | ${p.difficulty}`).join('\n')
    : SAMPLE_PLAYERS.map((p) => `${p.name}, ${p.role}, ${p.basePrice}, ${p.rating}`).join('\n');

  return (
    <div className="rounded-2xl border border-[#1E3258] bg-[#0B1220] p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#06B6D4] shrink-0 mt-0.5" />
          <div>
            <div className="text-xs font-heading font-bold text-[#F8FAFC]">
              Don&apos;t have an import file? Create one using our template.
            </div>
            <div className="text-[11px] text-[#94A3B8]">
              Download a starter file matching the exact {isCharades ? 'Dumb Charades' : 'PLAYZONE'} parser schema.
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowExample(!showExample)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#1E3258] bg-[#172541] hover:border-[#06B6D4] text-[11px] font-heading font-bold text-[#06B6D4] shrink-0 self-start sm:self-auto cursor-pointer"
        >
          {showExample ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{showExample ? 'Hide Example' : 'View Example & Rules'}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            triggerDownload(
              isCharades ? 'playzone_charades_template.json' : 'playzone_players_template.json',
              sampleJson,
              'application/json'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#2563EB]/50 bg-[#2563EB]/15 hover:bg-[#2563EB]/25 text-xs font-heading font-bold text-[#60A5FA] cursor-pointer transition-colors"
        >
          <FileCode className="w-3.5 h-3.5" />
          <span>Download Sample JSON</span>
        </button>

        <button
          type="button"
          onClick={() =>
            triggerDownload(
              isCharades ? 'playzone_charades_template.csv' : 'playzone_players_template.csv',
              sampleCsv,
              'text/csv'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#06B6D4]/50 bg-[#06B6D4]/15 hover:bg-[#06B6D4]/25 text-xs font-heading font-bold text-[#06B6D4] cursor-pointer transition-colors"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Download Sample CSV</span>
        </button>

        <button
          type="button"
          onClick={() =>
            triggerDownload(
              isCharades ? 'playzone_charades_template.txt' : 'playzone_players_template.txt',
              sampleTxt,
              'text/plain'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#8B5CF6]/50 bg-[#8B5CF6]/15 hover:bg-[#8B5CF6]/25 text-xs font-heading font-bold text-[#C4B5FD] cursor-pointer transition-colors"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Download Sample TXT</span>
        </button>
      </div>

      {showExample && (
        <div className="pt-2 border-t border-[#1E3258] space-y-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#94A3B8]">
            <div className="p-2.5 rounded-xl bg-[#111C33] border border-[#1E3258]">
              <strong className="text-[#F8FAFC] block mb-1">Required &amp; Optional Fields</strong>
              {isCharades ? (
                <span>
                  Required: <code className="text-[#06B6D4]">title</code> (or prompt text). Optional:{' '}
                  <code className="text-[#06B6D4]">category</code>, <code className="text-[#06B6D4]">difficulty</code> (Easy/Medium/Hard).
                </span>
              ) : (
                <span>
                  Required: <code className="text-[#06B6D4]">name</code>. Optional:{' '}
                  <code className="text-[#06B6D4]">role</code>, <code className="text-[#06B6D4]">basePrice</code> (&gt; 0),{' '}
                  <code className="text-[#06B6D4]">rating</code> (0–1000).
                </span>
              )}
            </div>
            <div className="p-2.5 rounded-xl bg-[#111C33] border border-[#1E3258]">
              <strong className="text-[#F8FAFC] block mb-1">Supported Formats</strong>
              <span>JSON (.json), CSV (.csv), and plain-text lines (.txt). Duplicate or invalid rows are flagged before import.</span>
            </div>
          </div>

          <pre className="p-3 rounded-xl bg-[#080F1E] border border-[#1E3258] text-[11px] font-mono text-[#06B6D4] overflow-x-auto max-h-40">
            {sampleTxt.split('\n').slice(0, 4).join('\n')}
          </pre>
        </div>
      )}
    </div>
  );
};
