'use client';

import { useState, useRef, useEffect } from 'react';

const CUE_META = {
  horn: { label: 'Goal horn', dot: 'bg-red-500', text: 'text-red-400', frame: 'from-red-950/60 to-black/40' },
  whistle: { label: 'Whistle', dot: 'bg-blue-500', text: 'text-blue-400', frame: 'from-blue-950/60 to-black/40' },
  roar: { label: 'Crowd surge', dot: 'bg-amber-500', text: 'text-amber-400', frame: 'from-amber-950/60 to-black/40' },
};

function tsToSeconds(ts) {
  const [m, s] = ts.split(':').map(Number);
  return m * 60 + s;
}

function ClipCard({ clip, onSave, onDiscard, saved }) {
  const meta = CUE_META[clip.cue];
  const [playing, setPlaying] = useState(false);

  return (
    <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl overflow-hidden">
      {playing && clip.url ? (
        <video
          src={clip.url}
          poster={clip.thumbnailUrl || undefined}
          controls
          autoPlay
          onEnded={() => setPlaying(false)}
          className="aspect-video w-full bg-black object-cover"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          disabled={!clip.url}
          className={`relative aspect-video w-full flex items-center justify-center overflow-hidden disabled:cursor-not-allowed ${
            clip.thumbnailUrl ? 'bg-black' : `bg-gradient-to-br ${meta.frame}`
          }`}
        >
          {clip.thumbnailUrl && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={clip.thumbnailUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
            </>
          )}
          <span className="absolute bottom-2 right-2 font-mono text-[10.5px] bg-black/50 px-1.5 py-0.5 rounded">
            {clip.dur}
          </span>
          <div className="relative w-14 h-14 rounded-full bg-black/40 border border-white/20 flex items-center justify-center transition-colors hover:bg-black/60">
            <svg width="18" height="18" viewBox="0 0 24 24" className="fill-white ml-0.5">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        </button>
      )}

      <div className="px-2.5 pt-2">
        <span className="font-mono text-[11px] text-white/40">Captured at {clip.ts}</span>
      </div>

      <div className="px-3 pb-3 pt-1">
        <div className="flex items-center gap-1.5 text-[12.5px] font-semibold mb-2.5">
          <span className={`w-1.5 h-1.5 rounded-sm ${meta.dot}`} />
          <span className={meta.text}>{meta.label}</span>
          <span className="ml-auto font-mono font-normal text-[10.5px] text-white/40">{clip.match}%</span>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => onSave(clip.id)}
            disabled={saved}
            className="flex-1 text-xs py-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] text-white/60 hover:border-emerald-500/50 hover:text-emerald-400 disabled:opacity-40 transition-colors"
          >
            {saved ? 'Saved' : 'Save'}
          </button>
          <button
            onClick={() => onDiscard(clip.id)}
            className="flex-1 text-xs py-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] text-white/60 hover:border-red-500/50 hover:text-red-400 transition-colors"
          >
            Discard
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ClipsPage() {
  const [stage, setStage] = useState('upload'); // 'upload' | 'processing' | 'results'
  const [fileName, setFileName] = useState('');
  const [clips, setClips] = useState([]);
  const [error, setError] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [filter, setFilter] = useState('all');
  const [savedIds, setSavedIds] = useState(new Set());
  const [discardedIds, setDiscardedIds] = useState(new Set());
  const [exporting, setExporting] = useState(false);
  const [reelPreview, setReelPreview] = useState(null); // { url, blob } | null
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);

  const handleUpload = async (file) => {
    setFileName(file.name);
    setStage('processing');
    setError(null);
    setSavedIds(new Set());
    setDiscardedIds(new Set());

    const formData = new FormData();
    formData.append('video', file);

    abortRef.current = new AbortController();

    try {
      const res = await fetch('/api/analyze-clip', {
        method: 'POST',
        body: formData,
        signal: abortRef.current.signal,
      });

      if (!res.ok) throw new Error('Analysis failed');
      const data = await res.json();
      setClips(data.clips ?? []);
      setStage('results');
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Clip analysis error:', err);
      setError('Something went wrong analyzing that video. Try again.');
      setStage('upload');
    }
  };

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) handleUpload(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleUpload(f);
  };

  const handleSave = (id) => setSavedIds((prev) => new Set(prev).add(id));
  const handleDiscard = (id) => setDiscardedIds((prev) => new Set(prev).add(id));

  const handleExport = async () => {
    const selected = clips
      .filter((c) => savedIds.has(c.id) && c.path)
      .sort((a, b) => tsToSeconds(a.ts) - tsToSeconds(b.ts))
      .map((c) => c.path);

    if (selected.length === 0) return;

    setExporting(true);
    try {
      const res = await fetch('/api/export-reel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: selected }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Export failed');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setReelPreview({ url, blob });
    } catch (err) {
      console.error('Reel export error:', err);
      alert('Something went wrong exporting the reel. Try again.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadReel = () => {
    if (!reelPreview) return;
    const a = document.createElement('a');
    a.href = reelPreview.url;
    a.download = 'highlight-reel.mp4';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const closeReelPreview = () => {
    if (reelPreview) URL.revokeObjectURL(reelPreview.url);
    setReelPreview(null);
  };

  const visibleClips = clips
    .filter((c) => !discardedIds.has(c.id))
    .filter((c) => filter === 'all' || c.cue === filter);

  const counts = clips.reduce((acc, c) => ({ ...acc, [c.cue]: (acc[c.cue] || 0) + 1 }), {});

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="max-w-6xl mx-auto px-6 py-10">
        <h1 className="text-2xl font-semibold mb-1">Clips</h1>
        <p className="text-white/50 text-sm mb-8">
          Upload a full game recording and we&apos;ll pull out the highlight moments automatically. You will have an option to see the highlights before you download the file.
        </p>

        {stage !== 'results' && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`border-[1.5px] rounded-2xl px-8 py-14 text-center transition-colors
              ${dragActive ? 'border-blue-500 bg-blue-500/[0.04]' : 'border-white/[0.12] border-dashed bg-white/[0.02]'}
              ${stage === 'processing' ? 'border-solid border-white/[0.08]' : ''}`}
          >
            {stage === 'upload' && (
              <>
                <div className="w-11 h-11 mx-auto mb-4 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeOpacity="0.6" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                </div>
                <h2 className="text-lg font-semibold mb-1.5">Drop in a full game recording</h2>
                <p className="text-white/50 text-[13.5px] mb-6">
                  We&apos;ll scan the audio for goal horns, whistles, and crowd surges.
                </p>
                <div className="flex gap-2.5 justify-center flex-wrap">
                  <label
                    htmlFor="clipUploadInput"
                    className="cursor-pointer bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-full px-5 py-2.5 text-[13.5px] transition-colors"
                  >
                    Choose a video file
                  </label>
                  <input
                    ref={fileInputRef}
                    id="clipUploadInput"
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </div>
                {error && <p className="text-red-400 text-[12.5px] mt-4">{error}</p>}
                <div className="mt-5 font-mono text-[11px] text-white/30">MP4 · MOV · MKV — up to 4 hours</div>
              </>
            )}

            {stage === 'processing' && (
              <div className="text-left">
                <div className="flex items-center gap-3 mb-4">
                  <span className="font-semibold text-sm">{fileName}</span>
                  <span className="font-mono text-white/40 text-xs">analyzing…</span>
                </div>
                <div className="flex items-end gap-0.5 h-12 mb-4">
                  {Array.from({ length: 48 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex-1 bg-white/[0.08] rounded-sm animate-pulse"
                      style={{ height: `${30 + Math.random() * 70}%`, animationDelay: `${(Math.random() * 1.1).toFixed(2)}s` }}
                    />
                  ))}
                </div>
                <p className="text-[12.5px] text-white/50">Scanning audio for cue matches…</p>
              </div>
            )}
          </div>
        )}

        {stage === 'results' && (
          <div>
            <div className="flex items-end justify-between flex-wrap gap-2 mb-1">
              <h2 className="text-lg font-semibold">{clips.length} highlights found</h2>
              
              <span className="font-mono text-xs text-white/40">{fileName}</span>
            </div>
            <p className="text-white/50 text-[13px] mb-3"> Select Clips you would like to save then click create highlight reel to combine the clips</p>
            <p className="text-white/50 text-[13px] mb-6">
              {counts.horn || 0} goal horns · {counts.whistle || 0} whistles · {counts.roar || 0} crowd surges
            </p>

            <div className="flex gap-2 flex-wrap mb-6">
              {[
                { key: 'all', label: 'All', count: clips.length },
                { key: 'horn', label: 'Goal horn', count: counts.horn || 0 },
                { key: 'whistle', label: 'Whistle', count: counts.whistle || 0 },
                { key: 'roar', label: 'Crowd surge', count: counts.roar || 0 },
              ].map((c) => (
                <button
                  key={c.key}
                  onClick={() => setFilter(c.key)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-[12.5px] font-medium transition-colors
                    ${filter === c.key ? 'bg-white/[0.1] text-white border-white/20' : 'bg-white/[0.02] text-white/50 border-white/[0.08]'}`}
                >
                  {c.key !== 'all' && <span className={`w-1.5 h-1.5 rounded-sm ${CUE_META[c.key].dot}`} />}
                  {c.label} <span className="font-mono text-white/30">{c.count}</span>
                </button>
              ))}
            </div>

            <div className="mb-6 flex items-center justify-between flex-wrap gap-3 bg-white/[0.03] border border-white/[0.08] rounded-xl px-5 py-4">
              <span className="text-[13px] text-white/60">
                <b className="text-white">{savedIds.size}</b> clips selected for the reel
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => { setStage('upload'); setClips([]); }}
                  className="border border-white/[0.1] text-white/70 hover:text-white hover:border-white/20 rounded-full px-4 py-2 text-[13.5px] transition-colors"
                >
                  Upload another
                </button>
                <button
                  onClick={handleExport}
                  disabled={savedIds.size === 0 || exporting}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-full px-4 py-2 text-[13.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {exporting ? 'Exporting…' : 'Create Highlight reel'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleClips.map((clip) => (
                <ClipCard
                  key={clip.id}
                  clip={clip}
                  onSave={handleSave}
                  onDiscard={handleDiscard}
                  saved={savedIds.has(clip.id)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {reelPreview && (
        <div
          onClick={closeReelPreview}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-white/[0.08] bg-[#0f1117] p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">Highlight reel preview</h3>
              <button
                onClick={closeReelPreview}
                aria-label="Close"
                className="text-white/40 hover:text-white transition-colors text-lg leading-none"
              >
                ✕
              </button>
            </div>

            <video
              src={reelPreview.url}
              controls
              autoPlay
              className="w-full rounded-lg bg-black aspect-video"
            />

            <div className="flex gap-2 mt-4">
              <button
                onClick={closeReelPreview}
                className="flex-1 border border-white/[0.1] text-white/70 hover:text-white hover:border-white/20 rounded-full px-4 py-2 text-[13.5px] transition-colors"
              >
                Close
              </button>
              <button
                onClick={handleDownloadReel}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-full px-4 py-2 text-[13.5px] transition-colors"
              >
                Download
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}