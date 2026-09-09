'use client';

import Image from "next/image";
import { usePathname } from 'next/navigation';
import Link from 'next/link'; // can use this if no need authorization if not use redirect

const NAV_LINKS = [
  { href: '/leaderboards', label: 'Leaderboards' },
  { href: '/users', label: 'Users' },
  { href: '/teams', label: 'Teams' },
  { href: '/draft', label: 'Draft Center' },
  { href: '/clips', label: 'Clips' },
];

export default function Dashboard() {
  const pathname = usePathname();

  return (
    <div>
      <nav className="sticky top-0 z-50 h-16 border-b border-white/[0.08] bg-[#0f1117]/80 backdrop-blur-xl relative overflow-hidden">
        {/* ambient glow */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-blue-600/[0.10] via-transparent to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-500/40 to-transparent" />

        <div className="relative mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <Link href="/" className="flex items-center shrink-0">
            <Image
              src="/NHLapi.png"
              width={140}
              height={36}
              className="h-9 w-auto"
              alt="NHLapi logo"
              priority
            />
          </Link>

          <div className="flex items-center gap-0.5 rounded-full border border-white/[0.06] bg-white/[0.02] p-1">
            {NAV_LINKS.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`relative px-3.5 py-1.5 text-sm font-medium rounded-full transition-all duration-200
                    ${active
                      ? 'text-white bg-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
                    }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>

          <Link
            href="/submit"
            className="shrink-0 text-[13px] font-semibold text-white bg-blue-600 hover:bg-blue-500 active:bg-blue-700 px-5 py-2 rounded-full shadow-[0_1px_0_rgba(255,255,255,0.15)_inset,0_4px_12px_-4px_rgba(37,99,235,0.6)] hover:shadow-[0_1px_0_rgba(255,255,255,0.15)_inset,0_6px_16px_-4px_rgba(37,99,235,0.8)] transition-all duration-200"
          >
            Sign Up
          </Link>
        </div>
      </nav>
    </div>
  );
}