import { NextResponse } from 'next/server';
import { spawn } from 'node:child_process';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

// ---------------------------------------------------------------------------
// Hands the uploaded video off to python/highlightclipper.py, which does the
// real audio analysis (crowd-noise spikes, YAMNet sound-event classification,
// Whisper commentary transcription + keyword/excitement detection) and cuts
// the actual highlight clips with ffmpeg.
//
// This runs synchronously — the request waits for the Python script to
// finish before responding. That's the simple option and matches the
// current upload -> processing -> results UI with no changes needed, but it
// means a long broadcast (especially without a GPU, where Whisper falls back
// to CPU) can make this request take a long time. If that becomes a problem,
// the fix is to switch to an async job + polling model instead.
// ---------------------------------------------------------------------------

const PYTHON_SCRIPT = path.join(process.cwd(), 'python', 'highlightclipper.py');
const PYTHON_BIN = process.env.PYTHON_BIN || 'python';
const OUTPUT_ROOT = path.resolve(process.cwd(), 'generated-clips');

function formatTimestamp(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// The UI groups clips into three cue buckets. Map the pipeline's raw
// signal/label set onto whichever bucket best represents the strongest cue.
function mapCue(labels = []) {
  if (labels.includes('goal_horn_candidate') || labels.includes('buzzer')) return 'horn';
  if (labels.includes('whistle')) return 'whistle';
  return 'roar';
}

function runClipper(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(PYTHON_BIN, [PYTHON_SCRIPT, ...args]);
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk) => {
      const line = chunk.toString();
      stderr += line;
      console.log('[highlightclipper]', line.trim());
    });
    proc.on('error', (err) => {
      reject(new Error(`Failed to start Python (${PYTHON_BIN}): ${err.message}`));
    });
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`highlightclipper.py exited with code ${code}: ${stderr.slice(-2000)}`));
        return;
      }
      const lastLine = stdout.trim().split('\n').pop();
      try {
        resolve(JSON.parse(lastLine));
      } catch {
        reject(new Error(`Could not parse clipper output as JSON: ${lastLine?.slice(0, 500)}`));
      }
    });
  });
}

export async function POST(request) {
  let jobDir;
  try {
    const formData = await request.formData();
    const file = formData.get('video');
    const sport = formData.get('sport') || 'hockey';

    if (!file) {
      return NextResponse.json({ error: 'No video file provided.' }, { status: 400 });
    }

    const jobId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    jobDir = path.join(OUTPUT_ROOT, jobId);
    const outDir = path.join(jobDir, 'clips');
    await mkdir(jobDir, { recursive: true });

    const ext = path.extname(file.name) || '.mp4';
    const videoPath = path.join(jobDir, `source${ext}`);
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(videoPath, buffer);

    const result = await runClipper([
      '--video', videoPath,
      '--sport', sport,
      '--out-dir', outDir,
      '--top-n', '12',
    ]);

    const clips = (result.clips ?? []).map((c) => {
      // Paths relative to generated-clips/, used to build browser-servable
      // URLs via /api/clip/[...segments] (which streams the file with Range
      // support for seeking).
      const relPath = path.relative(OUTPUT_ROOT, c.path).split(path.sep).join('/');
      const thumbRelPath = c.thumbnail
        ? path.relative(OUTPUT_ROOT, c.thumbnail).split(path.sep).join('/')
        : null;
      return {
        id: c.rank,
        ts: formatTimestamp(c.start),
        dur: formatTimestamp(c.end - c.start),
        cue: mapCue(c.labels),
        match: Math.round(c.score),
        path: c.path, // server-side absolute path, used by export-reel
        url: `/api/clip/${relPath}`, // browser-playable URL
        thumbnailUrl: thumbRelPath ? `/api/clip/${thumbRelPath}` : null,
      };
    });

    return NextResponse.json({ clips, jobId });
  } catch (err) {
    console.error('Clip analysis error:', err);
    return NextResponse.json({ error: err.message || 'Failed to analyze video.' }, { status: 500 });
  } finally {
    // Clean up the uploaded source video (large, no longer needed) but keep
    // the cut clips + manifest.csv in generated-clips/<jobId>/clips/.
    if (jobDir) {
      const files = await import('node:fs/promises').then((fs) => fs.readdir(jobDir).catch(() => []));
      for (const f of files) {
        if (f.startsWith('source')) {
          await rm(path.join(jobDir, f), { force: true }).catch(() => {});
        }
      }
    }
  }
}
