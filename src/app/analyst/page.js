'use client';

// ---------------------------------------------------------------------------
// AI Analyst - conversation-first layout.
//
// Design read: an assistant surface for someone asking questions in prose,
// modelled on Claude / ChatGPT. Dials: DESIGN_VARIANCE 3 / MOTION_INTENSITY 3
// / VISUAL_DENSITY 2. Low variance is the point: a chat surface should be
// predictable and quiet so the text is the only thing with presence.
//
// This page deliberately does NOT follow the app's dark scheme. It is a light,
// warm-neutral document surface, on explicit instruction, because that is what
// the Claude / ChatGPT reference actually looks like. The dark global nav
// above it reads as app chrome sitting over a light document.
//
// Structural moves that carry the look:
//   1. One centred reading column (max-w-3xl), no sidebar.
//   2. Assistant turns have NO bubble. Plain text on the page ground, which is
//      what makes these interfaces read like a document rather than a
//      messaging thread. Only the user's turn gets a surface.
//   3. The composer starts CENTRED under the greeting and drops to a pinned
//      bottom bar once there is a conversation to read.
//
// Every colour below was contrast-checked against #f8f7f5. The usable text
// floor is #6b6862 (5.19:1); #807c75 measures 3.88:1 and is not used for text.
// ---------------------------------------------------------------------------

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  LineChart,
  BarChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  MagnifyingGlassIcon,
  ChartLineIcon,
  LightningIcon,
  TrophyIcon,
  ShieldIcon,
  ChartBarIcon,
  BrainIcon,
  BookOpenIcon,
  RankingIcon,
  UsersThreeIcon,
  ArrowUpIcon,
  SparkleIcon,
} from '@phosphor-icons/react';
import PassingNetwork from '@/components/PassingNetwork';

const ICON_WEIGHT = 'bold';

// Contrast-checked tokens (see header note).
const INK = '#2b2a27';
const BODY = '#3d3b37';
const MUTED = '#57544e';
const SOFT = '#6b6862';
const GROUND = '#f8f7f5';
const BUBBLE = '#edebe7';
const LINE = '#e3e0da';

const PROVENANCE = "Uses this site's own NHL data and research studies. Check anything important.";

const SUGGESTIONS = [
  'Why is Connor McDavid so good this season?',
  "Is Auston Matthews' shooting slump real or bad luck?",
  'Why are the Edmonton Oilers ranked where they are?',
  'Who leads the league in hits?',
];

const TOOLS_INFO = [
  { key: 'searchPlayer', icon: MagnifyingGlassIcon, label: 'Player search' },
  { key: 'getPlayerSeasonStats', icon: ChartLineIcon, label: 'Season stats' },
  { key: 'getPlayerEdgeStats', icon: LightningIcon, label: 'Edge tracking' },
  { key: 'getLeagueLeaders', icon: TrophyIcon, label: 'League leaderboards' },
  { key: 'getTeamStandings', icon: ShieldIcon, label: 'Team standings' },
  { key: 'getTeamEdgeStats', icon: LightningIcon, label: 'Team Edge tracking' },
  { key: 'getEdgeLeaderboard', icon: RankingIcon, label: 'Edge leaderboard' },
  { key: 'findSimilarPlayers', icon: UsersThreeIcon, label: 'Player comparables' },
  { key: 'renderChart', icon: ChartBarIcon, label: 'Charts' },
  { key: 'saveInsight', icon: BrainIcon, label: 'Memory' },
  { key: 'getResearchFindings', icon: BookOpenIcon, label: 'Research' },
];

const TOOL_LABELS = Object.fromEntries(TOOLS_INFO.map((t) => [t.key, t.label]));
TOOL_LABELS.saveInsight = 'Saved insight for next time';
TOOL_LABELS.recalledInsight = 'Recalled a prior insight';
TOOL_LABELS.getResearchFindings = 'Checked site research';
TOOL_LABELS.stepLimitReached = 'Ran out of steps, answered with what it had';

const WARN_TOOLS = new Set(['stepLimitReached']);

const CHART_COLORS = ['#2563eb', '#047857', '#b45309', '#b91c1c', '#0e7490'];

// The tool trace is provenance, not content. It sits under the answer at the
// smallest legible size so it never competes with the prose.
function StepsTrace({ steps }) {
  if (!steps?.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1.5">
      {steps.map((s, i) => (
        <span key={i} className="text-[11.5px]" style={{ color: WARN_TOOLS.has(s.tool) ? '#b45309' : SOFT }}>
          {TOOL_LABELS[s.tool] ?? s.tool}
        </span>
      ))}
    </div>
  );
}

function AnalystChart({ spec }) {
  const ChartComponent = spec.chartType === 'bar' ? BarChart : LineChart;

  return (
    <figure className="mt-5 w-full rounded-xl border bg-white p-4 sm:p-5" style={{ borderColor: LINE }}>
      <figcaption className="mb-4 text-[13px] font-medium" style={{ color: BODY }}>
        {spec.title}
      </figcaption>
      <ResponsiveContainer width="100%" height={240}>
        <ChartComponent data={spec.data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
          <XAxis dataKey={spec.xKey} stroke="rgba(0,0,0,0.2)" tick={{ fontSize: 11, fill: MUTED }} />
          <YAxis stroke="rgba(0,0,0,0.2)" tick={{ fontSize: 11, fill: MUTED }} />
          <Tooltip
            contentStyle={{ backgroundColor: '#ffffff', border: `1px solid ${LINE}`, borderRadius: '10px' }}
            labelStyle={{ color: INK, fontWeight: 600 }}
          />
          {spec.series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {spec.series.map((s, i) =>
            spec.chartType === 'bar' ? (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={CHART_COLORS[i % CHART_COLORS.length]} radius={[4, 4, 0, 0]} />
            ) : (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={CHART_COLORS[i % CHART_COLORS.length]}
                strokeWidth={2}
                dot={{ fill: CHART_COLORS[i % CHART_COLORS.length], r: 3 }}
              />
            )
          )}
        </ChartComponent>
      </ResponsiveContainer>
    </figure>
  );
}

// The analyst's multi-step loop takes ~20s, long enough that a static dot
// reads as stalled. These phases are time-based, NOT a live trace: the route
// runs its whole tool loop server-side and returns `steps` only at the end, so
// the wording describes the kind of work rather than claiming a specific tool
// ran. The real trace renders under the answer.
const THINKING_PHASES = [
  'Thinking',
  'Digging through the data',
  'Checking the numbers',
  'Working out the why',
  'Putting it together',
];

function ThinkingIndicator() {
  const [phase, setPhase] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const phaseTimer = setInterval(() => {
      setPhase((p) => Math.min(p + 1, THINKING_PHASES.length - 1));
    }, 3500);
    const clock = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => {
      clearInterval(phaseTimer);
      clearInterval(clock);
    };
  }, []);

  return (
    <div role="status" aria-label="Analyzing your question">
      {/* The one genuinely long wait in the app. The network gives the
          20 seconds something to be, and what it draws (separate points
          being connected) is what the tool loop is actually doing. */}
      <div className="mb-1 overflow-hidden rounded-xl border" style={{ borderColor: LINE, backgroundColor: "#fdfdfc" }}>
        <PassingNetwork height={150} />
      </div>

      <div className="flex items-center gap-2.5 py-1">
      <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
        {!reduceMotion && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-600 opacity-70" />}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-blue-600" />
      </span>

      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={phase}
          initial={reduceMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="text-[14px]"
          style={{ color: MUTED }}
          aria-hidden="true"
        >
          {THINKING_PHASES[phase]}
        </motion.span>
      </AnimatePresence>

        {elapsed >= 10 && (
          <span className="text-[12px]" style={{ color: SOFT }} aria-hidden="true">
            {elapsed}s
          </span>
        )}
      </div>
    </div>
  );
}

// One component, rendered in two places: centred under the greeting while the
// page is empty, then in a pinned bottom bar once a conversation exists.
function Composer({ value, onChange, onKeyDown, onSend, disabled, textareaRef, autoFocus }) {
  return (
    <div
      className="flex items-end gap-2 rounded-[22px] border bg-white p-2 pl-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors duration-200 focus-within:border-[#b9b5ad]"
      style={{ borderColor: LINE }}
    >
      <label htmlFor="analyst-input" className="sr-only">
        Ask the analyst a question
      </label>
      <textarea
        id="analyst-input"
        ref={textareaRef}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        rows={1}
        autoFocus={autoFocus}
        placeholder="Ask about a player or a team"
        className="max-h-[200px] flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-relaxed outline-none placeholder:text-[#6b6862]"
        style={{ color: INK }}
      />
      <button
        type="button"
        onClick={onSend}
        disabled={disabled}
        aria-label="Send message"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white transition-all duration-200 hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50 active:scale-95 disabled:cursor-not-allowed disabled:bg-[#e8e5df] disabled:text-[#5e5b55]"
      >
        <ArrowUpIcon size={17} weight={ICON_WEIGHT} aria-hidden="true" />
      </button>
    </div>
  );
}

function AnalystChat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);
  const searchParams = useSearchParams();
  const seededQuestion = searchParams.get('q');
  const seededRef = useRef(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  // Grow the composer with its content instead of scrolling a one-line box.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  const sendMessage = async (text) => {
    const q = (text ?? input).trim();
    if (!q || loading) return;

    const nextMessages = [...messages, { role: 'user', text: q }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: q,
          history: nextMessages.slice(0, -1).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Request failed');

      setMessages((prev) => [...prev, { role: 'model', text: data.text, steps: data.steps, charts: data.charts }]);
    } catch (err) {
      console.error('Analyst request failed:', err);
      setMessages((prev) => [
        ...prev,
        { role: 'model', text: 'Something went wrong analyzing that. Try asking again.', isError: true },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Deep links from elsewhere in the app (AskAnalystButton on a team page, a
  // player's Edge page) arrive as /analyst?q=… so the hand-off is one click.
  // The ref guard matters: React's dev StrictMode runs effects twice, which
  // would otherwise ask the same question twice and burn a second Gemini run.
  useEffect(() => {
    if (!seededQuestion || seededRef.current) return;
    seededRef.current = true;
    sendMessage(seededQuestion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seededQuestion]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const isEmpty = messages.length === 0 && !seededQuestion;

  const composer = (
    <Composer
      value={input}
      onChange={(e) => setInput(e.target.value)}
      onKeyDown={handleKeyDown}
      onSend={() => sendMessage()}
      disabled={loading || !input.trim()}
      textareaRef={textareaRef}
      autoFocus={isEmpty}
    />
  );

  return (
    // The nav is sticky and 64px tall, so the chat fills exactly what is left.
    <div className="flex h-[calc(100dvh-4rem)] flex-col" style={{ backgroundColor: GROUND, color: INK }}>
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className={`mx-auto w-full max-w-3xl px-5 ${isEmpty ? 'min-h-full' : 'py-8'}`}>
          {isEmpty ? (
            // Composer sits with the greeting rather than at the bottom of the
            // viewport. An empty page has nothing to scroll, so anchoring the
            // input to the floor just puts it far from where the eye starts.
            <div className="flex min-h-full flex-col items-center justify-center py-10">
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="w-full text-center"
              >
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-600/10 text-blue-700">
                  <SparkleIcon size={20} weight="fill" aria-hidden="true" />
                </span>

                <h1 className="mt-6 text-[28px] font-medium tracking-tight sm:text-[32px]" style={{ color: INK }}>
                  What do you want to know?
                </h1>
                <p className="mx-auto mt-3 max-w-[52ch] text-[15px] leading-relaxed" style={{ color: MUTED }}>
                  Ask about a player or a team. Every answer is built from this site&apos;s own NHL data and its
                  research studies, then checked before it is written.
                </p>

                <div className="mx-auto mt-8 w-full max-w-xl text-left">{composer}</div>

                <div className="mx-auto mt-4 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s, i) => (
                    <motion.button
                      key={s}
                      type="button"
                      onClick={() => sendMessage(s)}
                      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: 0.06 * i, ease: [0.16, 1, 0.3, 1] }}
                      className="rounded-xl border bg-white/60 px-4 py-3 text-left text-[13.5px] leading-snug transition-colors duration-200 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                      style={{ borderColor: LINE, color: BODY }}
                    >
                      {s}
                    </motion.button>
                  ))}
                </div>

                {/* Capability list lives here and only here. Orientation for a
                    first-time visitor, not permanent furniture. */}
                <div className="mx-auto mt-10 flex max-w-xl flex-wrap items-center justify-center gap-x-4 gap-y-2">
                  {TOOLS_INFO.map((t) => {
                    const Icon = t.icon;
                    return (
                      <span key={t.key} className="inline-flex items-center gap-1.5 text-[11.5px]" style={{ color: SOFT }}>
                        <Icon size={13} weight={ICON_WEIGHT} aria-hidden="true" />
                        {t.label}
                      </span>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          ) : (
            <div className="space-y-8">
              {messages.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="flex justify-end">
                    <div
                      className="max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed"
                      style={{ backgroundColor: BUBBLE, color: INK }}
                    >
                      {m.text}
                    </div>
                  </div>
                ) : (
                  <motion.div
                    key={i}
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {/* No bubble on the assistant turn. This is the single
                        biggest thing that makes the surface read as a document
                        rather than a messaging thread. */}
                    <div
                      className="whitespace-pre-wrap text-[15.5px] leading-7"
                      style={{ color: m.isError ? '#b45309' : BODY }}
                    >
                      {m.text}
                    </div>
                    {m.charts?.map((spec, ci) => (
                      <AnalystChart key={ci} spec={spec} />
                    ))}
                    <StepsTrace steps={m.steps} />
                  </motion.div>
                )
              )}

              {loading && <ThinkingIndicator />}
            </div>
          )}
        </div>
      </div>

      {/* Once there is a conversation, the composer drops to the floor so the
          transcript above it can scroll. */}
      {!isEmpty && (
        <div className="shrink-0">
          <div className="mx-auto w-full max-w-3xl px-5 pb-5">
            {composer}
            <p className="mt-2.5 text-center text-[11.5px]" style={{ color: SOFT }}>
              {PROVENANCE}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// useSearchParams needs a Suspense boundary; the inner component holds the page.
export default function AnalystPage() {
  return (
    <Suspense fallback={<div className="h-[calc(100dvh-4rem)]" style={{ backgroundColor: GROUND }} />}>
      <AnalystChat />
    </Suspense>
  );
}
