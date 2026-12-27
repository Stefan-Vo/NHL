// All 32 clubs grouped by division. `slug` is the NHL tri-code used by
// /api/nhl/* routes. `id` is the NHL's numeric team id, which the Edge team
// endpoints require — edge/team-detail/{id} 404s if given a tri-code.
// (UTA is deliberately 68, not 59: the old "Utah Hockey Club" entry shares
// the UTA tri-code, and Edge serves the current club under 68.)
export const DIVISIONS = [
  {
    conference: 'Eastern',
    name: 'Atlantic',
    teams: [
      { name: 'Boston Bruins', slug: 'BOS', id: 6, color: '#FFB81C' },
      { name: 'Buffalo Sabres', slug: 'BUF', id: 7, color: '#003087' },
      { name: 'Detroit Red Wings', slug: 'DET', id: 17, color: '#CE1126' },
      { name: 'Florida Panthers', slug: 'FLA', id: 13, color: '#C8102E' },
      { name: 'Montreal Canadiens', slug: 'MTL', id: 8, color: '#AF1E2D' },
      { name: 'Ottawa Senators', slug: 'OTT', id: 9, color: '#C8102E' },
      { name: 'Tampa Bay Lightning', slug: 'TBL', id: 14, color: '#002868' },
      { name: 'Toronto Maple Leafs', slug: 'TOR', id: 10, color: '#00205B' },
    ],
  },
  {
    conference: 'Eastern',
    name: 'Metropolitan',
    teams: [
      { name: 'Carolina Hurricanes', slug: 'CAR', id: 12, color: '#CC0000' },
      { name: 'Columbus Blue Jackets', slug: 'CBJ', id: 29, color: '#002654' },
      { name: 'New Jersey Devils', slug: 'NJD', id: 1, color: '#CE1126' },
      { name: 'New York Islanders', slug: 'NYI', id: 2, color: '#00539B' },
      { name: 'New York Rangers', slug: 'NYR', id: 3, color: '#0038A8' },
      { name: 'Philadelphia Flyers', slug: 'PHI', id: 4, color: '#F74902' },
      { name: 'Pittsburgh Penguins', slug: 'PIT', id: 5, color: '#FCB514' },
      { name: 'Washington Capitals', slug: 'WSH', id: 15, color: '#C8102E' },
    ],
  },
  {
    conference: 'Western',
    name: 'Central',
    teams: [
      { name: 'Chicago Blackhawks', slug: 'CHI', id: 16, color: '#CF0A2C' },
      { name: 'Colorado Avalanche', slug: 'COL', id: 21, color: '#6F263D' },
      { name: 'Dallas Stars', slug: 'DAL', id: 25, color: '#006847' },
      { name: 'Minnesota Wild', slug: 'MIN', id: 30, color: '#154734' },
      { name: 'Nashville Predators', slug: 'NSH', id: 18, color: '#FFB81C' },
      { name: 'St. Louis Blues', slug: 'STL', id: 19, color: '#002F87' },
      { name: 'Utah Mammoth', slug: 'UTA', id: 68, color: '#71AFE5' },
      { name: 'Winnipeg Jets', slug: 'WPG', id: 52, color: '#041E42' },
    ],
  },
  {
    conference: 'Western',
    name: 'Pacific',
    teams: [
      { name: 'Anaheim Ducks', slug: 'ANA', id: 24, color: '#F47A38' },
      { name: 'Calgary Flames', slug: 'CGY', id: 20, color: '#D2001C' },
      { name: 'Edmonton Oilers', slug: 'EDM', id: 22, color: '#FF4C00' },
      { name: 'Los Angeles Kings', slug: 'LAK', id: 26, color: '#A2AAAD' },
      { name: 'San Jose Sharks', slug: 'SJS', id: 28, color: '#006D75' },
      { name: 'Seattle Kraken', slug: 'SEA', id: 55, color: '#99D9D9' },
      { name: 'Vancouver Canucks', slug: 'VAN', id: 23, color: '#00843D' },
      { name: 'Vegas Golden Knights', slug: 'VGK', id: 54, color: '#B4975A' },
    ],
  },
];

// Flat, alphabetized-by-division list of every team — handy for dropdowns.
export const NHL_TEAMS = DIVISIONS.flatMap((d) => d.teams);

// --- Team identity colours -------------------------------------------------
// `color` above is each club's official primary. Those are chosen for white
// jerseys and arena signage, not for a #0f1117 web background: Toronto's
// #00205B and Winnipeg's #041E42 are near-black here and would read as an
// invisible smudge on a 2px spine.
//
// Rather than substituting invented "web friendly" colours — which drifts off
// brand and makes the palette arbitrary — teamAccent keeps the published HUE
// exactly and only raises saturation and lightness to a legible floor. Every
// club stays recognisably itself; nothing disappears into the background.

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// Perceived brightness (ITU-R BT.709), 0-1.
function luminance([r, g, b]) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

// Minimum brightness an accent needs to stay visible on #0f1117.
const MIN_LUMINANCE = 0.38;

// Lighten a too-dark brand colour by TINTING IT TOWARD WHITE rather than by
// raising HSL lightness.
//
// The HSL route looks correct and isn't: a near-black navy like Toronto's
// #00205B is mathematically FULLY saturated (s = 1.0), because saturation is
// measured relative to its own tiny range. Raising lightness while holding
// s = 1.0 walks the colour out to the edge of the gamut and yields a neon
// #0a60ff that looks nothing like the Leafs. Mixing with white instead keeps
// the colour's character and desaturates the way a real tint does, so
// #00205B lands on a soft slate blue.
export function teamAccent(hex) {
  const rgb = hexToRgb(hex);
  const l = luminance(rgb);
  if (l >= MIN_LUMINANCE) return hex.toLowerCase();
  const mix = (MIN_LUMINANCE - l) / (1 - l);
  return toHex(rgb.map((c) => c + (255 - c) * mix));
}

// Attach once at module load. DIVISIONS and NHL_TEAMS share the same objects,
// so both views see `accent`.
for (const team of NHL_TEAMS) {
  team.accent = teamAccent(team.color);
}
