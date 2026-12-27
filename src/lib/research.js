import fs from 'node:fs/promises';
import path from 'node:path';

// Server-side reader for the research/ folder, so the AI analyst can cite
// analyses actually run against this site's data instead of answering
// statistical questions from general knowledge.
//
// Reads from disk at request time rather than bundling: studies are markdown
// meant to be edited by humans, and a new one should be visible without a
// rebuild. If research/ isn't present (e.g. a standalone deploy that didn't
// copy it), every function degrades to empty rather than throwing.

const RESEARCH_DIR = path.join(process.cwd(), 'research');
// Generous because a study is read one at a time, and the tail of a README is
// where the caveats and data traps live — exactly the part that must not be
// quietly cut. The longest study today is ~14k.
const MAX_STUDY_CHARS = 24000;

function extractTitle(md, fallback) {
  const m = md.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : fallback;
}

// Prefer the "## Answer" section — that's where each study states its
// conclusion — and fall back to the first prose paragraph.
function extractSummary(md) {
  const answer = md.split(/^##\s+Answer\s*$/m)[1];
  const body = answer ?? md.replace(/^#\s+.+$/m, '');
  const paragraph = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('|') && !p.startsWith('---') && !p.startsWith('**Sampled'));
  return paragraph ? paragraph.replace(/\s+/g, ' ').slice(0, 400) : null;
}

export async function listStudies() {
  let entries;
  try {
    entries = await fs.readdir(RESEARCH_DIR, { withFileTypes: true });
  } catch {
    return [];
  }

  const studies = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const md = await fs.readFile(path.join(RESEARCH_DIR, entry.name, 'README.md'), 'utf8');
      studies.push({
        slug: entry.name,
        title: extractTitle(md, entry.name),
        summary: extractSummary(md),
      });
    } catch {
      // a folder without a README isn't a study — skip it
    }
  }
  return studies;
}

export async function getStudy(slug) {
  // Guard against path traversal — slug reaches here from model-generated
  // tool arguments, so treat it as untrusted input.
  if (!/^[a-z0-9-]+$/i.test(slug ?? '')) return { error: 'Unknown study.' };

  try {
    const md = await fs.readFile(path.join(RESEARCH_DIR, slug, 'README.md'), 'utf8');
    return {
      slug,
      title: extractTitle(md, slug),
      truncated: md.length > MAX_STUDY_CHARS,
      content: md.slice(0, MAX_STUDY_CHARS),
    };
  } catch {
    return { error: `No study named "${slug}". Call this tool with no arguments to list what exists.` };
  }
}
