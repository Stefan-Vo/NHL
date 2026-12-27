'use client';

// Reached only through OffseasonView during the draft phase, where
// Simulator shows Draft Day (DraftDay.js, full screen) instead. The Draft tab
// the rest of the year is DraftMode.js; the club's prospects are on the
// Roster & Cap page.

export default function DraftView() {
  return <p className="text-[13px] text-white/60">Draft Day is under way.</p>;
}
