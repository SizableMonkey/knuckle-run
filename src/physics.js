// Arm-swing locomotion: your hands push against the world and the world pushes you back.
// The hand and velocity rules are a port of GorillaLocomotion (Another Axiom, MIT License, see
// THIRD-PARTY-NOTICES.md), adapted to a world made of axis-aligned boxes: { min, max, slip: 0..1 }.
//
// How it behaves (same as the original):
// - A hand that hits a surface sticks where it hit. While it stays stuck, moving the hand moves YOU instead.
// - A stuck hand stays stuck only while it keeps pressing into the surface. Lift or drag it away and it lets go.
// - Touching anything kills your current velocity, so grabbing a wall mid-air stops you dead.
// - Every frame a hand is touching, your velocity is set to the average of the last few frames x jumpMultiplier
//   (capped at maxJumpSpeed). So when you let go you keep, and slightly boost, the speed your arms gave you.
import * as THREE from 'three';

const _n = new THREE.Vector3();
const _p = new THREE.Vector3();
const _rem = new THREE.Vector3();
const EPS = 2e-5; // penetration that counts as "touching"

// Penetration of a sphere into a box. Returns depth (0 = no contact) and writes the push-out normal.
export function spherePen(c, r, b, outN) {
  const mn = b.min, mx = b.max;
  const qx = c.x < mn.x ? mn.x : (c.x > mx.x ? mx.x : c.x);
  const qy = c.y < mn.y ? mn.y : (c.y > mx.y ? mx.y : c.y);
  const qz = c.z < mn.z ? mn.z : (c.z > mx.z ? mx.z : c.z);
  const dx = c.x - qx, dy = c.y - qy, dz = c.z - qz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= r * r) return 0;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    outN.set(dx / d, dy / d, dz / d);
    return r - d;
  }
  // Centre is inside the box: push out through the nearest face.
  let best = c.x - mn.x; outN.set(-1, 0, 0);
  let f = mx.x - c.x; if (f < best) { best = f; outN.set(1, 0, 0); }
  f = c.y - mn.y; if (f < best) { best = f; outN.set(0, -1, 0); }
  f = mx.y - c.y; if (f < best) { best = f; outN.set(0, 1, 0); }
  f = c.z - mn.z; if (f < best) { best = f; outN.set(0, 0, -1); }
  f = mx.z - c.z; if (f < best) { best = f; outN.set(0, 0, 1); }
  return r + best;
}

export function makeHit() {
  return { push: new THREE.Vector3(), normal: new THREE.Vector3(), box: null, hit: false };
}

// Push a sphere out of every box it overlaps. Result goes in `out`.
export function resolveSphere(c, r, boxes, out) {
  out.push.set(0, 0, 0); out.hit = false; out.box = null;
  let maxDepth = 0;
  _p.copy(c);
  for (let it = 0; it < 4; it++) {
    let any = false;
    for (let i = 0; i < boxes.length; i++) {
      const d = spherePen(_p, r, boxes[i], _n);
      if (d > 1e-5) {
        _p.addScaledVector(_n, d);
        out.push.addScaledVector(_n, d);
        any = true; out.hit = true;
        if (d > maxDepth) { maxDepth = d; out.box = boxes[i]; out.normal.copy(_n); }
      }
    }
    if (!any) break;
  }
  return out.hit;
}

function maxPen(c, r, boxes) {
  let best = 0;
  for (let i = 0; i < boxes.length; i++) {
    const d = spherePen(c, r, boxes[i], _n);
    if (d > best) best = d;
  }
  return best;
}

function makeSweep() {
  return { end: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), slip: 0, box: null };
}

// Move a sphere from `start` along `move`. If it touches anything, stop at the first contact, slide a little
// along the surface, and report where it ended up (GorillaLocomotion's IterativeCollisionSphereCast).
function sweep(start, r, move, boxes, singleHand, slideFactor, out, hit) {
  let lo = 0, hi = -1;
  if (maxPen(start, r, boxes) > EPS) hi = 0;
  else {
    const steps = Math.min(32, Math.max(1, Math.ceil(move.length() / (r * 0.5))));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      if (maxPen(_p.copy(start).addScaledVector(move, t), r, boxes) > EPS) { hi = t; break; }
      lo = t;
    }
    if (hi < 0) return false;
    for (let it = 0; it < 10; it++) {
      const mid = (lo + hi) * 0.5;
      if (maxPen(_p.copy(start).addScaledVector(move, mid), r, boxes) > EPS) hi = mid; else lo = mid;
    }
  }
  const end = out.end.copy(start).addScaledVector(move, hi);
  resolveSphere(end, r, boxes, hit);
  end.add(hit.push);
  if (hit.push.lengthSq() > 1e-14) out.normal.copy(hit.push).normalize();
  out.box = hit.box;
  out.slip = (hit.box && hit.box.slip) || 0;
  // Slide along the surface by a fraction of the movement that was left over.
  const slip = out.slip > 0 ? out.slip : (singleHand ? 0.001 : slideFactor);
  _rem.copy(start).add(move).sub(end);
  _rem.addScaledVector(out.normal, -_rem.dot(out.normal)).multiplyScalar(slip);
  if (_rem.lengthSq() > 1e-12) {
    end.add(_rem);
    if (resolveSphere(end, r, boxes, hit)) end.add(hit.push);
  }
  return true;
}

function makeHand() {
  return {
    touching: false,
    anchored: false,       // same as touching (kept for the renderer)
    armed: false,          // false until the hand has been outside geometry once (avoids pop-ups on spawn)
    last: new THREE.Vector3(),
    prevLocal: new THREE.Vector3(),
    vis: new THREE.Vector3(), // where to draw the hand
    normal: new THREE.Vector3(0, 1, 0),
    slip: 0,
    valid: false,
  };
}

export const DEFAULTS = {
  gravity: -9.81,
  handR: 0.06,
  bodyR: 0.24,
  bodyDrop: 0.22,        // body sphere sits this far below the eyes
  velocityHistory: 3,    // frames averaged for your velocity
  velocityLimit: 0.3,    // m/s: slower than this and touching just stops you
  jumpMultiplier: 1.1,
  maxJumpSpeed: 6.5,     // m/s
  maxArmLength: 1.5,
  unStickDistance: 1.0,
  slideFactor: 0.03,     // how much hands slide when both are planted
  maxSpeed: 12,
  groundFriction: 2.5,   // body sliding on the ground with no hands down
  maxCorrection: 0.6,    // per-frame body move from hands (guards against tracking glitches)
};

export class Locomotion {
  constructor(opts = {}) {
    this.p = Object.assign({}, DEFAULTS, opts);
    this.pos = new THREE.Vector3();   // rig origin in the world
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.hands = [makeHand(), makeHand()];
    this.hist = Array.from({ length: this.p.velocityHistory }, () => new THREE.Vector3());
    this.histIdx = 0;
    this.avg = new THREE.Vector3();
    this.lastPos = new THREE.Vector3();
    this.boxes = [];
    this.head = new THREE.Vector3();
    this.bodyGrounded = false;
    this.groundSlip = 0;
    this.lastLaunch = 0;
    this.events = [];
    this._T = new THREE.Vector3();
    this._S = new THREE.Vector3();
    this._m = new THREE.Vector3();
    this._c = new THREE.Vector3();
    this._first = [new THREE.Vector3(), new THREE.Vector3()];
    this._hit = makeHit();
    this._sw = makeSweep();
  }

  toWorld(local, out) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return out.set(local.x * c + local.z * s, local.y, -local.x * s + local.z * c).add(this.pos);
  }

  // Hand position in the world, kept within arm's reach of the head.
  handTarget(local, out) {
    this.toWorld(local, out);
    const d = this._c.subVectors(out, this.head);
    if (d.length() > this.p.maxArmLength) out.copy(this.head).add(d.setLength(this.p.maxArmLength));
    return out;
  }

  resetHistory() {
    for (const v of this.hist) v.set(0, 0, 0);
    this.avg.set(0, 0, 0);
    this.lastPos.copy(this.pos);
  }

  // Put the eyes at `spawn + eye height`, facing `yaw`.
  respawn(spawn, yaw, headLocal, eye = 0.5) {
    this.yaw = yaw;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hx = headLocal.x * c + headLocal.z * s;
    const hz = -headLocal.x * s + headLocal.z * c;
    this.pos.set(spawn.x - hx, spawn.y + eye - headLocal.y, spawn.z - hz);
    this.vel.set(0, 0, 0);
    this.resetHistory();
    this.lastLaunch = 0;
    for (const h of this.hands) { h.touching = h.anchored = false; h.armed = false; h.valid = false; }
    this.toWorld(headLocal, this.head);
  }

  // Rotate the rig around the head (snap turn). Velocity turns with you.
  turn(angle, headLocal) {
    const before = this.toWorld(headLocal, new THREE.Vector3());
    this.yaw += angle;
    const after = this.toWorld(headLocal, new THREE.Vector3());
    this.pos.add(before.sub(after));
    const c = Math.cos(angle), s = Math.sin(angle);
    const rot = (v) => v.set(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
    rot(this.vel); rot(this.avg); this.hist.forEach(rot);
    this.lastPos.copy(this.pos);
    for (const h of this.hands) { h.touching = h.anchored = false; h.valid = false; }
  }

  anyAnchored() { return this.hands[0].touching || this.hands[1].touching; }

  // Push the body sphere out of the world and stop velocity going into what it hit.
  bodyCollide(headLocal) {
    const P = this.p, hit = this._hit;
    this.toWorld(headLocal, this.head);
    this._S.copy(this.head); this._S.y -= P.bodyDrop;
    if (!resolveSphere(this._S, P.bodyR, this.boxes, hit)) return;
    this.pos.add(hit.push);
    const pn = this._c.copy(hit.push).normalize();
    const vn = this.vel.dot(pn);
    if (vn < 0) this.vel.addScaledVector(pn, -vn);
    if (pn.y > 0.6) { this.bodyGrounded = true; this.groundSlip = hit.box.slip || 0; }
    this.toWorld(headLocal, this.head);
  }

  step(dt, headLocal, handLocals) {
    const P = this.p, boxes = this.boxes, hit = this._hit, sw = this._sw, r = P.handR;
    dt = Math.max(dt, 1e-4);
    this.events.length = 0;
    const wasAny = this.anyAnchored();

    // 1. Rigidbody: gravity and momentum (Unity runs physics before Update).
    this.bodyGrounded = false;
    this.vel.y += P.gravity * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.bodyCollide(headLocal);
    if (this.bodyGrounded && !wasAny) {
      const f = Math.exp(-P.groundFriction * (1 - this.groundSlip * 0.85) * dt);
      this.vel.x *= f; this.vel.z *= f;
    }

    // 2. Hands, first pass: how far do the hands move the body?
    const first = this._first;
    const colliding = [false, false];
    const bias = 2 * 9.8 * dt * dt; // a tiny downward nudge so a hand resting on the floor stays planted
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      first[i].set(0, 0, 0);
      const local = handLocals[i];
      if (!local) { h.valid = false; h.touching = h.anchored = false; continue; }
      const cur = this.handTarget(local, this._T);
      if (!h.valid) { h.last.copy(cur); h.prevLocal.copy(local); h.valid = true; h.touching = false; continue; }
      if (!h.armed) {
        if (maxPen(cur, r, boxes) <= EPS) h.armed = true;
        h.prevLocal.copy(local);
        continue;
      }
      const move = this._m.subVectors(cur, h.last);
      move.y -= bias;
      if (sweep(h.last, r, move, boxes, true, P.slideFactor, sw, hit)) {
        if (h.touching) {
          // Slippery surfaces: a planted hand slides with part of its sideways motion (pushing straight in still grips).
          if (h.slip > 0) {
            // Use the arm's own motion (not the body's drift) to decide how far the hand slides.
            const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
            const lx = local.x - h.prevLocal.x, lz = local.z - h.prevLocal.z;
            const d = this._c.set(lx * c + lz * s, local.y - h.prevLocal.y, -lx * s + lz * c);
            d.addScaledVector(h.normal, -d.dot(h.normal)).multiplyScalar(h.slip);
            h.last.add(d);
          }
          first[i].subVectors(h.last, cur);
        } else {
          first[i].subVectors(sw.end, cur);
          h.normal.copy(sw.normal); h.slip = sw.slip;
          this.events.push({ type: 'tap', hand: i, speed: this._c.subVectors(cur, h.last).length() / dt, slip: sw.slip, normal: sw.normal.clone(), at: sw.end.clone() });
        }
        this.vel.set(0, 0, 0);
        colliding[i] = true;
      }
      h.prevLocal.copy(local);
    }

    // Both hands down: average them (so you can grab with two hands). Otherwise add them.
    const both = (colliding[0] || this.hands[0].touching) && (colliding[1] || this.hands[1].touching);
    const move = this._m.addVectors(first[0], first[1]);
    if (both) move.multiplyScalar(0.5);
    if (move.length() > P.maxCorrection) move.setLength(P.maxCorrection);
    if (move.lengthSq() > 0) {
      this.pos.add(move);
      this.bodyCollide(headLocal);
    }
    this.toWorld(headLocal, this.head);

    // 3. Hands, final pass: where each hand ends up this frame.
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      const local = handLocals[i];
      if (!local || !h.valid) continue;
      const cur = this.handTarget(local, this._T);
      if (!h.armed) { h.last.copy(cur); h.vis.copy(cur); continue; }
      const mv = this._S.subVectors(cur, h.last);
      if (sweep(h.last, r, mv, boxes, !both, P.slideFactor, sw, hit)) {
        h.last.copy(sw.end);
        if (!colliding[i]) { h.normal.copy(sw.normal); h.slip = sw.slip; }
        colliding[i] = true;
      } else {
        h.last.copy(cur);
      }
    }

    // 4. Velocity: running average of how the body actually moved.
    const N = this.hist.length;
    this.histIdx = (this.histIdx + 1) % N;
    const oldest = this.hist[this.histIdx];
    const curVel = this._c.subVectors(this.pos, this.lastPos).divideScalar(dt);
    this.avg.addScaledVector(curVel, 1 / N).addScaledVector(oldest, -1 / N);
    oldest.copy(curVel);
    this.lastPos.copy(this.pos);

    if (colliding[0] || colliding[1]) {
      const a = this.avg.length();
      if (a > P.velocityLimit) {
        if (a * P.jumpMultiplier > P.maxJumpSpeed) this.vel.copy(this.avg).setLength(P.maxJumpSpeed);
        else this.vel.copy(this.avg).multiplyScalar(P.jumpMultiplier);
      }
    }

    // 5. A hand that got left far behind (stuck on something while you moved away) lets go.
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      if (!colliding[i] || !handLocals[i]) continue;
      const cur = this.handTarget(handLocals[i], this._T);
      if (cur.distanceTo(h.last) > P.unStickDistance) { h.last.copy(cur); colliding[i] = false; }
    }

    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      if (h.touching && !colliding[i]) this.events.push({ type: 'release', hand: i });
      h.touching = h.anchored = colliding[i];
      if (h.valid) h.vis.copy(h.last);
    }
    if (wasAny && !this.anyAnchored()) {
      this.lastLaunch = this.vel.length();
      this.events.push({ type: 'launch', speed: this.lastLaunch });
    }
    if (this.vel.length() > P.maxSpeed) this.vel.setLength(P.maxSpeed);
  }
}
