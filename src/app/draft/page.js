"use client";

import React, { useState, useEffect } from 'react';

const PlayerRow = ({ player, index, isOpen, onToggle, youtubeId}) => {
  const location = [player.birthCity, player.birthStateProvince, player.birthCountry]
    .filter(Boolean).join(', ');
  const height = `${Math.floor(player.heightInInches / 12)}'${player.heightInInches % 12}"`;

  
  return (
    <>
      <div
        onClick={onToggle}
        className={`grid grid-cols-[40px_1fr_80px_80px] items-center px-3 py-2 rounded-lg cursor-pointer border transition-all
          ${isOpen
            ? 'bg-blue-50 border-blue-200'
            : 'border-transparent hover:bg-gray-100 hover:border-gray-200'
          }`}
      >
        <span className="text-sm text-gray-400">{index + 1}</span>
        <div>
          <p className="text-sm font-medium text-gray-900">{player.firstName} {player.lastName}</p>
          <p className="text-xs text-gray-400">{player.lastAmateurClub} · {player.lastAmateurLeague}</p>
        </div>
        <span className="text-sm text-gray-600 text-right">{player.positionCode}</span>
        <span className="text-sm font-medium text-blue-600 text-right">#{player.midtermRank}</span>
      </div>

        {isOpen && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <Detail label="Position" value={`${player.positionCode} · Shoots ${player.shootsCatches}`} />
            <Detail label="Height" value={height} />
            <Detail label="Weight" value={`${player.weightInPounds} lbs`} />
            <Detail label="Born" value={player.birthDate} />
            <Detail label="Hometown" value={location} />
            <Detail label="Club" value={player.lastAmateurClub} />
            <Detail label="League" value={player.lastAmateurLeague} />
            </div>

            {/* YouTube embed */}
            {youtubeId && (
            <div className="mt-3 rounded-lg overflow-hidden aspect-video">
                <iframe
                src={`https://www.youtube.com/embed/${youtubeId}`}
                title={`${player.firstName} ${player.lastName} highlights`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full"
                />
            </div>
            )}
        </div>

      )}
    </>
  );
};

const Detail = ({ label, value }) => (
  <div className="flex flex-col gap-0.5">
    <span className="text-[11px] uppercase tracking-wider text-gray-400">{label}</span>
    <span className="text-sm font-medium text-gray-900">{value}</span>
  </div>
);

const PlayerTable = ({ players }) => {
  const [openIndex, setOpenIndex] = useState(null);
  const highlightVideos = {
  'Gavin McKenna': 'faJF6coS9bs',
  'Ivar Stenberg': 'G6whlVngcx0',
  'Alberts Smits' : '-bGv9nlEHHw',
  'Oscar Hemming' : 'OvS3J5pmmQQ',
  'Adam Novotny' : 'qIsZRDm0myc'
   };

  return (
    <div>
      <div className="grid grid-cols-[40px_1fr_80px_80px] px-3 py-1">
        {['#', 'Player', 'Pos', 'Rank'].map((h) => (
          <span key={h} className="text-[11px] uppercase tracking-widest text-gray-400 last:text-right">{h}</span>
        ))}
      </div>
      {players?.slice(0, 16).map((player, index) => (
        <PlayerRow
          key={`${player.firstName}-${player.lastName}-${player.midtermRank}`}
          player={player}
          index={index}
          isOpen={openIndex === index}
          onToggle={() => setOpenIndex(openIndex === index ? null : index)}
          youtubeId={highlightVideos[`${player.firstName} ${player.lastName}`]}
        />
      ))}
    </div>
  );
};

export default function DraftPage() {
  const [northAmerican, setNorthAmerican] = useState([]);
  const [international, setInternational] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('na');

const [manualPlayers, setManualPlayers] = useState([]);
const [form, setForm] = useState({ firstName: '', lastName: '', positionCode: '', midtermRank: '', lastAmateurClub: '', lastAmateurLeague: '', youtubeId: ''});

const handleAdd = () => {
  if (!form.firstName || !form.lastName) return; // basic validation
  setManualPlayers(prev => [...prev, { ...form, heightInInches: 0, weightInPounds: 0, shootsCatches: '', birthDate: '', birthCity: '', birthStateProvince: '', birthCountry: '' }]);
  setForm({ firstName: '', lastName: '', positionCode: '', midtermRank: '', lastAmateurClub: '', lastAmateurLeague: '', youtubeId: '' });
};


  useEffect(() => {
    const fetchData = async () => {
      try {
        const [resNA, resIntl] = await Promise.all([
          fetch('/api/nhl/draft?region=1'),
          fetch('/api/nhl/draft?region=2'),
        ]);
        if (!resNA.ok) throw new Error("Failed to fetch North American players");
        if (!resIntl.ok) throw new Error("Failed to fetch International players");

        const [dataNa, dataIntl] = await Promise.all([
          resNA.json(),
          resIntl.json(),
        ]);
        setNorthAmerican(dataNa.rankings);
        setInternational(dataIntl.rankings);
      } catch (err) {
        console.error('Error', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) return <p className="text-center text-gray-400 mt-20 text-xl">Loading...</p>;

return (
  <div className="max-w-2xl mx-auto p-8">
    <div className="flex gap-2 mb-6">
      <button
        onClick={() => setTab('na')}
        className={`text-sm px-4 py-1.5 rounded-full border transition-all
          ${tab === 'na' ? 'bg-blue-50 border-blue-200 text-blue-600' : 'border-gray-200 text-gray-500 hover:border-gray-300'}`}
      >
        North American
      </button>
      <button
        onClick={() => setTab('intl')}
        className={`text-sm px-4 py-1.5 rounded-full border transition-all
          ${tab === 'intl' ? 'bg-blue-50 border-blue-200 text-blue-600' : 'border-gray-200 text-gray-500 hover:border-gray-300'}`}
      >
        International
      </button>
      <button
        onClick={() => setTab('my')}
        className={`text-sm px-4 py-1.5 rounded-full border transition-all
          ${tab === 'my' ? 'bg-blue-50 border-blue-200 text-blue-600' : 'border-gray-200 text-gray-500 hover:border-gray-300'}`}
      >
        My Players {manualPlayers.length > 0 && `(${manualPlayers.length})`}
      </button>
    </div>

    {/* North American Tab */}
    {tab === 'na' && (
      <>
        <h1 className="text-lg font-medium text-gray-900 border-b border-gray-200 pb-2 mb-3">North American skaters</h1>
        <div className="bg-gray-100 rounded-xl p-4">
          <PlayerTable players={northAmerican} />
        </div>
      </>
    )}

    {/* International Tab */}
    {tab === 'intl' && (
      <>
        <h1 className="text-lg font-medium text-gray-900 border-b border-gray-200 pb-2 mb-3">International skaters</h1>
        <div className="bg-gray-100 rounded-xl p-4">
          <PlayerTable players={international} />
        </div>
      </>
    )}

    {/* My Players Tab (Form + Table) */}
    {tab === 'my' && (
      <>
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 mb-6">
          <h2 className="text-sm font-medium text-gray-700 mb-4">Add a player</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
            {[
              { key: 'firstName',          placeholder: 'First name' },
              { key: 'lastName',           placeholder: 'Last name' },
              { key: 'positionCode',       placeholder: 'Position (C, LW...)' },
              { key: 'midtermRank',        placeholder: 'Rank' },
              { key: 'lastAmateurClub',    placeholder: 'Club' },
              { key: 'lastAmateurLeague',  placeholder: 'League' },
              { key: 'youtubeId', placeholder: 'YouTube video ID'},
            ].map(({ key, placeholder }) => (
              <input
                key={key}
                type="text"
                placeholder={placeholder}
                value={form[key]}
                onChange={(e) => setForm(prev => ({ ...prev, [key]: e.target.value }))}
                className="text-sm px-3 py-2 rounded-lg border border-gray-200 focus:outline-none focus:border-blue-400 bg-white"
              />
            ))}
          </div>
          <button
            onClick={handleAdd}
            className="text-sm px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors cursor-pointer"
          >
            Add player
          </button>
        </div>

        {manualPlayers.length > 0 ? (
          <div>
            <h1 className="text-lg font-medium text-gray-900 border-b border-gray-200 pb-2 mb-3">
              My players
            </h1>
            <div className="bg-gray-100 rounded-xl p-4">

            <PlayerTable players={manualPlayers} />
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-sm text-gray-400">
            No custom players added yet. Use the form above to add prospects to your board.
          </div>
        )}
      </>
    )}
  </div>
);
}