import { NextResponse } from 'next/server';
import { spawn } from 'node:child_process';
import { writeFile, mkdir, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// ---------------------------------------------------------------------------
// Combines a set of already-cut clip files (produced by analyze-clip /
// highlightclipper.py) into a single downloadable highlight reel, using
// ffmpeg's concat demuxer. Since every clip was cut from the same source
// with identical encode settings, this uses `-c copy` (stream copy, no
// re-encoding) for speed. If seams ever look/sound off, the fix is
// switching to a real re-encode (`-c:v libx264 -c:a aac`) instead of copy.
// ---------------------------------------------------------------------------

const OUTPUT_ROOT = path.resolve(process.cwd(), 'generated-clips');

function runFfmpegConcat(listPath, outputPath) {
  return new Promise((resolve, reject) => {
    // "-c copy" stream-copies the clips instead of re-encoding, which is why
    // this is fast. It only produces a clean result because every clip came
    // from the same source video with identical encode settings — combining
    // clips from different sources/resolutions would need a real re-encode
    // (-c:v libx264 -c:a aac) here instead.
    const proc = spawn('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outputPath]);
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => reject(new Error(`Failed to start ffmpeg: ${err.message}`)));
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`ffmpeg concat exited with code ${code}: ${stderr.slice(-1500)}`));
      } else {
        resolve();
      }
    });
  });
}

export async function POST(request) {
  let reelDir;
  try {
    const { paths } = await request.json();
    if (!Array.isArray(paths) || paths.length === 0) {
      return NextResponse.json({ error: 'No clips provided.' }, { status: 400 });
    }

    // Only allow files that actually live under generated-clips/ — the
    // paths come from the client, so this guards against a path-traversal
    // request asking ffmpeg to read arbitrary files off the server.
    const safePaths = paths.filter((p) => path.resolve(p).startsWith(OUTPUT_ROOT));
    if (safePaths.length === 0) {
      return NextResponse.json({ error: 'No valid clip paths.' }, { status: 400 });
    }

    const reelId = `reel-${Date.now()}-${randomUUID().slice(0, 8)}`;
    reelDir = path.join(OUTPUT_ROOT, '_reels');
    await mkdir(reelDir, { recursive: true });

    const listPath = path.join(reelDir, `${reelId}.txt`);
    const outputPath = path.join(reelDir, `${reelId}.mp4`);

    // ffmpeg concat demuxer file list format: file '/abs/path/to/clip.mp4'
    const listContent = safePaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    await writeFile(listPath, listContent, 'utf-8');

    await runFfmpegConcat(listPath, outputPath);

    const buffer = await readFile(outputPath);
    await rm(listPath, { force: true }).catch(() => {});
    await rm(outputPath, { force: true }).catch(() => {});

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Disposition': 'attachment; filename="highlight-reel.mp4"',
        'Content-Length': String(buffer.length),
      },
    });
  } catch (err) {
    console.error('Reel export failed:', err);
    return NextResponse.json({ error: err.message || 'Failed to build the highlight reel.' }, { status: 500 });
  }
}
