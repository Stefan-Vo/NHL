'use client';

// The roster editor: hand-edit players' ratings in a saved roster (opened
// from RosterBar). Edits are previewed live with the same rules the server
// uses (src/lib/sim/rosterEdit.js) and saved in one batch (PATCH
// /api/sim/rosters). New careers started from the roster get them; careers
// already under way keep their own copy of the league.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlassIcon, ArrowCounterClockwiseIcon, XIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import * as RE from '@/lib/sim/rosterEdit';
import { AFFILIATES } from '@/lib/sim/ahl';
import { btn, Segmented, TeamLogo, Headshot } from './ui';

const ATTRS = [['sht', 'SHT'], ['ply', 'PLY'], ['skt', 'SKT'], ['dfn', 'DEF'], ['iq', 'IQ'], ['phy', 'PHY'], ['fo', 'FO']];
const PAGE = 50;
const groupOf = (p) => (p.pos === 'G' ? 'G' : p.pos === 'D' ? 'D' : 'F');

// A number box that commits on Enter or blur (not every keystroke, so typing
// 85 doesn't pass through 8). Keyed by its value, so an outside change
// (another field moving it) shows at once.
function Num({ value, onCommit, label, wide = false, strong = false, changed = false }) {
  const commit = (e) => {
    const v = Number(e.currentTarget.value);
    if (Number.isFinite(v) && v !== value) onCommit(v);
    else e.currentTarget.value = value;
  };
  return (
    <input
      key={value}
      type="number"
      inputMode="numeric"
      defaultValue={value}
      aria-label={label}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = value; e.currentTarget.blur(); } }}
      className={`${wide ? 'w-12' : 'w-10'} rounded-md border bg-white/[0.04] px-1 py-1 text-center font-mono tabular-nums outline-none [appearance:textfield] focus-visible:ring-2 focus-visible:ring-blue-500/60 [&::-webkit-inner-spin-button]:appearance-none ${strong ? 'text-[14px] font-semibold text-white' : 'text-[12px] text-white/85'} ${changed ? 'border-amber-300/60' : 'border-white/10'}`}
    />
  );
}

export default function RosterEditor({ roster, onClose, onSaved }) {
  const [body, setBody] = useState(null);
  const [error, setError] = useState('');
  const [, setV] = useState(0);
  const bump = () => setV((v) => v + 1);
  const touched = useRef(new Set());
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [q, setQ] = useState('');
  const [league, setLeague] = useState('NHL');
  const [team, setTeam] = useState('all');
  const [grp, setGrp] = useState('all');
  const [editedOnly, setEditedOnly] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [confirmClose, setConfirmClose] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/sim/league?roster=${roster.id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      E.useScale(data);
      touched.current = new Set();
      setBody(data);
    } catch (err) {
      setError(err.message);
    }
  }, [roster.id]);
  useEffect(() => { load(); }, [load]);

  const all = useMemo(() => (body ? [...RE.playersOf(body).values()] : []), [body]);
  const teams = useMemo(() => (body ? body.teams.map((t) => t.slug).sort() : []), [body]);
  const dirty = touched.current.size;

  const change = (p, fn) => { fn(p); touched.current.add(String(p.id)); setNote(''); bump(); };
  const save = async () => {
    const edits = {};
    for (const id of touched.current) {
      const hit = RE.playersOf(body).get(id);
      if (!hit) continue;
      const p = hit.p;
      edits[id] = !p.orig ? { revert: true } : p.pos === 'G' ? { gk: p.gk } : { at: p.at };
    }
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/sim/rosters?id=${roster.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ edits }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      touched.current = new Set();
      setNote(`Saved ${data.changed.length} player${data.changed.length === 1 ? '' : 's'} to ${roster.label}. ${data.roster.editedPlayers} edited in total.`);
      bump();
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  const close = () => { if (dirty && !confirmClose) { setConfirmClose(true); return; } onClose(); };

  // Escape closes (asking first if there are unsaved changes).
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !e.target.closest?.('input')) closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const needle = q.trim().toLowerCase();
  const list = all
    .filter(({ p, team: tm, league: lgName }) =>
      (league === 'all' || lgName === league) && (team === 'all' || tm === team) && (grp === 'all' || groupOf(p) === grp)
      && (!editedOnly || p.orig) && (!needle || p.n.toLowerCase().includes(needle)))
    .sort((a, b) => b.p.ovr - a.p.ovr || a.p.n.localeCompare(b.p.n));
  const edited = all.filter(({ p }) => p.orig).length;
  const sel = 'rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12.5px] text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

  return (
    <div role="dialog" aria-modal="true" aria-label={`Edit ratings: ${roster.label}`} className="fixed inset-0 z-[80] flex flex-col bg-[#070b12]">
      <header className="flex flex-wrap items-center gap-3 border-b border-white/[0.08] px-5 py-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-white">Edit ratings · {roster.label}</h2>
          <p className="text-[11.5px] text-white/55">{edited} player{edited === 1 ? '' : 's'} edited in this roster{dirty ? ` · ${dirty} unsaved change${dirty === 1 ? '' : 's'}` : ''}. New careers from this roster use your numbers; careers already under way keep theirs.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {confirmClose ? (
            <>
              <span className="text-[12.5px] text-amber-200">Close without saving {dirty} change{dirty === 1 ? '' : 's'}?</span>
              <button type="button" className={btn.small} onClick={onClose}>Close anyway</button>
              <button type="button" className={btn.small} onClick={() => setConfirmClose(false)}>Keep editing</button>
            </>
          ) : (
            <>
              <button type="button" className={btn.small} disabled={!dirty || saving} onClick={load}>Discard</button>
              <button type="button" className={`${btn.primary} py-1.5`} disabled={!dirty || saving} onClick={save}>{saving ? 'Saving…' : 'Save changes'}</button>
              <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-white/70 hover:bg-white/[0.08] hover:text-white" aria-label="Close" onClick={close}><XIcon size={16} /></button>
            </>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-5 py-2.5">
        <label className="relative">
          <span className="sr-only">Search players</span>
          <MagnifyingGlassIcon size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/45" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="Search players" className={`${sel} w-52 pl-8`} />
        </label>
        <Segmented label="League" value={league} onChange={(v) => { setLeague(v); setTeam('all'); setShown(PAGE); }} options={[['NHL', 'NHL'], ['AHL', 'AHL'], ['all', 'Both']]} />
        <select aria-label="Team" value={team} onChange={(e) => { setTeam(e.target.value); setShown(PAGE); }} className={sel}>
          <option value="all">All teams</option>
          {teams.map((ab) => <option key={ab} value={ab}>{league === 'AHL' ? `${AFFILIATES[ab]?.[0] ?? ab} (${ab})` : ab}</option>)}
        </select>
        <Segmented label="Position" value={grp} onChange={(v) => { setGrp(v); setShown(PAGE); }} options={[['all', 'All'], ['F', 'F'], ['D', 'D'], ['G', 'G']]} />
        <label className="flex items-center gap-1.5 text-[12.5px] text-white/70">
          <input type="checkbox" checked={editedOnly} onChange={(e) => { setEditedOnly(e.target.checked); setShown(PAGE); }} /> Edited only
        </label>
        <span className="ml-auto text-[11.5px] text-white/45">{list.length} player{list.length === 1 ? '' : 's'}</span>
      </div>

      {(error || note) && <p role="status" className={`px-5 pt-2 text-[12.5px] ${error ? 'text-rose-300' : 'text-emerald-200'}`}>{error || note}</p>}

      <div className="min-h-0 flex-1 overflow-auto px-5 pb-6 [scrollbar-width:thin]">
        {!body && !error && <p className="py-10 text-center text-[13px] text-white/55">Loading {roster.label}…</p>}
        {body && (
          <table className="mt-2 w-full min-w-[980px] text-[12.5px]">
            <thead className="sticky top-0 z-10 bg-[#070b12]">
              <tr className="text-[10.5px] uppercase tracking-[0.08em] text-white/50">
                <th className="py-2 pr-2 text-left font-semibold">Player</th>
                <th className="px-1 font-semibold">OVR</th>
                <th className="px-1 font-semibold">POT</th>
                {ATTRS.map(([, l]) => <th key={l} className="px-1 font-semibold">{l}</th>)}
                <th className="px-1 text-left font-semibold"><span className="sr-only">Changes</span></th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, shown).map(({ p, team: tm, league: lgName }) => {
                const o = p.orig;
                return (
                  <tr key={p.id} className={`border-t border-white/[0.05] ${o ? 'bg-amber-300/[0.04]' : ''}`}>
                    <td className="py-1.5 pr-2">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Headshot src={p.head} seed={p.id} className="h-8 w-8" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-white">{p.n}</span>
                          <span className="flex items-center gap-1.5 text-[11px] text-white/55">
                            <TeamLogo ab={tm} className="h-3.5 w-3.5" />
                            {lgName === 'AHL' ? `${AFFILIATES[tm]?.[1] ?? tm} (AHL)` : tm} · {p.pos} · {p.age ?? '–'}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="px-1 text-center">
                      <span className="inline-flex items-center gap-0.5">
                        <button type="button" aria-label={`Lower ${p.n}'s overall`} className="grid h-6 w-6 place-items-center rounded-full text-white/60 hover:bg-white/[0.08] hover:text-white" onClick={() => change(p, (x) => RE.setOverall(x, x.ovr - 1))}><MinusIcon size={11} /></button>
                        <Num value={p.ovr} label={`${p.n} overall`} wide strong changed={!!o && o.ovr !== p.ovr} onCommit={(v) => change(p, (x) => RE.setOverall(x, v))} />
                        <button type="button" aria-label={`Raise ${p.n}'s overall`} className="grid h-6 w-6 place-items-center rounded-full text-white/60 hover:bg-white/[0.08] hover:text-white" onClick={() => change(p, (x) => RE.setOverall(x, x.ovr + 1))}><PlusIcon size={11} /></button>
                      </span>
                    </td>
                    <td className="px-1 text-center font-mono text-white/55">{p.pot ?? '–'}</td>
                    {p.pos === 'G' ? (
                      <td colSpan={ATTRS.length} className="px-1">
                        <span className="flex items-center gap-2 text-[11.5px] text-white/55">
                          Goaltending <Num value={p.gk} label={`${p.n} goaltending`} changed={!!o && o.gk !== p.gk} onCommit={(v) => change(p, (x) => RE.setGk(x, v))} />
                        </span>
                      </td>
                    ) : p.at ? ATTRS.map(([k, l]) => (
                      <td key={k} className="px-1 text-center">
                        <Num value={p.at[k]} label={`${p.n} ${l}`} changed={!!o && o.at?.[k] !== p.at[k]} onCommit={(v) => change(p, (x) => RE.setAttributes(x, { [k]: v }))} />
                      </td>
                    )) : <td colSpan={ATTRS.length} className="px-1 text-white/45">No attributes</td>}
                    <td className="px-1">
                      {o && (
                        <span className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-amber-200">
                          was {o.ovr}
                          <button type="button" aria-label={`Put ${p.n} back to ${o.ovr}`} title="Put him back" className="grid h-6 w-6 place-items-center rounded-full text-white/60 hover:bg-white/[0.08] hover:text-white" onClick={() => change(p, RE.revert)}><ArrowCounterClockwiseIcon size={12} /></button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {body && list.length > shown && (
          <div className="py-4 text-center"><button type="button" className={btn.small} onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button></div>
        )}
        {body && !list.length && <p className="py-10 text-center text-[13px] text-white/55">No players match.</p>}
      </div>
    </div>
  );
}
