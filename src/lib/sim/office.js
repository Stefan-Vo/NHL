// The GM's office decor (GmOffice.js draws it, OfficeDecorator.js edits it).
// Cosmetic only: it changes nothing in the sim. A few pieces unlock with the
// career (a Cup, playoff runs), from the club's history (facilities.js
// t.fac.hist). The choice lives on the user's club as t.office; anything
// missing falls back to the defaults, so older saves need no migration.

export const OFFICE_OPTIONS = {
  wall: {
    label: 'Walls',
    options: {
      slate: { label: 'Slate', color: '#2e3646' },
      navy: { label: 'Navy', color: '#1f2a44' },
      forest: { label: 'Forest', color: '#203a2f' },
      burgundy: { label: 'Burgundy', color: '#3a1f28' },
      charcoal: { label: 'Charcoal', color: '#262729' },
      sand: { label: 'Sandstone', color: '#4a4337' },
      team: { label: 'Club colour', color: null },
    },
  },
  floor: {
    label: 'Floor',
    options: {
      walnut: { label: 'Walnut', color: '#4a3829', line: '#3d2e22' },
      oak: { label: 'Oak', color: '#7a5f43', line: '#69513a' },
      carpet: { label: 'Grey carpet', color: '#3a3f47', line: null },
      team: { label: 'Club carpet', color: null, line: null },
    },
  },
  desk: {
    label: 'Desk',
    options: {
      walnut: { label: 'Walnut', top: '#8a6a51', body: '#6f5440', edge: '#5b4331' },
      oak: { label: 'Oak', top: '#b28e64', body: '#9c7a53', edge: '#80623f' },
      black: { label: 'Matte black', top: '#3a3d44', body: '#26282d', edge: '#1a1b1f' },
      white: { label: 'White', top: '#e7e5e0', body: '#cfccc5', edge: '#b3afa7' },
      executive: { label: 'Executive', top: '#7a2f22', body: '#5e2219', edge: '#c9a961', unlock: 'playoffs3' },
    },
  },
  computer: {
    label: 'Computer',
    options: {
      laptop: { label: 'Laptop' },
      desktop: { label: 'Desktop' },
      dual: { label: 'Dual monitors' },
      command: { label: 'Command centre', unlock: 'analytics3' },
    },
  },
  art: {
    label: 'Wall art',
    options: {
      crest: { label: 'Club crest' },
      jersey: { label: 'Framed jersey' },
      pennant: { label: 'Pennant' },
      banner: { label: 'Championship banner', unlock: 'cup' },
    },
  },
  plant: {
    label: 'Plant',
    options: {
      fern: { label: 'Fern' },
      cactus: { label: 'Cactus' },
      snake: { label: 'Snake plant' },
      none: { label: 'None' },
    },
  },
  lamp: {
    label: 'Desk lamp',
    options: {
      none: { label: 'None' },
      brass: { label: 'Brass' },
      team: { label: 'Club colour' },
    },
  },
  mug: {
    label: 'Mug',
    options: {
      team: { label: 'Club colour' },
      white: { label: 'White' },
      black: { label: 'Black' },
      none: { label: 'None' },
    },
  },
  view: {
    label: 'Window',
    options: {
      auto: { label: 'Night on game days' },
      day: { label: 'Always day' },
      night: { label: 'Always night' },
    },
  },
};
export const OFFICE_ORDER = ['computer', 'wall', 'floor', 'desk', 'art', 'plant', 'lamp', 'mug', 'view'];
export const OFFICE_DEFAULTS = { computer: 'laptop', wall: 'slate', floor: 'walnut', desk: 'walnut', art: 'crest', plant: 'fern', lamp: 'none', mug: 'team', view: 'auto' };

// What it takes to unlock a piece, and whether the club has it: from its
// history, or (the command centre) its campus.
export const UNLOCKS = {
  cup: { text: 'Win a Stanley Cup', met: (h) => (h?.cups?.length ?? 0) >= 1 },
  playoffs3: { text: 'Make the playoffs 3 times, or win a Cup', met: (h) => (h?.playoffs ?? 0) >= 3 || (h?.cups?.length ?? 0) >= 1 },
  analytics3: { text: 'Build the Analytics Wing to level 3', met: (h, t) => (t?.fac?.lv?.analytics ?? 0) >= 3 },
};
export function unlockOf(lg, key, value) {
  const u = OFFICE_OPTIONS[key]?.options[value]?.unlock;
  if (!u) return { locked: false };
  const hist = lg.teams[lg.user]?.fac?.hist;
  return { locked: !UNLOCKS[u].met(hist, lg.teams[lg.user]), text: UNLOCKS[u].text };
}

// The office as it stands, every key filled in. A piece that has become
// locked (it can't, but a hand-edited save could) falls back to the default.
export function officeStyle(lg) {
  const saved = lg.teams[lg.user]?.office ?? {};
  const out = {};
  for (const k of OFFICE_ORDER) {
    const v = saved[k];
    out[k] = OFFICE_OPTIONS[k].options[v] && !unlockOf(lg, k, v).locked ? v : OFFICE_DEFAULTS[k];
  }
  return out;
}

export function setOffice(lg, key, value) {
  const opt = OFFICE_OPTIONS[key]?.options[value];
  if (!opt) return 'Unknown option.';
  const u = unlockOf(lg, key, value);
  if (u.locked) return `${opt.label} is locked: ${u.text.toLowerCase()}.`;
  const t = lg.teams[lg.user];
  t.office = { ...(t.office ?? {}), [key]: value };
  return null;
}

export function resetOffice(lg) {
  delete lg.teams[lg.user].office;
  return null;
}
