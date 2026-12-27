import { ImageResponse } from 'next/og';

// ---------------------------------------------------------------------------
// Shareable player card, rendered server-side as a real PNG.
//
// A PNG at a URL rather than a styled div the user screenshots: it can be
// saved, pasted or used as a link-unfurl image, and it looks identical
// everywhere instead of depending on someone's browser zoom and window size.
//
// Rendered by satori (bundled with next/og), which supports a SUBSET of CSS:
//   * Flexbox only, no grid. Any element with more than one child needs an
//     explicit display:flex or satori throws.
//   * Inline styles only. Tailwind classes do nothing.
//   * Images need absolute URLs and are fetched at render time.
// So this is its own layout built from primitives satori can draw, rather than
// a reuse of the page components.
//
// Skaters and goalies get different heights on purpose. A skater card nests 19
// sub-metrics under 6 category headings and needs the room; a goalie has 5 flat
// percentiles and would otherwise render with a large empty band.
// ---------------------------------------------------------------------------

export const contentType = 'image/png';
export const size = { width: 1200, height: 760 };

const INK = '#0f1117';
const PANEL = '#161a23';
const LINE = '#262b36';
const TEXT = '#ffffff';
const MUTED = '#8b93a3';
const DIM = '#6b7383';

// Same green-to-red tiering the site uses, so a card and the page it came from
// agree at a glance.
function tierColor(p) {
  if (p == null) return '#64748b';
  if (p >= 0.9) return '#10b981';
  if (p >= 0.75) return '#22c55e';
  if (p >= 0.5) return '#3b82f6';
  if (p >= 0.25) return '#f59e0b';
  return '#ef4444';
}

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const pctLabel = (p) => (p == null ? '' : ordinal(Math.min(99, Math.max(1, Math.round(p * 100)))));

async function safeJson(url) {
  try {
    const res = await fetch(url);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function SubMetric({ metric }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginTop: 7 }}>
      <div style={{ display: 'flex', width: 296, fontSize: 16, color: DIM }}>{metric.label}</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', width: 96, flexShrink: 0, fontSize: 16, color: '#c7cdd9' }}>
        {metric.display ?? '-'}
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          width: 62,
          flexShrink: 0,
          fontSize: 16,
          fontWeight: 700,
          color: tierColor(metric.percentile),
        }}
      >
        {pctLabel(metric.percentile)}
      </div>
    </div>
  );
}

// One category heading with its own percentile, then the metrics that produced
// it. The nesting is the point: the heading says how they rank overall, the
// rows underneath say which inputs drove it.
function CategoryBlock({ category }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={{ display: 'flex', width: 380, fontSize: 21, fontWeight: 700, color: TEXT }}>{category.label}</div>
        <div style={{ fontSize: 21, fontWeight: 700, color: tierColor(category.percentile) }}>
          {pctLabel(category.percentile)}
        </div>
      </div>
      <div style={{ display: 'flex', height: 3, backgroundColor: PANEL, borderRadius: 999, marginTop: 6 }}>
        <div
          style={{
            display: 'flex',
            width: `${Math.max(2, Math.min(100, category.percentile * 100))}%`,
            backgroundColor: tierColor(category.percentile),
            borderRadius: 999,
          }}
        />
      </div>
      {(category.metrics ?? []).map((m) => (
        <SubMetric key={m.key} metric={m} />
      ))}
    </div>
  );
}

export async function GET(request, { params }) {
  const { id } = await params;
  const origin = new URL(request.url).origin;

  const [player, edge, categories] = await Promise.all([
    safeJson(`${origin}/api/player/${id}/stats`),
    safeJson(`${origin}/api/player/${id}/edge`),
    safeJson(`${origin}/api/player/${id}/edge-categories`),
  ]);

  const name = player?.name ?? `Player ${id}`;
  const isGoalie = edge?.type === 'goalie';
  const season = player?.stats?.find((s) => s.isCurrent) ?? player?.stats?.[0] ?? null;
  const d = edge?.data;
  const zone = (code) => d?.shotLocationSummary?.find((x) => x.locationCode === code);
  const gStat = (key) => d?.stats?.[key];

  const statLine = season
    ? [
        `${season.gamesPlayed} GP`,
        ...(isGoalie
          ? [
              zone('all')?.savePctg != null && `${zone('all').savePctg.toFixed(3).replace(/^0/, '')} SV%`,
              gStat('goalsAgainstAvg')?.value != null && `${gStat('goalsAgainstAvg').value.toFixed(2)} GAA`,
            ]
          : [
              season.goals != null && `${season.goals} G`,
              season.assists != null && `${season.assists} A`,
              season.points != null && `${season.points} P`,
            ]),
      ].filter(Boolean)
    : [];

  const cats = categories?.available
    ? [...categories.categories].filter((c) => c.percentile != null)
    : [];

  // Goalies have no category tree, so they get flat percentile rows instead.
  const goalieRows = isGoalie
    ? [
        { key: 'sv', label: 'Save %', display: zone('all')?.savePctg != null ? zone('all').savePctg.toFixed(3).replace(/^0/, '') : null, percentile: zone('all')?.savePctgPercentile },
        { key: 'hdsv', label: 'High-danger save %', display: zone('high')?.savePctg != null ? zone('high').savePctg.toFixed(3).replace(/^0/, '') : null, percentile: zone('high')?.savePctgPercentile },
        { key: 'gaa', label: 'Goals against avg', display: gStat('goalsAgainstAvg')?.value?.toFixed(2), percentile: gStat('goalsAgainstAvg')?.percentile },
        { key: 'above900', label: 'Games above .900', display: gStat('gamesAbove900')?.value != null ? `${(gStat('gamesAbove900').value * 100).toFixed(0)}%` : null, percentile: gStat('gamesAbove900')?.percentile },
        { key: 'gd60', label: 'Goal differential / 60', display: gStat('goalDifferentialPer60')?.value?.toFixed(2), percentile: gStat('goalDifferentialPer60')?.percentile },
        { key: 'support', label: 'Goal support average', display: gStat('goalSupportAvg')?.value?.toFixed(2), percentile: gStat('goalSupportAvg')?.percentile },
      ].filter((r) => r.percentile != null)
    : [];

  // Split the six categories into two balanced columns by sub-metric count, so
  // neither side runs past the footer.
  const half = Math.ceil(cats.length / 2);
  const left = cats.slice(0, half);
  const right = cats.slice(half);

  const height = isGoalie ? 630 : size.height;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: INK,
          padding: '44px 56px',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Identity */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          {player?.headshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={player.headshot}
              alt=""
              width={124}
              height={124}
              style={{ borderRadius: 999, backgroundColor: PANEL, objectFit: 'cover' }}
            />
          ) : (
            <div style={{ width: 124, height: 124, borderRadius: 999, backgroundColor: PANEL, display: 'flex' }} />
          )}

          <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 30, width: 760 }}>
            <div style={{ fontSize: 52, fontWeight: 700, color: TEXT, letterSpacing: -1.4, lineHeight: 1.05 }}>
              {name}
            </div>
            <div style={{ fontSize: 22, color: MUTED, marginTop: 8 }}>
              {[player?.team?.name, isGoalie ? 'G' : player?.position].filter(Boolean).join('  ·  ')}
            </div>
            {statLine.length > 0 && (
              <div style={{ fontSize: 21, color: '#c7cdd9', marginTop: 8 }}>{statLine.join('   ·   ')}</div>
            )}
          </div>

          {player?.team?.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={player.team.logo} alt="" width={92} height={92} style={{ opacity: 0.85 }} />
          )}
        </div>

        {/* Percentiles */}
        <div style={{ display: 'flex', marginTop: 26, width: '100%' }}>
          {cats.length > 0 ? (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', width: 513, paddingRight: 30 }}>
                {left.map((c) => (
                  <CategoryBlock key={c.key} category={c} />
                ))}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: 514,
                  borderLeft: `1px solid ${LINE}`,
                  paddingLeft: 30,
                }}
              >
                {right.map((c) => (
                  <CategoryBlock key={c.key} category={c} />
                ))}
              </div>
            </>
          ) : goalieRows.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
              {goalieRows.map((r) => (
                <div key={r.key} style={{ display: 'flex', alignItems: 'center', marginBottom: 13 }}>
                  <div style={{ width: 260, fontSize: 20, color: '#c7cdd9' }}>{r.label}</div>
                  <div style={{ display: 'flex', width: 480, height: 14, backgroundColor: PANEL, borderRadius: 999 }}>
                    <div
                      style={{
                        display: 'flex',
                        width: `${Math.max(2, Math.min(100, r.percentile * 100))}%`,
                        backgroundColor: tierColor(r.percentile),
                        borderRadius: 999,
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', width: 86, marginLeft: 18, fontSize: 19, color: '#c7cdd9' }}>
                    {r.display ?? ''}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      width: 74,
                      marginLeft: 10,
                      fontSize: 20,
                      fontWeight: 700,
                      color: tierColor(r.percentile),
                    }}
                  >
                    {pctLabel(r.percentile)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', fontSize: 21, color: MUTED }}>
              No tracked percentiles for this player this season.
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 'auto',
            borderTop: `1px solid ${LINE}`,
            paddingTop: 18,
          }}
        >
          <div style={{ display: 'flex', fontSize: 18, color: MUTED }}>
            {isGoalie
              ? 'Percentile vs all qualified goalies, NHL Edge tracking'
              : cats.length > 0 && categories?.population
                ? `Percentile vs ${categories.population} skaters, ${categories.seasonLabel}`
                : 'NHL Edge tracking data'}
          </div>
          <div style={{ display: 'flex', fontSize: 18, color: '#3b82f6', fontWeight: 700 }}>NHL Edge Profiles</div>
        </div>
      </div>
    ),
    { width: size.width, height }
  );
}
