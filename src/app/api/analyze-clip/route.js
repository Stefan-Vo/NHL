import { NextResponse } from 'next/server';

// ---------------------------------------------------------------------------
// This is a STUB. It accepts the uploaded video and returns mock highlight
// data so the frontend has something real to wire against. It does not
// actually analyze audio yet.
//
// Real audio-cue detection (goal horn / whistle / crowd surge matching)
// is signal-processing work that doesn't belong inside a Next.js serverless
// route — large video files and long-running processing will hit body-size
// and execution-time limits here. The realistic setup is:
//
//   1. This route accepts the upload and hands the file off to a separate
//      worker/service (e.g. your Python agent, or a queue + background job)
//      rather than processing it inline.
//   2. That worker does the actual audio analysis (loudness spikes,
//      frequency-signature matching for the horn, etc.) and produces a
//      list of { timestamp, duration, cueType, confidence } results.
//   3. This route (or a separate status-polling route) returns those
//      results to the client once processing finishes — likely via
//      polling a job ID, or a webhook + database write, since analysis
//      of a full game recording will take longer than a single request.
//
// Swap the mock block below for a call into that pipeline when it exists.
// ---------------------------------------------------------------------------

function mockClips() {
  const cues = ['horn', 'whistle', 'roar'];
  const count = 10 + Math.floor(Math.random() * 8);
  return Array.from({ length: count }, (_, i) => {
    const minutes = Math.floor(Math.random() * 70);
    const seconds = Math.floor(Math.random() * 60);
    const dur = 8 + Math.floor(Math.random() * 12);
    return {
      id: i + 1,
      ts: `${minutes}:${String(seconds).padStart(2, '0')}`,
      dur: `0:${String(dur).padStart(2, '0')}`,
      cue: cues[Math.floor(Math.random() * cues.length)],
      match: 65 + Math.floor(Math.random() * 33),
    };
  }).sort((a, b) => a.ts.localeCompare(b.ts, undefined, { numeric: true }));
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get('video');

    if (!file) {
      return NextResponse.json({ error: 'No video file provided.' }, { status: 400 });
    }

    // TODO: replace this with a real handoff to your audio-analysis pipeline.
    // e.g. upload `file` to storage, enqueue a job, and either await a fast
    // result or return a jobId for the client to poll.

    // Simulated processing delay so the UI's "analyzing…" state is meaningful
    // during local development.
    await new Promise((resolve) => setTimeout(resolve, 1500));

    return NextResponse.json({ clips: mockClips() });
  } catch (err) {
    console.error('Clip analysis error:', err);
    return NextResponse.json({ error: 'Failed to analyze video.' }, { status: 500 });
  }
}