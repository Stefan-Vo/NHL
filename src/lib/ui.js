// Small shared UI helpers.

// NHL headshot/logo URLs 404 for some players (recent call-ups, mid-season
// trades where the team-scoped mug doesn't exist yet). Hiding the broken image
// keeps the layout intact — callers render a neutral placeholder underneath.
export function hideOnError(e) {
  e.currentTarget.style.visibility = 'hidden';
}

// Same idea, but removes the element from layout entirely. Use where the image
// sits on top of a fallback that should become visible — e.g. the clip
// thumbnails layered over a gradient placeholder.
export function removeOnError(e) {
  e.currentTarget.style.display = 'none';
}

// Height in inches as feet/inches. Returns null when unknown so callers pick
// their own placeholder — consolidated here because three near-identical
// copies had drifted (PlayerModal returned null, PlayerCompare returned '-',
// draft/page.js inlined it and rendered NaN'NaN" for missing heights).
export function formatHeight(inches) {
  if (!inches) return null;
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}

// Whole years as of today. The month/day check matters: without it, everyone
// whose birthday hasn't happened yet this year reads a year too old.
//
// The date parts are pulled from the string rather than via `new Date(s)`,
// which parses "2005-09-16" as UTC midnight — in any negative-offset timezone
// that lands on the 15th locally, so a player whose birthday is tomorrow
// reads as already a year older. A birth date is a calendar date, not an
// instant, so it's compared as one.
export function ageFromBirthDate(birthDate) {
  if (typeof birthDate !== 'string') return null;
  const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
  if (!parts) return null;
  const [, year, month, day] = parts.map(Number);
  const now = new Date();
  let years = now.getFullYear() - year;
  const monthDiff = now.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < day)) years -= 1;
  return years;
}

// NHL position codes as fans read them. The API returns a bare "L"/"R" for
// wingers, which is genuinely ambiguous wherever it sits next to shoots/catches
// — also "L"/"R" — as it does on the roster rows. C, D and G are already
// unambiguous, so anything unmapped passes straight through (which also means
// a source that already says "LW" is left alone).
const POSITION_LABELS = { L: 'LW', R: 'RW' };

export function positionLabel(code) {
  if (!code) return null;
  return POSITION_LABELS[code] ?? code;
}
