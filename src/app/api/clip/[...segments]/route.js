import { open, stat } from 'node:fs/promises';
import path from 'node:path';

// ---------------------------------------------------------------------------
// Streams a generated-clips/ file (cut highlight clip, or its thumbnail) to
// the browser so <video>/<img> elements on the Clips page can actually load
// them. Supports HTTP Range requests (206 Partial Content) so scrubbing/
// seeking on video works properly instead of only ever playing from the
// start.
// ---------------------------------------------------------------------------

const OUTPUT_ROOT = path.resolve(process.cwd(), 'generated-clips');

const CONTENT_TYPES = {
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

export async function GET(request, { params }) {
  const { segments } = await params;
  const filePath = path.resolve(OUTPUT_ROOT, ...segments);

  // Guard against path traversal — the resolved file must stay inside
  // generated-clips/.
  if (!filePath.startsWith(OUTPUT_ROOT)) {
    return new Response('Not found', { status: 404 });
  }

  let stats;
  try {
    stats = await stat(filePath);
  } catch {
    return new Response('Not found', { status: 404 });
  }

  const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  const range = request.headers.get('range');
  const fileHandle = await open(filePath, 'r');

  try {
    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      const start = match ? Number(match[1]) : 0;
      const end = match && match[2] ? Number(match[2]) : stats.size - 1;
      const chunkSize = end - start + 1;

      const buffer = Buffer.alloc(chunkSize);
      await fileHandle.read(buffer, 0, chunkSize, start);

      return new Response(buffer, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${stats.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': contentType,
        },
      });
    }

    const buffer = await fileHandle.readFile();
    return new Response(buffer, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(stats.size),
        'Accept-Ranges': 'bytes',
      },
    });
  } finally {
    await fileHandle.close();
  }
}
