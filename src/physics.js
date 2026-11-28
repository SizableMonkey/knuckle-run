// Arm-swing locomotion: your hands push against the world and the world pushes you back.
// All collision geometry is axis-aligned boxes: { min: Vector3, max: Vector3, slip: 0..1 }.
import * as THREE from 'three';

const _n = new THREE.Vector3();
const _p = new THREE.Vector3();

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

function makeHand() {
  return {
    anchored: false,
    armed: false,          // false until the hand has been outside geometry once (avoids pop-ups on spawn)
    anchor: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    slip: 0,
    last: new THREE.Vector3(),
    valid: false,
    vis: new THREE.Vector3(), // where to draw the hand
  };
}

export const DEFAULTS = {
  gravity: -9.8,
  handR: 0.06,
  bodyR: 0.24,
  bodyDrop: 0.22,      // body sphere sits this far below the eyes
  jumpMul: 1.15,       // speed boost when you let go of everything
  boostMin: 1.5,       // only boost launches faster than this (m/s)
  maxJump: 6.5,        // launch speed cap (m/s)
  maxSpeed: 12,
  releaseDist: 0.012,  // lift a hand this far off a surface to let go
  maxStretch: 0.35,
  histLen: 5,          // frames averaged for launch velocity
  groundFriction: 2.5,
  maxCorrection: 0.6,  // per-frame body move from hands (guards against tracking glitches)
};

export class Locomotion {
  constructor(opts = {}) {
    this.p = Object.assign({}, DEFAULTS, opts);
    this.pos = new THREE.Vector3();   // rig origin in the world
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.hands = [makeHand(), makeHand()];
    this.hist = [];
    this.wasAnchored = false;
    this.boxes = [];
    this.head = new THREE.Vector3();
    this.bodyGrounded = false;
    this.lastLaunch = 0;
    this.events = [];
    this._prev = new THREE.Vector3();
    this._T = new THREE.Vector3();
    this._S = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._c = new THREE.Vector3();
    this._corr = new THREE.Vector3();
    this._hit = makeHit();
    this._from = new THREE.Vector3();
  }

  toWorld(local, out) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return out.set(local.x * c + local.z * s, local.y, -local.x * s + local.z * c).add(this.pos);
  }

  // Put the eyes at `spawn + eye height`, facing `yaw`.
  respawn(spawn, yaw, headLocal, eye = 0.5) {
    this.yaw = yaw;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hx = headLocal.x * c + headLocal.z * s;
    const hz = -headLocal.x * s + headLocal.z * c;
    this.pos.set(spawn.x - hx, spawn.y + eye - headLocal.y, spawn.z - hz);
    this.vel.set(0, 0, 0);
    this.hist.length = 0;
    this.wasAnchored = false;
    this.lastLaunch = 0;
    for (const h of this.hands) { h.anchored = false; h.armed = false; h.valid = false; }
    this.toWorld(headLocal, this.head);
  }

  // Rotate the rig around the head (snap turn).
  turn(angle, headLocal) {
    const before = this.toWorld(headLocal, new THREE.Vector3());
    this.yaw += angle;
    const after = this.toWorld(headLocal, new THREE.Vector3());
    this.pos.add(before.sub(after));
    for (const h of this.hands) { h.anchored = false; h.armed = false; h.valid = false; }
  }

  anyAnchored() { return this.hands[0].anchored || this.hands[1].anchored; }

  step(dt, headLocal, handLocals) {
    const P = this.p, boxes = this.boxes, hit = this._hit;
    this.events.length = 0;
    this._prev.copy(this.pos);

    // 1. Free flight when no hand is holding on.
    if (!this.anyAnchored()) {
      this.vel.y += P.gravity * dt;
      this.pos.addScaledVector(this.vel, dt);
    }

    // 2. Hands.
    const corr = this._corr.set(0, 0, 0);
    let n = 0;
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      const local = handLocals[i];
      if (!local) { h.anchored = false; h.valid = false; continue; }
      const T = this.toWorld(local, this._T);

      if (h.anchored) {
        const d = this._d.subVectors(T, h.anchor);
        const along = d.dot(h.normal);
        if (along > P.releaseDist || d.length() > P.maxStretch) {
          h.anchored = false;
          this.events.push({ type: 'release', hand: i });
        } else {
          if (h.slip > 0) {
            // On slippery surfaces the anchor slides along with part of your sideways motion.
            const lat = this._c.copy(d).addScaledVector(h.normal, -along).multiplyScalar(h.slip);
            h.anchor.add(lat);
            d.sub(lat);
          }
          const c = this._c.copy(d).negate();
          if (along > 0) c.addScaledVector(h.normal, along); // never pull the body toward a surface
          corr.add(c); n++;
        }
      }

      if (!h.anchored) {
        // Swept test from last frame's hand position so fast swings don't tunnel through thin geometry.
        const from = h.valid ? this._from.copy(h.last) : this._from.copy(T);
        if (!h.armed) {
          if (!resolveSphere(T, P.handR, boxes, hit)) h.armed = true;
        } else {
          const dist = from.distanceTo(T);
          const steps = Math.min(24, Math.max(1, Math.ceil(dist / (P.handR * 0.8))));
          for (let k = 1; k <= steps; k++) {
            const S = this._S.lerpVectors(from, T, k / steps);
            if (resolveSphere(S, P.handR, boxes, hit)) {
              h.anchored = true;
              h.anchor.copy(S).add(hit.push);
              h.normal.copy(hit.push).normalize();
              h.slip = hit.box.slip || 0;
              corr.add(this._c.subVectors(h.anchor, T)); n++;
              this.events.push({ type: 'tap', hand: i, speed: dist / Math.max(dt, 1e-4), slip: h.slip, normal: h.normal.clone() });
              break;
            }
          }
        }
      }
    }
    if (n > 0) {
      corr.divideScalar(n);
      if (corr.length() > P.maxCorrection) corr.setLength(P.maxCorrection);
      this.pos.add(corr);
    }

    // 3. Body collision.
    this.toWorld(headLocal, this.head);
    this._S.copy(this.head); this._S.y -= P.bodyDrop;
    this.bodyGrounded = false;
    if (resolveSphere(this._S, P.bodyR, boxes, hit)) {
      this.pos.add(hit.push);
      const pn = this._c.copy(hit.push).normalize();
      const vn = this.vel.dot(pn);
      if (vn < 0) this.vel.addScaledVector(pn, -vn);
      if (pn.y > 0.6) { this.bodyGrounded = true; this.groundSlip = hit.box.slip || 0; }
      this.toWorld(headLocal, this.head);
    }

    // 4. Velocity: while holding on, it comes from how the hands moved you; on release, you launch.
    const anchoredNow = this.anyAnchored();
    if (anchoredNow) {
      const fv = this._d.subVectors(this.pos, this._prev).divideScalar(Math.max(dt, 1e-4));
      this.hist.push(fv.clone());
      if (this.hist.length > P.histLen) this.hist.shift();
      this.vel.copy(fv);
      this.wasAnchored = true;
    } else {
      if (this.wasAnchored) {
        const avg = this._d.set(0, 0, 0);
        for (const v of this.hist) avg.add(v);
        if (this.hist.length) avg.divideScalar(this.hist.length);
        if (avg.length() > P.boostMin) avg.multiplyScalar(P.jumpMul);
        if (avg.length() > P.maxJump) avg.setLength(P.maxJump);
        this.vel.copy(avg);
        this.lastLaunch = avg.length();
        this.events.push({ type: 'launch', speed: this.lastLaunch });
        this.hist.length = 0;
        this.wasAnchored = false;
      }
      if (this.bodyGrounded) {
        const f = Math.exp(-P.groundFriction * (1 - (this.groundSlip || 0) * 0.85) * dt);
        this.vel.x *= f; this.vel.z *= f;
      }
    }
    if (this.vel.length() > P.maxSpeed) this.vel.setLength(P.maxSpeed);

    // 5. Where to draw the hands next frame / where the swept test starts.
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i];
      if (!handLocals[i]) continue;
      if (h.anchored) h.last.copy(h.anchor);
      else this.toWorld(handLocals[i], h.last);
      h.vis.copy(h.last);
      h.valid = true;
    }
  }
}
