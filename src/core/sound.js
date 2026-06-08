// 轻量音效引擎 —— 纯 Web Audio 合成，无需任何音频素材文件
let ctx = null;
let muted = localStorage.getItem('ddz_muted') === '1';

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function isMuted() {
  return muted;
}
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('ddz_muted', muted ? '1' : '0');
  return muted;
}
// 首个用户手势时调用，解锁音频上下文
export function unlockAudio() {
  ac();
}

function now() {
  return ac() ? ctx.currentTime : 0;
}

// 单个音 + ADSR + 可选滑音
function tone({ freq, dur = 0.18, type = 'sine', gain = 0.18, attack = 0.005, slideTo, delay = 0 }) {
  const c = ac();
  if (!c || muted) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// 噪声脉冲（拍牌/爆炸）
function noise({ dur = 0.12, gain = 0.25, filter = 1800, type = 'lowpass', delay = 0 }) {
  const c = ac();
  if (!c || muted) return;
  const t = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = filter;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export const sfx = {
  card() {
    noise({ dur: 0.07, gain: 0.18, filter: 3000, type: 'bandpass' });
    tone({ freq: 320, dur: 0.05, type: 'square', gain: 0.05 });
  },
  deal() {
    for (let i = 0; i < 5; i++) noise({ dur: 0.05, gain: 0.12, filter: 2600, type: 'bandpass', delay: i * 0.08 });
  },
  pass() {
    tone({ freq: 240, dur: 0.12, type: 'sine', gain: 0.12, slideTo: 180 });
  },
  bid() {
    tone({ freq: 440, dur: 0.1, type: 'triangle', gain: 0.14 });
    tone({ freq: 660, dur: 0.12, type: 'triangle', gain: 0.12, delay: 0.08 });
  },
  bomb() {
    noise({ dur: 0.4, gain: 0.4, filter: 900, type: 'lowpass' });
    tone({ freq: 180, dur: 0.45, type: 'sawtooth', gain: 0.22, slideTo: 50 });
  },
  rocket() {
    noise({ dur: 0.5, gain: 0.45, filter: 1200, type: 'lowpass' });
    tone({ freq: 700, dur: 0.5, type: 'sawtooth', gain: 0.2, slideTo: 90 });
    tone({ freq: 300, dur: 0.5, type: 'square', gain: 0.15, slideTo: 60, delay: 0.05 });
  },
  yourTurn() {
    tone({ freq: 880, dur: 0.12, type: 'sine', gain: 0.1 });
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.22, type: 'triangle', gain: 0.16, delay: i * 0.1 }));
  },
  lose() {
    [440, 370, 294, 220].forEach((f, i) => tone({ freq: f, dur: 0.24, type: 'sine', gain: 0.15, delay: i * 0.12 }));
  },
};
