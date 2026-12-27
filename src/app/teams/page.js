import Link from 'next/link';
import { DIVISIONS } from '@/lib/teams';
import { getStandings } from '@/lib/nhl';

// Standings move at most once per game night; getStandings caches upstream at
// the same interval.
export const revalidate = 300;

const CLINCH_LABELS = {
  p: 'Presidents Trophy',
  z: 'Clinched conference',
  y: 'Clinched division',
  x: 'Clinched playoff berth',
};

function StreakText({ code, count }) {
  if (!code) return <span className="text-white/20">—</span>;
  const tone = code === 'W' ? 'text-emerald-400/90' : code === 'L' ? 'text-red-400/80' : 'text-amber-400/80';
  return (
    <span className={`font-mono ${tone}`}>
      {code}
      {count ?? ''}
    </span>
  );
}

// Goal differential as a centre-anchored bar — the sign is the story, so zero
// sits in the middle and the fill grows outward rather than left-to-right.
function DiffBar({ value, max }) {
  if (value == null) return <div className="hidden w-[104px] lg:block" />;
  const positive = value >= 0;
  const pct = max ? Math.min(100, (Math.abs(value) / max) * 100) : 0;
  return (
    <div className="hidden w-[104px] items-center justify-end gap-2 lg:flex">
      <span className={`w-8 text-right font-mono text-[11px] ${positive ? 'text-emerald-400/80' : 'text-red-400/75'}`}>
        {positive ? '+' : ''}
        {value}
      </span>
      <div className="relative h-1.5 w-16 rounded-full bg-white/[0.06]">
        <span className="absolute left-1/2 top-1/2 h-2.5 w-px -translate-y-1/2 bg-white/15" />
        <span
          className={`absolute top-0 h-full ${positive ? 'rounded-r-full bg-emerald-500/70' : 'rounded-l-full bg-red-500/60'}`}
          style={positive ? { left: '50%', width: `${pct / 2}%` } : { right: '50%', width: `${pct / 2}%` }}
        />
      </div>
    </div>
  );
}

function Row({ team, row, maxDiff }) {
  const clinch = CLINCH_LABELS[row?.clinchIndicator];
  const eliminated = row?.clinchIndicator === 'e';
  const wildcard = row?.wildcardSequence === 1 || row?.wildcardSequence === 2;

  return (
    <Link
      href={`/teams/${team.slug}`}
      title={clinch ?? undefined}
      className={`group relative flex items-center gap-3 overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.02] py-2.5 pl-4 pr-3 transition-colors duration-150 hover:border-white/[0.14] hover:bg-white/[0.05] sm:gap-4 ${
        eliminated ? 'opacity-55 hover:opacity-100' : ''
      }`}
    >
      {/* Team identity spine. Sits inside the row's own overflow-hidden so it
          picks up the rounded corners instead of poking past them. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[3px] opacity-70 transition-opacity duration-150 group-hover:opacity-100"
        style={{ backgroundColor: team.accent }}
      />
      {/* Colour wash that only appears on hover, so eight rows of team colour
          never fight each other at rest. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        style={{ background: `linear-gradient(90deg, ${team.accent}1f 0%, transparent 55%)` }}
      />

      <span className="relative w-4 shrink-0 text-right font-mono text-[11px] text-white/30">
        {row?.divisionSequence ?? '–'}
      </span>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={row?.teamLogo ?? `https://assets.nhle.com/logos/nhl/svg/${team.slug}_light.svg`}
        alt=""
        className="relative h-7 w-7 shrink-0 object-contain"
      />

      <span className="relative flex min-w-0 items-center gap-2">
        <span className="truncate text-[13.5px] font-medium text-white">{team.name}</span>
        {clinch && <span className="hidden h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/80 sm:block" />}
        {wildcard && (
          <span className="hidden shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-amber-300/90 sm:block">
            WC{row.wildcardSequence}
          </span>
        )}
      </span>

      <span className="relative ml-auto flex items-center gap-3 sm:gap-5">
        <span className="hidden font-mono text-[11.5px] text-white/40 sm:block">
          {row ? `${row.wins}-${row.losses}-${row.otLosses}` : '—'}
        </span>
        <span className="w-8 text-right font-mono text-[13.5px] font-semibold tabular-nums text-white">
          {row?.points ?? '—'}
        </span>
        <span className="hidden w-14 text-right font-mono text-[11px] text-white/35 md:block">
          {row ? `${row.l10Wins}-${row.l10Losses}-${row.l10OtLosses}` : ''}
        </span>
        <span className="hidden w-7 text-right text-[11.5px] md:block">
          <StreakText code={row?.streakCode} count={row?.streakCount} />
        </span>
        <DiffBar value={row?.goalDifferential} max={maxDiff} />
      </span>
    </Link>
  );
}

function ColumnHeadings() {
  return (
    <div className="flex items-center gap-3 px-4 pb-1.5 sm:gap-4">
      <span className="w-4 shrink-0" />
      <span className="h-7 w-7 shrink-0" />
      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/25">Team</span>
      <span className="ml-auto flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/25 sm:gap-5">
        <span className="hidden sm:block">Record</span>
        <span className="w-8 text-right">Pts</span>
        <span className="hidden w-14 text-right md:block">Last 10</span>
        <span className="hidden w-7 text-right md:block">Strk</span>
        <span className="hidden w-[104px] text-right lg:block">Goal diff</span>
      </span>
    </div>
  );
}

export default async function TeamsPage() {
  let standings = [];
  let unavailable = false;
  try {
    standings = await getStandings();
  } catch {
    // The NHL API rate-limits hard (see CLAUDE.md). If it's throttling, this
    // page still has to work as a team picker — so fall back to the static
    // roster list rather than failing the whole route.
    unavailable = true;
  }

  const byAbbrev = new Map(standings.map((r) => [r.teamAbbrev?.default, r]));
  const maxDiff = Math.max(1, ...standings.map((r) => Math.abs(r.goalDifferential ?? 0)));

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="mx-auto max-w-6xl px-6 py-8 sm:px-8">
        <div className="mb-7">
          <h1 className="text-xl font-semibold text-white">Teams</h1>
          <p className="mt-1 text-sm text-white/35">
            {unavailable
              ? 'Live standings are unavailable right now — pick a team to view their roster and prospects.'
              : 'Current standings by division. Select a team to view their roster, lines and prospects.'}
          </p>
        </div>

        <div className="flex flex-col gap-8">
          {DIVISIONS.map((division) => {
            const rows = division.teams
              .map((team) => ({ team, row: byAbbrev.get(team.slug) }))
              .sort((a, b) => (a.row?.divisionSequence ?? 99) - (b.row?.divisionSequence ?? 99));

            return (
              <section key={`${division.conference}-${division.name}`}>
                <header className="mb-3 flex items-baseline gap-2 border-b border-white/[0.08] pb-2">
                  <h2 className="text-base font-bold text-white">{division.name}</h2>
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-white/30">
                    {division.conference} Conference
                  </span>
                </header>

                {!unavailable && <ColumnHeadings />}

                <div className="flex flex-col gap-1.5">
                  {rows.map(({ team, row }, i) => (
                    <div key={team.slug}>
                      <Row team={team} row={row} maxDiff={maxDiff} />
                      {/* Top 3 in each division clinch a spot outright; everyone
                          below is chasing a wild card. Only meaningful once the
                          standings have actually loaded. */}
                      {!unavailable && i === 2 && (
                        <div className="flex items-center gap-3 px-1 pt-2.5 pb-1">
                          <span className="h-px flex-1 bg-gradient-to-r from-blue-500/30 to-white/[0.06]" />
                          <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-white/25">
                            Playoff line
                          </span>
                          <span className="h-px flex-1 bg-gradient-to-l from-blue-500/30 to-white/[0.06]" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {!unavailable && (
          <p className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-white/25">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" /> Clinched
            </span>
            <span className="flex items-center gap-1.5">
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-amber-300/90">
                WC
              </span>
              Wild card position
            </span>
            <span>Dimmed rows are eliminated from playoff contention.</span>
          </p>
        )}
      </div>
    </div>
  );
}
