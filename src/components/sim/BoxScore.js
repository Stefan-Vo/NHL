'use client';

// A finished game's box score, from the compact record engine.js boxScore
// keeps on each of the user's schedule entries (`gr.box`): the line score by
// period, three stars, the scoring and penalty summary, and each team's
// skaters and goalies. Opened from the Home calendar.

import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { XIcon } from '@phosphor-icons/react';
import { fmtDate, dayDate } from '@/lib/sim/calendar';
import { Segmented, TeamLogo, Headshot, posOf } from './ui';

const perName = (k) => (k <= 3 ? ['1st', '2nd', '3rd'][k - 1] : k === 4 ? 'OT' : `${k - 3}OT`);
const th = 'px-2 pb-1.5 text-right text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/50';
const td = 'px-2 py-1.5 text-right font-mono text-[12.5px] text-white/80';

function LineScore({ lg, gr, box }) {
  const pers = Math.max(3, ...['h', 'a'].flatMap((s) => Object.keys(box[s].per).map(Number)));
  const cols = Array.from({ length: pers }, (_, i) => i + 1);
  const row = (s) => {
    const ab = gr[s], b = box[s];
    const byPer = (k) => b.per[k] ?? { g: 0, sog: 0 };
    const regGoals = cols.reduce((t, k) => t + byPer(k).g, 0);
    const total = s === 'h' ? gr.hs : gr.as;
    return (
      <tr key={s} className="border-t border-white/[0.06]">
        <td className="py-1.5 pr-2"><span className="flex items-center gap-2 text-[13px] font-medium text-white"><TeamLogo ab={ab} className="h-5 w-5" />{ab}</span></td>
        {cols.map((k) => <td key={k} className={td}>{byPer(k).g}</td>)}
        {box.so && <td className={td}>{total - regGoals}</td>}
        <td className={`${td} font-semibold text-white`}>{total}</td>
        <td className={td}>{s === 'h' ? gr.hsog : gr.asog}</td>
        <td className={td}>{b.pp[0]}/{b.pp[1]}</td>
        <td className={td}>{b.pim}</td>
        <td className={td}>{b.hit ?? '–'}</td>
        <td className={td}>{b.blk ?? '–'}</td>
      </tr>
    );
  };
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[420px]">
        <thead>
          <tr>
            <th className={`${th} text-left`}><span className="sr-only">Team</span></th>
            {cols.map((k) => <th key={k} className={th}>{perName(k)}</th>)}
            {box.so && <th className={th}>SO</th>}
            <th className={th}>T</th>
            <th className={th}>SOG</th>
            <th className={th}>PP</th>
            <th className={th}>PIM</th>
            <th className={th} title="Hits">HIT</th>
            <th className={th} title="Blocked shots">BLK</th>
          </tr>
        </thead>
        <tbody>{row('a')}{row('h')}</tbody>
      </table>
    </div>
  );
}

function Summary({ lg, gr, box }) {
  if (!box.ev.length) return <p className="text-[12.5px] text-white/50">No goals or penalties.</p>;
  const order = [];
  for (const e of box.ev) if (!order.includes(e.per)) order.push(e.per);
  return (
    <div className="flex flex-col gap-3">
      {order.map((per) => (
        <div key={per}>
          <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-white/45">{per === 'OT' || /OT$/.test(per) ? per : `${per} period`}</div>
          <ul className="flex flex-col gap-1">
            {box.ev.filter((e) => e.per === per).map((e, i) => {
              const ab = gr[e.s];
              const goal = e.type === 'goal';
              // The text leads with the team code; the logo says it already.
              const text = e.text.replace(/^[A-Z]{3} · /, '');
              return (
                <li key={i} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] ${goal ? 'bg-white/[0.04] text-white' : 'text-white/50'}`}>
                  <span className="w-10 shrink-0 font-mono text-[11px] text-white/50">{e.clk}</span>
                  <TeamLogo ab={ab} className="h-5 w-5 shrink-0" />
                  {goal && e.pid && lg.players[e.pid] && <Headshot src={lg.players[e.pid].head} seed={e.pid} className="h-6 w-6" />}
                  <span className="min-w-0">{goal ? <span className="mr-1.5 rounded bg-emerald-500/20 px-1 text-[10px] font-semibold uppercase text-emerald-200">Goal</span> : null}{text}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function TeamBox({ lg, side, onProfile }) {
  const P = lg.players;
  const sk = side.sk.slice().sort((a, b) => b[1] + b[2] - (a[1] + a[2]) || b[1] - a[1] || b[3] - a[3]);
  const name = (id) => {
    const p = P[id];
    return (
      <button type="button" onClick={() => onProfile?.(id)} className="flex min-w-0 items-center gap-2 rounded text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
        {p && <Headshot src={p.head} seed={id} className="h-6 w-6" />}
        <span className="truncate text-[12.5px] text-white">{p?.n ?? 'Unknown'}</span>
        {p && <span className="shrink-0 text-[10.5px] text-white/45">{posOf(p)}</span>}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[420px]">
          <thead><tr><th className={`${th} text-left`}>Skater</th><th className={th}>G</th><th className={th}>A</th><th className={th}>P</th><th className={th}>SOG</th><th className={th}>PIM</th><th className={th} title="Hits">HIT</th><th className={th} title="Blocked shots">BLK</th></tr></thead>
          <tbody>
            {/* Boxes from before hits and blocks were recorded stop at pim. */}
            {sk.map(([id, g, a, sog, pim, hit, blk]) => (
              <tr key={id} className="border-t border-white/[0.05]">
                <td className="max-w-0 px-2 py-1">{name(id)}</td>
                <td className={td}>{g}</td><td className={td}>{a}</td>
                <td className={`${td} font-semibold ${g + a ? 'text-white' : ''}`}>{g + a}</td>
                <td className={td}>{sog}</td><td className={td}>{pim}</td>
                <td className={td}>{hit ?? '–'}</td><td className={td}>{blk ?? '–'}</td>
              </tr>
            ))}
            {!sk.length && <tr><td colSpan={8} className="px-2 py-3 text-[12.5px] text-white/50">Nobody on the scoresheet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[420px]">
          <thead><tr><th className={`${th} text-left`}>Goalie</th><th className={th}>SA</th><th className={th}>GA</th><th className={th}>SV</th><th className={th}>SV%</th></tr></thead>
          <tbody>
            {side.gk.map(([id, sa, ga]) => (
              <tr key={id} className="border-t border-white/[0.05]">
                <td className="max-w-0 px-2 py-1">{name(id)}</td>
                <td className={td}>{sa}</td><td className={td}>{ga}</td><td className={td}>{sa - ga}</td>
                <td className={td}>{sa ? ((sa - ga) / sa).toFixed(3).replace(/^0/, '') : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function BoxScoreModal({ lg, gr, onClose, onProfile }) {
  const reduce = useReducedMotion();
  const box = gr.box;
  const mine = gr.h === lg.user ? 'h' : 'a';
  const [tab, setTab] = useState(mine);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const won = (mine === 'h' ? gr.hs > gr.as : gr.as > gr.hs);
  const side = (s, right) => (
    <div className={`flex min-w-0 flex-col gap-1.5 ${right ? 'items-end text-right' : ''}`}>
      <TeamLogo ab={gr[s]} className="h-12 w-12" />
      <span className="truncate text-[15px] font-semibold text-white">{lg.teams[gr[s]].name}</span>
      <span className="font-mono text-[11.5px] text-white/50">{s === 'h' ? gr.hsog : gr.asog} shots</span>
    </div>
  );
  const profile = (id) => { onClose(); onProfile?.(id); };
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/65 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`Box score: ${gr.a} at ${gr.h}`}
        initial={reduce ? false : { scale: 0.96, y: 8 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d121b] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.9)]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3">
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.13em] text-white/45">Box score</div>
            <div className="truncate text-[13px] text-white/75">{fmtDate(dayDate(lg, gr.d), { weekday: 'long', month: 'long', day: 'numeric' })} · {lg.teams[gr.h].name} home</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close box score" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/60 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
            <XIcon size={15} weight="bold" />
          </button>
        </header>

        <div className="flex flex-col gap-5 overflow-y-auto px-5 py-4 [scrollbar-width:thin] [&>*]:shrink-0">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            {side('a', false)}
            <div className="text-center">
              <div className="font-mono text-4xl font-semibold text-white">{gr.as}<span className="mx-2 text-white/30">-</span>{gr.hs}</div>
              <div className={`mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${won ? 'text-emerald-300' : 'text-red-300'}`}>Final{gr.ot ? ` / ${gr.ot}` : ''}</div>
            </div>
            {side('h', true)}
          </div>

          {!box ? (
            <p className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[13px] text-white/60">
              No box score for this one: they&apos;re kept for games played from now on. Stats from it are already in the season totals.
            </p>
          ) : (
            <>
              <LineScore lg={lg} gr={gr} box={box} />

              {box.stars?.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-3">
                  {box.stars.map((st, i) => {
                    const p = lg.players[st.id];
                    if (!p) return null;
                    return (
                      <button key={st.id} type="button" onClick={() => profile(st.id)} className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5 text-left outline-none transition-colors hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                        <Headshot src={p.head} seed={p.id} className="h-10 w-10" />
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300/85">{['First', 'Second', 'Third'][i]} star</span>
                          <span className="block truncate text-[13px] font-medium text-white">{p.n}</span>
                          <span className="block truncate text-[11px] text-white/50">{p.t} · {st.line}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <section>
                <h3 className="mb-2 text-[13px] font-semibold text-white">Scoring and penalties</h3>
                <Summary lg={lg} gr={gr} box={box} />
              </section>

              <section>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-[13px] font-semibold text-white">Players</h3>
                  <Segmented label="Team" value={tab} onChange={setTab} options={[[mine, gr[mine]], [mine === 'h' ? 'a' : 'h', gr[mine === 'h' ? 'a' : 'h']]]} />
                </div>
                <TeamBox lg={lg} side={box[tab]} onProfile={profile} />
                {tab !== mine && <p className="mt-2 text-[11.5px] text-white/45">Opponents on the scoresheet only.</p>}
              </section>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
