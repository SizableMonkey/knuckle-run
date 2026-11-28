// Tiny procedural sound effects (no audio files needed).
let ac = null, noise = null;

export function unlock() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noise = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  } catch (e) { ac = null; }
}

// Hand slap. Louder for faster hands; ice sounds brighter.
export function tap(speed, slip = 0) {
  if (!ac) return;
  const vol = Math.min(0.5, 0.05 + speed * 0.06);
  if (vol < 0.06) return;
  const t = ac.currentTime;
  const src = ac.createBufferSource(); src.buffer = noise;
  const f = ac.createBiquadFilter(); f.type = 'bandpass';
  f.frequency.value = slip > 0 ? 3200 : 700 + Math.random() * 300; f.Q.value = 1.2;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t); src.stop(t + 0.1);
}

function tone(freq, start, dur, vol = 0.18, type = 'sine') {
  const o = ac.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  o.connect(g).connect(ac.destination);
  o.start(start); o.stop(start + dur + 0.05);
}

export function chime(star) {
  if (!ac) return;
  const t = ac.currentTime;
  tone(660, t, 0.25); tone(880, t + 0.12, 0.3);
  if (star) tone(1320, t + 0.26, 0.45, 0.15, 'triangle');
}

export function whoosh() {
  if (!ac) return;
  const t = ac.currentTime;
  tone(300, t, 0.25, 0.12, 'triangle');
  tone(200, t + 0.08, 0.3, 0.1, 'triangle');
}
