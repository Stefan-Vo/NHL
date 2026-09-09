'use client';

import { useEffect, useState } from 'react';

export default function TeamPage({ params }) {
  const [team, setTeam] = useState([]);
  const [teamInfo, setTeamInfo] = useState(null);
  const [prospects, setTeamProspects] = useState([]);
  const [activeTab, setActiveTab] = useState('roster');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [data1, data2, data3] = await Promise.all([
          fetch(`/api/nhl/teams?teamName=${params.team}`).then(r => r.json()),
          fetch(`/api/nhl/standings?teamName=${params.team}`).then(r => r.json()),
          fetch(`/api/nhl/prospects?teamName=${params.team}`).then(r => r.json()),
        ]);
        setTeam(data1);
        setTeamInfo(data2.standings[0]);
        setTeamProspects(data3);
      } catch (err) {
        console.error('Error', err);
      }
    };
    fetchData();
  }, [params.team]);

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">

      {/* Header */}
      <div className="flex items-center gap-6 px-8 py-7 border-b border-white/[0.08]">
        <img
          src={`https://assets.nhle.com/logos/nhl/svg/${params.team}_light.svg`}
          alt="team logo"
          className="w-16 h-16 object-contain"
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{params.team}</h1>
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
      </div>

      {/* Tabs */}
      <div className="flex gap-1 px-8 border-b border-white/[0.08] bg-white/[0.02]">
        {['roster', 'prospects'].map((tab) => (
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
        {activeTab === 'roster' && (
          <div className="space-y-8">
            <RosterSection title="Forwards"  players={team.forwards} />
            <RosterSection title="Defense"   players={team.defensemen} />
            <RosterSection title="Goalies"   players={team.goalies} />
          </div>
        )}
        {activeTab === 'prospects' && (
          <div className="space-y-8">
            <RosterSection title="Forward Prospects"  players={prospects.forwards}   Card={ProspectCard} />
            <RosterSection title="Defense Prospects"  players={prospects.defensemen} Card={ProspectCard} />
          </div>
        )}
      </div>
    </div>
  );
}

function RosterSection({ title, players, Card = PlayerCard }) {
  if (!players?.length) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/30 mb-3">{title}</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3">
        {players.map((player, index) => (
          <Card key={index} player={player} />
        ))}
      </div>
    </div>
  );
}

function PlayerCard({ player }) {
  return (
    <div className="bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.08] hover:border-blue-500/40 rounded-xl overflow-hidden transition-all duration-150 hover:-translate-y-0.5 cursor-pointer">
      <img
        src={player.headshot}
        alt="headshot"
        className="w-full h-32 object-contain bg-white/[0.03]"
      />
      <div className="p-2.5">
        <p className="text-xs font-semibold text-white truncate">
          {player.firstName.default} {player.lastName.default}
        </p>
        <div className="flex items-center gap-1.5 mt-1">
          <span className="text-[10px] font-bold text-blue-400 bg-blue-500/10 rounded px-1.5 py-0.5">
            #{player.sweaterNumber}
          </span>
          <span className="text-[10px] text-white/35">{player.positionCode}</span>
        </div>
      </div>
    </div>
  );
}

function ProspectCard({ player }) {
  return (
    <div className="bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.08] hover:border-blue-500/40 rounded-xl overflow-hidden transition-all duration-150 hover:-translate-y-0.5 cursor-pointer">
      <img
        src={player.headshot}
        alt="headshot"
        className="w-full h-32 object-contain bg-white/[0.03]"
      />
      <div className="p-2.5">
        <p className="text-xs font-semibold text-white truncate">
          {player.firstName.default} {player.lastName.default}
        </p>
        <div className="flex items-center gap-1.5 mt-1">
          <span className="text-[10px] font-bold text-blue-400 bg-blue-500/10 rounded px-1.5 py-0.5">
            #{player.sweaterNumber}
          </span>
          <span className="text-[10px] text-white/35">{player.positionCode}</span>
        </div>
      </div>
    </div>
  );
}