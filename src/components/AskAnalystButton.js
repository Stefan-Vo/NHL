'use client';

import Link from 'next/link';

// One-click hand-off from whatever the user is already looking at to the AI
// analyst: it deep-links to /analyst?q=… and the analyst page sends that
// question automatically on load, so nobody has to retype a player or team
// name they were just reading.
//
// Kept as a Link (not a fetch into an embedded chat) deliberately — the
// analyst's multi-step loop takes ~20s and renders charts, which needs the
// full page. The floating ChatWidget stays a separate, lighter thing.

function IconBolt() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}

// Question wording lives here so every entry point asks the same thing — a
// team button on the roster page and one on the Edge page shouldn't drift
// into subtly different prompts.
export function teamAnalystQuestion(name, abbrev) {
  const team = abbrev && name !== abbrev ? `${name} (${abbrev})` : name;
  return `Give me an overview of the ${team} this season, and explain why they are ranked where they are in the standings. What is actually driving their record?`;
}

export function playerAnalystQuestion(name) {
  return `Why is ${name} performing the way they are this season? Break down what is actually driving their numbers.`;
}

export default function AskAnalystButton({ question, label = 'Ask the AI Analyst', className = '' }) {
  return (
    <Link
      href={`/analyst?q=${encodeURIComponent(question)}`}
      className={`group inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-4 py-2 text-[12.5px] font-semibold text-blue-300 transition-colors hover:border-blue-500/60 hover:bg-blue-500/20 hover:text-white ${className}`}
    >
      <IconBolt />
      {label}
      <span className="transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden="true">
        &rarr;
      </span>
    </Link>
  );
}
