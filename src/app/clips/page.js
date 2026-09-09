'use client';

import { useState, useRef, useEffect } from 'react';

const CUE_META = {
  horn: { label: 'Goal horn', dot: 'bg-red-500', text: 'text-red-400', frame: 'from-red-950/60 to-black/40' },
  whistle: { label: 'Whistle', dot: 'bg-blue-500', text: 'text-blue-400', frame: 'from-blue-950/60 to-black/40' },
  roar: { label: 'Crowd surge', dot: 'bg-amber-500', text: 'text-amber-400', frame: 'from-amber-950/60 to-black/40' },
};

function MiniWave({ seed, cue }) {
  const peakIdx = 11 + (seed % 4);
  const bars = Array.from({ length: 24 }, (_, i) => {
    if (i === peakIdx) return 100;
    return 20 + Math.abs(Math.sin(seed + i * 0.7)) * 55;
  });
  return (
    <div className="flex items-end gap-[1.5px] h-[20px] px-2.5 pt-1.5">
      {bars.map((h, i) => (
        <div
          key={i}
          className={`flex-1 rounded-[1px] ${i === peakIdx ? CUE_META[cue].dot : 'bg-white/[0.08]'}`}
          style={{ height: `${h}%` }}
        />
      ))}
    </div>
  );
}

function ClipCard({ clip, onSave, onDiscard, saved }) {
  const meta = CUE_META[clip.cue];
  return (
    <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl overflow-hidden">
      <div className={`relative h-32 flex items-center justify-center bg-gradient-to-br ${meta.frame}`}>
        <span className="absolute bottom-2 left-2 font-mono text-[10.5px] bg-black/50 px-1.5 py-0.5 rounded">
          {clip.ts}
        </span>
        <span className="absolute bottom-2 right-2 font-mono text-[10.5px] bg-black/50 px-1.5 py-0.5 rounded">
          {clip.dur}
        </span>
        <div className="w-10 h-10 rounded-full bg-black/40 border border-white/20 flex items-center justify-center">
          <svg width="12" height="12" viewBox="0 0 24 24" className="fill-white ml-0.5">
            <path d="M8 5v14l11-7z" />
          </svg>
        </div>
      </div>

      <MiniWave seed={clip.id} cue={clip.cue} />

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

  const visibleClips = clips
    .filter((c) => !discardedIds.has(c.id))
    .filter((c) => filter === 'all' || c.cue === filter);

  const counts = clips.reduce((acc, c) => ({ ...acc, [c.cue]: (acc[c.cue] || 0) + 1 }), {});

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="max-w-6xl mx-auto px-6 py-10">
        <h1 className="text-2xl font-semibold mb-1">Clips</h1>
        <p className="text-white/50 text-sm mb-8">
          Upload a full game recording and we&apos;ll pull out the highlight moments automatically.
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

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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

            <div className="mt-6 flex items-center justify-between flex-wrap gap-3 bg-white/[0.03] border border-white/[0.08] rounded-xl px-5 py-4">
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
                  onClick={() => alert(`Exporting ${savedIds.size} clips into a single highlight reel.`)}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-full px-4 py-2 text-[13.5px] transition-colors"
                >
                  Export highlight reel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}