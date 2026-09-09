// Central registry of navigable pages. Add a page here and both the
// assistant's knowledge and its allowed navigation targets update together.
export const SITE_MAP = [
  { path: '/', label: 'Home', description: 'Main dashboard / landing page.' },
  { path: '/leaderboards', label: 'Leaderboards', description: 'Player and team leaderboards and rankings.' },
  { path: '/users', label: 'Users', description: 'List of registered users and their profiles.' },
  { path: '/teams', label: 'Teams', description: 'Team rosters, stats, and info.' },
  { path: '/draft', label: 'Draft Center', description: 'Draft picks, prospects, and draft-related tools.' },
  { path: '/clips', label: 'Clips', description: 'Auto-generated game highlight clips.' },
  { path: '/submit', label: 'Submit', description: 'Sign-up / submission form.' },
];

export const ALLOWED_PATHS = SITE_MAP.map((p) => p.path);