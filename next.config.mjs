/** @type {import('next').NextConfig} */
const nextConfig = {
  // A production build writes to the same .next the dev server is using, and
  // on Windows that collides outright (EPERM on .next/trace) and can leave the
  // dev server serving stale chunks. Setting NEXT_DIST_DIR lets a verification
  // build run alongside `npm run dev` without touching its output.
  distDir: process.env.NEXT_DIST_DIR || '.next',

  experimental: {
    // @phosphor-icons/react ships a barrel that re-exports ~9000 icons, so a
    // single named import pulled the whole set into the graph (module count
    // went 1538 -> 12204 on the /draft route). This rewrites barrel imports
    // to direct per-icon paths.
    optimizePackageImports: ['@phosphor-icons/react'],
  },
};

export default nextConfig;
