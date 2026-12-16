import { FluidSim } from './fluid.js';
import { createHandTracker } from './hands.js';

const $ = (id) => document.getElementById(id);

const canvas = $('fluid');
const intro = $('intro');
const statusEl = $('status');
const statusText = $('statusText');
const btnStartCam = $('btnStartCam');
const btnStartMouse = $('btnStartMouse');
const btnCam = $('btnCam');
const btnClear = $('btnClear');
const video = $('video');
const pip = $('pip');
const toastEl = $('toast');
const cursorLayer = $('cursors');

let sim;
try {
  sim = new FluidSim(canvas);
} catch (err) {
  console.error(err);
  const fatal = $('fatal');
  const msg = $('fatalMsg');
  if (err && err.message === 'NO_WEBGL2') msg.textContent = '当前浏览器不支持 WebGL2。请使用较新的 Chrome / Edge / Firefox 桌面浏览器打开，并确认已开启硬件加速。';
  else if (err && err.message === 'NO_FLOAT_FBO') msg.textContent = '当前显卡驱动不支持浮点渲染目标（EXT_color_buffer_float）。请更新显卡驱动，或在浏览器设置中开启硬件加速后重试。';
  else msg.textContent = '流体引擎初始化失败：' + (err && err.message ? err.message : err);
  fatal.hidden = false;
  throw err;
}

const F = sim.config.SPLAT_FORCE;

/* ---------------- 颜色 ---------------- */
function hsvToRgb(h, s, v) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const cssColor = (hue, s = 0.75, v = 1) => {
  const c = hsvToRgb(hue, s, v).map((x) => Math.round(x * 255));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

let hueClock = Math.random();
let ambientHue = Math.random();
let lastActivity = performance.now();

/* ---------------- 喷发 ---------------- */
function emitBurst(x, y, hue) {
  const base = hsvToRgb(hue, 0.85, 1);
  const n = 10;
  const spin = Math.random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = spin + (i / n) * Math.PI * 2;
    const ox = Math.cos(a);
    const oy = Math.sin(a);
    const speed = 0.026 + Math.random() * 0.014;
    sim.splat(x + ox * 0.006, y + oy * 0.006, ox * speed * F, oy * speed * F, scale(base, 0.42));
  }
  sim.splat(x, y, 0, 0, scale(hsvToRgb((hue + 0.08) % 1, 0.6, 1), 1.5));
}

function ambientSplat() {
  const x = 0.15 + Math.random() * 0.7;
  const y = 0.15 + Math.random() * 0.7;
  ambientHue = (ambientHue + 0.11 + Math.random() * 0.1) % 1;
  const a = Math.random() * Math.PI * 2;
  const s = 0.012 + Math.random() * 0.01;
  sim.splat(x, y, Math.cos(a) * s * F, Math.sin(a) * s * F, scale(hsvToRgb(ambientHue, 0.8, 1), 0.26));
  const x2 = x + Math.cos(a + 1.6) * 0.05;
  const y2 = y + Math.sin(a + 1.6) * 0.05;
  sim.splat(x2, y2, Math.cos(a + 2.4) * s * F, Math.sin(a + 2.4) * s * F, scale(hsvToRgb((ambientHue + 0.1) % 1, 0.8, 1), 0.15));
}

/* ---------------- 鼠标 / 触摸 ---------------- */
const pointers = new Map();

window.addEventListener('pointerdown', (e) => {
  if (e.target.closest && e.target.closest('button')) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  lastActivity = performance.now();
  const x = e.clientX / window.innerWidth;
  const y = 1 - e.clientY / window.innerHeight;
  const hue = Math.random();
  pointers.set(e.pointerId, { x, y, hue, mouse: e.pointerType === 'mouse' });
  emitBurst(x, y, hue);
}, { passive: true });

window.addEventListener('pointermove', (e) => {
  lastActivity = performance.now();
  const x = e.clientX / window.innerWidth;
  const y = 1 - e.clientY / window.innerHeight;
  let p = pointers.get(e.pointerId);
  if (!p) {
    if (e.pointerType !== 'mouse') return;
    p = { x, y, hue: hueClock, mouse: true };
    pointers.set(e.pointerId, p);
    return;
  }
  const dx = x - p.x;
  const dy = y - p.y;
  p.x = x;
  p.y = y;
  if (Math.abs(dx) + Math.abs(dy) < 0.0005) return;
  const color = scale(hsvToRgb(p.hue, 0.85, 1), 0.34);
  sim.splat(x, y, dx * F * 0.95, dy * F * 0.95, color);
}, { passive: true });

const releasePointer = (e) => { pointers.delete(e.pointerId); };
window.addEventListener('pointerup', releasePointer);
window.addEventListener('pointercancel', releasePointer);

window.addEventListener('keydown', (e) => {
  if (e.key === 'c' || e.key === 'C') sim.clear();
});

/* ---------------- 状态栏 / Toast ---------------- */
let busy = false;
let lastStatusAt = 0;
let lastStatusText = '';

function setBusyStatus(text) {
  busy = true;
  statusEl.dataset.mode = 'wait';
  statusText.textContent = text;
  lastStatusText = text;
}

function updateStatus(now, force = false) {
  if (busy) return;
  if (!force && now - lastStatusAt < 250) return;
  lastStatusAt = now;
  let text;
  let mode;
  if (!started) {
    text = '待机 · 点击下方按钮开始';
    mode = 'idle';
  } else if (cameraActive) {
    if (tracks.length > 0) {
      text = `追踪中 · ${tracks.length} 只手`;
      mode = 'live';
    } else {
      text = '摄像头已开启 · 举起手试试';
      mode = 'wait';
    }
  } else {
    text = '鼠标模式';
    mode = 'idle';
  }
  if (text !== lastStatusText) {
    lastStatusText = text;
    statusText.textContent = text;
    statusEl.dataset.mode = mode;
  }
}

let toastTimer = 0;
function toast(msg, ms = 3400) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

/* ---------------- 摄像头与手部追踪 ---------------- */
let stream = null;
let landmarker = null;
let cameraActive = false;
let cameraStarting = false;
let started = false;

async function enableCamera() {
  if (cameraActive) return true;
  if (cameraStarting) return false;
  cameraStarting = true;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw Object.assign(new Error('NO_API'), { name: 'NotFoundError' });
    }
    setBusyStatus('正在请求摄像头权限…');
    if (!stream) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      video.srcObject = stream;
      await new Promise((resolve) => {
        if (video.readyState >= 1) resolve();
        else video.onloadedmetadata = () => resolve();
      });
      await video.play();
    }
    pip.classList.add('on');
    if (!landmarker) {
      setBusyStatus('正在加载手部追踪模型…');
      landmarker = await createHandTracker();
    }
    cameraActive = true;
    busy = false;
    updateStatus(performance.now(), true);
    return true;
  } catch (err) {
    console.warn('enableCamera failed:', err);
    busy = false;
    cameraActive = false;
    pip.classList.remove('on');
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    }
    let msg = '摄像头开启失败，先用鼠标玩吧';
    if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) msg = '没有获得摄像头权限，先用鼠标玩吧';
    else if (err && err.name === 'NotFoundError') msg = '没找到可用的摄像头，先用鼠标玩吧';
    else if (err && err.message === 'MODEL_LOAD_FAILED') msg = '手部追踪模型加载失败，先用鼠标玩吧';
    toast(msg, 4200);
    updateStatus(performance.now(), true);
    return false;
  } finally {
    cameraStarting = false;
  }
}

/* ---------------- 手部轨迹 → 流体 ---------------- */
const tracks = [];

function makeCursorEl(hue) {
  const el = document.createElement('div');
  el.className = 'cursor';
  el.style.setProperty('--glow', cssColor(hue, 0.7, 1));
  cursorLayer.appendChild(el);
  return el;
}

function updateCursor(t, x, y, pinching) {
  t.el.style.transform = `translate3d(${(x * window.innerWidth).toFixed(1)}px, ${((1 - y) * window.innerHeight).toFixed(1)}px, 0)`;
  t.el.classList.add('on');
  t.el.classList.toggle('pinch', pinching);
}

function createTrack(d) {
  const hue = Math.random();
  const t = {
    x: d.x, y: d.y, vx: 0, vy: 0, hue,
    pinching: false, lastSeen: performance.now(),
    el: makeCursorEl(hue),
  };
  tracks.push(t);
  updateCursor(t, d.x, d.y, false);
  sim.splat(d.x, d.y, 0, 0, scale(hsvToRgb(hue, 0.8, 1), 0.8));
  return t;
}

function updateTrack(t, d, dt) {
  const now = performance.now();
  const dx = d.x - t.x;
  const dy = d.y - t.y;
  const travel = Math.hypot(dx, dy);
  const reacquired = !t.seen || travel > 0.16;
  t.vx = reacquired || travel < 0.0012 ? 0 : dx;
  t.vy = reacquired || travel < 0.0012 ? 0 : dy;
  t.x = d.x;
  t.y = d.y;
  t.lastSeen = now;
  t.seen = true;
  t.hue = (t.hue + dt * 0.05) % 1;
  t.el.style.setProperty('--glow', cssColor(t.hue, 0.7, 1));

  const roam = Math.min(travel / 0.012, 1);
  const color = scale(hsvToRgb(t.hue, 0.85, 1), 0.1 + roam * 0.26);
  sim.splat(d.x, d.y, t.vx * F * 1.35, t.vy * F * 1.35, color);

  if (!t.pinching && d.pinch < 0.42) {
    t.pinching = true;
    emitBurst(d.x, d.y, (t.hue + 0.5) % 1);
  } else if (t.pinching && d.pinch > 0.6) {
    t.pinching = false;
  }
  updateCursor(t, d.x, d.y, d.pinch < 0.55);
}

function removeTrack(index) {
  const t = tracks[index];
  t.el.remove();
  tracks.splice(index, 1);
}

function toCanvasUv(vx, vy) {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const va = vw / vh;
  const ca = window.innerWidth / window.innerHeight;
  let x = vx;
  let y = vy;
  if (va > ca) {
    const vis = ca / va;
    x = (x - (1 - vis) / 2) / vis;
  } else {
    const vis = va / ca;
    y = (y - (1 - vis) / 2) / vis;
  }
  x = 1 - x;
  return { x, y: 1 - y };
}

function handleHands(result, dt) {
  const now = performance.now();
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const va = vw / vh;

  const detections = [];
  if (result && result.landmarks) {
    for (const lm of result.landmarks) {
      const tip = toCanvasUv(lm[8].x, lm[8].y);
      const palm = Math.hypot((lm[9].x - lm[0].x) * va, lm[9].y - lm[0].y) || 1e-6;
      const pinchDist = Math.hypot((lm[4].x - lm[8].x) * va, lm[4].y - lm[8].y);
      detections.push({ x: tip.x, y: tip.y, pinch: pinchDist / palm });
    }
  }
  if (detections.length > 0) lastActivity = now;

  const used = new Set();
  for (const d of detections) {
    let best = null;
    let bestDist = 0.24;
    for (const t of tracks) {
      if (used.has(t)) continue;
      const dist = Math.hypot(d.x - t.x, d.y - t.y);
      if (dist < bestDist) {
        best = t;
        bestDist = dist;
      }
    }
    if (best) {
      used.add(best);
      updateTrack(best, d, dt);
    } else {
      used.add(createTrack(d));
    }
  }
  for (let i = tracks.length - 1; i >= 0; i--) {
    const t = tracks[i];
    if (used.has(t)) continue;
    if (now - t.lastSeen > 140) {
      removeTrack(i);
    } else {
      t.seen = false;
      t.el.classList.remove('on');
    }
  }
}

/* ---------------- 按钮 ---------------- */
function enterMouseMode() {
  started = true;
  intro.classList.add('hidden');
  btnCam.hidden = false;
  updateStatus(performance.now(), true);
}

btnStartMouse.addEventListener('click', () => {
  enterMouseMode();
  toast('拖动画面搅动流体，点击任意处喷发颜色', 3600);
});

btnStartCam.addEventListener('click', async () => {
  if (cameraStarting) return;
  btnStartCam.disabled = true;
  btnStartMouse.disabled = true;
  const original = btnStartCam.textContent;
  btnStartCam.textContent = '正在准备摄像头…';
  const ok = await enableCamera();
  btnStartCam.disabled = false;
  btnStartMouse.disabled = false;
  if (ok) {
    started = true;
    intro.classList.add('hidden');
    btnCam.hidden = true;
    toast('举起食指搅动流体，拇指和食指捏合喷发颜色', 4200);
  } else {
    btnStartCam.textContent = original;
    if (!started) enterMouseMode();
  }
});

btnCam.addEventListener('click', async () => {
  const ok = await enableCamera();
  if (ok) {
    btnCam.hidden = true;
    toast('摄像头已开启，举起手试试', 3200);
  }
});

btnClear.addEventListener('click', () => {
  sim.clear();
});

/* ---------------- 主循环 ---------------- */
if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
  try {
    new EventSource('/__events');
  } catch {}
}

let lastTime = performance.now();
let elapsed = 0;
let lastVideoTime = -1;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 1 / 30);
  elapsed += dt;
  hueClock = (hueClock + dt * 0.045) % 1;

  sim.resize();

  if (cameraActive && landmarker && video.readyState >= 2) {
    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      try {
        const result = landmarker.detectForVideo(video, now);
        handleHands(result, dt);
      } catch (err) {
        console.warn('detectForVideo failed:', err);
      }
    }
  }

  updateStatus(now);

  if (now - lastActivity > 2200 && Math.random() < dt * 1.3) {
    ambientSplat();
  }

  sim.step(dt);
  sim.render(elapsed);
}

requestAnimationFrame(frame);
