'use client';

// The visual top of the Coaches & scouts tab (StaffView.js). Display only:
// nothing here changes the sim.
//   StaffRoom    (not shown for now) the coaches' room, a flat illustration in the GM office's
//                style: the four heads at their desks, each with a word of
//                advice drawn from the season. Click one to open his
//                department.
//   OrgChart     the whole staff as a tree from the GM down.
//   StaffRadar   each department's effective rating against the league.

import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import * as ST from '@/lib/sim/staff';
import { isDeveloping } from '@/lib/sim/potential';

export const DEPT_COLOR = { hc: '#7dd3fc', dev: '#6ee7b7', gc: '#fcd34d', sc: '#c4b5fd' };
// What each head is called on the room and the org chart.
export const HEAD_TITLE = { hc: 'Head of Coaching', dev: 'Director of Player Development', gc: 'Head of Goaltending', sc: 'Director of Scouting' };
const NEED = { F: 'a top-six forward', D: 'a top-four defenceman', G: 'a starting goalie' };
const ovrOf = (p) => p.ovr ?? E.playerOvr(p);

// ---------------------------------------------------------------------------
// What each head would say right now
// ---------------------------------------------------------------------------

function headCoachSays(lg) {
  const ab = lg.user;
  const recent = lg.games.filter((g) => g.p && (g.h === ab || g.a === ab)).sort((a, b) => a.d - b.d);
  let streak = 0, kind = null;
  for (let i = recent.length - 1; i >= 0; i--) {
    const g = recent[i];
    const won = (g.h === ab ? g.hs : g.as) > (g.h === ab ? g.as : g.hs);
    if (kind == null) kind = won;
    if (won !== kind) break;
    streak++;
  }
  if (kind === false && streak >= 3) return `We've dropped ${streak} straight. I need more from the top six, starting tonight.`;
  if (kind === true && streak >= 3) return `${streak} in a row. Don't touch the lines; this group is rolling.`;
  // A line with a problem the lines screen flags.
  for (let l = 0; l < 3; l++) {
    const warn = E.unitProfile(lg, ab, 'fwd', l).notes.find((n) => n.kind === 'warn');
    if (warn) return `Line ${l + 1}: ${warn.text.toLowerCase()}. ${warn.why}. Worth a look.`;
  }
  const need = GM.weakestSpot(lg, ab);
  return `If you can find ${NEED[need.g]}, we're a better team. That's our soft spot.`;
}

function devSays(lg) {
  const t = lg.teams[lg.user];
  const young = [...GM.rosterIds(t), ...(t.pros ?? [])].map((id) => lg.players[id]).filter((p) => p && isDeveloping(p) && p.pot);
  if (!young.length) return 'Not much youth in the system right now. A prospect or two would give us something to work with.';
  const best = young.sort((a, b) => (b.pot - ovrOf(b)) - (a.pot - ovrOf(a)) || b.pot - a.pot)[0];
  const room = best.pot - ovrOf(best);
  return room >= 6
    ? `${best.n} (${best.age}) has the most room to grow: ${ovrOf(best)} now, and we think ${best.pot} in him.`
    : `${best.n} is close to what he'll be. The next wave needs to come through the draft.`;
}

function goalieSays(lg) {
  const t = lg.teams[lg.user];
  const gs = t.g.map((id) => lg.players[id]).filter(Boolean);
  const starter = gs[t.starter || 0];
  if (!starter) return 'We need a starter. Nothing else matters as much.';
  const gp = E.gpOf(lg.rec[lg.user]);
  const starts = starter.s?.gp ?? 0;
  if (gp >= 10 && starts / gp > 0.82) return `${E.lastName(starter)} has started ${starts} of ${gp}. Give him a night off before he wears down.`;
  if ((starter.s?.sa ?? 0) >= 200) return `${E.lastName(starter)} is at ${E.svp(starter.s)} this season. ${(starter.s.sa - starter.s.ga) / starter.s.sa >= 0.905 ? 'He is giving us a chance every night.' : 'We need more from him.'}`;
  return `${E.lastName(starter)} looks sharp in practice. Let him settle in.`;
}

function scoutSays(lg) {
  const scouts = ST.scoutsOf(lg, lg.user);
  const covered = new Set(scouts.map((x) => x.reg));
  const share = Math.round([...covered].reduce((t, r) => t + ST.REGION_SHARE[r], 0) * 100);
  const gaps = Object.values(ST.AREAS).filter((A) => !A.regions.some((r) => covered.has(r)));
  if (!scouts.length) return 'We have nobody on the road. Without scouts, our reads on the draft are guesswork.';
  if (gaps.length) return `We cover ${share}% of the draft class, and nothing in ${gaps[0].label}. That's a blind spot.`;
  return `Our scouts cover ${share}% of the draft class. ${share >= 60 ? 'We will know this class well.' : 'More regions would sharpen our board.'}`;
}
const SAYS = { hc: headCoachSays, dev: devSays, gc: goalieSays, sc: scoutSays };

// ---------------------------------------------------------------------------
// The coaches' room
// ---------------------------------------------------------------------------

const RW = 960, RH = 400;
const DESKS = { hc: 120, dev: 360, gc: 600, sc: 840 };

function Desk({ lg, dept, cx, active, onPick }) {
  const head = ST.staffOf(lg, lg.user)[dept];
  const color = DEPT_COLOR[dept];
  const id = `room-photo-${dept}`;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${HEAD_TITLE[dept]}: ${head ? head.n : 'vacant'}. Open the department.`}
      onClick={onPick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } }}
      className="cursor-pointer outline-none"
      style={{ filter: active ? `drop-shadow(0 0 10px ${color}aa)` : undefined, transition: 'filter 150ms' }}
    >
      {/* Chair back, the coach, the desk. */}
      <rect x={cx - 46} y={196} width="92" height="92" rx="14" fill="#1f2530" />
      <clipPath id={id}><circle cx={cx} cy={216} r="40" /></clipPath>
      <circle cx={cx} cy={216} r="44" fill={color} opacity={active ? 1 : 0.65} />
      {head
        ? <image href={ST.staffPhoto(head)} x={cx - 40} y={176} width="80" height="80" clipPath={`url(#${id})`} preserveAspectRatio="xMidYMin slice" />
        : <circle cx={cx} cy={216} r="40" fill="#2a3240" />}
      {!head && <text x={cx} y={222} textAnchor="middle" fontSize="13" fontWeight="700" fill="#94a3b8">Vacant</text>}
      <path d={`M ${cx - 60} 266 Q ${cx} 246 ${cx + 60} 266 L ${cx + 60} 290 L ${cx - 60} 290 Z`} fill="#2b3442" />
      <rect x={cx - 104} y={290} width="208" height="70" rx="4" fill="#6f5440" />
      <rect x={cx - 104} y={290} width="208" height="9" rx="3" fill="#8a6a51" />
      {/* Monitor and nameplate. */}
      <rect x={cx + 36} y={258} width="50" height="34" rx="3" fill="#111827" />
      <rect x={cx + 40} y={262} width="42" height="24" fill={color} opacity="0.35" />
      <rect x={cx + 58} y={292} width="6" height="6" fill="#111827" />
      <rect x={cx - 66} y={316} width="132" height="24" rx="3" fill="#c9a961" />
      <text x={cx} y={332} textAnchor="middle" fontSize="11" fontWeight="800" fill="#2a1f0f">{head ? E.lastName(head).toUpperCase().slice(0, 14) : 'OPEN SEAT'}</text>
      <rect x={cx - 104} y={352} width="208" height="8" fill={color} opacity="0.8" />
      <text x={cx} y={384} textAnchor="middle" fontSize="11" fontWeight="700" fill={active ? '#fff' : 'rgba(255,255,255,0.6)'}>{HEAD_TITLE[dept]}</text>
    </g>
  );
}

export function StaffRoom({ lg, dept, setDept }) {
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${RW} ${RH}`} className="block h-auto w-full" role="group" aria-label="The coaches' room. Each head opens his department.">
        <rect x="0" y="0" width={RW} height={RH} fill="#262d3a" />
        <rect x="0" y="0" width={RW} height="12" fill="#323b4c" />
        <rect x="0" y="300" width={RW} height="100" fill="#3b2f25" />
        <rect x="0" y="296" width={RW} height="5" fill="#3a4456" />
        {/* A team-room board along the back wall. */}
        <rect x="380" y="34" width="200" height="44" rx="4" fill="#0f172a" stroke="#475569" strokeWidth="2" />
        <text x="480" y="62" textAnchor="middle" fontSize="15" fontWeight="800" fill="#e2e8f0" letterSpacing="2">{lg.teams[lg.user].name.toUpperCase().slice(0, 22)}</text>
        {ST.ROLE_ORDER.map((d) => <Desk key={d} lg={lg} dept={d} cx={DESKS[d]} active={dept === d} onPick={() => setDept(d)} />)}
      </svg>
      {/* Speech bubbles: HTML, so the advice wraps. */}
      {ST.ROLE_ORDER.map((d) => (
        <div
          key={d}
          className="pointer-events-none absolute -translate-x-1/2"
          style={{ left: `${(DESKS[d] / RW) * 100}%`, top: `${(92 / RH) * 100}%`, width: `${(220 / RW) * 100}%` }}
        >
          <div
            className="relative rounded-xl border bg-[#f8fafc] px-[0.7em] py-[0.5em] text-[#1e293b] shadow-lg"
            style={{ borderColor: DEPT_COLOR[d], fontSize: 'clamp(9.5px, 1.05vw, 12.5px)', lineHeight: 1.3 }}
          >
            {SAYS[d](lg)}
            <span className="absolute -bottom-[7px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r bg-[#f8fafc]" style={{ borderColor: DEPT_COLOR[d] }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The org chart
// ---------------------------------------------------------------------------

function Person({ p, title, color, onClick, small = false }) {
  const size = small ? 'h-9 w-9' : 'h-12 w-12';
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-col items-center gap-1 rounded-xl px-1.5 py-1 text-center outline-none transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-sky-400/60"
    >
      {p ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ST.staffPhoto(p)} alt="" className={`${size} rounded-full object-cover object-[50%_20%]`} style={{ boxShadow: `0 0 0 2px ${color}` }} />
      ) : (
        <span className={`${size} rounded-full border-2 border-dashed`} style={{ borderColor: `${color}88` }} />
      )}
      <span className={`max-w-[7.5rem] truncate ${small ? 'text-[10.5px]' : 'text-[12px] font-medium'} ${p ? 'text-white/85' : 'text-white/40'}`}>{p ? p.n : 'Open'}</span>
      <span className={`text-[10px] text-white/40 ${small ? 'max-w-[7.5rem] truncate' : 'max-w-[9.5rem] leading-tight'}`}>{title}</span>
    </button>
  );
}

export function OrgChart({ lg, setDept }) {
  const staff = ST.staffOf(lg, lg.user);
  const scouts = ST.scoutsOf(lg, lg.user);
  return (
    <div className="flex flex-col items-center gap-0 p-4">
      <div className="flex flex-col items-center">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-[13px] font-bold text-white">GM</span>
        <span className="mt-1 text-[12px] font-medium text-white">You</span>
        <span className="text-[10px] text-white/40">General manager</span>
      </div>
      <span className="h-5 w-px bg-white/20" />
      <div className="grid w-full grid-cols-2 gap-x-4 gap-y-6 border-t border-white/15 pt-5 lg:grid-cols-4">
        {ST.ROLE_ORDER.map((d) => {
          const color = DEPT_COLOR[d];
          const support = d === 'sc'
            ? ST.supportRoles(d).map((r) => [r, ST.supportOf(lg, lg.user, r)[0] ?? null])
            : ST.supportRoles(d).flatMap((r) => Array.from({ length: ST.TIERS[ST.ROLES[r].tier].seats }, (_, i) => [r, ST.supportOf(lg, lg.user, r)[i] ?? null]));
          return (
            <div key={d} className="flex min-w-0 flex-col items-center">
              <span className="mb-1 text-[10.5px] font-semibold" style={{ color }}>{ST.DEPTS[d]}</span>
              <Person p={staff[d]} title={HEAD_TITLE[d]} color={color} onClick={() => setDept(d)} />
              <span className="h-3 w-px" style={{ background: `${color}66` }} />
              <div className="flex flex-wrap justify-center gap-1 rounded-xl border px-1 py-1" style={{ borderColor: `${color}33` }}>
                {support.map(([r, p], i) => <Person key={`${r}-${i}`} p={p} title={ST.ROLES[r].short ?? ST.TIERS[ST.ROLES[r].tier].label} color={color} onClick={() => setDept(d)} small />)}
              </div>
              {d === 'sc' && (
                <span className="mt-1.5 text-[10.5px] text-white/45">{scouts.length} amateur {scouts.length === 1 ? 'scout' : 'scouts'} in the field</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Staff strength against the league
// ---------------------------------------------------------------------------

export function StaffRadar({ lg }) {
  const depts = ST.ROLE_ORDER;
  const strength = (ab, d) => {
    const keys = ST.ROLES[d].keys;
    return keys.reduce((t, k) => t + ST.deptRating(lg, ab, d, k), 0) / keys.length;
  };
  const mine = depts.map((d) => strength(lg.user, d));
  const league = depts.map((d) => Object.keys(lg.teams).reduce((t, ab) => t + strength(ab, d), 0) / Object.keys(lg.teams).length);
  const rank = depts.map((d, i) => Object.keys(lg.teams).filter((ab) => strength(ab, d) > mine[i] + 1e-9).length + 1);
  const cx = 110, cy = 100, R = 72, lo = 50, hi = 95;
  const pt = (v, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / depts.length;
    const r = (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * R;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const poly = (vals) => vals.map((v, i) => pt(v, i).join(',')).join(' ');
  const labelAt = (i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / depts.length;
    return [cx + Math.cos(a) * (R + 16), cy + Math.sin(a) * (R + 16)];
  };
  return (
    <div className="flex flex-col gap-3">
      <svg viewBox="-26 0 272 200" className="mx-auto block w-full max-w-[320px]" role="img" aria-label={`Staff strength: ${depts.map((d, i) => `${ST.DEPTS[d]} ${Math.round(mine[i])}, league average ${Math.round(league[i])}`).join('; ')}`}>
        {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={depts.map((_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / depts.length; return `${cx + Math.cos(a) * R * k},${cy + Math.sin(a) * R * k}`; }).join(' ')} fill="none" stroke="rgba(255,255,255,0.08)" />)}
        {depts.map((_, i) => { const [x, y] = pt(hi, i); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.08)" />; })}
        <polygon points={poly(league)} fill="rgba(148,163,184,0.12)" stroke="rgba(148,163,184,0.7)" strokeDasharray="3 3" strokeWidth="1.2" />
        <polygon points={poly(mine)} fill="rgba(56,189,248,0.22)" stroke="#38bdf8" strokeWidth="2" />
        {mine.map((v, i) => { const [x, y] = pt(v, i); return <circle key={i} cx={x} cy={y} r="3.2" fill={DEPT_COLOR[depts[i]]} />; })}
        {depts.map((d, i) => { const [x, y] = labelAt(i); return <text key={d} x={x} y={y + 3} textAnchor="middle" fontSize="9" fontWeight="700" fill={DEPT_COLOR[d]}>{ST.DEPTS[d].replace('Player development', 'Development')}</text>; })}
      </svg>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
        {depts.map((d, i) => (
          <li key={d} className="flex items-baseline justify-between gap-2">
            <span className="truncate" style={{ color: DEPT_COLOR[d] }}>{ST.DEPTS[d].replace('Player development', 'Development')}</span>
            <span className="shrink-0 font-mono tabular-nums text-white">{Math.round(mine[i])} <span className="text-white/40">{E.ord(rank[i])}</span></span>
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-3 text-[11px] text-white/45">
        <span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-sky-400" />Your staff</span>
        <span className="flex items-center gap-1"><span className="h-0.5 w-4 border-t border-dashed border-slate-400" />League average</span>
      </p>
    </div>
  );
}

// The section at the top of the tab: the org chart, with the radar. (The
// coaches' room, StaffRoom above, is not shown for now.)
export default function StaffVisual({ lg, setDept }) {
  return (
    <section className="grid gap-5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4 xl:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex min-w-0 flex-col gap-3">
        <h2 className="text-[15px] font-semibold text-white">Your organisation</h2>
        <div className="overflow-hidden rounded-xl border border-white/[0.06]">
          <OrgChart lg={lg} setDept={setDept} />
        </div>
        <p className="text-[11.5px] text-white/45">Click anyone to open their department below.</p>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-[15px] font-semibold text-white">Staff strength</h2>
        <StaffRadar lg={lg} />
      </div>
    </section>
  );
}
