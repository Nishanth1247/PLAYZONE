import React, { useState } from 'react';
import { Eye, EyeOff, FileCode, FileSpreadsheet, FileText, Info } from 'lucide-react';
import { toast } from 'sonner';

const SAMPLE_IPL_PLAYERS = [
  { name: 'Virat Kohli', role: 'Batter', basePrice: 2.0, rating: 96, nationality: 'India', isOverseas: false, isCapped: true, auctionSet: 'Capped Indian Batters' },
  { name: 'Rohit Sharma', role: 'Batter', basePrice: 2.0, rating: 94, nationality: 'India', isOverseas: false, isCapped: true, auctionSet: 'Capped Indian Batters' },
  { name: 'Jos Buttler', role: 'Wicketkeeper', basePrice: 2.0, rating: 93, nationality: 'England', isOverseas: true, isCapped: true, auctionSet: 'Capped Overseas Wicketkeepers' },
  { name: 'Glenn Maxwell', role: 'All-Rounder', basePrice: 2.0, rating: 90, nationality: 'Australia', isOverseas: true, isCapped: true, auctionSet: 'Capped Overseas All-Rounders' },
  { name: 'Jasprit Bumrah', role: 'Bowler', basePrice: 2.0, rating: 97, nationality: 'India', isOverseas: false, isCapped: true, auctionSet: 'Capped Indian Bowlers' },
  { name: 'Rashid Khan', role: 'Bowler', basePrice: 2.0, rating: 95, nationality: 'Afghanistan', isOverseas: true, isCapped: true, auctionSet: 'Capped Overseas Bowlers' },
  { name: 'Hardik Pandya', role: 'All-Rounder', basePrice: 2.0, rating: 92, nationality: 'India', isOverseas: false, isCapped: true, auctionSet: 'Capped Indian All-Rounders' },
  { name: 'Rishabh Pant', role: 'Wicketkeeper', basePrice: 2.0, rating: 93, nationality: 'India', isOverseas: false, isCapped: true, auctionSet: 'Capped Indian Wicketkeepers' },
  { name: 'Travis Head', role: 'Batter', basePrice: 2.0, rating: 92, nationality: 'Australia', isOverseas: true, isCapped: true, auctionSet: 'Capped Overseas Batters' },
  { name: 'Pat Cummins', role: 'Bowler', basePrice: 2.0, rating: 93, nationality: 'Australia', isOverseas: true, isCapped: true, auctionSet: 'Capped Overseas Bowlers' },
  { name: 'Abhishek Sharma', role: 'All-Rounder', basePrice: 1.0, rating: 86, nationality: 'India', isOverseas: false, isCapped: false, auctionSet: 'Uncapped Indian Players' },
  { name: 'Nitish Kumar Reddy', role: 'All-Rounder', basePrice: 1.0, rating: 85, nationality: 'India', isOverseas: false, isCapped: false, auctionSet: 'Uncapped Indian Players' },
];

const SAMPLE_CINEMA_PLAYERS = [
  { name: 'Rolex', category: 'Villains / Antagonists', movie: 'Vikram', universe: 'LCU', basePrice: 2.5, rating: 96 },
  { name: 'Vikram', category: 'Heroes / Main Characters', movie: 'Vikram', universe: 'LCU', basePrice: 2.5, rating: 95 },
  { name: 'Iron Man', category: 'Heroes / Main Characters', movie: 'Avengers: Endgame', universe: 'MCU', basePrice: 3.0, rating: 98 },
  { name: 'Thanos', category: 'Villains / Antagonists', movie: 'Avengers: Infinity War', universe: 'MCU', basePrice: 3.0, rating: 97 },
  { name: 'Leo Das', category: 'Heroes / Main Characters', movie: 'Leo', universe: 'LCU', basePrice: 2.0, rating: 93 },
  { name: 'Baahubali', category: 'Legendary Characters', movie: 'Baahubali 2', universe: 'Mahishmati', basePrice: 2.5, rating: 96 },
  { name: 'Joker', category: 'Villains / Antagonists', movie: 'The Dark Knight', universe: 'DC', basePrice: 2.5, rating: 96 },
  { name: 'Black Widow', category: 'Female Characters', movie: 'The Avengers', universe: 'MCU', basePrice: 1.5, rating: 89 },
  { name: 'Vadivelu Nesamani', category: 'Comic Characters', movie: 'Friends', universe: 'Tamil Cinema', basePrice: 1.5, rating: 91 },
  { name: 'Dilli', category: 'Heroes / Main Characters', movie: 'Kaithi', universe: 'LCU', basePrice: 2.0, rating: 94 },
  { name: 'Spider-Man', category: 'Heroes / Main Characters', movie: 'No Way Home', universe: 'MCU', basePrice: 2.0, rating: 92 },
  { name: 'Loki', category: 'Supporting Characters', movie: 'Thor: Ragnarok', universe: 'MCU', basePrice: 1.5, rating: 90 },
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

export const ImportTemplateHelper = ({ mode = 'ipl' }) => {
  const [showExample, setShowExample] = useState(false);

  const isCinema = mode === 'cinema';
  const list = isCinema ? SAMPLE_CINEMA_PLAYERS : SAMPLE_IPL_PLAYERS;

  const sampleJson = isCinema
    ? JSON.stringify({ name: 'Sample Cinema Auction Roster', entries: list }, null, 2)
    : JSON.stringify({ name: 'Sample IPL Auction Roster', entries: list }, null, 2);

  const sampleCsv = isCinema
    ? [
        'name,category,movie,universe,basePrice,rating',
        ...list.map((p) => `${p.name},${p.category},${p.movie},${p.universe},${p.basePrice},${p.rating}`),
      ].join('\n')
    : [
        'name,role,basePrice,rating,nationality,isOverseas,isCapped,auctionSet',
        ...list.map(
          (p) => `${p.name},${p.role},${p.basePrice},${p.rating},${p.nationality},${p.isOverseas},${p.isCapped},${p.auctionSet}`
        ),
      ].join('\n');

  const sampleTxt = isCinema
    ? list.map((p) => `${p.name}, ${p.rating}, ${p.basePrice}, ${p.category}, ${p.movie}`).join('\n')
    : list.map((p) => `${p.name}, ${p.rating}, ${p.basePrice}, ${p.role}`).join('\n');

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
              Download a starter file matching the exact {isCinema ? 'Cinema Auction' : 'IPL Auction'} schema.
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
              isCinema ? 'playzone_cinema_template.json' : 'playzone_ipl_template.json',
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
              isCinema ? 'playzone_cinema_template.csv' : 'playzone_ipl_template.csv',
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
              isCinema ? 'playzone_cinema_template.txt' : 'playzone_ipl_template.txt',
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
              {isCinema ? (
                <span>
                  Required: <code className="text-[#06B6D4]">name</code>. Optional:{' '}
                  <code className="text-[#06B6D4]">category</code>, <code className="text-[#06B6D4]">movie</code>,{' '}
                  <code className="text-[#06B6D4]">universe</code>, <code className="text-[#06B6D4]">basePrice</code>,{' '}
                  <code className="text-[#06B6D4]">rating</code>, <code className="text-[#06B6D4]">image</code>.
                </span>
              ) : (
                <span>
                  Required: <code className="text-[#06B6D4]">name</code>, <code className="text-[#06B6D4]">role</code>,{' '}
                  <code className="text-[#06B6D4]">nationality</code> / <code className="text-[#06B6D4]">isOverseas</code>. Optional:{' '}
                  <code className="text-[#06B6D4]">isCapped</code>, <code className="text-[#06B6D4]">auctionSet</code>,{' '}
                  <code className="text-[#06B6D4]">basePrice</code>, <code className="text-[#06B6D4]">rating</code>, <code className="text-[#06B6D4]">image</code>.
                </span>
              )}
            </div>
            <div className="p-2.5 rounded-xl bg-[#111C33] border border-[#1E3258]">
              <strong className="text-[#F8FAFC] block mb-1">Supported Formats</strong>
              <span>JSON (.json), CSV (.csv), and plain-text lines (.txt). Invalid or missing classifications are flagged before starting.</span>
            </div>
          </div>

          <pre className="p-3 rounded-xl bg-[#080F1E] border border-[#1E3258] text-[11px] font-mono text-[#06B6D4] overflow-x-auto max-h-40">
            {sampleCsv.split('\n').slice(0, 5).join('\n')}
          </pre>
        </div>
      )}
    </div>
  );
};
