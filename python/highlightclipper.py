"""
Sports Highlight Auto-Clipper — Pipeline
===========================================
Analyzes a full broadcast video and cuts out the highlight moments.

Pipeline stages:
  1. Extract audio track from full broadcast video (ffmpeg)
  2. Compute rolling-baseline RMS/dB + spectral centroid -> "crowd spike" events
  3. Run YAMNet for whistle/buzzer/crowd-cheer sound-event classification
     (pretrained, general-purpose — not fine-tuned on hockey-specific sounds
     like the goal horn; treat its output as a supporting signal, not ground
     truth)
  4. Transcribe commentary with word-level timestamps (faster-whisper),
     detect keyword triggers + speech excitement (pitch/tempo)
  5. Fuse all signals into candidate windows, merge overlaps, score 0-100
  6. Cut top-N clips with asymmetric pre/post padding via ffmpeg

CLI usage:
  python highlightclipper.py --video full_game.mp4 --sport hockey --out-dir highlights_out --top-n 10

Prints progress to stderr and a single JSON manifest to stdout on success,
so it can be driven from another process (e.g. a Node API route) by
capturing stdout and parsing the last line as JSON.

Install:
  pip install librosa numpy pandas ffmpeg-python faster-whisper rapidfuzz scipy soundfile tensorflow tensorflow-hub

Requirements:
  - ffmpeg must be installed and on PATH
  - GPU is optional — Whisper transcription auto-detects CUDA and falls back
    to a smaller CPU model if no GPU is available (much slower, but works)

You will still need to:
  - Fine-tune padding/weights/thresholds per sport
  - Optionally isolate the commentary channel before running Whisper
  - Consider template-matching (spectral cross-correlation against a
    captured horn sample) for high-precision goal-horn detection, since
    YAMNet has no dedicated "hockey goal horn" class
"""

import argparse
import json
import os
import subprocess
import sys
import dataclasses
from dataclasses import dataclass, field
from typing import List, Optional

import numpy as np
import pandas as pd
import librosa
from rapidfuzz import fuzz

# ---------------------------------------------------------------------------
# CONFIG — tune these per sport (see the accompanying design guide)
# ---------------------------------------------------------------------------

SPORT_CONFIG = {
    "hockey": {
        "pre_roll": 7.0,
        "post_roll": 5.5,
        "keywords": [
            "he scores", "scores!", "top shelf", "he buries it", "he's in",
            "what a save", "top corner", "bar down", "he's got some room",
            "power play goal", "empty netter", "hat trick", "unbelievable",
            "penalty shot", "going to the box", "overtime winner",
        ],
        # sound-event labels this sport cares about most, in priority order
        "priority_sound_events": ["goal_horn", "whistle", "glass_hit", "buzzer"],
        "max_clip_len": 35.0,
    },
    "basketball": {
        "pre_roll": 7.0,
        "post_roll": 3.5,
        "keywords": ["buzzer beater", "and one", "he did it", "unbelievable",
                     "for the win", "three!", "slam dunk"],
        "max_clip_len": 40.0,
    },
    "soccer": {
        "pre_roll": 12.0,
        "post_roll": 5.5,
        "keywords": ["goal", "goooal", "he scores", "what a strike",
                     "unbelievable", "top corner"],
        "max_clip_len": 55.0,
    },
    "football": {
        "pre_roll": 9.0,
        "post_roll": 4.5,
        "keywords": ["touchdown", "interception", "he's in", "fumble",
                     "he takes it in", "game over"],
        "max_clip_len": 45.0,
    },
}

# Fusion weights (should sum to ~1.0 before agreement bonus)
WEIGHTS = {
    "audio_energy": 0.25,
    "event_class": 0.30,
    "speech_excitement": 0.20,
    "keyword": 0.15,
    "agreement_bonus_max": 0.10,  # scaled contribution, applied additively
}

# 0-100 threshold to keep a candidate window. NOTE: given WEIGHTS above, this
# score is a weighted *average* of whichever signals fired for a window, plus
# a small agreement bonus — it does not scale the way a simple 0-100
# "confidence" might suggest. In practice: a single strong signal alone
# (e.g. one confidently-transcribed keyword) scores roughly 15-20; three
# independent signals agreeing with good confidence tops out around ~50.
# 55 was never reachable in practice on real footage — nothing could ever
# pass it. 25 lets a single fairly confident signal (or two weaker ones)
# through while still filtering pure noise; recalibrate against real
# labeled highlights if the results are too noisy or too sparse.
MIN_CLIP_SCORE = 25
MERGE_GAP_SEC = 3.0  # merge candidate windows within this gap


def log(msg: str):
    """Progress output goes to stderr so stdout stays clean for the JSON result."""
    print(msg, file=sys.stderr, flush=True)


# ---------------------------------------------------------------------------
# DATA STRUCTURES
# ---------------------------------------------------------------------------

@dataclass
class Trigger:
    """A single detected event on the timeline."""
    t: float                # timestamp, seconds
    kind: str                # "audio_spike" | "event_class" | "keyword" | "speech_excitement"
    confidence: float        # 0-1
    label: Optional[str] = None  # e.g. "whistle", "GOAL", etc.


@dataclass
class Candidate:
    start: float
    end: float
    triggers: List[Trigger] = field(default_factory=list)
    score: float = 0.0


# ---------------------------------------------------------------------------
# STAGE 1: Extract audio
# ---------------------------------------------------------------------------

def extract_audio(video_path: str, audio_path: str, sr: int = 16000) -> str:
    """Extract mono audio track at target sample rate using ffmpeg."""
    cmd = [
        "ffmpeg", "-y", "-i", video_path,
        "-vn", "-acodec", "pcm_s16le",
        "-ar", str(sr), "-ac", "1",
        audio_path,
    ]
    subprocess.run(cmd, check=True, capture_output=True)
    return audio_path


# ---------------------------------------------------------------------------
# STAGE 2: Crowd noise / decibel spike detection (rolling z-score)
# ---------------------------------------------------------------------------

def detect_audio_spikes(
    audio_path: str,
    frame_length: float = 0.5,
    hop_length: float = 0.1,
    baseline_window_sec: float = 45.0,
    z_thresh: float = 2.75,
) -> List[Trigger]:
    """
    Compute RMS energy + spectral centroid over sliding windows, then flag
    points where RMS is a significant z-score outlier relative to a rolling
    baseline (NOT an absolute dB threshold — arenas vary in ambient loudness).
    """
    y, sr = librosa.load(audio_path, sr=None, mono=True)
    frame_len = int(frame_length * sr)
    hop_len = int(hop_length * sr)

    rms = librosa.feature.rms(y=y, frame_length=frame_len, hop_length=hop_len)[0]
    centroid = librosa.feature.spectral_centroid(y=y, sr=sr, hop_length=hop_len)[0]
    times = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop_len)

    rms_db = librosa.amplitude_to_db(rms, ref=1.0)

    # rolling baseline via pandas (handles variable window sizes robustly)
    win_frames = max(1, int(baseline_window_sec / hop_length))
    s = pd.Series(rms_db)
    roll_mean = s.rolling(win_frames, min_periods=win_frames // 4).mean()
    roll_std = s.rolling(win_frames, min_periods=win_frames // 4).std().replace(0, np.nan)

    z = (s - roll_mean) / roll_std
    z = z.fillna(0.0).values

    centroid_delta = np.gradient(centroid)
    centroid_z = (centroid_delta - np.nanmean(centroid_delta)) / (np.nanstd(centroid_delta) + 1e-6)

    triggers = []
    for i, t in enumerate(times):
        if z[i] > z_thresh:
            # require a co-occurring upward spectral centroid shift to filter
            # out "loud but flat" false positives (e.g. sustained PA music)
            centroid_ok = centroid_z[i] > 0.5
            conf = min(1.0, (z[i] / (z_thresh * 2)) * (1.2 if centroid_ok else 0.6))
            triggers.append(Trigger(t=float(t), kind="audio_spike",
                                     confidence=float(conf), label="crowd_surge"))
    return _debounce(triggers, min_gap=2.0)


def _debounce(triggers: List[Trigger], min_gap: float = 2.0) -> List[Trigger]:
    """Collapse a burst of adjacent same-kind triggers into local peaks."""
    if not triggers:
        return []
    triggers = sorted(triggers, key=lambda x: x.t)
    out = [triggers[0]]
    for tr in triggers[1:]:
        if tr.t - out[-1].t < min_gap:
            if tr.confidence > out[-1].confidence:
                out[-1] = tr
        else:
            out.append(tr)
    return out


# ---------------------------------------------------------------------------
# STAGE 3: Sound event classification (YAMNet, pretrained/general-purpose)
# ---------------------------------------------------------------------------

_YAMNET_MODEL = None
_YAMNET_CLASS_NAMES = None

# AudioSet classes we care about for hockey; goal horns/sirens map imperfectly
# onto AudioSet (there's no dedicated "hockey horn" class), so we treat
# "Buzzer"/"Siren"/"Vehicle horn" hits as horn candidates and rely on the
# fine-tuned template matcher below for high-precision goal-horn detection.
RELEVANT_YAMNET_CLASSES = {
    "Whistle": "whistle",
    "Referee whistle": "whistle",
    "Buzzer": "buzzer",
    "Siren": "goal_horn_candidate",
    "Vehicle horn, car horn, honking": "goal_horn_candidate",
    "Cheering": "crowd_cheer",
    "Crowd": "crowd_cheer",
    "Applause": "crowd_cheer",
}


def _load_yamnet():
    """Lazy-load YAMNet once (GPU-accelerated via TF if CUDA is visible)."""
    global _YAMNET_MODEL, _YAMNET_CLASS_NAMES
    if _YAMNET_MODEL is None:
        import tensorflow_hub as hub
        import csv

        log("  Loading YAMNet (first run downloads the model, ~15MB)...")
        _YAMNET_MODEL = hub.load("https://tfhub.dev/google/yamnet/1")
        class_map_path = _YAMNET_MODEL.class_map_path().numpy().decode("utf-8")
        with open(class_map_path) as f:
            reader = csv.reader(f)
            next(reader)
            _YAMNET_CLASS_NAMES = [row[2] for row in reader]
    return _YAMNET_MODEL, _YAMNET_CLASS_NAMES


def detect_sound_events(audio_path: str, window_sec: float = 0.96,
                         conf_thresh: float = 0.35) -> List[Trigger]:
    """
    Run YAMNet over the full track (YAMNet natively frames audio at ~0.96s
    windows w/ 0.48s hop). Flag windows where a relevant class crosses
    conf_thresh. This is a fast first-pass; for the goal horn specifically,
    consider adding a template-matching pass (spectral cross-correlation
    against a captured horn sample) for near-100% precision, since a missed
    or false-positive horn is the costliest error in a hockey highlight reel.
    """
    import tensorflow as tf

    model, class_names = _load_yamnet()
    y, sr = librosa.load(audio_path, sr=16000, mono=True)
    waveform = tf.constant(y, dtype=tf.float32)

    scores, embeddings, spectrogram = model(waveform)
    scores_np = scores.numpy()  # shape: [num_frames, 521]
    hop = 0.48  # YAMNet's fixed internal hop, seconds

    triggers = []
    for frame_idx, frame_scores in enumerate(scores_np):
        t = frame_idx * hop
        for class_name, mapped_label in RELEVANT_YAMNET_CLASSES.items():
            if class_name not in class_names:
                continue
            class_idx = class_names.index(class_name)
            conf = float(frame_scores[class_idx])
            if conf >= conf_thresh:
                triggers.append(Trigger(t=t, kind="event_class",
                                         confidence=conf, label=mapped_label))
    return _debounce(triggers, min_gap=1.5)


# ---------------------------------------------------------------------------
# STAGE 4: Commentary transcription, keyword + excitement detection
# ---------------------------------------------------------------------------

def _transcribe(audio_path: str):
    """
    Prefer GPU (large-v3, fp16) when CUDA is actually usable; otherwise fall
    back to a much smaller CPU-friendly model (small, int8).

    A machine can have just enough CUDA present for WhisperModel(...) to
    *construct* successfully (driver visible to ctranslate2) while still
    missing the actual CUDA Toolkit runtime libraries (e.g. cuBLAS) needed to
    run inference — that failure only surfaces once transcribe() is called,
    not at construction time. So the whole attempt (construct + transcribe)
    has to be inside the try, not just the constructor.
    """
    from faster_whisper import WhisperModel

    try:
        model = WhisperModel("large-v3", device="cuda", compute_type="float16")
        segments, _ = model.transcribe(audio_path, word_timestamps=True, vad_filter=True)
        segments = list(segments)  # force it to run now, while still inside the try
        log("  Whisper: using CUDA GPU (large-v3)")
        return segments
    except Exception as err:
        log(f"  Whisper: CUDA path failed ({err.__class__.__name__}: {err}) — falling back to CPU (small, int8)")
        model = WhisperModel("small", device="cpu", compute_type="int8")
        segments, _ = model.transcribe(audio_path, word_timestamps=True, vad_filter=True)
        return list(segments)


def transcribe_and_detect_keywords(
    audio_path: str,
    keywords: List[str],
    fuzzy_thresh: int = 80,
) -> List[Trigger]:
    """
    Uses faster-whisper for word-level timestamps, then:
      - fuzzy-matches transcribed text against a sport-specific keyword list
      - computes a speech "excitement" score from local pitch + speaking rate
    """
    segments = _transcribe(audio_path)

    triggers = []
    all_words = []
    for seg in segments:
        text = seg.text.strip()
        # keyword fuzzy match at segment level
        for kw in keywords:
            score = fuzz.partial_ratio(kw.lower(), text.lower())
            if score >= fuzzy_thresh:
                triggers.append(Trigger(t=seg.start, kind="keyword",
                                         confidence=score / 100.0, label=kw))
        if seg.words:
            all_words.extend(seg.words)

    # speech excitement: speaking rate (words/sec) in rolling windows
    if all_words:
        word_times = np.array([w.start for w in all_words])
        rate_window = 4.0  # seconds
        for i, w in enumerate(all_words):
            mask = (word_times >= w.start - rate_window) & (word_times <= w.start)
            local_rate = mask.sum() / rate_window
            # crude heuristic threshold; calibrate against your commentator's baseline
            if local_rate > 3.2:  # words/sec -- fast/excited speech
                triggers.append(Trigger(t=float(w.start), kind="speech_excitement",
                                         confidence=min(1.0, local_rate / 5.0)))
    return _debounce(triggers, min_gap=2.0)


# ---------------------------------------------------------------------------
# STAGE 5: Fusion — merge triggers into candidate windows, score 0-100
# ---------------------------------------------------------------------------

def build_candidates(
    all_triggers: List[Trigger],
    pre_roll: float,
    post_roll: float,
    merge_gap: float = MERGE_GAP_SEC,
) -> List[Candidate]:
    intervals = sorted(
        [(tr.t - pre_roll, tr.t + post_roll, tr) for tr in all_triggers],
        key=lambda x: x[0],
    )
    merged: List[Candidate] = []
    for start, end, tr in intervals:
        if merged and start - merged[-1].end <= merge_gap:
            merged[-1].end = max(merged[-1].end, end)
            merged[-1].triggers.append(tr)
        else:
            merged.append(Candidate(start=max(0.0, start), end=end, triggers=[tr]))
    return merged


def score_candidate(cand: Candidate) -> float:
    """Weighted fusion score with a bonus for independent-signal agreement."""
    kinds_present = set(tr.kind for tr in cand.triggers)

    def best_conf(kind):
        vals = [tr.confidence for tr in cand.triggers if tr.kind == kind]
        return max(vals) if vals else 0.0

    weighted = (
        WEIGHTS["audio_energy"] * best_conf("audio_spike")
        + WEIGHTS["event_class"] * best_conf("event_class")
        + WEIGHTS["speech_excitement"] * best_conf("speech_excitement")
        + WEIGHTS["keyword"] * best_conf("keyword")
    )
    # agreement bonus: reward independent signal types firing together
    agreement_bonus = WEIGHTS["agreement_bonus_max"] * (len(kinds_present) - 1) / 3.0
    score = (weighted + max(0.0, agreement_bonus)) * 100
    return round(min(100.0, score), 1)


def score_all(candidates: List[Candidate], max_clip_len: float) -> List[Candidate]:
    for c in candidates:
        c.score = score_candidate(c)
        if c.end - c.start > max_clip_len:
            c.end = c.start + max_clip_len
    return sorted(candidates, key=lambda c: c.score, reverse=True)


# ---------------------------------------------------------------------------
# STAGE 6: Cut clips with ffmpeg
# ---------------------------------------------------------------------------

def cut_clip(video_path: str, start: float, end: float, out_path: str):
    duration = max(0.5, end - start)
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{start:.2f}", "-i", video_path,
        "-t", f"{duration:.2f}",
        "-c:v", "libx264", "-c:a", "aac",
        "-avoid_negative_ts", "make_zero",
        out_path,
    ]
    subprocess.run(cmd, check=True, capture_output=True)


def cut_thumbnail(clip_path: str, at_time: float, out_path: str):
    """
    Grab a single frame as a JPEG thumbnail. Fixed-offset — no attempt to
    find the "best"/sharpest frame, just whatever's at at_time.
    """
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{at_time:.2f}", "-i", clip_path,
        "-frames:v", "1", "-q:v", "3",
        out_path,
    ]
    subprocess.run(cmd, check=True, capture_output=True)


# ---------------------------------------------------------------------------
# ORCHESTRATION
# ---------------------------------------------------------------------------

def run_pipeline(video_path: str, sport: str, out_dir: str, top_n: int = 10) -> list:
    cfg = SPORT_CONFIG[sport]
    os.makedirs(out_dir, exist_ok=True)
    audio_path = os.path.join(out_dir, "_audio.wav")

    log("[1/6] Extracting audio...")
    extract_audio(video_path, audio_path)

    log("[2/6] Detecting crowd/audio spikes...")
    audio_triggers = detect_audio_spikes(audio_path)

    log("[3/6] Sound event classification (YAMNet)...")
    event_triggers = detect_sound_events(audio_path)

    log("[4/6] Transcribing + keyword/excitement detection...")
    speech_triggers = transcribe_and_detect_keywords(audio_path, cfg["keywords"])

    all_triggers = audio_triggers + event_triggers + speech_triggers
    log(f"  -> {len(all_triggers)} raw triggers")

    log("[5/6] Fusing signals into scored candidates...")
    candidates = build_candidates(all_triggers, cfg["pre_roll"], cfg["post_roll"])
    candidates = score_all(candidates, cfg["max_clip_len"])  # already sorted, highest score first
    top_scores = [c.score for c in candidates[:10]]
    log(f"  -> {len(candidates)} candidate windows built; top scores: {top_scores}")
    candidates = [c for c in candidates if c.score >= MIN_CLIP_SCORE]
    log(f"  -> {len(candidates)} candidates above threshold {MIN_CLIP_SCORE}")

    log(f"[6/6] Cutting top {top_n} clips...")
    manifest = []
    for i, c in enumerate(candidates[:top_n]):
        out_path = os.path.join(out_dir, f"clip_{i+1:02d}_score{int(c.score)}.mp4")
        cut_clip(video_path, c.start, c.end, out_path)

        thumb_path = os.path.join(out_dir, f"clip_{i+1:02d}_score{int(c.score)}.jpg")
        try:
            thumb_offset = min(1.0, max(0.0, (c.end - c.start) / 2))
            cut_thumbnail(out_path, thumb_offset, thumb_path)
        except subprocess.CalledProcessError as err:
            log(f"  (thumbnail failed for clip {i+1}, continuing without one: {err})")
            thumb_path = None

        manifest.append({
            "rank": i + 1,
            "start": c.start,
            "end": c.end,
            "score": c.score,
            "path": out_path,
            "thumbnail": thumb_path,
            "signals": sorted(set(tr.kind for tr in c.triggers)),
            "labels": sorted(set(tr.label for tr in c.triggers if tr.label)),
        })
        log(f"  clip {i+1}: {c.start:.1f}s-{c.end:.1f}s score={c.score}")

    pd.DataFrame(manifest).to_csv(os.path.join(out_dir, "manifest.csv"), index=False)
    return manifest


def main():
    parser = argparse.ArgumentParser(description="Sports highlight auto-clipper")
    parser.add_argument("--video", required=True, help="Path to the full broadcast video file")
    parser.add_argument("--sport", default="hockey", choices=list(SPORT_CONFIG.keys()))
    parser.add_argument("--out-dir", default="highlights_out", help="Directory to write clips + manifest")
    parser.add_argument("--top-n", type=int, default=10, help="Max number of clips to cut")
    args = parser.parse_args()

    manifest = run_pipeline(
        video_path=args.video,
        sport=args.sport,
        out_dir=args.out_dir,
        top_n=args.top_n,
    )
    # Machine-readable result on stdout (progress above went to stderr).
    print(json.dumps({"clips": manifest}))


if __name__ == "__main__":
    main()
