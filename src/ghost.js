// Ghost demonstrations: a translucent head and two hands that act out each technique.
// Every segment returns frame(t) -> { head, hands: [{ p, c, n }, { p, c, n }] } in lesson-local coordinates.
import * as THREE from 'three';

export const EYE = 0.5;   // eye height above the ground when standing (matches the physics body)
export const HR = 0.06;   // hand radius
const UP = new THREE.Vector3(0, 1, 0);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (u) => u * u * (3 - 2 * u);

// Generic "plant and pull" strokes: each hand plants at a point near the body, stays fixed while the body
// moves past it, then swings to the next plant point.
export function strokes({ body, dur, T = 0.42, stance = 0.5, hands, slip = 0 }) {
  const plant = (h, k) => {
    const ts = Math.max(0, (k - h.phase) * T);
    const b = body(Math.min(ts, dur));
    return h.snap(b.clone().add(h.offset(b, ts)));
  };
  return {
    dur,
    frame(t) {
      const head = body(t);
      const out = hands.map((h) => {
        const x = t / T + h.phase;
        const k = Math.floor(x), u = x - k;
        if (u < stance) {
          const p = plant(h, k);
          if (slip) {
            const ts = Math.max(0, (k - h.phase) * T);
            p.add(body(t).sub(body(ts)).multiplyScalar(slip).projectOnPlane(h.normal));
          }
          return { p, c: true, n: h.normal };
        }
        const w = smooth((u - stance) / (1 - stance));
        const a = plant(h, k), b = plant(h, k + 1);
        const p = a.lerp(b, w).addScaledVector(h.normal, Math.sin(Math.PI * w) * 0.16);
        return { p, c: false, n: h.normal };
      });
      return { head, hands: out };
    },
  };
}

const lerpBody = (from, to, dur, floorAt) => (t) => {
  const p = from.clone().lerp(to, Math.min(1, Math.max(0, t / dur)));
  if (floorAt) p.y = floorAt(p) + EYE;
  return p;
};

function dirs(from, to) {
  const f = to.clone().sub(from); f.y = 0;
  if (f.lengthSq() < 1e-6) f.set(0, 0, -1);
  f.normalize();
  const s = new THREE.Vector3().crossVectors(f, UP).normalize(); // right-hand side
  return { f, s };
}

// Run along the ground with alternating short pushes.
export function run({ from, to, speed = 3.2, T = 0.42, width = 0.28, reach = 0.38, floorAt = null, slip = 0 }) {
  const dur = from.distanceTo(to) / speed;
  const { f, s } = dirs(from, to);
  const floor = floorAt || (() => from.y - EYE);
  const body = lerpBody(from, to, dur, floorAt);
  const mk = (side, phase) => ({
    phase, normal: UP,
    offset: () => s.clone().multiplyScalar(side * width).addScaledVector(f, reach),
    snap: (p) => { p.y = floor(p) + HR; return p; },
  });
  return strokes({ body, dur, T, hands: [mk(-1, 0), mk(1, 0.5)], slip });
}

// Run sideways along a wall. `wallX` is the wall face, `side` is +1 if the wall is on your right.
export function wallRun({ from, to, speed = 3.6, T = 0.4, wallX, side = 1, bob = 0.15 }) {
  const dur = from.distanceTo(to) / speed;
  const { f } = dirs(from, to);
  const n = V(-side, 0, 0);
  const body = (t) => {
    const p = from.clone().lerp(to, Math.min(1, t / dur));
    p.y += Math.sin((t / dur) * Math.PI) * bob;
    return p;
  };
  const mk = (dy, phase) => ({
    phase, normal: n,
    offset: () => V(side, dy, 0).addScaledVector(f, 0.42),
    snap: (p) => { p.x = wallX - side * HR; return p; },
  });
  return strokes({ body, dur, T, hands: [mk(-0.05, 0), mk(0.2, 0.5)] });
}

// Climb a vertical face. `axis`/`value` locate the face; `normal` points out of it toward you.
export function climb({ from, to, speed = 1.7, T = 0.38, axis = 'z', value, normal, spread = 0.22, reachUp = 0.4, topY = Infinity }) {
  const dur = from.distanceTo(to) / speed;
  const side = new THREE.Vector3().crossVectors(normal, UP).normalize();
  const body = lerpBody(from, to, dur);
  const mk = (sgn, phase) => ({
    phase, normal,
    offset: () => V(0, reachUp, 0).addScaledVector(side, sgn * spread).addScaledVector(normal, -1),
    snap: (p) => { p[axis] = value + normal[axis] * HR; p.y = Math.min(p.y, topY - HR); return p; },
  });
  return strokes({ body, dur, T, hands: [mk(-1, 0), mk(1, 0.5)] });
}

// Climb with each hand on its own face: the two sides of a pillar, or the two walls of an inside corner.
// faces[i] = { normal, axis, value, offset } where offset is the hand's position relative to the head.
export function faceClimb({ from, to, speed = 1.7, T = 0.38, faces, reachUp = 0.36, topY = Infinity }) {
  const dur = from.distanceTo(to) / speed;
  const body = lerpBody(from, to, dur);
  const hands = faces.map((f, i) => ({
    phase: i * 0.5, normal: f.normal,
    offset: () => f.offset.clone().add(V(0, reachUp, 0)),
    snap: (p) => { p[f.axis] = f.value + f.normal[f.axis] * HR; p.y = Math.min(p.y, topY - HR); return p; },
  }));
  return strokes({ body, dur, T, hands });
}

// Climb between two parallel walls, one hand on each.
export function chimney({ from, to, speed = 1.5, T = 0.5, leftX, rightX, sway = 0.1, topY = Infinity }) {
  const dur = from.distanceTo(to) / speed;
  const body = (t) => {
    const p = from.clone().lerp(to, Math.min(1, t / dur));
    p.x += Math.sin((t / T) * Math.PI) * sway;
    return p;
  };
  const cap = (p) => { p.y = Math.min(p.y, topY - HR); return p; };
  const hands = [
    { phase: 0, normal: V(1, 0, 0), offset: () => V(-1, 0.35, 0), snap: (p) => { p.x = leftX + HR; return cap(p); } },
    { phase: 0.5, normal: V(-1, 0, 0), offset: () => V(1, 0.35, 0), snap: (p) => { p.x = rightX - HR; return cap(p); } },
  ];
  return strokes({ body, dur, T, hands });
}

// One hand on the ceiling, one on the floor.
export function ceilingRun({ from, to, speed = 3, T = 0.42, floorY, ceilY }) {
  const dur = from.distanceTo(to) / speed;
  const { f, s } = dirs(from, to);
  const body = lerpBody(from, to, dur);
  const hands = [
    { phase: 0, normal: V(0, -1, 0), offset: () => s.clone().multiplyScalar(-0.28).addScaledVector(f, 0.38), snap: (p) => { p.y = ceilY - HR; return p; } },
    { phase: 0.5, normal: UP, offset: () => s.clone().multiplyScalar(0.28).addScaledVector(f, 0.38), snap: (p) => { p.y = floorY + HR; return p; } },
  ];
  return strokes({ body, dur, T, hands });
}

// Ballistic flight. Hands trail behind, not touching anything (you can't steer in the air).
export function jump({ from, to, vy = 2.6, g = 9.8 }) {
  const dy = from.y - to.y;
  const dur = (vy + Math.sqrt(vy * vy + 2 * g * dy)) / g;
  const { f, s } = dirs(from, to);
  return {
    dur,
    frame(t) {
      const u = Math.min(1, t / dur);
      const head = from.clone().lerp(to, u);
      head.y = from.y + vy * t - 0.5 * g * t * t;
      const hands = [-1, 1].map((sd) => ({
        p: head.clone().addScaledVector(s, sd * 0.3).addScaledVector(f, -0.25).add(V(0, -0.3, 0)),
        c: false, n: UP,
      }));
      return { head, hands };
    },
  };
}

// Take-off: both hands slam down and back while the body springs up and forward (this is the flick).
// Returns the segment and where the body ends up, so a jump() can start from there.
export function pushOff({ at, dir, floorY, speed = 4, vy = 2.6, dur = 0.14 }) {
  const f = dir.clone().setY(0).normalize();
  const s = new THREE.Vector3().crossVectors(f, UP).normalize();
  const end = at.clone().addScaledVector(f, speed * dur).add(V(0, vy * dur, 0));
  const holds = [-1, 1].map((sd) => at.clone().addScaledVector(s, sd * 0.26).addScaledVector(f, 0.12).setY(floorY + HR));
  return { seg: hold({ from: at, to: end, dur, holds, linear: true }), end };
}

// Ballistic flight from a launch velocity until the eyes come down to `landY`. Returns { seg, end }.
export function fly({ from, vel, landY, g = 9.8, dur: fixedDur }) {
  const dur = fixedDur || (vel.y + Math.sqrt(vel.y * vel.y + 2 * g * (from.y - landY))) / g;
  const f = vel.clone().setY(0).normalize();
  const s = new THREE.Vector3().crossVectors(f, UP).normalize();
  const end = from.clone().addScaledVector(vel.clone().setY(0), dur);
  end.y = from.y + vel.y * dur - 0.5 * g * dur * dur;
  return {
    end,
    seg: {
      dur,
      frame(t) {
        const head = from.clone().addScaledVector(vel.clone().setY(0), t);
        head.y = from.y + vel.y * t - 0.5 * g * t * t;
        const hands = [-1, 1].map((sd) => ({
          p: head.clone().addScaledVector(s, sd * 0.3).addScaledVector(f, -0.25).add(V(0, -0.3, 0)), c: false, n: UP,
        }));
        return { head, hands };
      },
    },
  };
}

// Run, flick, fly: returns segments plus where you land.
export function runJump({ from, takeoff, speed = 4, vy = 2.6, landY, T = 0.36, boost = 1.1, untilZ, reach = 0.38 }) {
  const r = run({ from, to: takeoff, speed, T, reach });
  const dir = takeoff.clone().sub(from);
  const p = pushOff({ at: takeoff, dir, floorY: takeoff.y - EYE, speed, vy });
  const vel = dir.setY(0).normalize().multiplyScalar(speed * boost).setY(vy * boost);
  const dur = untilZ != null ? (untilZ - p.end.z) / vel.z : undefined;
  const fl = fly({ from: p.end, vel, landY, dur });
  return { segs: [r, p.seg, fl.seg], end: fl.end };
}

// Body moves while both hands stay planted (pressing down on a ledge, pulling up).
export function hold({ from, to, dur = 0.6, holds, normals, linear = false }) {
  return {
    dur,
    frame(t) {
      const u = Math.min(1, t / dur);
      const head = from.clone().lerp(to, linear ? u : smooth(u));
      return { head, hands: holds.map((p, i) => ({ p: p.clone(), c: true, n: normals ? normals[i] : UP })) };
    },
  };
}

// Hands move from wherever they are to fixed points (reaching for a ledge) while the body follows a path.
export function reach({ body, dur, from, to }) {
  return {
    dur,
    frame(t) {
      const u = smooth(Math.min(1, t / dur));
      return { head: body(t), hands: from.map((p, i) => ({ p: p.clone().lerp(to[i], u), c: u >= 1, n: UP })) };
    },
  };
}

export function pause(seg, dur = 0.8) {
  const last = seg.frame(seg.dur);
  return { dur, frame: () => last };
}

export function sequence(segs) {
  const total = segs.reduce((a, s) => a + s.dur, 0);
  return {
    duration: total,
    frame(t) {
      t = Math.max(0, Math.min(total, t));
      for (const s of segs) {
        if (t <= s.dur) return s.frame(t);
        t -= s.dur;
      }
      const s = segs[segs.length - 1];
      return s.frame(s.dur);
    },
  };
}
