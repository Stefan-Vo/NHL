'use client';

// A single game played out on screen. The engine is stepped from a
// requestAnimationFrame loop (2 ticks per second at 1x, so a 60-minute game
// takes ~3 minutes); the arena is drawn to a canvas in the same loop, and React
// re-renders the scoreboard and feed only when a tick actually advanced.
//
// The canvas is the building from above: the rink with both teams' skaters
// moving with the play, and the stands around it filled to the night's
// attendance (ArenaScene.js crowdFor). The crowd has an energy level that
// rises with home shots, power plays, a close game late and, above all, home
// goals; it bounces, flashes and chants with it, and goes quiet when the
// visitors score.
//
// Between periods the game holds for an intermission (a Zamboni does its
// laps), which doubles as the locker room: the user can change lines, play
// style, deployment and goalie, or give a pep talk, and the game waits while
// they do. A timeout also stops play for a few seconds, both benches
// huddled. The right-hand panel switches between the play-by-play and the box
// score so far, and the coach panel under the rink makes the user's in-game
// calls (engine.js "Coach mode").
//
// Stats are committed by the parent via E.finishLive once the user presses
// Continue — until then nothing in the league has changed, so leaving the page
// mid-game simply means the game is replayed next time.

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CornersOutIcon, CornersInIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import { btn, eyebrow, Panel, Segmented, TeamLogo, Headshot, posOf } from './ui';
import { StarsRow, TacticPicker, LinesView, ForecheckPicker, CoveragePicker } from './views';
import { lastName } from '@/lib/sim/engine';
import { arenaOf, crowdFor } from './ArenaScene';

// The canvas: the rink (200 x 85, the engine's shot coordinates) inset in
// two rings of stands, the lower and upper bowls, with the concourse and a
// ribbon board between them.
const CW = 280, CH = 165, RX = 40, RY = 40;
const LOWER = Array.from({ length: 6 }, (_, i) => 3.4 + i * 2.75);
const UPPER = Array.from({ length: 6 }, (_, i) => 23.6 + i * 2.6);
const CONCOURSE = 20.2, RIBBON = 22.3;

// A rounded rectangle d units outside the rink.
function ringPath(x, d) {
  const rad = 28 + d;
  x.beginPath();
  if (x.roundRect) x.roundRect(RX - d, RY - d, 200 + d * 2, 85 + d * 2, rad);
  else x.rect(RX - d, RY - d, 200 + d * 2, 85 + d * 2);
}

const nickOf = (name) => name.split(' ').slice(-1)[0].toUpperCase();


// Seats in rows around the rink, each with a fan (or empty) and who they cheer.
function buildSeats(fill, homeCol, awayCol) {
  let s = 1234567;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const seats = [];
  // The lower bowl fills first; the upper deck takes the rest.
  const lowerP = Math.min(1, fill * 1.2);
  const upperP = Math.max(0, Math.min(1, (fill - lowerP * 0.42) / 0.58));
  const rows = [...LOWER.map((d, row) => ({ d, row, up: false })), ...UPPER.map((d, row) => ({ d, row, up: true }))];
  for (const { d, row, up } of rows) {
    const x0 = RX - d, y0 = RY - d, w = 200 + d * 2, h = 85 + d * 2, rad = 28 + d;
    // Walk the rounded rectangle.
    const pts = [];
    const step = 2.45;
    const edge = (ax, ay, bx, by) => { const len = Math.hypot(bx - ax, by - ay); for (let t = 0; t < len; t += step) pts.push([ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len]); };
    const arc = (cx, cy, a0) => { const len = (Math.PI / 2) * rad; for (let t = 0; t < len; t += step) { const a = a0 + t / rad; pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]); } };
    edge(x0 + rad, y0, x0 + w - rad, y0); arc(x0 + w - rad, y0 + rad, -Math.PI / 2);
    edge(x0 + w, y0 + rad, x0 + w, y0 + h - rad); arc(x0 + w - rad, y0 + h - rad, 0);
    edge(x0 + w - rad, y0 + h, x0 + rad, y0 + h); arc(x0 + rad, y0 + h - rad, Math.PI / 2);
    edge(x0, y0 + h - rad, x0, y0 + rad); arc(x0 + rad, y0 + rad, Math.PI);
    pts.forEach(([x, y], i) => {
      if (x < 1 || y < 1 || x > CW - 1 || y > CH - 1) return;
      if (i % 14 === 0) return; // aisles
      if (!up && i % 42 < 3) return; // tunnels up to the concourse
      // Benches and penalty boxes take the first rows along the sides.
      if (!up && row < 1 && ((y > RY + 85 && x > RX + 64 && x < RX + 136) || (y < RY && x > RX + 88 && x < RX + 112))) return;
      const away = x > CW * 0.62 && y < CH * 0.35; // the visitors' corner
      const occupied = r() < (up ? upperP : lowerP);
      const who = !occupied ? null : away ? (r() < 0.55 ? 'a' : 'h') : r() < 0.06 ? 'a' : 'h';
      const col = !occupied ? 'rgba(255,255,255,0.05)' : who === 'a' ? (r() < 0.6 ? awayCol : '#e5e7eb') : r() < 0.72 ? homeCol : r() < 0.7 ? '#e5e7eb' : '#94a3b8';
      seats.push({ x, y, col, who, up, ph: r() * Math.PI * 2 });
    });
  }
  return seats;
}

// Where the ten skaters and two goalies go: around the puck, attacking or
// defending, with a little drift so the ice never looks frozen.
const ATTACK = [[0, 0], [-5, -14], [-5, 14], [-24, -11], [-24, 11]];
const DEFEND = [[7, 0], [11, -13], [11, 13], [22, -7], [22, 7]];
const clampX = (v) => Math.max(8, Math.min(192, v));
const clampY = (v) => Math.max(5, Math.min(80, v));

// Dark or light text, whichever reads on a jersey colour.
function readableOn(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  if (Number.isNaN(n)) return '#0f172a';
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#0f172a' : '#f8fafc';
}
const lastNameOf = (p) => String(p?.n ?? '').split(' ').slice(1).join(' ') || p?.n || '';

// A small name tag (rink units), with a pointer down to the player.
function tag(x, cx, cy, text, col) {
  x.font = '800 3.2px ui-sans-serif, system-ui, sans-serif';
  const w = x.measureText(text).width + 3.4, h = 4.6;
  const left = Math.max(1, Math.min(199 - w, cx - w / 2));
  x.fillStyle = 'rgba(7,11,18,0.88)';
  x.beginPath(); if (x.roundRect) x.roundRect(left, cy - h, w, h, 1.4); else x.rect(left, cy - h, w, h); x.fill();
  x.fillStyle = col; x.fillRect(left, cy - h, 0.8, h);
  x.beginPath(); x.moveTo(cx - 1, cy); x.lineTo(cx + 1, cy); x.lineTo(cx, cy + 1.2); x.fillStyle = 'rgba(7,11,18,0.88)'; x.fill();
  x.fillStyle = '#f8fafc'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, left + w / 2 + 0.3, cy - h / 2 + 0.1);
  x.textBaseline = 'alphabetic';
}

function drawArena(canvas, g, anim, now, ctx) {
  const W = canvas.clientWidth;
  if (!W) return;
  const dpr = window.devicePixelRatio || 1;
  const H = (W * CH) / CW;
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const x = canvas.getContext('2d');
  const k = (W / CW) * dpr;
  x.setTransform(k, 0, 0, k, 0, 0);
  const { seats, homeCol, awayTrim, logos, reduce, energy, cheer, chant, P } = ctx;
  const a = anim.current;

  // Stands.
  x.fillStyle = '#080b12';
  x.fillRect(0, 0, CW, CH);
  // Concourse between the bowls, with its lights.
  ringPath(x, CONCOURSE); x.strokeStyle = '#141a26'; x.lineWidth = 2.6; x.stroke();
  x.setLineDash([0.6, 9]); ringPath(x, CONCOURSE); x.strokeStyle = 'rgba(253,230,138,0.55)'; x.lineWidth = 0.8; x.stroke(); x.setLineDash([]);
  // Ribbon board on the upper bowl's front edge, brighter when it's loud.
  ringPath(x, RIBBON); x.strokeStyle = homeCol; x.globalAlpha = 0.35 + energy * 0.5; x.lineWidth = 0.9; x.stroke(); x.globalAlpha = 1;
  const amp = reduce ? 0 : 0.25 + energy * 1.1;
  for (const s of seats) {
    let dy = 0;
    if (s.who && !reduce) {
      const boost = cheer && now < cheer.until && s.who === cheer.side ? 2.2 : 1;
      const still = cheer && now < cheer.until && s.who !== cheer.side ? 0.15 : 1;
      dy = -Math.max(0, Math.sin(now / (energy > 0.75 ? 130 : 210) + s.ph)) * amp * boost * still;
    }
    x.fillStyle = s.col;
    if (s.up) x.fillRect(s.x - 0.7, s.y - 0.7 + dy * 0.8, 1.4, 1.4);
    else x.fillRect(s.x - 0.85, s.y - 0.85 + dy, 1.7, 1.7);
  }
  // Camera flashes, more of them when the building is loud.
  if (!reduce && seats.length) {
    const n = Math.floor(energy * energy * 6 + (cheer && now < cheer.until ? 10 : 0));
    x.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < n; i++) { const s = seats[Math.floor(Math.random() * seats.length)]; if (s.who) { x.beginPath(); x.arc(s.x, s.y, 0.9 + Math.random() * 0.6, 0, 7); x.fill(); } }
  }
  // Benches and penalty boxes.
  x.fillStyle = 'rgba(255,255,255,0.06)';
  x.fillRect(RX + 66, RY + 85 + 0.8, 32, 2.4); x.fillRect(RX + 102, RY + 85 + 0.8, 32, 2.4);
  x.fillStyle = awayTrim; x.globalAlpha = 0.5; x.fillRect(RX + 66, RY + 85 + 0.8, 32, 0.6);
  x.fillStyle = homeCol; x.fillRect(RX + 102, RY + 85 + 0.8, 32, 0.6); x.globalAlpha = 1;
  x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(RX + 90, RY - 3.2, 9, 2.4); x.fillRect(RX + 101, RY - 3.2, 9, 2.4);

  // A chant rolling around the stands.
  if (chant && now < chant.until) {
    const t = 1 - (chant.until - now) / 2600;
    x.globalAlpha = Math.min(1, Math.sin(t * Math.PI) * 1.4);
    x.font = '800 6px ui-sans-serif, system-ui, sans-serif';
    x.textAlign = 'center';
    x.fillStyle = '#fde68a';
    x.fillText(chant.text, CW / 2, RY - CONCOURSE + 2);
    x.globalAlpha = 1;
  }

  // The rink.
  x.save();
  x.translate(RX, RY);
  const rink = () => { x.beginPath(); if (x.roundRect) x.roundRect(0.5, 0.5, 199, 84, 28); else x.rect(0.5, 0.5, 199, 84); };
  const ice = x.createLinearGradient(0, 0, 0, 85);
  ice.addColorStop(0, '#dbe7f3');
  ice.addColorStop(1, '#c4d4e6');
  rink(); x.fillStyle = ice; x.fill();
  x.save(); rink(); x.clip();

  const vline = (xx, col, w) => { x.fillStyle = col; x.fillRect(xx - w / 2, 0, w, 85); };
  vline(100, 'rgba(220,38,38,0.65)', 1.1);
  vline(75, 'rgba(37,99,235,0.7)', 1.3);
  vline(125, 'rgba(37,99,235,0.7)', 1.3);
  vline(11, 'rgba(220,38,38,0.55)', 0.35);
  vline(189, 'rgba(220,38,38,0.55)', 0.35);
  x.lineWidth = 0.35;
  x.strokeStyle = 'rgba(37,99,235,0.6)';
  x.beginPath(); x.arc(100, 42.5, 15, 0, 7); x.stroke();
  x.strokeStyle = 'rgba(220,38,38,0.45)';
  for (const [cx, cy] of [[31, 20.5], [31, 64.5], [169, 20.5], [169, 64.5]]) { x.beginPath(); x.arc(cx, cy, 15, 0, 7); x.stroke(); }
  x.fillStyle = 'rgba(220,38,38,0.6)';
  for (const [cx, cy] of [[31, 20.5], [31, 64.5], [169, 20.5], [169, 64.5], [80, 20.5], [80, 64.5], [120, 20.5], [120, 64.5]]) { x.beginPath(); x.arc(cx, cy, 0.9, 0, 7); x.fill(); }
  x.fillStyle = 'rgba(59,130,246,0.28)';
  x.beginPath(); x.arc(11, 42.5, 6, -Math.PI / 2, Math.PI / 2); x.fill();
  x.beginPath(); x.arc(189, 42.5, 6, Math.PI / 2, Math.PI * 1.5); x.fill();
  // Centre-ice logo.
  if (logos.h?.complete && logos.h.naturalWidth) { x.globalAlpha = 0.35; x.drawImage(logos.h, 100 - 13, 42.5 - 10, 26, 20); x.globalAlpha = 1; }

  // Goal lights: the net that was just scored on glows red.
  if (a.light && now < a.light.until && !reduce) {
    const on = Math.floor((a.light.until - now) / 220) % 2 === 0;
    if (on) {
      const gx = a.light.x;
      const glow = x.createRadialGradient(gx, 42.5, 0, gx, 42.5, 16);
      glow.addColorStop(0, 'rgba(239,68,68,0.75)');
      glow.addColorStop(1, 'rgba(239,68,68,0)');
      x.fillStyle = glow;
      x.beginPath(); x.arc(gx, 42.5, 16, 0, 7); x.fill();
    }
  }
  x.strokeStyle = 'rgba(15,23,42,0.7)'; x.lineWidth = 0.5;
  x.strokeRect(7.7, 39.5, 3.3, 6); x.strokeRect(189, 39.5, 3.3, 6);

  // Shots and goals so far.
  for (const s of g.shots) {
    const col = s.s === 'h' ? homeCol : awayTrim;
    x.beginPath();
    if (s.goal) { x.arc(s.x, s.y, 1.8, 0, 7); x.fillStyle = col; x.fill(); x.strokeStyle = '#0f172a'; x.lineWidth = 0.5; x.stroke(); }
    else { x.arc(s.x, s.y, 0.8, 0, 7); x.globalAlpha = 0.45; x.fillStyle = col; x.fill(); x.globalAlpha = 1; }
  }

  // The puck: slides from the shot spot to the net on a shot, otherwise
  // drifts toward where the play is going.
  let px, py;
  if (a.shot && now - a.shot.t0 < a.shot.dur) {
    const t = (now - a.shot.t0) / a.shot.dur;
    px = a.shot.x0 + (a.shot.x1 - a.shot.x0) * t;
    py = a.shot.y0 + (a.shot.y1 - a.shot.y0) * t;
    a.puck = { x: px, y: py };
    x.strokeStyle = 'rgba(15,23,42,0.35)'; x.lineWidth = 0.6;
    x.beginPath(); x.moveTo(a.shot.x0, a.shot.y0); x.lineTo(px, py); x.stroke();
  } else {
    if (a.shot) { a.puck = { x: a.shot.x1, y: a.shot.y1 }; a.shot = null; a.tgt = { x: 40 + Math.random() * 120, y: 12 + Math.random() * 61 }; a.poss = a.tgt.x > 100 ? 'h' : 'a'; }
    const f = reduce ? 1 : 0.05;
    a.puck.x += (a.tgt.x - a.puck.x) * f;
    a.puck.y += (a.tgt.y - a.puck.y) * f;
    px = a.puck.x; py = a.puck.y;
  }

  const inter = a.inter && now < a.inter.until ? a.inter : null;
  if (inter) {
    // Six lanes end to end; the resurfaced ice shines behind the machine.
    const t = Math.min(1, (now - inter.t0) / inter.span);
    const lanes = 6, laneH = 85 / lanes, run = t * lanes;
    const lane = Math.min(lanes - 1, Math.floor(run)), f = run - lane;
    x.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < lane; i++) x.fillRect(0, i * laneH, 200, laneH);
    const fwd = lane % 2 === 0;
    const zx = fwd ? 8 + f * 184 : 192 - f * 184, zy = lane * laneH + laneH / 2;
    x.fillRect(fwd ? 0 : zx, lane * laneH, fwd ? zx : 200 - zx, laneH);
    x.save();
    x.translate(zx, zy);
    if (!fwd) x.scale(-1, 1);
    x.fillStyle = '#e2e8f0'; x.fillRect(-7, -4, 12, 8);
    x.fillStyle = homeCol; x.fillRect(-7, -4, 12, 1.6);
    x.fillStyle = '#0f172a'; x.fillRect(1, -2.5, 3, 5);
    x.fillStyle = '#94a3b8'; x.fillRect(-9, -4.5, 2, 9);
    x.restore();
  }

  // Skaters, wearing the numbers of whoever the engine has on the ice
  // (g.ice: four on a penalty kill, six with the goalie pulled).
  const celebrating = a.celebrate && now < a.celebrate.until;
  const hits = [];
  let carrier = null;
  for (const side of ['h', 'a']) {
    const dir = side === 'h' ? 1 : -1;
    const has = a.poss === side;
    const ids = g.ice?.[side] ?? [];
    const n = ids.length || 5;
    while (a.sk[side].length < n) { const last = a.sk[side].at(-1); a.sk[side].push({ x: last.x, y: last.y }); }
    const list = a.sk[side].slice(0, n);
    list.forEach((p, i) => {
      let tx, ty;
      if (g.done) { tx = 100 - dir * (20 + i * 6); ty = 12 + i * 4; }
      else if (a.huddle && now < a.huddle.until) { tx = (side === 'h' ? 106 : 70) + i * 5.5; ty = 78 - (i % 2) * 3; }
      else if (celebrating) {
        if (a.celebrate.side === side) { tx = a.celebrate.x - dir * (6 + (i % 3) * 3); ty = 42.5 + ((i % 2) * 2 - 1) * (3 + i); }
        else { tx = 100 - dir * (10 + i * 4); ty = 20 + i * 11; }
      } else {
        const [ox, oy] = (has ? ATTACK : DEFEND)[i % 5].map((v, j) => v + (i >= 5 ? (j ? 6 : -8) : 0));
        // Attackers trail the puck toward their own end; defenders sit
        // between it and their net.
        tx = (has ? px + dir * ox : px - dir * ox) + Math.sin(now / 700 + i * 1.7) * 2;
        ty = py + oy + Math.cos(now / 900 + i) * 2;
      }
      const sp = reduce ? 1 : i === 0 && has && !celebrating ? 0.12 : 0.045;
      p.x += (clampX(tx) - p.x) * sp;
      p.y += (clampY(ty) - p.y) * sp;
    });
    // Goalie: in the crease, tracking the puck.
    const gx = side === 'h' ? 13.5 : 186.5;
    a.gk[side] += ((42.5 + Math.max(-3.5, Math.min(3.5, (py - 42.5) * 0.15))) - a.gk[side]) * (reduce ? 1 : 0.1);
    const jersey = side === 'h' ? homeCol : '#f8fafc';
    const trim = side === 'h' ? '#f8fafc' : awayTrim;
    const ink = side === 'h' ? readableOn(homeCol) : '#0f172a';
    // A jersey: the dot in the team's colours with the number on it.
    const player = (xx, yy, r, id, hi) => {
      x.beginPath(); x.arc(xx, yy, r, 0, 7); x.fillStyle = jersey; x.fill();
      x.lineWidth = hi ? 0.9 : 0.55; x.strokeStyle = hi ? '#fde047' : trim; x.stroke();
      const no = id != null ? P[id]?.no : null;
      if (no != null) {
        x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = `900 ${no > 9 ? r * 1.22 : r * 1.42}px ui-sans-serif, system-ui, sans-serif`;
        x.fillText(String(no), xx, yy + 0.15);
        x.textBaseline = 'alphabetic';
      }
      if (id != null) hits.push({ x: RX + xx, y: RY + yy, id, side });
    };
    if (inter) continue; // everyone's in the room
    // The skater of the side with the puck who's closest to it carries it.
    if (has && !celebrating && !g.done) {
      let best = -1, bd = Infinity;
      list.forEach((p, i) => { const d = (p.x - px) ** 2 + (p.y - py) ** 2; if (d < bd) { bd = d; best = i; } });
      if (best >= 0 && ids[best] != null) carrier = { x: list[best].x, y: list[best].y, id: ids[best], side };
    }
    list.forEach((p, i) => player(p.x, p.y, 3.6, ids[i], carrier && carrier.side === side && carrier.id === ids[i]));
    if (!g.pulled[side]) player(gx, a.gk[side], 3.9, g.G[side], false);
  }
  if (!g.done && !inter) { x.fillStyle = '#0f172a'; x.beginPath(); x.arc(px, py, 1, 0, 7); x.fill(); }
  // The puck carrier's name above him.
  if (carrier && P[carrier.id] && !inter) tag(x, carrier.x, carrier.y - 6.2, `${P[carrier.id].no != null ? `#${P[carrier.id].no} ` : ''}${lastNameOf(P[carrier.id]).toUpperCase()}`, carrier.side === 'h' ? homeCol : awayTrim);
  a.hits = hits;

  // A goal: rings pulse out of the net, confetti in the scorer's colours,
  // and GOAL with the scorer's name across the ice.
  const ga = now - ctx.goalAt;
  const burst = a.burst;
  if (burst && !reduce && now - burst.t0 < 2200) {
    const t = (now - burst.t0) / 1000;
    for (let r = 0; r < 3; r++) {
      const rt = t - r * 0.25;
      if (rt <= 0 || rt > 1.2) continue;
      x.globalAlpha = Math.max(0, 0.7 * (1 - rt / 1.2));
      x.strokeStyle = burst.col; x.lineWidth = 1.4;
      x.beginPath(); x.arc(burst.x, 42.5, 4 + rt * 42, 0, 7); x.stroke();
    }
    for (const c of burst.parts) {
      const cx = c.x + c.vx * t, cy = c.y + c.vy * t + 14 * t * t;
      x.globalAlpha = Math.max(0, 1 - t / 2.2);
      x.fillStyle = c.col;
      x.save(); x.translate(cx, cy); x.rotate(c.r + t * c.spin); x.fillRect(-0.9, -0.5, 1.8, 1); x.restore();
    }
    x.globalAlpha = 1;
  }
  if (ga < 2200) {
    const t = ga / 2200;
    const pop = reduce ? 1 : Math.min(1, ga / 180) * (1 + 0.12 * Math.max(0, 1 - ga / 400));
    x.globalAlpha = t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25);
    x.textAlign = 'center';
    x.save(); x.translate(100, 44); x.scale(pop, pop);
    x.font = '900 26px ui-sans-serif, system-ui, sans-serif';
    // A dark outline, then a white one, so the team colour reads on the ice.
    x.lineJoin = 'round';
    x.lineWidth = 4.2; x.strokeStyle = '#0f172a'; x.strokeText('GOAL!', 0, 0);
    x.lineWidth = 1.6; x.strokeStyle = '#f8fafc'; x.strokeText('GOAL!', 0, 0);
    x.fillStyle = ctx.goalCol ?? '#dc2626'; x.fillText('GOAL!', 0, 0);
    if (ctx.goalName) {
      x.font = '800 6px ui-sans-serif, system-ui, sans-serif';
      x.lineWidth = 1.8; x.strokeStyle = '#0f172a'; x.strokeText(ctx.goalName, 0, 10);
      x.fillStyle = '#f8fafc'; x.fillText(ctx.goalName, 0, 10);
    }
    x.restore();
    x.globalAlpha = 1;
  }
  x.restore();
  rink(); x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 1; x.stroke();
  x.restore();
}

function TeamScore({ ab, score, sog, right, color }) {
  return (
    <div className={`flex items-center gap-3 sm:gap-4 ${right ? 'flex-row-reverse text-right' : ''}`}>
      <TeamLogo ab={ab} className="h-10 w-10 sm:h-12 sm:w-12" />
      <div className="min-w-0">
        <div className="text-[15px] font-semibold text-white sm:text-lg">{ab}</div>
        <div className="font-mono text-[11px] text-white/40">SOG {sog}</div>
      </div>
      <div className={`font-mono text-4xl font-semibold tabular-nums sm:text-5xl ${right ? 'mr-auto' : 'ml-auto'}`} style={{ color }}>{score}</div>
    </div>
  );
}

function seriesNote(live, g) {
  if (live.kind !== 'po' || !g.done) return '';
  const se = live.se, win = g.score.h > g.score.a ? g.h : g.a;
  const hw = se.hw + (win === se.hi ? 1 : 0), lw = se.lw + (win === se.lo ? 1 : 0);
  if (hw === 4 || lw === 4) return `${hw === 4 ? se.hi : se.lo} wins the series ${Math.max(hw, lw)}–${Math.min(hw, lw)}`;
  if (hw === lw) return `Series tied ${hw}–${lw}`;
  return `${hw > lw ? se.hi : se.lo} leads ${Math.max(hw, lw)}–${Math.min(hw, lw)}`;
}

// ---------------------------------------------------------------------------
// Game stats: the box score so far, broadcast style
// ---------------------------------------------------------------------------

const PER_KEYS = (g) => [1, 2, 3, ...(g.period >= 4 || g.ot ? Array.from({ length: Math.max(1, g.period - 3) }, (_, i) => 4 + i) : [])];
const perName = (k, playoff) => (k <= 3 ? ['1st', '2nd', '3rd'][k - 1] : playoff ? `${k - 3}OT` : 'OT');

function StatRow({ label, a, h, av, hv, awayCol, homeCol }) {
  const tot = (av ?? 0) + (hv ?? 0);
  const ap = tot ? ((av ?? 0) / tot) * 100 : 50;
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between text-[12.5px]">
        <span className="w-16 font-mono text-white">{a}</span>
        <span className="text-[11px] uppercase tracking-[0.08em] text-white/55">{label}</span>
        <span className="w-16 text-right font-mono text-white">{h}</span>
      </div>
      {av != null && (
        <div className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
          <span style={{ width: `${ap}%`, background: awayCol }} className="rounded-l-full opacity-80" />
          <span style={{ width: `${100 - ap}%`, background: homeCol }} className="rounded-r-full" />
        </div>
      )}
    </div>
  );
}

function GameStats({ lg, g, awayCol, homeCol }) {
  const st = E.gameStats(g);
  const A = st.a, H = st.h;
  const pct = (n, d) => (d ? `${((n / d) * 100).toFixed(1)}%` : '–');
  // Goalies: saves against the shots each side's goalies faced.
  const svOf = (side) => {
    const gs = Object.entries(g.gd).filter(([, d]) => d.s === side);
    const sa = gs.reduce((t, [, d]) => t + d.sa, 0), ga = gs.reduce((t, [, d]) => t + d.ga, 0);
    return { sa, sv: sa - ga, names: gs.map(([id]) => lastName(lg.players[id])).join(', ') || lastName(lg.players[g.G[side]]) };
  };
  const gA = svOf('a'), gH = svOf('h');
  const keys = PER_KEYS(g);
  const leaders = Object.entries(g.delta)
    .map(([id, d]) => ({ id, ...d, pts: d.g + d.a }))
    .filter((d) => d.pts > 0 || d.sog >= 3)
    .sort((x, y) => y.pts - x.pts || y.g - x.g || y.sog - x.sog)
    .slice(0, 6);
  const rows = [
    ['Goals', A.goals, H.goals, A.goals, H.goals],
    ['Shots on goal', A.sog, H.sog, A.sog, H.sog],
    ['Shooting %', pct(A.goals, A.sog), pct(H.goals, H.sog), null, null],
    ['Power play', `${A.ppg}/${A.ppo}`, `${H.ppg}/${H.ppo}`, A.ppg, H.ppg],
    ['Penalty minutes', A.pim, H.pim, A.pim, H.pim],
    ['Hits', A.hit, H.hit, A.hit, H.hit],
    ['Blocked shots', A.blk, H.blk, A.blk, H.blk],
    ['Saves', `${gA.sv}/${gA.sa}`, `${gH.sv}/${gH.sa}`, gA.sv, gH.sv],
    ['Save %', pct(gA.sv, gA.sa), pct(gH.sv, gH.sa), null, null],
    ['Timeout', A.to ? 'Used' : '–', H.to ? 'Used' : '–', null, null],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-white"><TeamLogo ab={g.a} className="h-6 w-6" />{g.a}</span>
        <span className="flex items-center gap-2 text-[13px] font-semibold text-white">{g.h}<TeamLogo ab={g.h} className="h-6 w-6" /></span>
      </div>
      <div className="divide-y divide-white/[0.05]">
        {rows.map(([label, a, h, av, hv]) => <StatRow key={label} label={label} a={a} h={h} av={av} hv={hv} awayCol={awayCol} homeCol={homeCol} />)}
      </div>
      <div>
        <div className={`${eyebrow} mb-1.5`}>By period · shots (goals)</div>
        <table className="w-full text-[12px]">
          <thead>
            <tr className="text-white/45">
              <th className="py-1 text-left font-normal" />
              {keys.map((k) => <th key={k} className={`py-1 text-right font-normal ${k === g.period && !g.done ? 'text-white' : ''}`}>{perName(k, g.playoff)}</th>)}
              <th className="py-1 text-right font-normal">T</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {[[g.a, A], [g.h, H]].map(([ab, T]) => (
              <tr key={ab} className="border-t border-white/[0.05]">
                <td className="py-1.5 text-white/80">{ab}</td>
                {keys.map((k) => <td key={k} className="py-1.5 text-right text-white/80">{T.byPer[k] ? `${T.byPer[k].sog} (${T.byPer[k].g})` : k <= g.period ? '0 (0)' : '–'}</td>)}
                <td className="py-1.5 text-right text-white">{T.sog} ({T.goals})</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-[10.5px] text-white/40">Goalie saves: {g.a} {gA.names} · {g.h} {gH.names}</p>
      </div>
      <div>
        <div className={`${eyebrow} mb-1.5`}>Players of the game so far</div>
        {leaders.length ? (
          <ul className="flex flex-col">
            {leaders.map((d) => {
              const pl = lg.players[d.id];
              return (
                <li key={d.id} className="flex items-center gap-2.5 border-t border-white/[0.05] py-1.5 first:border-0">
                  <Headshot src={pl?.head} seed={d.id} className="h-7 w-7" />
                  <TeamLogo ab={pl?.t} className="h-4 w-4" />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-white">{pl?.n}</span>
                  <span className="font-mono text-[11.5px] text-white/70">{d.g} G · {d.a} A · {d.sog} SOG</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-[12px] text-white/45">Nobody on the scoresheet yet.</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Coach mode: the user's calls from behind the bench
// ---------------------------------------------------------------------------

function CoachPanel({ lg, g, us, onTactic, bump, onTimeout }) {
  const [note, setNote] = useState(null);
  const c = E.coachGame(g, us);
  const team = lg.teams[g[us]];
  const legs = Math.round(100 - g.fat[us] * 10);
  const backup = team.g.find((id) => id !== g.G[us] && lg.players[id]);
  const say = (text, tone = 'blue') => { setNote({ text, tone }); bump(); };
  const act = (fn) => { const out = fn(); if (typeof out === 'string') say(out, 'rose'); return out; };
  const tones = { blue: 'text-blue-200', rose: 'text-rose-200', emerald: 'text-emerald-200', amber: 'text-amber-200' };
  const autoPull = c.pull == null;
  return (
    <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className={eyebrow}>Coach · {team.name}</div>
        {note && <span className={`text-[12px] ${tones[note.tone]}`} role="status">{note.text}</span>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-[11.5px] text-white/60">Play style</span>
          <TacticPicker compact value={team.tactic} onChange={(v) => { onTactic(v); say(`Play style: ${v}.`); }} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between text-[11.5px] text-white/60">
            <span>Forecheck</span>
            <span>{E.FORECHECKS[team.forecheck ?? '1-2-2'].name}</span>
          </span>
          <ForecheckPicker compact lg={lg} value={team.forecheck ?? '1-2-2'} onChange={(v) => { team.forecheck = v; say(`Forecheck: ${E.FORECHECKS[v].label}, ${E.FORECHECKS[v].name.toLowerCase()}. Needs ${E.FORECHECKS[v].needs.toLowerCase()}.`); }} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between text-[11.5px] text-white/60">
            <span>Defensive coverage</span>
            <span>{E.COVERAGES[team.coverage ?? 'zone'].needs}</span>
          </span>
          <CoveragePicker compact lg={lg} value={team.coverage ?? 'zone'} onChange={(v) => { team.coverage = v; say(`Coverage: ${E.COVERAGES[v].name}. ${E.COVERAGES[v].blurb}`); }} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between text-[11.5px] text-white/60">
            <span>Line deployment</span>
            <span>Top line legs <span className={`font-mono ${legs < 55 ? 'text-rose-300' : legs < 80 ? 'text-amber-200' : 'text-emerald-300'}`}>{legs}%</span></span>
          </span>
          <Segmented
            label="Line deployment"
            value={c.deploy}
            onChange={(v) => { E.setDeploy(g, us, v); say(v === 'top' ? 'Riding the top line: more punch, but they will tire.' : v === 'roll' ? 'Rolling four lines: fresher legs, less punch.' : 'Normal rotation.'); }}
            options={[['roll', 'Roll 4'], ['balanced', 'Balanced'], ['top', 'Ride top line']]}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={g.pulled[us] ? btn.primary : btn.ghost}
          onClick={() => { E.setPull(g, us, !g.pulled[us]); say(g.pulled[us] ? 'Goalie back in.' : 'Goalie pulled for the extra attacker.', 'amber'); }}
        >
          {g.pulled[us] ? 'Goalie back in' : 'Pull the goalie'}
        </button>
        {!autoPull && (
          <button type="button" className={btn.small} onClick={() => { E.setPull(g, us, null); say('Goalie pulls back on auto.'); }}>Auto</button>
        )}
        <button
          type="button"
          className={btn.ghost}
          disabled={!backup}
          onClick={() => { if (!act(() => E.swapGoalie(lg, g, us))) say(`${lg.players[g.G[us]].n} is in net.`); }}
        >
          Change goalie{backup ? `: ${lastName(lg.players[backup])}` : ''}
        </button>
        <button
          type="button"
          className={btn.ghost}
          disabled={g.to[us]}
          onClick={() => { if (!act(() => onTimeout())) say('Timeout: legs reset, and a jump for the next two minutes.', 'emerald'); }}
        >
          {g.to[us] ? 'Timeout used' : 'Call timeout'}
        </button>
        {g.boost[us] > 0 && <span className="text-[11.5px] text-emerald-200">Timeout jump · {Math.ceil(g.boost[us] / 6)} min</span>}
      </div>
    </div>
  );
}

// Intermission: a card over the rink that doubles as the locker room. It
// counts down on its own; touching any control keeps the team in the room
// until the user starts the next period.
function Intermission({ lg, g, us, inter, held, onStay, onStart, onLines, onTactic, bump, reduce }) {
  const [note, setNote] = useState(null);
  const st = E.gameStats(g);
  const per = inter.from;
  const title = per === 3 && g.period >= 4 ? 'End of regulation' : `End of the ${perName(per, g.playoff)}${per <= 3 ? ' period' : ''}`;
  const nextName = g.period >= 4 ? (g.playoff ? perName(g.period, true) : 'overtime') : `${perName(g.period, g.playoff)} period`;
  const team = us ? lg.teams[g[us]] : null;
  const c = us ? E.coachGame(g, us) : null;
  const backup = us ? team.g.find((id) => id !== g.G[us] && lg.players[id]) : null;
  const talked = us && g.talk[us] === g.period;
  const touch = (fn) => { onStay(); fn(); bump(); };
  // The period in review: its goals, and each side's shots and power plays.
  const pname = perName(per, g.playoff);
  const goals = g.events.filter((e) => e.type === 'goal' && e.per === pname);
  const ppIn = (s) => g.events.filter((e) => e.type === 'pen' && e.per === pname && e.s === E.opp(s)).length;
  const ppgIn = (s) => goals.filter((e) => e.s === s && / PP/.test(e.text)).length;
  const rows = [
    ['Goals', st.a.byPer[per]?.g ?? 0, st.h.byPer[per]?.g ?? 0],
    ['Shots', st.a.byPer[per]?.sog ?? 0, st.h.byPer[per]?.sog ?? 0],
    ['Power play', `${ppgIn('a')}/${ppIn('a')}`, `${ppgIn('h')}/${ppIn('h')}`],
    ['Game shots', st.a.sog, st.h.sog],
  ];
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3 sm:p-6">
      <motion.div
        // Scale only, no fade-in: the card must never be left invisible.
        initial={reduce ? false : { scale: 0.96 }}
        animate={{ scale: 1 }}
        role="dialog"
        aria-modal="true"
        aria-label={`Intermission: ${title}`}
        className="flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b0f17]/95 shadow-2xl backdrop-blur"
      >
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-5">
          <div>
            <div className="text-[12px] font-semibold uppercase tracking-[0.22em] text-amber-300">Intermission</div>
            <div className="text-2xl font-semibold text-white">{title}</div>
            <div className="mt-0.5 text-[13px] text-white/55">Legs recover over the break. The {nextName} is next.</div>
          </div>
          <div className="flex items-center gap-4 font-mono text-4xl font-semibold text-white">
            <TeamLogo ab={g.a} className="h-12 w-12" />{g.score.a}<span className="text-white/30">–</span>{g.score.h}<TeamLogo ab={g.h} className="h-12 w-12" />
          </div>
        </header>

        <div className="grid gap-6 px-6 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <section className="flex flex-col gap-4">
            <div className={eyebrow}>The {pname}{per <= 3 ? ' period' : ''} in review</div>
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="text-white/50">
                  <th className="pb-2 text-left font-normal" />
                  <th className="pb-2 text-right font-semibold text-white">{g.a}</th>
                  <th className="pb-2 text-right font-semibold text-white">{g.h}</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {rows.map(([label, a, h]) => (
                  <tr key={label} className="border-t border-white/[0.06]">
                    <td className="py-2 font-sans text-white/70">{label}</td>
                    <td className="py-2 text-right text-white">{a}</td>
                    <td className="py-2 text-right text-white">{h}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <div className={`${eyebrow} mb-2`}>Goals</div>
              {goals.length ? (
                <ul className="flex flex-col gap-2">
                  {goals.map((e, i) => (
                    <li key={i} className="flex items-center gap-3">
                      <Headshot src={lg.players[e.pid]?.head} seed={e.pid} className="h-10 w-10" />
                      <TeamLogo ab={e.s === 'h' ? g.h : g.a} className="h-5 w-5" />
                      <span className="min-w-0 flex-1 text-[13px] text-white">{e.text}</span>
                      <span className="font-mono text-[11.5px] text-white/50">{e.clk}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[13px] text-white/50">No goals in the period.</p>}
            </div>
          </section>

        {us && (
          <section className="flex flex-col gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
            <div className="flex items-baseline justify-between">
              <span className={eyebrow}>Locker room</span>
              {note && <span className="text-[12px] text-emerald-200" role="status">{note}</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn.primary} onClick={() => { onStay(); onLines(); }}>Adjust lines</button>
              <button
                type="button"
                className={btn.ghost}
                disabled={talked}
                onClick={() => touch(() => { if (!E.pepTalk(g, us)) setNote('They head out fired up.'); })}
              >
                {talked ? 'Pep talk given' : 'Pep talk'}
              </button>
              <button
                type="button"
                className={btn.ghost}
                disabled={!backup}
                onClick={() => touch(() => { if (!E.swapGoalie(lg, g, us)) setNote(`${lastName(lg.players[g.G[us]])} starts the ${nextName}.`); })}
              >
                Change goalie{backup ? `: ${lastName(lg.players[backup])}` : ''}
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11.5px] text-white/60">Play style for the {nextName}</span>
              <TacticPicker compact value={team.tactic} onChange={(v) => touch(() => onTactic(v))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11.5px] text-white/60">Line deployment</span>
              <Segmented label="Line deployment" value={c.deploy} onChange={(v) => touch(() => E.setDeploy(g, us, v))} options={[['roll', 'Roll 4'], ['balanced', 'Balanced'], ['top', 'Ride top line']]} />
            </div>
            <p className="text-[11.5px] leading-relaxed text-white/45">Using any of these keeps the team in the room until you start the {nextName}.</p>
          </section>
        )}
        </div>

        <footer className="flex flex-col gap-3 border-t border-white/[0.08] px-6 py-4">
          {!held && (
            // Counts down the intermission; a CSS animation, so no re-renders.
            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
              <div
                key={inter.key}
                className="h-full rounded-full bg-amber-300"
                style={{ animation: reduce ? 'none' : `inter-countdown ${inter.dur}ms linear forwards` }}
              />
              <style>{'@keyframes inter-countdown { from { width: 100%; } to { width: 0%; } }'}</style>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] text-white/60">{held ? 'The team waits for you.' : `The ${nextName} starts when the bar runs out.`}</span>
            <div className="flex gap-2">
              {!held && us && <button type="button" className={btn.ghost} onClick={onStay}>Stay in the room</button>}
              <button type="button" className={btn.primary} onClick={onStart}>
                {held ? `Start the ${nextName}` : 'Skip intermission'}
              </button>
            </div>
          </div>
        </footer>
      </motion.div>
    </div>
  );
}

// A timeout: play stops, both benches huddle, then the game resumes.
function TimeoutCard({ g, side, onResume }) {
  return (
    <div className="absolute inset-x-0 top-3 grid place-items-center">
      <div className="pointer-events-auto flex items-center gap-4 rounded-2xl border border-white/[0.12] bg-[#070b12]/90 px-5 py-3 shadow-2xl backdrop-blur">
        <TeamLogo ab={g[side]} className="h-8 w-8" />
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">Timeout</div>
          <div className="text-[13px] text-white">{g[side]} huddle at the bench: fresh legs and a jump for two minutes.</div>
        </div>
        <button type="button" className={btn.small} onClick={onResume}>Resume</button>
      </div>
    </div>
  );
}

// The lines editor, over the game, for changes between periods.
function LinesRoom({ lg, onDone }) {
  const [sel, setSel] = useState(null);
  const [, setV] = useState(0);
  const act = (fn) => { const out = fn(lg); setV((v) => v + 1); return out; };
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-6">
      <div role="dialog" aria-modal="true" aria-label="Adjust lines" className="w-full max-w-5xl rounded-2xl border border-white/[0.1] bg-[#0f1117] p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className={eyebrow}>Locker room</div>
            <div className="text-[15px] font-semibold text-white">Changes take effect from the next faceoff.</div>
          </div>
          <button type="button" className={btn.primary} onClick={onDone}>Done: back to the game</button>
        </div>
        <LinesView lg={lg} act={act} sel={sel} setSel={setSel} />
      </div>
    </div>
  );
}

const energyLabel = (e) => (e >= 0.85 ? 'Deafening' : e >= 0.65 ? 'Rocking' : e >= 0.45 ? 'Into it' : e >= 0.3 ? 'Restless' : 'Quiet');

// ---------------------------------------------------------------------------
// Around the ice: the scoreboard's team stats, the momentum strip, the
// hover card for a player on the ice, and who's out there now
// ---------------------------------------------------------------------------

const svPct = (d) => (d && d.sa ? ((d.sa - d.ga) / d.sa).toFixed(3).replace(/^0/, '') : '–');

// One side's numbers for the scoreboard, between its name and the clock.
function ScoreSide({ lg, g, s, right }) {
  const st = E.gameStats(g)[s];
  const gid = g.G[s];
  const gk = lg.players[gid];
  const o = E.opp(s);
  const pp = g.pen[o] > 0 && g.pen[s] === 0;
  const cell = (label, value) => (
    <div className="flex flex-col items-center">
      <span className="font-mono text-[15px] font-semibold tabular-nums text-white">{value}</span>
      <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-white/45">{label}</span>
    </div>
  );
  return (
    <div className={`hidden min-w-0 flex-col items-center gap-2 md:flex ${right ? '' : ''}`}>
      <div className="flex items-center gap-5">
        {cell('Shots', g.sog[s])}
        {cell('PP', `${st.ppg}/${st.ppo}`)}
        {cell('PIM', st.pim)}
        {cell('Hits', st.hit)}
      </div>
      <div className="flex min-w-0 items-center gap-2 text-[11.5px] text-white/60">
        {g.pulled[s]
          ? <span className="rounded bg-red-500/20 px-1.5 font-semibold uppercase tracking-wide text-red-200">Empty net</span>
          : gk && (
            <>
              <Headshot src={gk.head} seed={gid} className="h-5 w-5" />
              <span className="truncate">{lastNameOf(gk)} <span className="font-mono text-white/80">{svPct(g.gd[gid])}</span></span>
            </>
          )}
        {pp && <span className="rounded bg-amber-400/20 px-1.5 font-semibold uppercase tracking-wide text-amber-200">Power play</span>}
      </div>
    </div>
  );
}

// Who's been pushing: shots (goals count double) in two-minute slices,
// the home side up and the visitors down, with a marker for each goal.
function Momentum({ g, homeCol, awayTrim }) {
  const now = (g.period - 1) * 120 + g.tip;
  const total = Math.max(360, Math.ceil(now / 12) * 12);
  const bins = Math.ceil(total / 12);
  const d = Array.from({ length: bins }, () => ({ h: 0, a: 0 }));
  for (const sh of g.shots) {
    if (sh.tt == null) continue;
    const b = Math.min(bins - 1, Math.floor(sh.tt / 12));
    d[b][sh.s] += sh.goal ? 2 : 1;
  }
  const W = 600, H = 34, mid = H / 2, bw = W / bins;
  const peak = Math.max(3, ...d.map((b) => Math.max(b.h, b.a)));
  return (
    <div className="col-span-full mt-1 flex items-center gap-3">
      <span className="hidden shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-white/40 sm:block">Momentum</span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-8 w-full" aria-label="Momentum: shots by each team through the game">
        {[1, 2].map((p) => <line key={p} x1={(p * 120 / total) * W} x2={(p * 120 / total) * W} y1="0" y2={H} stroke="rgba(255,255,255,0.12)" strokeDasharray="2 3" />)}
        <line x1="0" x2={W} y1={mid} y2={mid} stroke="rgba(255,255,255,0.15)" />
        {d.map((b, i) => (
          <g key={i}>
            {b.h > 0 && <rect x={i * bw + 0.6} y={mid - (b.h / peak) * (mid - 1)} width={bw - 1.2} height={(b.h / peak) * (mid - 1)} fill={homeCol} opacity="0.85" />}
            {b.a > 0 && <rect x={i * bw + 0.6} y={mid} width={bw - 1.2} height={(b.a / peak) * (mid - 1)} fill={awayTrim} opacity="0.7" />}
          </g>
        ))}
        {g.shots.filter((sh) => sh.goal && sh.tt != null).map((sh, i) => (
          <circle key={i} cx={(sh.tt / total) * W} cy={sh.s === 'h' ? 3 : H - 3} r="2.6" fill="#fde047" stroke="#0f172a" strokeWidth="0.8" />
        ))}
        {!g.done && <line x1={(now / total) * W} x2={(now / total) * W} y1="0" y2={H} stroke="#f8fafc" strokeWidth="1.2" />}
      </svg>
    </div>
  );
}

// This game so far, for a skater or a goalie.
function gameLine(g, id) {
  if (g.gd[id]) { const d = g.gd[id]; return `${d.sa - d.ga} saves on ${d.sa} · ${svPct(d)}`; }
  const d = g.delta[id];
  return d ? `${d.g} G · ${d.a} A · ${d.sog} SOG${d.hit ? ` · ${d.hit} HIT` : ''}${d.blk ? ` · ${d.blk} BLK` : ''}${d.pim ? ` · ${d.pim} PIM` : ''}` : 'No points yet';
}

// The card over the ice for the player under the pointer.
function HoverCard({ lg, g, hover, homeCol, awayTrim }) {
  const p = lg.players[hover.id];
  if (!p) return null;
  const col = hover.side === 'h' ? homeCol : awayTrim;
  return (
    <div
      className="pointer-events-none absolute z-20 flex w-56 -translate-x-1/2 items-center gap-2.5 rounded-xl border bg-[#070b12]/95 p-2.5 shadow-2xl backdrop-blur"
      style={{ left: hover.left, top: hover.top + 14, borderColor: col }}
      role="tooltip"
    >
      <Headshot src={p.head} seed={p.id} className="h-11 w-11" />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {p.no != null && <span className="font-mono text-[12px] font-bold" style={{ color: col }}>#{p.no}</span>}
          <span className="truncate text-[13px] font-semibold text-white">{p.n}</span>
        </div>
        <div className="text-[11px] text-white/55">{posOf(p)} · {g[hover.side]} · OVR {p.ovr ?? E.playerOvr(p)}</div>
        <div className="mt-0.5 font-mono text-[11px] text-white/80">{gameLine(g, p.id)}</div>
      </div>
    </div>
  );
}

// One team's bench, down the side of the full-screen view: every line with
// jersey numbers, whoever is on the ice lit up, and their game so far.
function TeamBench({ lg, g, s, col, us, className = '' }) {
  const P = lg.players;
  const t = lg.teams[g[s]];
  const on = new Set(g.ice?.[s] ?? []);
  const L = g.L[s];
  const light = s === 'h';
  const badge = (p) => ({ background: light ? col : '#f8fafc', color: light ? readableOn(col) : '#0f172a', boxShadow: `inset 0 0 0 2px ${light ? '#f8fafc' : col}` });
  const row = (id) => {
    const p = P[id];
    if (!p) return null;
    const live = on.has(id) || (id === g.G[s] && !g.pulled[s]);
    const d = g.delta[id], gd = g.gd[id];
    const stat = gd ? `${gd.sa - gd.ga}/${gd.sa} SV` : d && (d.g || d.a) ? `${d.g}G ${d.a}A` : d?.sog ? `${d.sog} SOG` : '';
    return (
      <li key={id} className={`flex items-center gap-2 rounded-lg px-1.5 py-0.5 text-[11.5px] transition-colors duration-300 ${live ? 'bg-white/[0.07]' : ''}`} style={live ? { boxShadow: `inset 3px 0 0 ${col}` } : undefined}>
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-[10.5px] font-bold" style={badge(p)}>{p.no ?? ''}</span>
        <span className={`min-w-0 flex-1 truncate ${live ? 'font-semibold text-white' : 'text-white/70'}`}>{lastNameOf(p)}</span>
        <span className="shrink-0 font-mono text-[10px] text-white/60">{stat}</span>
        {live && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full" style={{ background: col }} aria-label="On the ice" />}
      </li>
    );
  };
  const group = (label, lines) => (
    <div>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">{label}</div>
      <div className="flex flex-col gap-2">
        {lines.map((ids, i) => ids.length > 0 && (
          <ul key={i} className="flex flex-col gap-0.5 border-l border-white/[0.06] pl-1.5">
            {ids.map(row)}
          </ul>
        ))}
      </div>
    </div>
  );
  const rec = lg.rec?.[g[s]];
  return (
    <aside className={`min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#070b12]/80 backdrop-blur ${className}`}>
      <div className="relative flex items-center gap-3 px-4 py-3" style={{ background: `linear-gradient(120deg, ${col}40, transparent 70%)` }}>
        <TeamLogo ab={g[s]} className="h-10 w-10 drop-shadow" />
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">{s === 'h' ? 'Home' : 'Visitors'}{us === s ? ' · your bench' : ''}</div>
          <div className="truncate text-[14.5px] font-bold text-white">{t.name}</div>
          {rec && <div className="font-mono text-[11px] text-white/55">{E.recStr(lg, g[s])} · {E.pts(rec)} pts</div>}
        </div>
      </div>
      <div className="flex flex-col gap-3 px-3 py-3">
        {group('Forwards', L.F.map((ln) => ln.map((p) => p.id)))}
        {group('Defence', L.D.map((pr) => pr.map((p) => p.id)))}
        {group('In goal', [[g.G[s]]])}
      </div>
    </aside>
  );
}

// Tonight around the league: the other games on the slate, scrolling along
// the bottom of the screen.
function LeagueTicker({ lg, g, live, reduce }) {
  if (live.kind === 'po') return null;
  const games = lg.games.filter((x) => x.d === lg.day && !((x.h === g.h && x.a === g.a)));
  if (!games.length) return null;
  const items = games.map((x, i) => (
    <span key={i} className="flex shrink-0 items-center gap-2 px-5 text-[12.5px]">
      <TeamLogo ab={x.a} className="h-5 w-5" />
      <span className="font-mono text-white/80">{x.a} {x.p ? x.as : ''}</span>
      <span className="text-white/30">@</span>
      <span className="font-mono text-white/80">{x.p ? x.hs : ''} {x.h}</span>
      <TeamLogo ab={x.h} className="h-5 w-5" />
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-white/40">{x.p ? `Final${x.ot ? ` / ${x.ot}` : ''}` : 'Tonight'}</span>
    </span>
  ));
  return (
    <div className="sticky bottom-0 z-30 flex items-center overflow-hidden border-t border-white/[0.08] bg-[#05080d]/95 backdrop-blur">
      <span className="z-10 shrink-0 bg-blue-600 px-3 py-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white">Around the league</span>
      <div className="min-w-0 flex-1 overflow-hidden">
        {reduce ? (
          <div className="flex overflow-x-auto py-2">{items}</div>
        ) : (
          <motion.div className="flex w-max py-2" animate={{ x: ['0%', '-50%'] }} transition={{ duration: Math.max(25, games.length * 6), repeat: Infinity, ease: 'linear' }}>
            {items}{items.map((it, i) => <span key={`b${i}`} className="contents">{it}</span>)}
          </motion.div>
        )}
      </div>
    </div>
  );
}

// A goal in the play-by-play: the scorer big, the assists under him, and
// the score it made.
function GoalItem({ lg, g, e, score, homeCol, awayTrim }) {
  const col = e.s === 'h' ? homeCol : awayTrim;
  const body = e.text.replace(/^[A-Z]{3} · /, '');
  const cut = body.indexOf(' (');
  const scorer = cut > 0 ? body.slice(0, cut) : body;
  const rest = cut > 0 ? body.slice(cut + 1) : '';
  return (
    <li className="my-1.5 rounded-xl border p-3" style={{ borderColor: `${col}88`, background: `linear-gradient(90deg, ${col}2e, rgba(255,255,255,0.02))` }}>
      <div className="flex items-center gap-3">
        <Headshot src={lg.players[e.pid]?.head} seed={e.pid} className="h-12 w-12 ring-2 ring-white/40" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-black tracking-[0.12em]" style={{ color: col }}>GOAL</span>
            <TeamLogo ab={g[e.s]} className="h-4 w-4" />
            <span className="font-mono text-[10.5px] text-white/50">{e.per} {e.clk}</span>
          </div>
          <div className="truncate text-[14.5px] font-semibold text-white">{scorer}</div>
          {rest && <div className="text-[11.5px] leading-snug text-white/65">{rest}</div>}
        </div>
        {score && (
          <div className="shrink-0 text-right font-mono text-[15px] font-semibold text-white">
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-white/45">{g.a} – {g.h}</div>
            {score.a}–{score.h}
          </div>
        )}
      </div>
    </li>
  );
}

export default function LiveGame({ lg, live, onFinish, onTactic }) {
  const reduce = useReducedMotion();
  const [g] = useState(() => E.createGame(lg, live.h, live.a, live.kind === 'po'));
  const [, setTick] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [hideSaves, setHideSaves] = useState(false);
  const [goalKey, setGoalKey] = useState(0);
  const [toast, setToast] = useState(null);
  const [inter, setInter] = useState(null);
  const [held, setHeld] = useState(false);
  const [room, setRoom] = useState(false);
  const [pause, setPause] = useState(null);
  const [hover, setHover] = useState(null);
  const [rallied, setRallied] = useState({});
  const [full, setFull] = useState(false);
  const [benchSide, setBenchSide] = useState(() => (live.h === lg.user ? 'h' : 'a'));
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => { document.body.style.overflow = prev; document.removeEventListener('fullscreenchange', onFs); };
  }, []);
  const toggleFull = () => {
    try {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.();
    } catch { /* not allowed here: the view already fills the window */ }
  };
  const canvasRef = useRef(null);
  // The side the user coaches (live games are always the user's).
  const us = g.h === lg.user ? 'h' : g.a === lg.user ? 'a' : null;

  const homeT = lg.teams[g.h], awayT = lg.teams[g.a];
  // The home side wears its colour, the visitors white with a trim in theirs.
  // Accents are already lightened for dark backgrounds (lib/teams.js).
  const homeCol = homeT.accent;
  const awayTrim = awayT.accent;
  const arena = arenaOf(lg, g.h);
  const [crowd] = useState(() => crowdFor(lg, { h: g.h, a: g.a, day: live.kind === 'po' ? null : lg.day, playoff: live.kind === 'po' }));
  const base = 0.28 + crowd.fill * 0.32 + (live.kind === 'po' ? 0.12 : 0);

  const ctl = useRef({ speed: 1, paused: false, acc: 0, last: 0, hold: 0, goalAt: -1e9, energy: base, cheer: null, chant: null, pp: 0 });
  const anim = useRef({
    puck: { x: 100, y: 42.5 }, tgt: { x: 100, y: 42.5 }, shot: null, poss: 'h', light: null, celebrate: null,
    sk: { h: ATTACK.map((_, i) => ({ x: 70 - i * 6, y: 20 + i * 11 })), a: ATTACK.map((_, i) => ({ x: 130 + i * 6, y: 20 + i * 11 })) },
    gk: { h: 42.5, a: 42.5 },
  });
  const seatsRef = useRef(null);
  if (!seatsRef.current) seatsRef.current = buildSeats(crowd.fill, homeCol, awayTrim);
  const logos = useRef({});

  ctl.current.speed = speed;
  ctl.current.paused = paused;

  useEffect(() => {
    const img = new Image();
    img.src = `https://assets.nhle.com/logos/nhl/svg/${g.h}_light.svg`;
    logos.current.h = img;
  }, [g.h]);

  useEffect(() => {
    let raf;
    const loop = (now) => {
      const c = ctl.current;
      const a = anim.current;
      const dt = c.last ? Math.min(now - c.last, 250) : 0;
      c.last = now;
      if (!c.paused && !g.done && now >= c.hold) {
        c.acc += (dt / 1000) * c.speed * 2;
        let n = Math.floor(c.acc);
        c.acc -= n;
        let changed = false;
        while (n-- > 0 && !g.done) {
          const shots = g.shots.length, goals = { h: g.score.h, a: g.score.a }, per = g.period;
          E.step(lg, g);
          changed = true;
          if (g.shots.length > shots) {
            const s = g.shots[g.shots.length - 1];
            a.poss = s.s;
            a.shot = { x0: s.x, y0: s.y, x1: s.s === 'h' ? 189 : 11, y1: 41 + Math.random() * 3, t0: now, dur: reduce ? 1 : 340 };
            c.energy += s.s === 'h' ? 0.05 : -0.01;
          } else if (Math.random() < 0.25) {
            const side = Math.random() < 0.5;
            a.tgt = { x: side ? 120 + Math.random() * 65 : 15 + Math.random() * 65, y: 10 + Math.random() * 65 };
            a.poss = a.tgt.x > 100 ? 'h' : 'a';
          }
          // Power play for the home side lifts the building.
          if (g.pen.a > 0 && c.pp !== g.pen.a) { c.pp = g.pen.a; c.energy += 0.08; }
          const scorer = g.score.h > goals.h ? 'h' : g.score.a > goals.a ? 'a' : null;
          if (scorer) {
            c.goalAt = now;
            const hold = c.speed === 1 ? 2200 : c.speed === 4 ? 900 : 300;
            c.hold = now + hold;
            const net = scorer === 'h' ? 189 : 11;
            a.light = { x: net, until: now + Math.max(hold, 1400) };
            a.celebrate = { side: scorer, x: net, until: now + Math.max(hold, 1200) };
            c.cheer = { side: scorer, until: now + Math.max(hold, 1600) };
            if (scorer === 'h') {
              c.energy = 1;
              c.chant = { text: `LET'S GO ${nickOf(homeT.name)}!`, until: now + 2600 };
            } else c.energy = Math.max(0.12, c.energy * 0.45);
            const ev = [...g.events].reverse().find((e) => e.type === 'goal');
            const sp = ev && lg.players[ev.pid];
            c.goalCol = scorer === 'h' ? homeCol : awayTrim;
            c.goalName = sp ? `${sp.no != null ? `#${sp.no} ` : ''}${sp.n}`.toUpperCase() : null;
            // Confetti from the net in the scorer's colours.
            const cols = scorer === 'h' ? [homeCol, '#f8fafc', '#fde047'] : [awayTrim, '#f8fafc', '#e2e8f0'];
            a.burst = { x: net, t0: now, col: c.goalCol, parts: Array.from({ length: 60 }, (_, i) => ({ x: net, y: 42.5, vx: (scorer === 'h' ? -1 : 1) * (8 + Math.random() * 46), vy: -30 + Math.random() * 44, col: cols[i % 3], r: Math.random() * 3, spin: Math.random() * 8 - 4 })) };
            setToast(ev ? { ...ev, key: now, score: { h: g.score.h, a: g.score.a } } : null);
            setGoalKey((k) => k + 1);
          }
          // A period ended: hold for the intermission (after any goal hold).
          if (g.period !== per && !g.done) {
            // Long enough to read the summary and make changes.
            const dur = c.speed === 1 ? 16000 : c.speed === 4 ? 10000 : 6000;
            const t0 = Math.max(now, c.hold);
            c.hold = t0 + dur;
            a.inter = { t0, until: t0 + dur, span: dur };
            setInter({ from: per, key: now, dur });
          }
          if (scorer || g.period !== per) break;
        }
        if (changed) setTick((t) => t + 1);
      }
      // Energy drifts back toward the night's baseline, higher in a close
      // third period.
      const late = g.period >= 3 && Math.abs(g.score.h - g.score.a) <= 1 && !g.done ? 0.15 : 0;
      c.energy += (Math.min(1, base + late) - c.energy) * 0.004;
      c.energy = Math.max(0, Math.min(1, c.energy));
      if (!reduce && !c.chant && c.energy > 0.7 && Math.random() < 0.0015) c.chant = { text: `LET'S GO ${nickOf(homeT.name)}!`, until: now + 2600 };
      if (c.chant && now > c.chant.until) c.chant = null;
      if (a.inter && now > a.inter.until) { a.inter = null; setInter(null); setHeld(false); }
      if (a.huddle && now > a.huddle.until) { a.huddle = null; setPause(null); }
      if (canvasRef.current) {
        drawArena(canvasRef.current, g, anim, now, { seats: seatsRef.current, homeCol, awayTrim, logos: logos.current, reduce, energy: c.energy, cheer: c.cheer, chant: c.chant, goalAt: c.goalAt, goalCol: c.goalCol, goalName: c.goalName, P: lg.players });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [g, lg, reduce, base, homeCol, awayTrim, homeT.name]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const simToEnd = () => { while (!g.done) E.step(lg, g); anim.current.inter = null; anim.current.huddle = null; setInter(null); setPause(null); setHeld(false); setTick((t) => t + 1); };
  // Intermission: auto-resumes unless held in the locker room.
  const stayInter = () => {
    if (!anim.current.inter) return;
    anim.current.inter.until = Infinity;
    ctl.current.hold = Infinity;
    setHeld(true);
  };
  const startPeriod = () => {
    const now = performance.now();
    if (anim.current.inter) anim.current.inter.until = now;
    ctl.current.hold = now + 300;
    setHeld(false);
  };
  const closeRoom = () => { setRoom(false); if (us) E.refreshLines(lg, g, us); setTick((t) => t + 1); };
  // Timeout: the engine's effect, then a pause with both benches huddled.
  const timeout = () => {
    const err = E.callTimeout(g, us);
    if (err) return err;
    const now = performance.now(), c = ctl.current;
    const dur = c.speed === 1 ? 4200 : c.speed === 4 ? 2200 : 1000;
    c.hold = Math.max(c.hold, now + dur);
    anim.current.huddle = { until: now + dur };
    setPause({ side: us, key: now });
    return null;
  };
  const resume = () => { ctl.current.hold = 0; anim.current.huddle = null; setPause(null); };
  // The player under the pointer: the canvas records where it drew each one
  // (anim.hits, in canvas units).
  const onIceMove = (e) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    const ux = ((e.clientX - r.left) / r.width) * CW, uy = ((e.clientY - r.top) / r.height) * CH;
    let best = null, bd = 25;
    for (const h of anim.current.hits ?? []) { const d = (h.x - ux) ** 2 + (h.y - uy) ** 2; if (d < bd) { bd = d; best = h; } }
    if (!best) { if (hover) setHover(null); return; }
    const left = (best.x / CW) * r.width, top = (best.y / CH) * r.height;
    if (!hover || hover.id !== best.id || Math.abs(hover.left - left) > 6 || Math.abs(hover.top - top) > 6) setHover({ id: best.id, side: best.side, left, top });
  };
  // Rally the crowd: once a period, the home fans get loud on cue. For show;
  // it doesn't change the game.
  const homeGame = us === 'h';
  const canRally = homeGame && !g.done && !rallied[g.period];
  const rally = () => {
    const c = ctl.current, now = performance.now();
    c.energy = 1;
    c.cheer = { side: 'h', until: now + 2600 };
    c.chant = { text: `LET'S GO ${nickOf(homeT.name)}!`, until: now + 2600 };
    setRallied((r) => ({ ...r, [g.period]: true }));
  };
  const bump = () => setTick((t) => t + 1);

  const ppText = [];
  for (const s of ['h', 'a']) {
    if (g.pen[s] > 0) { const sec = g.pen[s] * 10; ppText.push(`${g[E.opp(s)]} PP ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`); }
    if (g.pulled[s]) ppText.push(`${g[s]} empty net`);
  }
  const feed = g.events.filter((e) => !(hideSaves && e.type === 'shot')).slice().reverse();
  // The score after each goal, for the play-by-play.
  const scoreAfter = new Map();
  { const run = { h: 0, a: 0 }; for (const e of g.events) if (e.type === 'goal') { run[e.s]++; scoreAfter.set(e, { ...run }); } }
  const user = lg.teams[lg.user];
  const energy = ctl.current.energy;
  const goalColor = toast ? (toast.s === 'h' ? homeCol : awayTrim) : homeCol;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-[#04070c] text-white">
      {/* The building: each club's colour glowing from its side, lights sweeping the rafters. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0" style={{ background: `radial-gradient(ellipse at 0% 40%, ${awayTrim}30, transparent 55%), radial-gradient(ellipse at 100% 40%, ${homeCol}38, transparent 55%), radial-gradient(ellipse at 50% -10%, rgba(148,163,184,0.12), transparent 60%)` }} />
      {!reduce && [0, 1].map((i) => (
        <motion.div
          key={i}
          aria-hidden="true"
          className="pointer-events-none fixed top-0 h-[120vh] w-[18vw] origin-top bg-gradient-to-b from-white/[0.07] to-transparent blur-2xl"
          style={{ left: i ? '72%' : '10%' }}
          animate={{ rotate: i ? [18, -14, 18] : [-18, 14, -18], opacity: [0.5, 0.9 * Math.max(0.4, energy), 0.5] }}
          transition={{ duration: 11 + i * 3, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}

      <div className="relative mx-auto flex w-full max-w-[2200px] flex-1 flex-col gap-4 px-3 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={eyebrow}>{live.label}</div>
          <div className="flex items-center gap-3">
            <span className="text-[12.5px] text-white/55">{arena.name} · {crowd.attendance.toLocaleString()} fans{crowd.fill >= 0.995 ? ' · sold out' : ''}</span>
            <button type="button" onClick={toggleFull} className={btn.small} title={full ? 'Leave full screen' : 'Fill the whole screen'}>
              {full ? <CornersInIcon size={14} /> : <CornersOutIcon size={14} />}<span className="ml-1.5 hidden sm:inline">{full ? 'Exit full screen' : 'Full screen'}</span>
            </button>
          </div>
        </div>

      <motion.div
        key={goalKey}
        initial={goalKey && !reduce ? { boxShadow: `0 0 0 2px ${goalColor}, 0 0 56px 6px ${goalColor}66` } : false}
        animate={{ boxShadow: '0 0 0 0px rgba(0,0,0,0), 0 0 0px 0px rgba(0,0,0,0)' }}
        transition={{ duration: 1.6, ease: 'easeOut' }}
        className="relative grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#070b12] px-4 py-0 sm:gap-6 sm:px-6"
      >
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: awayTrim }} />
        <span aria-hidden="true" className="absolute inset-y-0 right-0 w-1" style={{ background: homeCol }} />
        <TeamScore ab={g.a} score={g.score.a} sog={g.sog.a} color="#fff" />
        <ScoreSide lg={lg} g={g} s="a" />
        <div className="flex min-w-[96px] flex-col items-center gap-1 text-center">
          <div className="font-mono text-2xl font-semibold tabular-nums text-white sm:text-3xl">{g.done ? '0:00' : E.clockStr(g, true)}</div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">{E.perLabel(g)}</div>
          <div className="min-h-[16px] font-mono text-[10.5px] uppercase text-amber-300/90">{g.done ? '' : ppText.join(' · ')}</div>
        </div>
        <ScoreSide lg={lg} g={g} s="h" right />
        <TeamScore ab={g.h} score={g.score.h} sog={g.sog.h} right color="#fff" />
        <Momentum g={g} homeCol={homeCol} awayTrim={awayTrim} />
      </motion.div>

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(170px,220px)_minmax(0,1fr)_minmax(280px,340px)]">
          {/* Both benches share the left column, one at a time. */}
          <div className="order-2 flex min-w-0 flex-col gap-2 xl:order-1">
            <Segmented label="Bench" value={benchSide} onChange={setBenchSide} options={[['a', g.a], ['h', g.h]]} />
            <TeamBench lg={lg} g={g} s={benchSide} col={benchSide === 'h' ? homeCol : awayTrim} us={us} />
          </div>

          <section className="order-1 min-w-0 xl:order-2">
            {/* The rink, as big as the screen allows. */}
            <div className="relative mx-auto" style={{ maxWidth: 'min(900px, max(560px, calc((100dvh - 300px) * 280 / 165)))' }}>
              <canvas ref={canvasRef} onMouseMove={onIceMove} onMouseLeave={() => setHover(null)} className="block aspect-[280/165] w-full max-w-full rounded-2xl shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]" aria-label={`${arena.name}: the rink with both teams, and the crowd`} />
            {hover && <HoverCard lg={lg} g={g} hover={hover} homeCol={homeCol} awayTrim={awayTrim} />}
            <AnimatePresence>
              {inter && !g.done && (
                <Intermission key={inter.key} lg={lg} g={g} us={us} inter={inter} held={held} onStay={stayInter} onStart={startPeriod} onLines={() => setRoom(true)} onTactic={onTactic} bump={bump} reduce={reduce} />
              )}
              {pause && !inter && !g.done && <TimeoutCard g={g} side={pause.side} onResume={resume} />}
            </AnimatePresence>
            <AnimatePresence>
              {toast && (
                <motion.div
                  key={toast.key}
                  initial={reduce ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto flex w-fit max-w-[94%] items-center gap-4 rounded-2xl border-2 bg-[#070b12]/92 px-5 py-3.5 shadow-2xl backdrop-blur"
                  style={{ borderColor: goalColor, boxShadow: `0 0 40px -6px ${goalColor}` }}
                  role="status"
                >
                  <Headshot src={lg.players[toast.pid]?.head} seed={toast.pid} className="h-16 w-16 ring-2 ring-white/50" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[24px] font-black leading-none tracking-[0.12em]" style={{ color: goalColor }}>GOAL!</span>
                      <TeamLogo ab={toast.s === 'h' ? g.h : g.a} className="h-7 w-7" />
                      {toast.score && <span className="font-mono text-[16px] font-semibold text-white">{g.a} {toast.score.a} – {toast.score.h} {g.h}</span>}
                    </div>
                    <div className="mt-1 truncate text-[16px] font-semibold text-white">{(() => { const p = lg.players[toast.pid]; return p ? `${p.no != null ? `#${p.no} ` : ''}${p.n}` : ''; })()}</div>
                    <div className="truncate text-[12.5px] text-white/65">{toast.text.replace(/^[A-Z]{3} · [^(]*/, '')} · {toast.per} {toast.clk}</div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            </div>
            <div className="mx-auto" style={{ maxWidth: 'min(1060px, max(560px, calc((100dvh - 300px) * 280 / 165)))' }}>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-white/50">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border" style={{ background: '#f8fafc', borderColor: awayTrim }} />◀ {g.a} shoots left</span>
            <span className="flex min-w-[220px] flex-1 items-center gap-2 sm:max-w-[380px]">
              <span className="shrink-0">Crowd</span>
              <span className="h-1.5 min-w-[70px] flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.round(energy * 100)}%`, background: energy >= 0.65 ? '#fbbf24' : homeCol }} />
              </span>
              <span className="w-16 shrink-0 text-white/70">{energyLabel(energy)}</span>
              {homeGame && (
                <button type="button" onClick={rally} disabled={!canRally} title={canRally ? 'Get the building going (once a period)' : 'Used this period'} className="shrink-0 rounded-full border border-amber-300/40 bg-amber-300/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 outline-none transition-colors hover:bg-amber-300/20 focus-visible:ring-2 focus-visible:ring-amber-300/60 disabled:opacity-35">
                  Rally the crowd
                </button>
              )}
            </span>
            <span className="flex items-center gap-1.5">{g.h} shoots right ▶<span className="h-2.5 w-2.5 rounded-full border border-white" style={{ background: homeCol }} /></span>
          </div>

          {!g.done ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
              <button type="button" className={btn.ghost} onClick={() => setPaused((p) => !p)}>{paused ? 'Resume' : 'Pause'}</button>
              <Segmented label="Speed" value={speed} onChange={setSpeed} options={[[1, '1×'], [4, '4×'], [16, '16×']]} />
              <button type="button" className={btn.ghost} onClick={simToEnd}>Sim to final</button>
              {!us && (
                <div className="ml-auto">
                  <TacticPicker compact value={user.tactic} onChange={onTactic} />
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-4 border-t border-white/[0.06] pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-white">{E.perLabel(g)}</h2>
                <span className="font-mono text-[11.5px] text-white/40">
                  PP {g.a} {g.ppg.a}/{g.ppo.a} · {g.h} {g.ppg.h}/{g.ppo.h}
                  {seriesNote(live, g) ? ` · ${seriesNote(live, g)}` : ''}
                </span>
              </div>
              <StarsRow lg={lg} stars={E.threeStars(lg, g)} />
              <div><button type="button" className={btn.primary} onClick={() => onFinish(g)}>Continue</button></div>
            </div>
          )}
          {us && !g.done && <CoachPanel lg={lg} g={g} us={us} onTactic={onTactic} bump={bump} onTimeout={timeout} />}
          {room && <LinesRoom lg={lg} onDone={closeRoom} />}
            </div>
          </section>

          <Panel className="order-3 flex flex-col xl:h-[calc(100dvh-250px)] xl:max-h-[760px]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-white">Play-by-play</h2>
              <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-white/50">
                <input type="checkbox" className="accent-blue-500" checked={hideSaves} onChange={(e) => setHideSaves(e.target.checked)} />
                Hide saves
              </label>
            </div>
          <ol className="flex max-h-[560px] min-h-0 flex-1 flex-col overflow-y-auto pr-1 xl:max-h-none">
            {feed.map((e, i) => (e.type === 'goal' ? <GoalItem key={feed.length - i} lg={lg} g={g} e={e} score={scoreAfter.get(e)} homeCol={homeCol} awayTrim={awayTrim} /> : (
              <li
                key={feed.length - i}
                className={`grid grid-cols-[64px_1fr] gap-2 border-t border-white/[0.05] py-2 text-[12.5px] first:border-0 ${
                  e.type === 'period' ? 'bg-white/[0.03] px-2 font-semibold uppercase tracking-[0.06em] text-white/70' : e.type === 'shot' ? 'text-white/40' : 'text-white/85'
                }`}
              >
                <span className="font-mono text-[11px] text-white/35">{e.type === 'period' ? '' : `${e.per} ${e.clk}`}</span>
                <span>
                  {e.type === 'pen' && <span className="mr-1.5 text-[11px] font-bold tracking-[0.08em] text-amber-300/90">PENALTY</span>}
                  {e.text}
                </span>
              </li>
            )))}
            {!feed.length && <li className="text-[12.5px] text-white/35">Puck drop.</li>}
          </ol>
          </Panel>
        </div>

        <div className="grid items-start gap-4">
          <Panel title="Game stats">
            <GameStats lg={lg} g={g} awayCol={awayTrim} homeCol={homeCol} />
          </Panel>
        </div>
      </div>
      <LeagueTicker lg={lg} g={g} live={live} reduce={reduce} />
    </div>
  );
}
