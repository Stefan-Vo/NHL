'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { staggerContainer, revealItem } from './scrollReveal';

const LINKS = [
  {
    href: '/leaderboards',
    title: 'Leaderboards',
    description: 'League leaders across points, goals, assists, wins, save %, and more.',
  },
  {
    href: '/teams',
    title: 'Teams',
    description: 'Every NHL club, organized by division, with rosters, prospects, and lineup building.',
  },
  {
    href: '/clips',
    title: 'Clips',
    description: 'Upload a full game recording and automatically pull out the highlight moments.',
  },
];

export default function ExploreLinks({ reduceMotion }) {
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 24 }}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
      animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="mb-6">
        <h2 className="text-2xl font-semibold tracking-tight">Keep exploring</h2>
        <p className="mt-1.5 text-sm text-white/35">More ways to dig into the numbers.</p>
      </div>

      <motion.div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        variants={reduceMotion ? undefined : staggerContainer}
        initial={reduceMotion ? undefined : 'hidden'}
        whileInView={reduceMotion ? undefined : 'show'}
        viewport={{ once: true, amount: 0.2 }}
      >
        {LINKS.map((link) => (
          <motion.div key={link.href} variants={reduceMotion ? undefined : revealItem}>
            <Link
              href={link.href}
              className="group flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition-colors hover:border-blue-500/40 hover:bg-white/[0.05]"
            >
              <div>
                <h3 className="text-lg font-semibold text-white">{link.title}</h3>
                <p className="mt-1.5 max-w-xs text-sm text-white/40">{link.description}</p>
              </div>
              <span className="shrink-0 text-xl text-white/40 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-white">
                →
              </span>
            </Link>
          </motion.div>
        ))}
      </motion.div>
    </motion.div>
  );
}
