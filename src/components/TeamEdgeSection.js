'use client';

import { useEffect, useState } from 'react';
import { DIVISIONS } from '@/lib/teams';
import ShotChart from '@/components/ShotChart';
import { Section, StatBar, GoalsAboveExpectedPanel } from '@/components/EdgePanels';
import AskAnalystButton, { teamAnalystQuestion } from '@/components/AskAnalystButton';
import { mph, miles, pct, goalsAboveExpected } from '@/lib/edgeStats';
import { hideOnError } from '@/lib/ui';

const DEFAULT_TEAM = DIVISIONS.flatMap((d) => d.teams).find((t) => t.slug === 'EDM') ?? DIVISIONS[0].teams[0];

function formatLeaderValue(value, unit) {
  if (value == null) return '—';
  if (unit === 'pct') return `${(value * 100).toFixed(1)}%`;
  if (unit === 'miles') return `${value.toFixed(1)} mi`;
  return Math.round(value).toLocaleString();
}

function TeamLeaders() {
  const [state, setState] = useState({ status: 'loading', leaders: [] });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/nhl/edge-team-leaders')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((json) => {
        if (!cancelled) setState({ status: 'ready', leaders: json.leaders ?? [] });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', leaders: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Section
      title="League leaders"
      subtitle="The top club in each tracked category. Edge only publishes the leader per category, not a full ranking."
      accent="#22d3ee"
    >
      {state.status === 'loading' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
          ))}
        </div>
      )}

      {state.status === 'error' && (
        <p className="py-6 text-center text-[13px] italic text-white/40">Couldn&apos;t load team leaders.</p>
      )}

      {state.status === 'ready' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {state.leaders.map((l) => (
            <div key={l.key} className="rounded-xl bg-white/[0.04] p-3.5 text-center">
              {l.team?.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.team.logo} alt="" onError={hideOnError} className="mx-auto h-8 w-8" />
              ) : (
                <div className="mx-auto h-8 w-8" />
              )}
              <p className="mt-2 truncate text-xs font-semibold text-white">{l.team?.abbrev ?? '—'}</p>
              <p className="font-mono text-lg font-bold text-cyan-300">{formatLeaderValue(l.value, l.unit)}</p>
              <p className="mt-0.5 text-[10px] leading-tight text-white/35">{l.label}</p>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function TeamProfile({ data }) {
  const team = data?.team;
  const speed = data?.skatingSpeed;
  const shot = data?.shotSpeed;
  const zone = data?.zoneTimeDetails;
  const sog = data?.sogSummary?.find((s) => s.locationCode === 'all');
  const gax = goalsAboveExpected(data?.sogSummary);
  const name = [team?.placeNameWithPreposition?.default, team?.commonName?.default].filter(Boolean).join(' ');

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
        {team?.teamLogo?.light ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={team.teamLogo.light} alt="" onError={hideOnError} className="h-14 w-14" />
        ) : (
          <div className="h-14 w-14 rounded-full bg-white/[0.06]" />
        )}
        <div className="min-w-0">
          <h3 className="text-xl font-semibold tracking-tight text-white">{name || '—'}</h3>
          <p className="mt-0.5 text-sm text-white/40">
            {[
              team?.conference && `${team.conference} · ${team.division}`,
              team?.wins != null && `${team.wins}-${team.losses}-${team.otLosses}`,
              team?.points != null && `${team.points} pts`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {(name || team?.abbrev) && (
          <AskAnalystButton
            question={teamAnalystQuestion(name || team.abbrev, team?.abbrev)}
            label="Ask the AI Analyst about this team"
            className="ml-auto"
          />
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="Where they rank" subtitle="Rank against all 32 clubs this season.">
          <div className="space-y-4">
            <StatBar
              label="Top skating speed"
              value={mph(speed?.speedMax?.imperial)}
              rank={speed?.speedMax?.rank}
              leagueAvg={mph(speed?.speedMax?.leagueAvg?.imperial)}
            />
            <StatBar
              label="20+ mph bursts"
              value={speed?.burstsOver20?.value?.toLocaleString()}
              rank={speed?.burstsOver20?.rank}
              leagueAvg={speed?.burstsOver20?.leagueAvg?.value?.toLocaleString()}
            />
            <StatBar label="22+ mph bursts" value={speed?.burstsOver22?.value?.toLocaleString()} rank={speed?.burstsOver22?.rank} />
            <StatBar
              label="Top shot speed"
              value={mph(shot?.topShotSpeed?.imperial)}
              rank={shot?.topShotSpeed?.rank}
              leagueAvg={mph(shot?.topShotSpeed?.leagueAvg?.imperial)}
            />
            <StatBar label="Shot attempts 90+ mph" value={shot?.shotAttemptsOver90?.value} rank={shot?.shotAttemptsOver90?.rank} />
            <StatBar
              label="Distance skated"
              value={miles(data?.distanceSkated?.total?.imperial)}
              rank={data?.distanceSkated?.total?.rank}
              leagueAvg={miles(data?.distanceSkated?.total?.leagueAvg?.imperial)}
            />
            {sog && (
              <>
                <StatBar
                  label="Shots on goal"
                  value={sog.shots?.toLocaleString()}
                  rank={sog.shotsRank}
                  leagueAvg={sog.shotsLeagueAvg?.toFixed(0)}
                />
                <StatBar label="Goals" value={sog.goals} rank={sog.goalsRank} leagueAvg={sog.goalsLeagueAvg?.toFixed(0)} />
                <StatBar
                  label="Shooting %"
                  value={pct(sog.shootingPctg)}
                  rank={sog.shootingPctgRank}
                  leagueAvg={pct(sog.shootingPctgLeagueAvg)}
                />
              </>
            )}
            {zone && (
              <>
                <StatBar
                  label="Offensive zone time"
                  value={pct(zone.offensiveZonePctg)}
                  rank={zone.offensiveZoneRank}
                  leagueAvg={pct(zone.offensiveZoneLeagueAvg)}
                />
                <StatBar
                  label="Defensive zone time"
                  value={pct(zone.defensiveZonePctg)}
                  rank={zone.defensiveZoneRank}
                  leagueAvg={pct(zone.defensiveZoneLeagueAvg)}
                />
              </>
            )}
          </div>
        </Section>

        <div className="flex flex-col gap-6">
          <Section title="Shot locations" subtitle="Every shot this team put on net, by area of the ice." accent="#ef4444">
            <ShotChart details={data?.sogDetails} />
          </Section>

          <GoalsAboveExpectedPanel gax={gax} subject="team" />
        </div>
      </div>
    </>
  );
}

export default function TeamEdgeSection() {
  const [teamSlug, setTeamSlug] = useState(DEFAULT_TEAM.slug);
  const [state, setState] = useState({ status: 'loading', data: null });

  const team = DIVISIONS.flatMap((d) => d.teams).find((t) => t.slug === teamSlug) ?? DEFAULT_TEAM;

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', data: null });
    fetch(`/api/nhl/edge-team/${team.id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((json) => {
        if (!cancelled) setState({ status: 'ready', data: json });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [team.id]);

  return (
    <div className="space-y-6">
      <TeamLeaders />

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="team-picker" className="text-[11px] font-semibold uppercase tracking-wider text-white/35">
          Team
        </label>
        <select
          id="team-picker"
          value={teamSlug}
          onChange={(e) => setTeamSlug(e.target.value)}
          className="rounded-full border border-white/[0.08] bg-white/[0.05] px-4 py-2 text-sm text-white outline-none transition-colors focus:ring-1 focus:ring-blue-500/60"
        >
          {DIVISIONS.map((d) => (
            <optgroup key={`${d.conference}-${d.name}`} label={`${d.conference} · ${d.name}`}>
              {d.teams.map((t) => (
                <option key={t.slug} value={t.slug} className="bg-[#0d1119]">
                  {t.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {state.status === 'loading' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-96 animate-pulse rounded-2xl bg-white/[0.03] motion-reduce:animate-none" />
          ))}
        </div>
      )}

      {state.status === 'error' && (
        <p className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-10 text-center text-sm text-white/40">
          Couldn&apos;t load Edge data for {team.name}.
        </p>
      )}

      {state.status === 'ready' && <TeamProfile data={state.data} />}
    </div>
  );
}
