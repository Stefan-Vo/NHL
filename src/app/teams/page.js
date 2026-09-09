import Link from 'next/link'

// All 32 clubs. `slug` is the NHL tri-code used by /api/nhl/* routes.
const teams = [
  { name: 'Anaheim Ducks', slug: 'ANA' },
  { name: 'Boston Bruins', slug: 'BOS' },
  { name: 'Buffalo Sabres', slug: 'BUF' },
  { name: 'Calgary Flames', slug: 'CGY' },
  { name: 'Carolina Hurricanes', slug: 'CAR' },
  { name: 'Chicago Blackhawks', slug: 'CHI' },
  { name: 'Colorado Avalanche', slug: 'COL' },
  { name: 'Columbus Blue Jackets', slug: 'CBJ' },
  { name: 'Dallas Stars', slug: 'DAL' },
  { name: 'Detroit Red Wings', slug: 'DET' },
  { name: 'Edmonton Oilers', slug: 'EDM' },
  { name: 'Florida Panthers', slug: 'FLA' },
  { name: 'Los Angeles Kings', slug: 'LAK' },
  { name: 'Minnesota Wild', slug: 'MIN' },
  { name: 'Montreal Canadiens', slug: 'MTL' },
  { name: 'Nashville Predators', slug: 'NSH' },
  { name: 'New Jersey Devils', slug: 'NJD' },
  { name: 'New York Islanders', slug: 'NYI' },
  { name: 'New York Rangers', slug: 'NYR' },
  { name: 'Ottawa Senators', slug: 'OTT' },
  { name: 'Philadelphia Flyers', slug: 'PHI' },
  { name: 'Pittsburgh Penguins', slug: 'PIT' },
  { name: 'San Jose Sharks', slug: 'SJS' },
  { name: 'Seattle Kraken', slug: 'SEA' },
  { name: 'St. Louis Blues', slug: 'STL' },
  { name: 'Tampa Bay Lightning', slug: 'TBL' },
  { name: 'Toronto Maple Leafs', slug: 'TOR' },
  { name: 'Utah Mammoth', slug: 'UTA' },
  { name: 'Vancouver Canucks', slug: 'VAN' },
  { name: 'Vegas Golden Knights', slug: 'VGK' },
  { name: 'Washington Capitals', slug: 'WSH' },
  { name: 'Winnipeg Jets', slug: 'WPG' },
]

export default function TeamsPage() {
  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="px-8 py-8">

        {/* Page header */}
        <div className="mb-6">
          <h1 className="text-xl font-semibold text-white">Teams</h1>
          <p className="text-sm text-white/35 mt-1">Select a team to view their roster and prospects</p>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3">
          {teams.map((team) => (
            <Link
              key={team.slug}
              href={`/teams/${team.slug}`}
              className="group bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.08] hover:border-white/[0.15] rounded-2xl overflow-hidden transition-all duration-150 hover:-translate-y-0.5"
            >
              {/* Logo */}
              <div className="h-20 flex items-center justify-center p-4">
                <img
                  src={`https://assets.nhle.com/logos/nhl/svg/${team.slug}_light.svg`}
                  alt={team.name}
                  className="w-30 h-32 object-contain"
                />
              </div>

              {/* Info */}
              <div className="px-3 pb-3 border-t border-white/[0.06]">
                <p className="text-xs font-semibold text-white mt-2 leading-tight">{team.name}</p>
                <p className="text-[10px] text-white/30 font-mono mt-0.5">{team.slug}</p>
                <p className="text-[11px] text-blue-400 mt-2 group-hover:text-blue-300 transition-colors">
                  View roster →
                </p>
              </div>
            </Link>
          ))}
        </div>

      </div>
    </div>
  )
}