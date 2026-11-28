// Lesson islands. Coordinates are local: the ground top is y = 0, you spawn at (0, 0, 1.5) and face -z.
import * as THREE from 'three';
import { EYE as E, HR, V, run, wallRun, climb, faceClimb, chimney, ceilingRun, hold, reach, pause, sequence, runJump } from './ghost.js';

export const LESSON_SPACING = 70;

export const SURFACES = {
  ground: { color: 0x7fbf6a, slip: 0 },
  wall: { color: 0xd9b88f, slip: 0 },
  stone: { color: 0xa9a49c, slip: 0 },
  ice: { color: 0xbfeaff, slip: 0.45 },
  wood: { color: 0x8a5a33, slip: 0 },
  trunk: { color: 0x6b4426, slip: 0 },
  rail: { color: 0xf2e6c9, slip: 0 },
  leaves: { color: 0x4f9a48, slip: 0, deco: true },
};

const finish = (seg) => [seg, pause(seg, 1.2)];

// Run up and flick so the eyes land exactly at `land`. Works out the take-off point from the same take-off
// push and flight that runJump uses (push lasts 0.14 s, launch is 1.1x the run speed).
function hopTo(from, land, { speed = 2.6, vy = 3.0, reach = 0.2 } = {}) {
  const g = 9.8, boost = 1.1, push = 0.14;
  const vyb = vy * boost;
  const drop = from.y + vy * push - land.y;
  const t = (vyb + Math.sqrt(vyb * vyb + 2 * g * drop)) / g;
  const dir = land.clone().sub(from).setY(0).normalize();
  const takeoff = land.clone().addScaledVector(dir, -(speed * push + speed * boost * t));
  takeoff.y = from.y;
  return runJump({ from, takeoff, speed, vy, landY: land.y, reach });
}

// A climbable tree: trunk, a spiral of branches, a platform near the top and decorative leaves.
function tree(b, cx, cz, { height = 8, platform = true } = {}) {
  b('trunk', cx - 0.4, 0, cz + 0.4, cx + 0.4, height, cz - 0.4);
  if (platform) b('wood', cx + 0.4, height - 0.4, cz + 1.0, cx + 2.8, height - 0.1, cz - 1.2);
  const n = Math.floor((height - 0.8) / 0.8);
  for (let k = 0; k < n; k++) {
    const y = 0.8 + 0.8 * k, t = 0.16;
    switch (k % 4) {
      case 0: b('wood', cx - 0.12, y, cz + 0.4, cx + 0.12, y + t, cz + 1.3); break;
      case 1: b('wood', cx + 0.4, y, cz - 0.12, cx + 1.4, y + t, cz + 0.12); break;
      case 2: b('wood', cx - 0.12, y, cz - 0.4, cx + 0.12, y + t, cz - 1.3); break;
      case 3: b('wood', cx - 1.4, y, cz - 0.12, cx - 0.4, y + t, cz + 0.12); break;
    }
  }
  b('leaves', cx - 2.5, height + 1.2, cz + 2.3, cx + 2.5, height + 3, cz - 2.5);
  b('leaves', cx - 1.6, height + 3, cz + 1.4, cx + 1.6, height + 4, cz - 1.6);
}

export const LESSONS = [
  {
    title: 'Short, fast pushes',
    lines: [
      'Plant a hand on the ground and pull it back past your body. The ground stays put, so YOU move.',
      'Keep pressing slightly down as you pull. A hand that stops pressing lets go.',
      'Quick, short pushes beat big slow circles. Lift each hand clear before swinging it forward.',
    ],
    challenge: 'Run down the lane to the ring.',
    tip: 'Tip: turn with your real body. Snap turn is on the right stick if you need it.',
    par: 8,
    build(b) {
      b('ground', -3, -2, 4, 3, 0, -2);
      b('ground', -2, -2, -2, 2, 0, -27);
      b('rail', -2.4, -2, -2, -2, 0.45, -27);
      b('rail', 2, -2, -2, 2.4, 0.45, -27);
    },
    goal: { c: [0, 0.9, -24.5], s: [4, 2.4, 1.6] },
    demo() {
      const a = run({ from: V(0, E, 0), to: V(0, E, -24.5), speed: 3.2 });
      return sequence(finish(a));
    },
  },
  {
    title: 'Flicks',
    lines: [
      'When you let go, you keep the speed of your last few pushes plus 10%, up to 6.5 m/s.',
      'So make your LAST push the fastest: snap your wrists down and back hard, like flicking water off.',
      'The watch on your left wrist shows your launch speed.',
    ],
    challenge: 'Run and jump the gap. Aim for a launch of 4.5 m/s or more.',
    par: 7,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -14);
      b('ground', -2.5, -2.6, -16.2, 2.5, -0.6, -24);
    },
    goal: { c: [0, 0.3, -20.5], s: [5, 2.4, 2.5] },
    demo() {
      const j = runJump({ from: V(0, E, 0), takeoff: V(0, E, -13.4), speed: 4, vy: 2.6, landY: -0.6 + E });
      const c = run({ from: j.end, to: V(0, -0.6 + E, -20.5), speed: 3 });
      return sequence([...j.segs, ...finish(c)]);
    },
  },
  {
    title: 'Wall running',
    lines: [
      'Push off the wall with your hands angled DOWN and BACK: down keeps you up, back moves you forward.',
      'Slap, don\'t shove. Pushing hard INTO the wall throws you away from it.',
      'Keep a steady rhythm and do not stop.',
    ],
    challenge: 'Cross the gap by running along the wall on your right.',
    par: 7,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -2);
      b('ground', -2, -2, -9, 2, 0, -16);
      b('wall', 1.2, -4, 0, 1.7, 3.5, -11);
    },
    goal: { c: [0, 0.9, -13], s: [4, 2.4, 2] },
    demo() {
      const a = run({ from: V(0, E, 0), to: V(0.4, E, -1.6), speed: 3 });
      const w = wallRun({ from: V(0.75, E + 0.05, -1.6), to: V(0.75, E + 0.05, -9.4), wallX: 1.2, side: 1 });
      const c = run({ from: V(0.4, E, -9.4), to: V(0, E, -13), speed: 3 });
      return sequence([a, w, ...finish(c)]);
    },
  },
  {
    title: 'Wall climbing',
    lines: [
      'Climbing is a string of quick slaps: reach up, slap the wall, and yank your hand straight DOWN fast.',
      'Barely press in. Each slap launches you up; shoving into the wall pushes you off it.',
      'Lean your head toward the wall between slaps. At the top, push down on the top surface to get over.',
    ],
    challenge: 'Climb the wall.',
    par: 8,
    build(b) {
      b('ground', -3, -2, 4, 3, 0, -6);
      b('stone', -3, -2, -6, 3, 3.2, -12);
    },
    goal: { c: [0, 4.1, -9.5], s: [5, 2, 3] },
    demo() {
      const a = run({ from: V(0, E, 0), to: V(0, E, -5.5), speed: 3 });
      const c = climb({ from: V(0, E, -5.5), to: V(0, 3.35, -5.5), axis: 'z', value: -6, normal: V(0, 0, 1), topY: 3.2 });
      const o = run({ from: V(0, 3.35, -5.5), to: V(0, 3.2 + E, -9.5), speed: 2.5, reach: 0.6, floorAt: () => 3.2 });
      return sequence([a, c, ...finish(o)]);
    },
  },
  {
    title: 'Pillar climbing',
    lines: [
      'Put one hand on each SIDE of the pillar, like you are hugging it.',
      'Squeeze in a little and slap down. The two sides push you in opposite directions, so you go straight up.',
      'Alternate hands fast. Pillars are easier than flat walls because they never push you away.',
    ],
    challenge: 'Climb the tall pillar and get on top.',
    tip: 'The short pillar on the right is for practice.',
    par: 10,
    build(b) {
      b('ground', -3, -2, 4, 3.5, 0, -7);
      b('stone', -0.35, 0, -4.2, 0.35, 4.5, -4.9);
      b('wood', 2.0, 0, -3.2, 2.6, 1.8, -3.8);
    },
    goal: { c: [0, 5.25, -4.55], s: [1.4, 1.3, 1.4] },
    demo() {
      const at = V(0, E, -3.88);
      const a = run({ from: V(0, E, 0), to: at, speed: 3 });
      const c = faceClimb({
        from: at, to: V(0, 4.6, -3.88), topY: 4.5,
        faces: [
          { normal: V(-1, 0, 0), axis: 'x', value: -0.35, offset: V(-0.41, 0, -0.67) },
          { normal: V(1, 0, 0), axis: 'x', value: 0.35, offset: V(0.41, 0, -0.67) },
        ],
      });
      const o = run({ from: V(0, 4.6, -3.88), to: V(0, 4.5 + E, -4.55), speed: 1.2, reach: 0.4, floorAt: () => 4.5 });
      return sequence([a, c, ...finish(o)]);
    },
  },
  {
    title: 'Corner climbing',
    lines: [
      'Inside corners are the fastest way up a tall wall. Face the corner, one hand on each wall.',
      'Each slap pushes you off one wall and into the other, so you stay in the corner and keep rising.',
      'Quick alternating slaps, pulling DOWN. Do not stop halfway or you will slide back down.',
    ],
    challenge: 'Climb the corner to the top of the tower.',
    par: 12,
    build(b) {
      b('ground', -3, -2, 4, 3.5, 0, -6);
      b('stone', -3, 0, -6, 3.5, 5.5, -9);
      b('wall', 1, 0, -3, 3.5, 5.5, -6);
    },
    goal: { c: [0, 6.3, -7.5], s: [4, 1.6, 2.6] },
    demo() {
      const at = V(0.62, E, -5.62);
      const a = run({ from: V(0, E, 0), to: at, speed: 3 });
      const c = faceClimb({
        from: at, to: V(0.62, 5.65, -5.62), topY: 5.5,
        faces: [
          { normal: V(0, 0, 1), axis: 'z', value: -6, offset: V(-0.25, 0, -1) },
          { normal: V(-1, 0, 0), axis: 'x', value: 1, offset: V(1, 0, -0.15) },
        ],
      });
      const o = run({ from: V(0.62, 5.65, -5.62), to: V(0.3, 5.5 + E, -7.5), speed: 1.5, reach: 0.5, floorAt: () => 5.5 });
      return sequence([a, c, ...finish(o)]);
    },
  },
  {
    title: 'Chimney jumps',
    lines: [
      'Between two close walls, slap one wall, then the other.',
      'Each slap pushes you toward the opposite wall. Use that: push down and slightly away to zig-zag up.',
      'Keep going: if both hands stop, you fall.',
    ],
    challenge: 'Climb the chimney to the top.',
    par: 10,
    build(b) {
      b('ground', -3, -2, 4, 3, 0, -7.6);
      b('wall', -1.4, -2, -3, -0.7, 5, -7.6);
      b('wall', 0.7, -2, -3, 1.4, 5, -7.6);
      b('stone', -3, -2, -7.6, 3, 5, -11);
    },
    goal: { c: [0, 5.9, -9.3], s: [5, 1.8, 2.8] },
    demo() {
      const a = run({ from: V(0, E, 0), to: V(0, E, -7), speed: 3 });
      const c = chimney({ from: V(0, E, -7), to: V(0, 5.15, -7), leftX: -0.7, rightX: 0.7, topY: 5 });
      const o = run({ from: V(0, 5.15, -7), to: V(0, 5 + E, -9.3), speed: 2, reach: 0.6, floorAt: () => 5 });
      return sequence([a, c, ...finish(o)]);
    },
  },
  {
    title: 'Ceiling running',
    lines: [
      'In low tunnels, push off the ceiling as well as the floor.',
      'Try one hand on the ceiling and the other on the floor.',
      'Staying low is fast and hard to follow.',
    ],
    challenge: 'Get through the tunnel using the ceiling.',
    par: 7,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -19);
      b('stone', -2.5, 1.0, -3, 2.5, 1.6, -15);
      b('wall', -2.5, 0, -3, -2, 1.0, -15);
      b('wall', 2, 0, -3, 2.5, 1.0, -15);
    },
    goal: { c: [0, 0.9, -17.5], s: [4, 2, 1.6] },
    demo() {
      const a = run({ from: V(0, E, 0), to: V(0, E, -3), speed: 3 });
      const c = ceilingRun({ from: V(0, E, -3), to: V(0, E, -15), floorY: 0, ceilY: 1.0 });
      const o = run({ from: V(0, E, -15), to: V(0, E, -17.5), speed: 3 });
      return sequence([a, c, ...finish(o)]);
    },
  },
  {
    title: 'Tree climbing',
    lines: [
      'Branches are handholds: slap down on top of one and you pop up.',
      'The trunk works like a pillar: one hand each side and squeeze.',
      'Work your way round and up to the platform.',
    ],
    challenge: 'Climb to the platform at the top of the tree.',
    par: 12,
    build(b) {
      b('ground', -4, -2, 4, 4, 0, -8);
      tree(b, 0, -4.8);
    },
    goal: { c: [1.6, 8.6, -4.9], s: [2.4, 1.3, 2.2] },
    demo() {
      const a = run({ from: V(0, E, 0), to: V(0, E, -3.85), speed: 3 });
      const c = climb({ from: V(0, E, -3.85), to: V(0, 8.0, -3.85), axis: 'z', value: -4.4, normal: V(0, 0, 1), spread: 0.18, speed: 1.8, topY: 8 });
      const o = run({ from: V(0, 8.0, -3.85), to: V(1.6, 7.9 + E, -4.9), speed: 1.6, reach: 0.5, floorAt: () => 7.9 });
      return sequence([a, c, ...finish(o)]);
    },
  },
  {
    title: 'Aim before you let go',
    lines: [
      'You cannot steer in mid-air. Your path is locked in when your last hand leaves the ground.',
      'Turn your body and line up your final push toward where you want to land.',
      'Short gaps need control more than speed.',
    ],
    challenge: 'Hop across the zig-zag platforms.',
    par: 10,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -6);
      b('ground', -2.8, -2, -7.6, -0.8, 0, -10);
      b('ground', 0.8, -2, -11.6, 2.8, 0, -14);
      b('ground', -1.5, -2, -15.6, 1.5, 0, -20);
    },
    goal: { c: [0, 0.9, -18], s: [3, 2.4, 3] },
    demo() {
      const hop = { speed: 3.6, vy: 2.4, landY: E, reach: 0.25 };
      const s1 = run({ from: V(0, E, 0), to: V(0.2, E, -3.4), speed: 3 });
      const j1 = runJump({ from: V(0.2, E, -3.4), takeoff: V(-0.4, E, -5.8), ...hop });
      const s2 = run({ from: j1.end, to: V(-1.9, E, -9.0), speed: 2 });
      const j2 = runJump({ from: V(-1.9, E, -9.0), takeoff: V(-1.15, E, -9.75), ...hop });
      const s3 = run({ from: j2.end, to: V(2.0, E, -12.4), speed: 2 });
      const j3 = runJump({ from: V(2.0, E, -12.4), takeoff: V(1.6, E, -13.8), ...hop });
      const s4 = run({ from: j3.end, to: V(0, E, -18), speed: 2.5 });
      return sequence([s1, ...j1.segs, s2, ...j2.segs, s3, ...j3.segs, ...finish(s4)]);
    },
  },
  {
    title: 'Pillar hops',
    lines: [
      'Small tops need small, controlled jumps: one or two pushes, then a firm flick.',
      'Land with a hand slap. Touching anything kills your speed, so you will not slide off.',
      'Each pillar is higher than the last, so flick up as well as forward.',
    ],
    challenge: 'Hop from pillar to pillar to the far platform.',
    par: 10,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -2);
      const tops = [[0.25, -4, 0.4], [-0.25, -6.6, 0.8], [0.25, -9.2, 1.2], [-0.25, -11.8, 0.8]];
      for (const [x, z, h] of tops) b('stone', x - 0.55, -6, z + 0.55, x + 0.55, h, z - 0.55);
      b('ground', -2, -2, -13.8, 2, 0.8, -18);
    },
    goal: { c: [0, 1.7, -16], s: [4, 2, 2.4] },
    demo() {
      const j1 = hopTo(V(0, E, 0), V(0, 0.4 + E, -4));
      const j2 = hopTo(j1.end, V(0, 0.8 + E, -6.6));
      const j3 = hopTo(j2.end, V(0, 1.2 + E, -9.2));
      const j4 = hopTo(j3.end, V(0, 0.8 + E, -11.8), { vy: 2.0 });
      const j5 = hopTo(j4.end, V(0, 0.8 + E, -14.8));
      const s = run({ from: j5.end, to: V(0, 0.8 + E, -16), speed: 2.5 });
      return sequence([...j1.segs, ...j2.segs, ...j3.segs, ...j4.segs, ...j5.segs, ...finish(s)]);
    },
  },
  {
    title: 'Ledge grabs',
    lines: [
      'This ledge is far and high. Most jumps fall short, and that is fine.',
      'Touching anything stops your fall, so as you come in low, slap the top edge and push down to climb up.',
      'Any surface your hand touches mid-air can catch you.',
    ],
    challenge: 'Jump, catch the ledge, and pull yourself up.',
    par: 9,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -8);
      b('stone', -2.5, -3, -10.6, 2.5, 1.5, -16);
    },
    goal: { c: [0, 2.4, -14], s: [5, 1.8, 3] },
    demo() {
      const j = runJump({ from: V(0, E, 0), takeoff: V(0, E, -7.6), speed: 3.6, vy: 2.6, untilZ: -10.35 });
      const at = j.end;
      const last = j.segs[2].frame(j.segs[2].dur);
      const holds = [V(-0.25, 1.5 + HR, -10.85), V(0.25, 1.5 + HR, -10.85)];
      const r = reach({ body: () => at.clone(), dur: 0.2, from: last.hands.map((h) => h.p), to: holds });
      const up = V(0, 1.5 + E + 0.05, -10.35);
      const h1 = hold({ from: at, to: up, dur: 0.45, holds });
      const h2 = hold({ from: up, to: V(0, 1.5 + E, -11.1), dur: 0.3, holds });
      const o = run({ from: V(0, 1.5 + E, -11.1), to: V(0, 1.5 + E, -14), speed: 2.5, floorAt: () => 1.5 });
      return sequence([...j.segs, r, h1, h2, ...finish(o)]);
    },
  },
  {
    title: 'Slippery surfaces',
    lines: [
      'On ice, a planted hand slides with any sideways or backward pull.',
      'Use fast, firm, DOWNWARD slaps: pushing straight down still grips.',
      'Slap down hard to get up the icy steps.',
    ],
    challenge: 'Cross the ice and climb the steps.',
    par: 9,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -1);
      b('ice', -2, -2, -1, 2, 0, -10);
      b('ice', -2, -2, -10, 2, 0.25, -13);
      b('ice', -2, -2, -13, 2, 0.5, -16);
      b('ground', -2, -2, -16, 2, 0.5, -20);
      b('rail', -2.4, -2, -1, -2, 1.0, -20);
      b('rail', 2, -2, -1, 2.4, 1.0, -20);
    },
    goal: { c: [0, 1.4, -18], s: [4, 2, 2] },
    demo() {
      const floorAt = (p) => { const z = p.z - 0.3; return z > -10 ? 0 : z > -13 ? 0.25 : 0.5; }; // look ahead so the body rises before each step
      const a = run({ from: V(0, E, 0), to: V(0, E + 0.5, -18), speed: 3, T: 0.34, floorAt, slip: 0.3 });
      return sequence(finish(a));
    },
  },
  {
    title: 'Put it all together',
    lines: [
      'Run and flick across the gap.',
      'Wall run along the LEFT wall.',
      'Then climb the block to finish. Beat par to master the course.',
    ],
    challenge: 'Finish the full course.',
    par: 20,
    build(b) {
      b('ground', -2, -2, 4, 2, 0, -10);
      b('ground', -2, -2, -12.2, 2, 0, -14);
      b('wall', -1.7, -4, -13, -1.2, 3.5, -21);
      b('ground', -2, -2, -20, 2, 0, -23);
      b('stone', -2.5, -2, -23, 2.5, 2.8, -28);
    },
    goal: { c: [0, 3.6, -26], s: [5, 1.6, 3] },
    demo() {
      const j = runJump({ from: V(0, E, 0), takeoff: V(0, E, -9.6), speed: 4, vy: 2.4, landY: E });
      const b2 = run({ from: j.end, to: V(-0.4, E, -13.8), speed: 3 });
      const w = wallRun({ from: V(-0.75, E + 0.05, -13.8), to: V(-0.75, E + 0.05, -20.2), wallX: -1.2, side: -1 });
      const c0 = run({ from: V(-0.2, E, -20.2), to: V(0, E, -22.5), speed: 3 });
      const c = climb({ from: V(0, E, -22.5), to: V(0, 2.95, -22.5), axis: 'z', value: -23, normal: V(0, 0, 1), topY: 2.8 });
      const o = run({ from: V(0, 2.95, -22.5), to: V(0, 2.8 + E, -26), speed: 2.5, reach: 0.6, floorAt: () => 2.8 });
      return sequence([...j.segs, b2, w, c0, c, ...finish(o)]);
    },
  },
  {
    title: 'Playground',
    free: true,
    lines: [
      'Free play: no timer and no ghost. Practise anything you like.',
      'Left: pillars of every height and an ice rink. Middle: a chimney and a low tunnel.',
      'Right: steps, an inside corner, a ledge wall and a tree.',
    ],
    challenge: 'Explore. There is no goal here. Press A to go back to lesson 1.',
    build(b) {
      b('ground', -16, -2, 6, 16, 0, -27);
      // Steps
      b('wood', 3, 0, 0, 5, 0.5, -2);
      b('wood', 5, 0, 0, 7, 1.0, -2);
      b('wood', 7, 0, 0, 9, 1.5, -2);
      // Pillars of every height
      [[-12, 1.2], [-10, 2.2], [-8, 3.4], [-6, 5]].forEach(([x, h]) => b('stone', x - 0.3, 0, -5.7, x + 0.3, h, -6.3));
      // Inside corner tower
      b('stone', 3, 0, -9, 10, 6, -12);
      b('wall', 8, 0, -5, 10, 6, -9);
      // Chimney
      b('wall', -3.2, 0, -14, -2.6, 6, -17);
      b('wall', -1.2, 0, -14, -0.6, 6, -17);
      // Ledge wall
      b('stone', 3, 0, -18, 7, 2.2, -23);
      // Low tunnel
      b('stone', -2.5, 1.0, -20, 2.5, 1.6, -24);
      b('wall', -2.5, 0, -20, -2, 1.0, -24);
      b('wall', 2, 0, -20, 2.5, 1.0, -24);
      // Ice rink
      b('ice', -15, -2, -17, -6, 0.04, -25);
      // Tree
      tree(b, 12, -20);
    },
    goal: null,
    demo: () => null,
  },
];

// Build world-space collision boxes and render data for every lesson.
export function buildLessons() {
  return LESSONS.map((L, i) => {
    const origin = new THREE.Vector3(i * LESSON_SPACING, 0, 0);
    const boxes = [], visuals = [];
    L.build((kind, x0, y0, z0, x1, y1, z1) => {
      const s = SURFACES[kind];
      const min = new THREE.Vector3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)).add(origin);
      const max = new THREE.Vector3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)).add(origin);
      visuals.push({ kind, min, max });
      if (!s.deco) boxes.push({ min, max, slip: s.slip, kind });
    });
    let goal = null;
    if (L.goal) {
      const gc = new THREE.Vector3(...L.goal.c).add(origin);
      const gs = new THREE.Vector3(...L.goal.s);
      goal = { min: gc.clone().addScaledVector(gs, -0.5), max: gc.clone().addScaledVector(gs, 0.5), center: gc, size: gs };
    }
    let lowest = Infinity;
    for (const b of boxes) lowest = Math.min(lowest, b.max.y);
    return {
      ...L, index: i, origin, boxes, visuals, goal,
      spawn: new THREE.Vector3(0, 0, 1.5).add(origin),
      killY: origin.y + Math.min(0, lowest) - 7,
      ghost: L.demo(),
    };
  });
}
