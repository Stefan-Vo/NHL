'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { hideOnError, positionLabel } from '@/lib/ui';

const FORWARD_SLOTS = [
  { id: 'f-1-LW', posLabel: 'LW', line: 1 },
  { id: 'f-1-C', posLabel: 'C', line: 1 },
  { id: 'f-1-RW', posLabel: 'RW', line: 1 },
  { id: 'f-2-LW', posLabel: 'LW', line: 2 },
  { id: 'f-2-C', posLabel: 'C', line: 2 },
  { id: 'f-2-RW', posLabel: 'RW', line: 2 },
  { id: 'f-3-LW', posLabel: 'LW', line: 3 },
  { id: 'f-3-C', posLabel: 'C', line: 3 },
  { id: 'f-3-RW', posLabel: 'RW', line: 3 },
  { id: 'f-4-LW', posLabel: 'LW', line: 4 },
  { id: 'f-4-C', posLabel: 'C', line: 4 },
  { id: 'f-4-RW', posLabel: 'RW', line: 4 },
];

const DEFENSE_SLOTS = [
  { id: 'd-1-LD', posLabel: 'LD', pair: 1 },
  { id: 'd-1-RD', posLabel: 'RD', pair: 1 },
  { id: 'd-2-LD', posLabel: 'LD', pair: 2 },
  { id: 'd-2-RD', posLabel: 'RD', pair: 2 },
  { id: 'd-3-LD', posLabel: 'LD', pair: 3 },
  { id: 'd-3-RD', posLabel: 'RD', pair: 3 },
];

const GOALIE_SLOTS = [
  { id: 'g-starter', posLabel: 'Starter' },
  { id: 'g-backup', posLabel: 'Backup' },
];

const GROUP_META = {
  forward: { border: 'border-blue-500/50', ring: 'ring-blue-500/60', glow: 'shadow-blue-500/20' },
  defense: { border: 'border-emerald-500/50', ring: 'ring-emerald-500/60', glow: 'shadow-emerald-500/20' },
  goalie: { border: 'border-yellow-500/50', ring: 'ring-yellow-500/60', glow: 'shadow-yellow-500/20' },
};

function groupOf(positionCode) {
  if (positionCode === 'D') return 'defense';
  if (positionCode === 'G') return 'goalie';
  return 'forward';
}

// Turn the /api/nhl/team-lines payload into { slotId: playerId }. Anyone the
// board doesn't know (not on the current roster) is left out, so their slot
// stays empty rather than holding a ghost.
function linesToAssignments(lines, known) {
  if (!lines?.available) return {};
  const out = {};
  const put = (slotId, id) => {
    if (id && known.has(id)) out[slotId] = id;
  };
  for (const l of lines.forwards ?? []) {
    put(`f-${l.line}-LW`, l.slots.LW);
    put(`f-${l.line}-C`, l.slots.C);
    put(`f-${l.line}-RW`, l.slots.RW);
  }
  for (const p of lines.defense ?? []) {
    put(`d-${p.pair}-LD`, p.slots.LD);
    put(`d-${p.pair}-RD`, p.slots.RD);
  }
  put('g-starter', lines.goalies?.starter);
  put('g-backup', lines.goalies?.backup);
  return out;
}

const shortDate = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

// How settled a unit is, in words. The number is the share of the least-used
// member's 5-on-5 time spent with the others.
function cohesionText(c) {
  const pct = Math.round(c * 100);
  if (c >= 0.75) return { label: `Settled · ${pct}%`, tone: 'text-emerald-300/90' };
  if (c >= 0.5) return { label: `Mostly together · ${pct}%`, tone: 'text-white/60' };
  return { label: `Often changed · ${pct}%`, tone: 'text-amber-300/90' };
}

function fullName(p) {
  return `${p.firstName?.default ?? ''} ${p.lastName?.default ?? ''}`.trim();
}

// Stable, module-level components. Defining these inside LineupBoard would give
// React a new component type on every state update (e.g. each dragover), which
// unmounts/remounts the DOM node mid-gesture and makes the browser cancel the
// native drag — the underlying cause of "drag and drop doesn't work" here.

function PlayerAvatar({ player, size }) {
  if (!player.headshot) {
    return <div className={`shrink-0 rounded-full bg-white/[0.06] ${size}`} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={player.headshot}
      alt=""
      draggable={false}
      onError={hideOnError}
      className={`shrink-0 rounded-full bg-white/[0.06] object-cover object-top ${size}`}
    />
  );
}

function Slot({ slot, group, player, isValidTarget, isOver, dimmed, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop }) {
  const meta = GROUP_META[group];

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`relative w-full rounded-xl border transition-all duration-150 ${
        player ? 'border-white/10 bg-white/[0.04]' : 'border-dashed border-white/10 bg-white/[0.02]'
      } ${isValidTarget && !player ? meta.border : ''} ${
        isValidTarget && isOver ? `ring-2 ${meta.ring} scale-[1.03] shadow-lg ${meta.glow}` : ''
      } ${dimmed ? 'opacity-40' : ''}`}
    >
      <span className="absolute -top-2 left-2 rounded bg-[#0f1117] px-1.5 text-[9px] font-bold uppercase tracking-wide text-white/35">
        {slot.posLabel}
      </span>
      {player ? (
        <div
          draggable
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          className="flex cursor-grab items-center gap-2 p-2 active:cursor-grabbing"
        >
          <PlayerAvatar player={player} size="h-10 w-10" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{fullName(player)}</p>
            <p className="text-[10px] text-white/35">#{player.sweaterNumber ?? '-'}</p>
          </div>
        </div>
      ) : (
        <div className="flex h-[54px] items-center justify-center text-[11px] text-white/20">Empty</div>
      )}
    </div>
  );
}

function BenchChip({ player, onDragStart, onDragEnd }) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="flex cursor-grab items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-2 transition-colors hover:border-white/20 active:cursor-grabbing"
    >
      <PlayerAvatar player={player} size="h-8 w-8" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-white">{fullName(player)}</p>
      </div>
      <span className="shrink-0 text-[10px] font-semibold text-white/30">{positionLabel(player.positionCode)}</span>
    </div>
  );
}

function BenchSection({ title, group, players, isValidTarget, onDragOver, onDrop, getChipDragStart, onDragEnd }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`rounded-xl border p-3 transition-colors ${
        isValidTarget ? `${GROUP_META[group].border} bg-white/[0.02]` : 'border-white/[0.06]'
      }`}
    >
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-white/30 transition-colors hover:text-white/50"
      >
        <span>
          {title} <span className="text-white/20">({players.length})</span>
        </span>
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          className={`shrink-0 transition-transform duration-150 ${collapsed ? '-rotate-90' : ''}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            {players.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-white/20">All assigned</p>
            ) : (
              <div className="flex flex-col gap-1.5 pt-2">
                {players.map((p) => (
                  <BenchChip key={p.id} player={p} onDragStart={getChipDragStart(p)} onDragEnd={onDragEnd} />
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function LineupBoard({ forwards = [], defensemen = [], goalies = [], teamAbbrev, active = true }) {
  const [assignments, setAssignments] = useState({});
  // Actual lines from recent games. Fetched only once the Lines tab is opened,
  // so visiting a team's roster never costs a lines computation.
  const [lines, setLines] = useState(null);
  const [linesStatus, setLinesStatus] = useState('idle'); // idle | loading | ready | error
  // Once someone drags a player, stop overwriting their board.
  const [touched, setTouched] = useState(false);
  // Which team the lines request was made for. A ref rather than state: the
  // first version keyed the fetch effect on linesStatus, so setting it to
  // 'loading' re-ran the effect, whose cleanup marked the request cancelled,
  // and every response was thrown away. The board sat on loading forever.
  const requestedFor = useRef(null);
  const [dragging, setDragging] = useState(null); // { player, sourceSlotId, group }
  const [dragOverSlot, setDragOverSlot] = useState(null);

  const rosterKey = useMemo(
    () =>
      [...forwards, ...defensemen, ...goalies]
        .map((p) => p.id)
        .sort((a, b) => a - b)
        .join(','),
    [forwards, defensemen, goalies]
  );

  const playersById = useMemo(() => {
    const map = new Map();
    [...forwards, ...defensemen, ...goalies].forEach((p) => map.set(p.id, p));
    return map;
  }, [forwards, defensemen, goalies]);

  // A new team: forget the previous team's lines and edits.
  useEffect(() => {
    requestedFor.current = null;
    setLines(null);
    setLinesStatus('idle');
    setTouched(false);
    setAssignments({});
  }, [teamAbbrev]);

  useEffect(() => {
    if (!active || !teamAbbrev || requestedFor.current === teamAbbrev) return;
    requestedFor.current = teamAbbrev;
    setLinesStatus('loading');

    // A cold team takes a few seconds; anything past 25s is a hang, and an
    // error message beats an indefinite spinner.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const team = teamAbbrev;

    fetch(`/api/nhl/team-lines/${team}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((json) => {
        // Ignore a late answer for a team the user has since left.
        if (requestedFor.current !== team) return;
        setLines(json);
        setLinesStatus('ready');
      })
      .catch((err) => {
        if (requestedFor.current !== team) return;
        console.error('Team lines failed:', err);
        setLinesStatus('error');
      })
      .finally(() => clearTimeout(timer));
    // No cleanup that cancels: switching tabs mid-request should still let the
    // lines land. A team change is handled by the requestedFor check above.
  }, [active, teamAbbrev]);

  const actualAssignments = useMemo(
    () => linesToAssignments(lines, new Set(playersById.keys())),
    [lines, playersById]
  );
  const hasActual = Object.keys(actualAssignments).length > 0;

  // Seed the board with the actual lines, whichever arrives last of the roster
  // and the lines, unless the user has already started rearranging.
  useEffect(() => {
    if (!rosterKey || touched) return;
    setAssignments(actualAssignments);
  }, [rosterKey, actualAssignments, touched]);

  const assignedIds = useMemo(() => new Set(Object.values(assignments).filter(Boolean)), [assignments]);

  const bench = {
    forward: forwards.filter((p) => !assignedIds.has(p.id)),
    defense: defensemen.filter((p) => !assignedIds.has(p.id)),
    goalie: goalies.filter((p) => !assignedIds.has(p.id)),
  };

  const handleDragStart = (player, sourceSlotId) => (e) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(player.id));
    setDragging({ player, sourceSlotId, group: groupOf(player.positionCode) });
  };

  const handleDragEnd = () => {
    setDragging(null);
    setDragOverSlot(null);
  };

  const handleDragOverSlot = (slotId, group) => (e) => {
    if (!dragging || dragging.group !== group) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverSlot !== slotId) setDragOverSlot(slotId);
  };

  const handleDropOnSlot = (slotId, group) => (e) => {
    e.preventDefault();
    setDragOverSlot(null);
    if (!dragging || dragging.group !== group) {
      setDragging(null);
      return;
    }
    setTouched(true);
    setAssignments((prev) => {
      const next = { ...prev };
      const occupantId = next[slotId] ?? null;
      next[slotId] = dragging.player.id;
      if (dragging.sourceSlotId) {
        next[dragging.sourceSlotId] = occupantId;
      }
      return next;
    });
    setDragging(null);
  };

  const handleDropOnBench = (group) => (e) => {
    e.preventDefault();
    setDragOverSlot(null);
    if (dragging && dragging.group === group && dragging.sourceSlotId) {
      setTouched(true);
      setAssignments((prev) => ({ ...prev, [dragging.sourceSlotId]: null }));
    }
    setDragging(null);
  };

  const handleClear = () => {
    setTouched(true);
    setAssignments({});
  };

  const handleResetToActual = () => {
    setTouched(false);
    setAssignments(actualAssignments);
  };

  // A line's cohesion only describes the line while it still holds the players
  // it was measured on; after a drag it would be describing someone else.
  const unitIntact = (slotIds) =>
    slotIds.every((id) => assignments[id] && assignments[id] === actualAssignments[id]);
  const lineInfo = (line) => {
    const l = lines?.forwards?.find((x) => x.line === line);
    if (!l || !unitIntact([`f-${line}-LW`, `f-${line}-C`, `f-${line}-RW`])) return null;
    return cohesionText(l.cohesion);
  };
  const pairInfo = (pair) => {
    const p = lines?.defense?.find((x) => x.pair === pair);
    if (!p || !unitIntact([`d-${pair}-LD`, `d-${pair}-RD`])) return null;
    return cohesionText(p.cohesion);
  };

  const basedOn = lines?.basedOn;
  const seasonLabel = (id) => (id ? `${String(id).slice(0, 4)}-${String(id).slice(6)}` : '');

  const renderSlot = (slot, group) => {
    const player = assignments[slot.id] ? playersById.get(assignments[slot.id]) : null;
    const isValidTarget = dragging?.group === group;
    return (
      <Slot
        key={slot.id}
        slot={slot}
        group={group}
        player={player}
        isValidTarget={isValidTarget}
        isOver={dragOverSlot === slot.id}
        dimmed={Boolean(dragging) && !isValidTarget}
        onDragStart={player ? handleDragStart(player, slot.id) : undefined}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOverSlot(slot.id, group)}
        onDragLeave={() => setDragOverSlot((s) => (s === slot.id ? null : s))}
        onDrop={handleDropOnSlot(slot.id, group)}
      />
    );
  };

  const renderBenchSection = (title, group, players) => {
    const isValidTarget = dragging?.group === group;
    return (
      <BenchSection
        title={title}
        group={group}
        players={players}
        isValidTarget={isValidTarget}
        onDragOver={(e) => {
          if (isValidTarget) e.preventDefault();
        }}
        onDrop={handleDropOnBench(group)}
        getChipDragStart={(p) => handleDragStart(p, null)}
        onDragEnd={handleDragEnd}
      />
    );
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          {linesStatus === 'loading' && (
            <p className="text-xs text-white/55">Working out the actual lines from recent games…</p>
          )}
          {linesStatus === 'ready' && lines?.available && basedOn && (
            <>
              <p className="text-xs text-white/70">
                Actual lines from the last {basedOn.games.length} games ({shortDate(basedOn.from)} to{' '}
                {shortDate(basedOn.to)}), by shared 5-on-5 ice time.
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-white/50">
                {basedOn.fromPreviousSeason
                  ? `These are the final games of ${seasonLabel(basedOn.games[0]?.seasonId)}, so players who have since left are removed and their slots are open. Lines update once regular-season games are played.`
                  : 'Recent games, not tonight\'s confirmed lineup: a late scratch or injury will not show here.'}{' '}
                Drag anyone to change it.
              </p>
            </>
          )}
          {(linesStatus === 'error' || (linesStatus === 'ready' && !lines?.available)) && (
            <p className="text-xs text-white/55">
              {lines?.reason ?? 'Actual lines are unavailable right now.'} Drag players from the bench to build one.
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {hasActual && (
            <button
              type="button"
              onClick={handleResetToActual}
              disabled={!touched}
              className="rounded-full border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-500/20 disabled:cursor-default disabled:opacity-50"
            >
              Reset to actual lines
            </button>
          )}
          <button
            type="button"
            onClick={handleClear}
            className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-white/60 transition-colors hover:border-white/20 hover:text-white"
          >
            Clear all
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_280px]">
        <div className="space-y-8">
          {/* Forward Lines */}
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-white/30">
              Forward Lines
            </p>
            <div className="space-y-3">
              {[1, 2, 3, 4].map((line) => {
                const info = lineInfo(line);
                return (
                  <div key={line} className="flex items-center gap-3">
                    <span className="w-24 shrink-0">
                      <span className="block text-[11px] font-medium text-white/55">Line {line}</span>
                      {info && (
                        <span
                          className={`block text-[10px] leading-tight ${info.tone}`}
                          title="Share of their 5-on-5 time these players spent on the ice together"
                        >
                          {info.label}
                        </span>
                      )}
                    </span>
                    <div className="grid flex-1 grid-cols-3 gap-2">
                      {FORWARD_SLOTS.filter((s) => s.line === line).map((slot) => renderSlot(slot, 'forward'))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Defense Pairings */}
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-white/30">
              Defense Pairings
            </p>
            <div className="space-y-3">
              {[1, 2, 3].map((pair) => {
                const info = pairInfo(pair);
                return (
                  <div key={pair} className="flex items-center gap-3">
                    <span className="w-24 shrink-0">
                      <span className="block text-[11px] font-medium text-white/55">Pair {pair}</span>
                      {info && (
                        <span
                          className={`block text-[10px] leading-tight ${info.tone}`}
                          title="Share of their 5-on-5 time these players spent on the ice together"
                        >
                          {info.label}
                        </span>
                      )}
                    </span>
                    <div className="grid max-w-xs flex-1 grid-cols-2 gap-2">
                      {DEFENSE_SLOTS.filter((s) => s.pair === pair).map((slot) => renderSlot(slot, 'defense'))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Goalies */}
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-white/30">Goalies</p>
            <div className="grid max-w-xs grid-cols-2 gap-2">
              {GOALIE_SLOTS.map((slot) => renderSlot(slot, 'goalie'))}
            </div>
          </div>
        </div>

        {/* Bench */}
        <div className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/30">Bench</p>
          {renderBenchSection('Forwards', 'forward', bench.forward)}
          {renderBenchSection('Defense', 'defense', bench.defense)}
          {renderBenchSection('Goalies', 'goalie', bench.goalie)}
        </div>
      </div>
    </div>
  );
}
