'use client';

import { use, useEffect, useState } from 'react';
import LineupBoard from '@/components/LineupBoard';
import PlayerModal from '@/components/PlayerModal';
import AskAnalystButton, { teamAnalystQuestion } from '@/components/AskAnalystButton';
import { NHL_TEAMS } from '@/lib/teams';
import { ageFromBirthDate, formatHeight, hideOnError, positionLabel } from '@/lib/ui';

function fullName(player) {
  return `${player.firstName?.default ?? ''} ${player.lastName?.default ?? ''}`.trim();
}

export default function TeamPage({ params }) {
  const { team: teamSlug } = use(params);
  const [team, setTeam] = useState([]);
  const [teamInfo, setTeamInfo] = useState(null);
  const [prospects, setTeamProspects] = useState([]);
  const [activeTab, setActiveTab] = useState('roster');
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  // The route param is the tri-code ("EDM"); teams.js carries the full club
  // name and the legibility-corrected identity colour used on /teams.
  const teamMeta = NHL_TEAMS.find((t) => t.slug === teamSlug);
  const teamName = teamMeta?.name ?? teamSlug;
  const accent = teamMeta?.accent ?? '#3b82f6';

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [data1, data2, data3] = await Promise.all([
          fetch(`/api/nhl/teams?teamName=${teamSlug}`).then(r => r.json()),
          fetch(`/api/nhl/standings?teamName=${teamSlug}`).then(r => r.json()),
          fetch(`/api/nhl/prospects?teamName=${teamSlug}`).then(r => r.json()),
        ]);
        setTeam(data1);
        setTeamInfo(data2.standings[0]);
        setTeamProspects(data3);
      } catch (err) {
        console.error('Error', err);
      }
    };
    fetchData();
  }, [teamSlug]);

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">

      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 px-8 py-7 border-b border-white/[0.08]">
        <img
          src={`https://assets.nhle.com/logos/nhl/svg/${teamSlug}_light.svg`}
          alt="team logo"
          className="w-16 h-16 object-contain"
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{teamName}</h1>
          <p className="text-sm text-white/40 mt-0.5">{teamInfo?.conferenceName} Conference · {teamInfo?.divisionName}</p>
          <div className="flex gap-2 mt-2.5">
            {[
              { label: 'W',   value: teamInfo?.wins },
              { label: 'L',   value: teamInfo?.losses },
              { label: 'OTL', value: teamInfo?.otLosses },
              { label: 'Pts', value: teamInfo?.points },
            ].map(({ label, value }) => (
              <div key={label} className="bg-white/[0.05] border border-white/10 rounded-lg px-3 py-1 text-xs text-white/50">
                {label} <span className="text-white font-semibold ml-1">{value ?? '—'}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="ml-auto flex flex-col items-start gap-1.5 sm:items-end">
          <AskAnalystButton question={teamAnalystQuestion(teamName, teamSlug)} label="Ask the AI Analyst about this team" />
          <p className="text-[11px] text-white/30">Why they sit where they do in the standings</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 px-8 border-b border-white/[0.08] bg-white/[0.02]">
        {['roster', 'lines', 'prospects'].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`text-sm font-medium px-4 py-3 capitalize border-b-2 transition-all
              ${activeTab === tab
                ? 'border-blue-500 text-white'
                : 'border-transparent text-white/40 hover:text-white/70'}`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="px-8 py-7">
        <div className={activeTab === 'roster' ? '' : 'hidden'}>
          {/* items-start so each group stops at its own height instead of all
              three stretching to match the tallest. */}
          <div className="grid items-start gap-x-8 gap-y-9 xl:grid-cols-4">
            <RosterSection
              title="Forwards"
              players={team.forwards}
              onSelect={setSelectedPlayer}
              accent={accent}
              split
              className="xl:col-span-2"
            />
            <RosterSection title="Defense" players={team.defensemen} onSelect={setSelectedPlayer} accent={accent} />
            <RosterSection title="Goalies" players={team.goalies} onSelect={setSelectedPlayer} accent={accent} />
          </div>
        </div>

        <div className={activeTab === 'lines' ? '' : 'hidden'}>
          <LineupBoard
            forwards={team.forwards || []}
            defensemen={team.defensemen || []}
            goalies={team.goalies || []}
            teamAbbrev={teamSlug}
            active={activeTab === 'lines'}
          />
        </div>

        <div className={activeTab === 'prospects' ? '' : 'hidden'}>
          {/* Only two groups here, so a plain even split — no double-width. */}
          <div className="grid items-start gap-x-8 gap-y-9 xl:grid-cols-2">
            <RosterSection title="Forward Prospects" players={prospects.forwards} onSelect={setSelectedPlayer} accent={accent} />
            <RosterSection title="Defense Prospects" players={prospects.defensemen} onSelect={setSelectedPlayer} accent={accent} />
          </div>
        </div>
      </div>

      <PlayerModal player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />
    </div>
  );
}

// Position groups sit side by side rather than stacked, so the page uses its
// width instead of stretching a single row across the whole viewport.
//
// Forwards is deliberately double-width and split into two sub-columns: a
// roster runs roughly 25/14/6, so three EQUAL columns would leave Goalies
// ending ~19 rows above Forwards. Splitting forwards lands the three groups at
// roughly 13 / 14 / 6 rows instead.
//
// `split` uses CSS multi-column rather than a grid because columns flow
// top-to-bottom then across, which keeps roster order readable down each
// column; a grid would deal players left-to-right across the two.
function RosterSection({ title, players, onSelect, accent, split = false, className = '' }) {
  if (!players?.length) return null;
  return (
    <section className={className}>
      <header className="mb-1 flex items-center gap-2.5 border-b border-white/[0.06] px-2 pb-2">
        <span aria-hidden="true" className="h-3.5 w-[3px] rounded-full" style={{ backgroundColor: accent }} />
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/40">{title}</h2>
        <span className="font-mono text-[11px] text-white/20">{players.length}</span>
      </header>

      <div className={split ? 'gap-x-6 sm:columns-2' : ''}>
        {players.map((player, index) => (
          <PlayerRow key={player.id ?? index} player={player} onSelect={onSelect} accent={accent} />
        ))}
      </div>
    </section>
  );
}

function PlayerRow({ player, onSelect, accent }) {
  const height = formatHeight(player.heightInInches);
  const age = ageFromBirthDate(player.birthDate);
  const weight = player.weightInPounds ? `${player.weightInPounds} lb` : null;

  return (
    <button
      type="button"
      onClick={() =>
        onSelect?.({
          id: player.id,
          name: fullName(player),
          headshot: player.headshot,
          position: player.positionCode,
          sweaterNumber: player.sweaterNumber,
        })
      }
      // break-inside-avoid stops a row being split across the two CSS columns;
      // w-full because a button is inline-block by default and would otherwise
      // shrink-wrap inside a column.
      className="group relative flex w-full break-inside-avoid items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 hover:bg-white/[0.04]"
    >
      {/* Team colour on hover only — 25 permanent spines would be stripe soup. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-0 w-[2px] rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-100"
        style={{ backgroundColor: accent }}
      />

      <span className="w-6 shrink-0 text-right font-mono text-[12px] text-white/25 transition-colors group-hover:text-white/50">
        {player.sweaterNumber ?? '—'}
      </span>

      {player.headshot ? (
        <img
          src={player.headshot}
          alt=""
          onError={hideOnError}
          className="h-9 w-9 shrink-0 rounded-full bg-white/[0.05] object-cover object-top"
        />
      ) : (
        <div className="h-9 w-9 shrink-0 rounded-full bg-white/[0.05]" />
      )}

      {/* Vitals stack under the name rather than sitting in right-aligned
          columns. Those right-aligned columns are exactly what produced the
          huge gap on wide screens — left-packed, the row reads the same at any
          column width. */}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-white">{fullName(player)}</span>
        <span className="mt-0.5 block truncate font-mono text-[10.5px] text-white/30">
          {[positionLabel(player.positionCode), player.shootsCatches, height, weight, age && `${age}y`]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
    </button>
  );
}
