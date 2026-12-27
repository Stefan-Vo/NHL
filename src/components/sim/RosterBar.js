'use client';

// Saved rosters on the team picker (src/lib/sim/rosterStore.js): which one
// this new career starts from, and making a new one from live data when the
// ratings look stale. A roster is every NHL and AHL player as rated when it
// was made; it only changes when its ratings are edited by hand (Edit
// ratings, RosterEditor.js).

import { useCallback, useEffect, useState } from 'react';
import { btn } from './ui';
import RosterEditor from './RosterEditor';

const date = (s) => new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export default function RosterBar({ lg, onRoster }) {
  const current = lg.source?.roster ?? null;
  const [rosters, setRosters] = useState(null);
  const [error, setError] = useState('');
  const [making, setMaking] = useState(false);
  const [label, setLabel] = useState('');
  const [building, setBuilding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/sim/rosters');
      const data = await res.json();
      setRosters(data.rosters ?? []);
      if (data.error) setError(data.error);
    } catch (err) {
      setRosters([]);
      setError(err.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const build = async () => {
    setBuilding(true);
    setError('');
    try {
      const res = await fetch('/api/sim/rosters', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setMaking(false);
      setLabel('');
      await load();
      onRoster(data.roster.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBuilding(false);
    }
  };
  const remove = async () => {
    setConfirmDelete(false);
    const res = await fetch(`/api/sim/rosters?id=${current.id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setError(data.error || 'Could not delete it.'); return; }
    await load();
    onRoster(null);
  };

  // No database: the league was built live and there's nothing to choose.
  if (!current && rosters && !rosters.length) return null;
  const field = 'rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12.5px] text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';
  return (
    <section className="mb-6 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor="roster-pick" className="text-[12.5px] font-medium text-white">Roster</label>
        <select
          id="roster-pick"
          className={`${field} max-w-[22rem]`}
          value={current?.id ?? ''}
          disabled={building || !rosters?.length}
          onChange={(e) => onRoster(Number(e.target.value))}
        >
          {!rosters && current && <option value={current.id}>{current.label}</option>}
          {(rosters ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.label} · {date(r.createdAt)}{r.editedPlayers ? ` · ${r.editedPlayers} edited` : ''}{r.id === rosters[0].id ? ' (latest)' : ''}
            </option>
          ))}
        </select>
        {!making && !building && (
          <>
            {current && <button type="button" className={btn.small} onClick={() => setEditing(true)}>Edit ratings</button>}
            <button type="button" className={btn.small} onClick={() => setMaking(true)}>Make a new roster</button>
            {current && (rosters?.length ?? 0) > 1 && (confirmDelete ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] text-white/60">
                Delete {current.label}?
                <button type="button" className={btn.small} onClick={remove}>Delete</button>
                <button type="button" className={btn.small} onClick={() => setConfirmDelete(false)}>Keep</button>
              </span>
            ) : (
              <button type="button" className={`${btn.small} text-white/50`} onClick={() => setConfirmDelete(true)}>Delete</button>
            ))}
          </>
        )}
      </div>
      {making && !building && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            className={`${field} w-56`}
            placeholder={`Roster ${(rosters?.length ?? 0) + 1}`}
            value={label}
            maxLength={60}
            onChange={(e) => setLabel(e.target.value)}
            aria-label="Name for the new roster"
          />
          <button type="button" className={btn.small} onClick={build}>Build it</button>
          <button type="button" className={btn.small} onClick={() => setMaking(false)}>Cancel</button>
          <span className="text-[11.5px] text-white/50">Pulls today&apos;s NHL and AHL rosters and stats and rates everyone again. Takes a minute or two. Your other rosters stay as they are.</span>
        </div>
      )}
      {building && (
        <p role="status" className="mt-2 flex items-center gap-2 text-[12.5px] text-white/70">
          <span className="h-2 w-2 animate-pulse rounded-full bg-blue-400 motion-reduce:animate-none" />
          Building a new roster from live NHL and AHL data. This takes a minute or two.
        </p>
      )}
      {!making && !building && (
        <p className="mt-1.5 text-[11.5px] text-white/50">
          Every player rated as of the day the roster was made, plus any edits you&apos;ve saved to it. A new career starts from the one picked here; careers already under way keep theirs.
        </p>
      )}
      {error && <p className="mt-2 text-[12px] text-rose-300">{error}</p>}
      {/* Saving reloads the list and the league, so the team picker shows the new ratings. */}
      {editing && current && <RosterEditor roster={current} onClose={() => { setEditing(false); onRoster(current.id); }} onSaved={load} />}
    </section>
  );
}
