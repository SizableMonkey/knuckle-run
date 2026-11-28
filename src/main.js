import * as THREE from 'three';
import { Locomotion } from './physics.js';
import { buildLessons, SURFACES, LESSONS } from './lessons.js';
import { EYE } from './ghost.js';
import { Panel, roundRect, wrap } from './panel.js';
import * as sfx from './audio.js';

// ---------- Renderer, scene, rig ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.getElementById('app').appendChild(renderer.domElement);

const HORIZON = 0xcdeeff;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON, 45, 170);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.03, 600);
camera.rotation.order = 'YXZ';
const dolly = new THREE.Group();
dolly.add(camera);
scene.add(dolly);

scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x6d7f5a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(0.4, 1, 0.3);
scene.add(sun);

// Sky dome
{
  const g = new THREE.SphereGeometry(500, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x4f9fe0) }, mid: { value: new THREE.Color(HORIZON) }, bot: { value: new THREE.Color(0xf1f9ff) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main(){ float h=vP.y; vec3 c = h>0.0 ? mix(mid, top, pow(h,0.6)) : mix(mid, bot, pow(-h,0.5)); gl_FragColor=vec4(c,1.0); }',
  });
  const sky = new THREE.Mesh(g, m);
  sky.renderOrder = -1;
  sky.onBeforeRender = () => sky.position.copy(camera.getWorldPosition(new THREE.Vector3()));
  scene.add(sky);
}

// ---------- Materials (world-space checker so you can feel your speed) ----------
function checkerMat(color, { scale = 2, contrast = 0.12, emissive = 0x000000 } = {}) {
  const m = new THREE.MeshLambertMaterial({ color, emissive });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uChk = { value: new THREE.Vector2(scale, contrast) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform vec2 uChk;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(vWN);
        vec2 cuv = an.y > 0.5 ? vWP.xz : (an.x > 0.5 ? vWP.zy : vWP.xy);
        float ck = mod(floor(cuv.x * uChk.x) + floor(cuv.y * uChk.x), 2.0);
        diffuseColor.rgb *= 1.0 - uChk.y * ck;`);
  };
  return m;
}
const MATS = {};
for (const [k, s] of Object.entries(SURFACES)) {
  MATS[k] = checkerMat(s.color, k === 'ice' ? { scale: 1, contrast: 0.06, emissive: 0x1a3344 } : k === 'leaves' ? { scale: 1, contrast: 0.15 } : {});
}

// ---------- Lessons ----------
const lessons = buildLessons();
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const edgeMat = new THREE.LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.35 });

function boxEdges(list) {
  const pos = [];
  for (const { min: a, max: b } of list) {
    const c = [
      [a.x, a.y, a.z], [b.x, a.y, a.z], [b.x, a.y, b.z], [a.x, a.y, b.z],
      [a.x, b.y, a.z], [b.x, b.y, a.z], [b.x, b.y, b.z], [a.x, b.y, b.z],
    ];
    const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
    for (const i of e) pos.push(...c[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(g, edgeMat);
}

// Best times, keyed by lesson title (v2: the physics changed, so older times are not comparable).
const BEST_KEY = 'knuckle-run-best-v2';
let best = {};
try { best = JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}; } catch (e) { best = {}; }
const saveBest = () => { try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* storage blocked */ } };

for (const L of lessons) {
  const group = new THREE.Group();
  for (const v of L.visuals) {
    const m = new THREE.Mesh(unitBox, MATS[v.kind]);
    m.scale.subVectors(v.max, v.min);
    m.position.addVectors(v.min, v.max).multiplyScalar(0.5);
    group.add(m);
  }
  group.add(boxEdges(L.visuals.filter((v) => v.kind !== 'leaves')));

  // Goal ring + glow column
  if (L.goal) {
    const gs = L.goal.size, gc = L.goal.center;
    const ringR = Math.min(gs.x, gs.y) * 0.38;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffd23f, fog: false }));
    ring.position.copy(gc);
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(ringR * 0.9, ringR * 0.9, gs.y, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
    );
    col.position.copy(gc);
    group.add(ring, col);
    L.ring = ring;
  }

  // Instruction board
  const panel = new Panel(1.6, 1.2, 640);
  panel.mesh.position.copy(L.origin).add(new THREE.Vector3(-1.95, 0.95, -0.35));
  panel.mesh.rotation.y = 0.7;
  group.add(panel.mesh);
  L.panel = panel;
  drawLessonPanel(L);

  scene.add(group);
}

// Clouds below the islands
{
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: 0x99aabb });
  const maxX = lessons.length * 70;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const c = new THREE.Mesh(geo, mat);
    c.position.set(-60 + rnd() * (maxX + 120), -14 - rnd() * 16, -70 + rnd() * 110);
    c.scale.set(3 + rnd() * 6, 1 + rnd() * 1.5, 3 + rnd() * 5);
    c.rotation.y = rnd() * 6;
    scene.add(c);
  }
}

function drawLessonPanel(L) {
  const b = best[L.title];
  L.panel.draw((ctx, W, H) => {
    const pad = 44;
    ctx.fillStyle = 'rgba(18, 28, 48, 0.9)';
    roundRect(ctx, 0, 0, W, H, 36); ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(L.free ? 'FREE PLAY' : `LESSON ${L.index + 1} OF ${lessons.filter((x) => !x.free).length}`, pad, 66);
    if (b != null) {
      ctx.textAlign = 'right';
      ctx.fillStyle = b <= L.par ? '#ffd23f' : '#9fd3a0';
      ctx.fillText(b <= L.par ? `★ BEST ${b.toFixed(1)} s` : `✓ BEST ${b.toFixed(1)} s`, W - pad, 66);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 60px system-ui, sans-serif';
    ctx.fillText(L.title, pad, 138);
    ctx.font = '30px system-ui, sans-serif';
    ctx.fillStyle = '#dfe8f5';
    let y = 196;
    for (const line of L.lines) {
      ctx.fillStyle = '#ffb347'; ctx.fillText('•', pad, y);
      ctx.fillStyle = '#dfe8f5';
      y = wrap(ctx, line, pad + 30, y, W - pad * 2 - 30, 40) + 12;
    }
    y += 4;
    ctx.fillStyle = 'rgba(255, 210, 63, 0.14)';
    roundRect(ctx, pad - 12, y - 34, W - pad * 2 + 24, 104, 16); ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(L.free ? 'PLAYGROUND' : 'CHALLENGE', pad, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = '30px system-ui, sans-serif';
    wrap(ctx, L.free ? L.challenge : `${L.challenge}  Par: ${L.par} s.`, pad, y + 40, W - pad * 2, 38);
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillStyle = '#9fb3cc';
    const foot = H - 74;
    if (L.tip) wrap(ctx, L.tip, pad, foot - 40, W - pad * 2, 30);
    ctx.fillText('A next · X back · B/Y restart · Right stick: snap turn', pad, foot);
    ctx.fillText('Left stick click: ghost on/off · Right stick click: ghost slow-mo', pad, foot + 34);
  });
}

// ---------- Player hands ----------
function makeMitten(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color, emissive: 0x000000 });
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), mat);
  palm.scale.set(1, 0.75, 1.25);
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), mat);
  thumb.position.set(0, 0.02, -0.03);
  g.add(palm, thumb);
  g.userData.mat = mat;
  scene.add(g);
  return g;
}
const handMeshes = [makeMitten(0xf28c38), makeMitten(0xf28c38)];
// handMeshes[0] = left, [1] = right; offset the thumb to the inside
handMeshes[0].children[1].position.x = 0.045;
handMeshes[1].children[1].position.x = -0.045;

// Wrist watch HUD (left hand)
const watch = new Panel(0.15, 0.075, 1600);
watch.mesh.position.set(0, 0.045, 0.06);
watch.mesh.rotation.x = -1.15;
handMeshes[0].add(watch.mesh);

// Toast message in front of the face
const toast = new Panel(1.0, 0.28, 600);
toast.mesh.position.set(0, -0.12, -1.1);
toast.mesh.material.depthTest = false;
toast.mesh.renderOrder = 10;
toast.mesh.visible = false;
camera.add(toast.mesh);
let toastUntil = 0;
function showToast(title, sub, secs = 3) {
  toast.draw((ctx, W, H) => {
    ctx.fillStyle = 'rgba(18, 28, 48, 0.88)';
    roundRect(ctx, 0, 0, W, H, 30); ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.fillText(title, W / 2, 78);
    ctx.fillStyle = '#ffffff';
    ctx.font = '32px system-ui, sans-serif';
    ctx.fillText(sub, W / 2, 130);
  });
  toast.mesh.visible = true;
  toastUntil = performance.now() + secs * 1000;
}

// ---------- Ghost ----------
const ghostMatHead = new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.45, depthWrite: false });
const ghostMatBody = new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.18, depthWrite: false });
const ghost = new THREE.Group();
const gHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), ghostMatHead);
const gVisor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.04), new THREE.MeshBasicMaterial({ color: 0x1b3550, transparent: true, opacity: 0.7 }));
gVisor.position.set(0, 0.02, -0.115);
gHead.add(gVisor);
const gBody = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), ghostMatBody);
const gHands = [0, 1].map(() => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.75, depthWrite: false }));
  m.scale.set(1, 0.75, 1.25);
  return m;
});
ghost.add(gHead, gBody, ...gHands);
scene.add(ghost);
const rings = [];
for (let i = 0; i < 10; i++) {
  const r = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.09, 20), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  r.userData.t = 0;
  scene.add(r);
  rings.push(r);
}
let ringIdx = 0;
const Z = new THREE.Vector3(0, 0, 1);
function spawnRing(p, n) {
  const r = rings[ringIdx++ % rings.length];
  r.position.copy(p).addScaledVector(n, -0.055);
  r.quaternion.setFromUnitVectors(Z, n);
  r.userData.t = 1;
}

// Your own hand plants: a dot where each hand landed, coloured by how fast it hit
// (blue = soft, yellow = good, orange = hard). Fades over two seconds.
const marks = [];
for (let i = 0; i < 16; i++) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.045, 18), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  m.userData.t = 0;
  scene.add(m);
  marks.push(m);
}
let markIdx = 0;
function spawnMark(p, n, speed) {
  const m = marks[markIdx++ % marks.length];
  m.position.copy(p).addScaledVector(n, -0.055);
  m.quaternion.setFromUnitVectors(Z, n);
  m.material.color.setHex(speed < 1.2 ? 0x7fb8ff : speed < 3 ? 0xffd23f : 0xff8a3d);
  m.userData.t = 1;
}
function updateMarks(dt) {
  for (const m of marks) {
    if (m.userData.t > 0) { m.userData.t -= dt * 0.5; m.material.opacity = Math.max(0, m.userData.t) * 0.85; }
  }
}

let ghostOn = true, ghostT = 0, ghostSpeed = 1;
const prevContact = [false, false];
const _gp = new THREE.Vector3(), _look = new THREE.Vector3();
function updateGhost(dt) {
  const L = lessons[cur];
  ghost.visible = ghostOn && !!L.ghost;
  for (const r of rings) {
    if (r.userData.t > 0) { r.userData.t -= dt * 1.2; r.material.opacity = Math.max(0, r.userData.t) * 0.9; r.scale.setScalar(1 + (1 - r.userData.t) * 0.8); }
  }
  if (!ghost.visible) return;
  const D = L.ghost.duration;
  ghostT += dt * ghostSpeed;
  if (ghostT > D + 0.6) { ghostT = 0; prevContact[0] = prevContact[1] = false; }
  const f = L.ghost.frame(Math.min(ghostT, D));
  const nf = L.ghost.frame(Math.min(ghostT + 0.15, D));
  _gp.copy(f.head).add(L.origin);
  gHead.position.copy(_gp);
  _look.copy(nf.head).sub(f.head); _look.y = 0;
  if (_look.lengthSq() > 1e-5) gHead.rotation.y = Math.atan2(-_look.x, -_look.z);
  gBody.position.copy(_gp); gBody.position.y -= 0.22;
  for (let i = 0; i < 2; i++) {
    const h = f.hands[i];
    gHands[i].position.copy(h.p).add(L.origin);
    gHands[i].material.color.setHex(h.c ? 0xffd23f : 0x7fe3ff);
    if (h.c && !prevContact[i] && ghostT > 0.05) spawnRing(gHands[i].position, h.n);
    prevContact[i] = h.c;
  }
}

// ---------- Game state ----------
const loco = new Locomotion();
let cur = 0;
let needSpawn = true;
let state = 'ready'; // ready | running | done
let startTime = 0, finalTime = 0;
const headLocal = new THREE.Vector3(0, 1.6, 0);

function loadLesson(i) {
  cur = (i + lessons.length) % lessons.length;
  const L = lessons[cur];
  loco.boxes = L.boxes;
  needSpawn = true;
  state = 'ready';
  ghostT = 0;
  sfx.whoosh();
  if (!renderer.xr.isPresenting) placeDesktopCamera();
}

function respawn() {
  const L = lessons[cur];
  loco.respawn(L.spawn, 0, headLocal, EYE);
  state = 'ready';
  needSpawn = false;
}

function complete() {
  const L = lessons[cur];
  state = 'done';
  finalTime = (performance.now() - startTime) / 1000;
  const prev = best[L.title];
  if (prev == null || finalTime < prev) { best[L.title] = finalTime; saveBest(); }
  const star = finalTime <= L.par;
  drawLessonPanel(L);
  sfx.chime(star);
  const next = lessons[(cur + 1) % lessons.length];
  showToast(star ? `★ ${finalTime.toFixed(1)} s — under par!` : `Done in ${finalTime.toFixed(1)} s`,
    next.free ? 'Course complete! A for the Playground · B to retry' : (star ? 'Press A for the next lesson' : `Par is ${L.par} s · B to retry · A for next`), 5);
}

// ---------- XR controllers ----------
const grips = [0, 1].map((i) => {
  const g = renderer.xr.getControllerGrip(i);
  g.userData.src = null;
  g.addEventListener('connected', (e) => { g.userData.src = e.data; });
  g.addEventListener('disconnected', () => { g.userData.src = null; });
  dolly.add(g);
  return g;
});
const gripFor = (hand) => grips.find((g) => g.userData.src && g.userData.src.handedness === hand && g.userData.src.gamepad);
const prevButtons = { left: [], right: [] };
let turnReady = true;

function pressed(hand, idx) {
  const g = gripFor(hand);
  const b = g && g.userData.src.gamepad.buttons[idx];
  const now = !!(b && b.pressed);
  const was = !!prevButtons[hand][idx];
  prevButtons[hand][idx] = now;
  return now && !was;
}

function pulse(hand, strength, ms) {
  const g = gripFor(hand);
  const act = g && g.userData.src.gamepad.hapticActuators && g.userData.src.gamepad.hapticActuators[0];
  try { if (act) act.pulse(strength, ms); } catch (e) { /* no haptics */ }
}

const _q = new THREE.Quaternion();
const locals = [null, null];
let speedEMA = 0, watchTimer = 0;

function xrUpdate(dt, frame) {
  const ref = renderer.xr.getReferenceSpace();
  const pose = frame.getViewerPose(ref);
  if (!pose) return;
  const p = pose.transform.position;
  headLocal.set(p.x, p.y, p.z);

  const gl = gripFor('left'), gr = gripFor('right');
  locals[0] = gl && gl.visible ? gl.position : null;
  locals[1] = gr && gr.visible ? gr.position : null;

  if (needSpawn) respawn();

  // Buttons: A=4 / B=5 on the right, X=4 / Y=5 on the left, 3 = thumbstick press.
  if (pressed('right', 4)) loadLesson(cur + 1);
  if (pressed('left', 4)) loadLesson(cur - 1);
  if (pressed('right', 5) || pressed('left', 5)) { respawn(); sfx.whoosh(); }
  if (pressed('left', 3)) { ghostOn = !ghostOn; ghostT = 0; }
  if (pressed('right', 3)) toggleSlowMo();
  if (gr) {
    const ax = gr.userData.src.gamepad.axes[2] || 0;
    if (turnReady && Math.abs(ax) > 0.7) { loco.turn(ax > 0 ? -Math.PI / 4 : Math.PI / 4, headLocal); turnReady = false; }
    if (Math.abs(ax) < 0.3) turnReady = true;
  }

  if (needSpawn) respawn();
  loco.step(dt, headLocal, locals);
  const L = lessons[cur];

  for (const e of loco.events) {
    if (e.type === 'tap') {
      sfx.tap(e.speed, e.slip);
      pulse(e.hand === 0 ? 'left' : 'right', Math.min(1, 0.15 + e.speed * 0.12), 25);
      spawnMark(e.at, e.normal, e.speed);
      if (state === 'ready' && !L.free) { state = 'running'; startTime = performance.now(); }
    }
  }

  dolly.position.copy(loco.pos);
  dolly.rotation.y = loco.yaw;
  dolly.updateMatrixWorld();

  // Hands
  const srcGrips = [gl, gr];
  for (let i = 0; i < 2; i++) {
    const m = handMeshes[i];
    if (!locals[i]) { m.visible = false; continue; }
    m.visible = true;
    m.position.copy(loco.hands[i].vis);
    m.quaternion.copy(dolly.quaternion).multiply(_q.copy(srcGrips[i].quaternion));
    m.userData.mat.emissive.setHex(loco.hands[i].anchored ? 0x553311 : 0x000000);
  }

  // Goal / fall checks
  const h = loco.head;
  if (L.goal && state !== 'done' && h.x > L.goal.min.x && h.x < L.goal.max.x && h.y > L.goal.min.y && h.y < L.goal.max.y && h.z > L.goal.min.z && h.z < L.goal.max.z) {
    if (state === 'ready') startTime = performance.now();
    complete();
  }
  if (h.y < L.killY) { respawn(); showToast('Whoops!', 'Back to the start. B restarts any time.', 1.6); }

  // Watch
  speedEMA += (loco.vel.length() - speedEMA) * Math.min(1, dt * 8);
  watchTimer -= dt;
  if (watchTimer <= 0) { watchTimer = 0.1; drawWatch(); }
}

function drawWatch() {
  const t = state === 'running' ? (performance.now() - startTime) / 1000 : state === 'done' ? finalTime : 0;
  watch.draw((ctx, W, H) => {
    ctx.fillStyle = 'rgba(18, 28, 48, 0.92)';
    roundRect(ctx, 0, 0, W, H, 20); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText(`${speedEMA.toFixed(1)}`, 14, 50);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#9fb3cc';
    ctx.fillText('m/s', 14 + ctx.measureText('00.0').width * 2.2, 50);
    ctx.fillStyle = loco.lastLaunch >= 4.5 ? '#ffd23f' : '#ffb347';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`launch ${loco.lastLaunch.toFixed(1)}`, 14, 84);
    ctx.fillStyle = '#dfe8f5';
    const L = lessons[cur];
    ctx.fillText(L.free ? 'free play' : `${t.toFixed(1)} s`, 14, 110);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fb3cc';
    ctx.fillText(L.free ? 'PG' : `L${cur + 1}`, W - 14, 110);
  });
}

function toggleSlowMo() {
  ghostSpeed = ghostSpeed === 1 ? 0.4 : 1;
  showToast(ghostSpeed === 1 ? 'Ghost: normal speed' : 'Ghost: slow motion', 'Right stick click to switch', 1.6);
}

// ---------- Desktop preview (mouse look + WASD fly) ----------
let yawD = 0, pitchD = -0.25;
const keys = {};
function placeDesktopCamera() {
  const L = lessons[cur];
  dolly.position.copy(L.origin).add(new THREE.Vector3(4.5, 3.2, 6));
  dolly.rotation.set(0, 0, 0);
  camera.position.set(0, 0, 0);
  yawD = 0.32; pitchD = -0.22;
}
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyN') loadLesson(cur + 1);
  if (e.code === 'KeyP') loadLesson(cur - 1);
  if (e.code === 'KeyG') { ghostOn = !ghostOn; ghostT = 0; }
  if (e.code === 'KeyM') toggleSlowMo();
  if (/^Digit[0-9]$/.test(e.code)) loadLesson((+e.code.slice(5) + 9) % 10);
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
let dragging = false;
renderer.domElement.addEventListener('pointerdown', () => { dragging = true; });
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging || renderer.xr.isPresenting) return;
  yawD -= e.movementX * 0.004;
  pitchD = Math.max(-1.4, Math.min(1.4, pitchD - e.movementY * 0.004));
});
const _mv = new THREE.Vector3();
function desktopUpdate(dt) {
  camera.rotation.set(pitchD, yawD, 0);
  _mv.set((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0), (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0));
  if (_mv.lengthSq()) {
    _mv.normalize().multiplyScalar((keys.ShiftLeft ? 14 : 6) * dt).applyEuler(camera.rotation);
    dolly.position.add(_mv);
  }
  for (const m of handMeshes) m.visible = false;
}

// ---------- Main loop ----------
const clock = new THREE.Clock();
renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(clock.getDelta(), 1 / 30);
  if (renderer.xr.isPresenting && frame) xrUpdate(dt, frame);
  else desktopUpdate(dt);
  updateGhost(dt);
  updateMarks(dt);
  for (const L of lessons) if (L.ring) L.ring.rotation.y += dt * 0.8;
  if (toast.mesh.visible && performance.now() > toastUntil) toast.mesh.visible = false;
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Enter VR ----------
const btn = document.getElementById('enter-vr');
const status = document.getElementById('xr-status');
async function setupXR() {
  if (!navigator.xr) {
    status.textContent = window.isSecureContext ? 'WebXR is not available in this browser. Open this page in the Meta Quest Browser.' : 'This page needs HTTPS for VR. Use the https:// address on your Quest.';
    return;
  }
  const ok = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
  if (!ok) { status.textContent = 'VR is not supported here. Open this page in the Meta Quest Browser to play.'; return; }
  btn.disabled = false;
  status.textContent = 'Ready. Put on your headset and press Enter VR.';
}
btn.addEventListener('click', async () => {
  sfx.unlock();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    await renderer.xr.setSession(session);
  } catch (e) {
    status.textContent = 'Could not start VR: ' + e.message;
  }
});
renderer.xr.addEventListener('sessionstart', () => {
  document.body.classList.add('in-vr');
  camera.rotation.set(0, 0, 0);
  needSpawn = true;
  showToast('Knuckle Run', 'Raise your hands, read the board on your left, copy the ghost.', 5);
  ghostT = 0;
});
renderer.xr.addEventListener('sessionend', () => {
  document.body.classList.remove('in-vr');
  placeDesktopCamera();
});
setupXR();
placeDesktopCamera();
loadLesson(0);
renderer.xr.addEventListener('sessionstart', () => sfx.unlock());

// Hooks for automated testing.
window.game = { THREE, loco, lessons, loadLesson, get cur() { return cur; }, respawn, headLocal, LESSONS, renderer, scene, camera, dolly, ghost, rings, marks, spawnMark, toggleSlowMo, get ghostSpeed() { return ghostSpeed; } };
