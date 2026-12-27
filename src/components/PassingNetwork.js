'use client';

// ---------------------------------------------------------------------------
// Passing-network loading animation.
//
// Underneath it is the classic particle-network effect (drifting nodes, lines
// between any pair inside a radius), but everything on top is hockey:
//
//   * Stylised ice markings. Blue lines, a red centre line, centre circle and
//     faceoff dots. These are NOT to scale: a real sheet is 200x85ft (2.35:1)
//     and this is a wide band, so drawing a scale rink would either letterbox
//     into a small square in the middle or stretch badly. The markings are
//     positioned proportionally so it reads as ice without claiming to be a
//     scale diagram.
//   * Two teams. Lanes only connect team-mates, so the lines are passes rather
//     than arbitrary proximity. That single rule is what stops it looking like
//     a neuron field wearing a jersey.
//   * A black puck with a fading trail, which only ever moves to a team-mate.
//
// It is motivated rather than decorative: the analyst's job is to connect
// separate data points into one answer, which is what the picture shows,
// during the one genuinely long wait in the app.
//
// Three things that are easy to get wrong and are handled here:
//   * Device pixel ratio. Without scaling the backing store the canvas is
//     visibly soft on retina. Capped at 2; beyond that costs time and buys
//     nothing for a background texture.
//   * Cleanup. The rAF loop and the ResizeObserver are both torn down, or
//     every unmount leaks a running loop.
//   * React state. The loop never touches it and draws straight to the canvas.
//     Setting state at 60fps would re-render the tree every frame.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

const PER_TEAM = 9;
const LINK_DISTANCE = 132;
const SPEED = 0.15;
const TRAIL = 14;

export default function PassingNetwork({
  height = 150,
  teamA = '#1d4ed8',
  teamB = '#c8102e',
  puckColor = '#17171a',
  lineInk = '23, 23, 26',
  className = '',
}) {
  const canvasRef = useRef(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = canvas.clientWidth || 600;
    let nodes = [];
    let puck = null;
    let trail = [];
    let frame = null;

    // Keep skaters off the boards so nobody sits on the outline.
    const INSET = 14;

    function seed() {
      nodes = [];
      for (let team = 0; team < 2; team += 1) {
        for (let i = 0; i < PER_TEAM; i += 1) {
          nodes.push({
            team,
            x: INSET + Math.random() * (width - INSET * 2),
            y: INSET + Math.random() * (height - INSET * 2),
            vx: (Math.random() - 0.5) * SPEED * 2,
            vy: (Math.random() - 0.5) * SPEED * 2,
            r: 2.1 + Math.random() * 1.3,
          });
        }
      }
      trail = [];
      const mates = nodes.map((n, i) => (n.team === 0 ? i : -1)).filter((i) => i >= 0);
      puck = { from: mates[0], to: mates[1], t: 0, speed: 0.011 + Math.random() * 0.009 };
    }

    function resize() {
      width = canvas.clientWidth || width;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawRink() {
      const r = 18;

      // Ice
      ctx.fillStyle = '#fbfcfe';
      ctx.beginPath();
      ctx.roundRect(1, 1, width - 2, height - 2, r);
      ctx.fill();

      // Boards
      ctx.strokeStyle = `rgba(${lineInk}, 0.16)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(1, 1, width - 2, height - 2, r);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(1, 1, width - 2, height - 2, r);
      ctx.clip();

      // Blue lines at the thirds, red line down the middle.
      ctx.strokeStyle = 'rgba(29, 78, 216, 0.22)';
      ctx.lineWidth = 4;
      for (const f of [0.34, 0.66]) {
        ctx.beginPath();
        ctx.moveTo(width * f, 0);
        ctx.lineTo(width * f, height);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(200, 16, 46, 0.26)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(width * 0.5, 0);
      ctx.lineTo(width * 0.5, height);
      ctx.stroke();

      // Centre circle and dot
      const cy = height / 2;
      ctx.strokeStyle = 'rgba(29, 78, 216, 0.2)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(width * 0.5, cy, Math.min(height * 0.3, 42), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(29, 78, 216, 0.3)';
      ctx.beginPath();
      ctx.arc(width * 0.5, cy, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Four faceoff dots with their circles, in the end zones.
      ctx.fillStyle = 'rgba(200, 16, 46, 0.32)';
      ctx.strokeStyle = 'rgba(200, 16, 46, 0.16)';
      ctx.lineWidth = 1.25;
      for (const fx of [0.16, 0.84]) {
        for (const fy of [0.26, 0.74]) {
          ctx.beginPath();
          ctx.arc(width * fx, height * fy, 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(width * fx, height * fy, Math.min(height * 0.19, 26), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Goal creases at each end.
      ctx.strokeStyle = 'rgba(200, 16, 46, 0.24)';
      ctx.fillStyle = 'rgba(29, 78, 216, 0.06)';
      ctx.lineWidth = 1.25;
      for (const side of [0, 1]) {
        const gx = side === 0 ? 6 : width - 6;
        ctx.beginPath();
        ctx.arc(gx, cy, 13, side === 0 ? -Math.PI / 2 : Math.PI / 2, side === 0 ? Math.PI / 2 : (Math.PI * 3) / 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }

    function teammates(index) {
      const a = nodes[index];
      const out = [];
      for (let i = 0; i < nodes.length; i += 1) {
        if (i === index || nodes[i].team !== a.team) continue;
        const dx = a.x - nodes[i].x;
        const dy = a.y - nodes[i].y;
        if (dx * dx + dy * dy < LINK_DISTANCE * LINK_DISTANCE) out.push(i);
      }
      return out;
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      drawRink();

      // Passing lanes: team-mates only, so these read as passes.
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          if (nodes[i].team !== nodes[j].team) continue;
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist >= LINK_DISTANCE) continue;
          const alpha = (1 - dist / LINK_DISTANCE) * 0.3;
          ctx.strokeStyle =
            nodes[i].team === 0
              ? `rgba(29, 78, 216, ${alpha})`
              : `rgba(200, 16, 46, ${alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(nodes[i].x, nodes[i].y);
          ctx.lineTo(nodes[j].x, nodes[j].y);
          ctx.stroke();
        }
      }

      // Skaters
      for (const n of nodes) {
        ctx.fillStyle = n.team === 0 ? teamA : teamB;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Puck trail, oldest first so newer segments paint over older ones.
      for (let i = 0; i < trail.length; i += 1) {
        const p = trail[i];
        ctx.fillStyle = puckColor;
        ctx.globalAlpha = (i / trail.length) * 0.25;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (puck) {
        const a = nodes[puck.from];
        const b = nodes[puck.to];
        if (a && b) {
          const x = a.x + (b.x - a.x) * puck.t;
          const y = a.y + (b.y - a.y) * puck.t;
          ctx.fillStyle = puckColor;
          ctx.beginPath();
          ctx.ellipse(x, y, 3.6, 2.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function step() {
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < INSET || n.x > width - INSET) n.vx *= -1;
        if (n.y < INSET || n.y > height - INSET) n.vy *= -1;
        n.x = Math.max(INSET, Math.min(width - INSET, n.x));
        n.y = Math.max(INSET, Math.min(height - INSET, n.y));
      }

      if (puck) {
        const a = nodes[puck.from];
        const b = nodes[puck.to];
        if (a && b) {
          trail.push({ x: a.x + (b.x - a.x) * puck.t, y: a.y + (b.y - a.y) * puck.t });
          if (trail.length > TRAIL) trail.shift();
        }

        puck.t += puck.speed;
        if (puck.t >= 1) {
          // Completed pass: the receiver carries, and looks for a team-mate in
          // range. Falling back to any team-mate keeps it from stalling when
          // everyone has drifted apart.
          const open = teammates(puck.to).filter((i) => i !== puck.from);
          let next;
          if (open.length) {
            next = open[Math.floor(Math.random() * open.length)];
          } else {
            const mates = nodes
              .map((n, i) => (n.team === nodes[puck.to].team && i !== puck.to ? i : -1))
              .filter((i) => i >= 0);
            next = mates[Math.floor(Math.random() * mates.length)];
          }
          puck = { from: puck.to, to: next, t: 0, speed: 0.011 + Math.random() * 0.009 };
        }
      }

      draw();
      frame = requestAnimationFrame(step);
    }

    resize();
    seed();

    if (reduceMotion) {
      draw();
    } else {
      frame = requestAnimationFrame(step);
    }

    const observer = new ResizeObserver(() => {
      resize();
      draw();
    });
    observer.observe(canvas);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [reduceMotion, height, teamA, teamB, puckColor, lineInk]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`w-full ${className}`}
      style={{ height, display: 'block' }}
    />
  );
}
