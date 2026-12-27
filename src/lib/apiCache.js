'use client';

// Client-side request cache with in-flight de-duplication.
//
// Why this exists: several components on the same page independently fetch
// identical endpoints. On /advanced-stats, edge-top10 was requested 12 times
// for only 4 distinct responses (RecordsStrip, EdgeBarList, StackedTierChart
// and FeaturedShotChart all want the same leaders). On the home page,
// /api/player/{id}/stats was requested 11 times for 6 distinct players —
// McDavid and MacKinnon three times each — because TrendSpotlight,
// MilestoneTracker and RivalryCompare share players.
//
// Two mechanisms:
//   1. In-flight de-dupe — concurrent callers for the same URL share one
//      promise, so mounting four components at once fires one request.
//   2. Short TTL cache — a remount (tab switch, modal reopen) reuses the
//      response instead of re-fetching.
//
// Deliberately tiny and dependency-free: a data-fetching library would be the
// "proper" fix, but this is ~40 lines and solves the measured problem.

const TTL_MS = 5 * 60 * 1000; // NHL season aggregates don't move within a session

const cache = new Map(); // url -> { value, expires }
const inFlight = new Map(); // url -> Promise

export function cachedJson(url, { ttl = TTL_MS } = {}) {
  const hit = cache.get(url);
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.value);

  const pending = inFlight.get(url);
  if (pending) return pending;

  const request = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`Request failed (${res.status}): ${url}`);
      return res.json();
    })
    .then((value) => {
      cache.set(url, { value, expires: Date.now() + ttl });
      return value;
    })
    .finally(() => {
      inFlight.delete(url);
    });

  inFlight.set(url, request);
  return request;
}

// Escape hatch for anything that must bypass the cache (e.g. after a mutation).
export function invalidate(urlOrPrefix) {
  for (const key of cache.keys()) {
    if (key === urlOrPrefix || key.startsWith(urlOrPrefix)) cache.delete(key);
  }
}
