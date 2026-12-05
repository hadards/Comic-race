// Hand-drawn comic textures, painted on canvases at load time.
import * as THREE from 'three';
import { INK } from '../src/config.js';

let seed = 7;
export const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let aniso = 8;
export const setAnisotropy = (a) => { aniso = a; };

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'round';
  return [c, g];
}

export function toTexture(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// A wobbly pen stroke
function ink(g, x1, y1, x2, y2, wobble = 1.5) {
  g.beginPath();
  g.moveTo(x1 + (rand() - 0.5) * wobble, y1 + (rand() - 0.5) * wobble);
  g.quadraticCurveTo((x1 + x2) / 2 + (rand() - 0.5) * wobble * 2, (y1 + y2) / 2 + (rand() - 0.5) * wobble * 2,
    x2 + (rand() - 0.5) * wobble, y2 + (rand() - 0.5) * wobble);
  g.stroke();
}
function inkRect(g, x, y, w, h, width = 6) {
  g.strokeStyle = INK; g.lineWidth = width;
  ink(g, x, y, x + w, y); ink(g, x + w, y, x + w, y + h); ink(g, x + w, y + h, x, y + h); ink(g, x, y + h, x, y);
}
function blob(g, x, y, r, fill) {
  g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}
function bricks(g, w, h) {
  g.strokeStyle = 'rgba(43,33,24,0.14)'; g.lineWidth = 2;
  for (let y = 14; y < h; y += 16) for (let x = (y / 16) % 2 ? 0 : 20; x < w; x += 44) ink(g, x, y, x + 22, y, 1);
}
function flowerBox(g, x, y, w) {
  for (let i = 0; i < 9; i++) blob(g, x + 8 + (i * (w - 16)) / 8, y - 6 - rand() * 6, 7, '#5aa84a');
  for (let i = 0; i < 7; i++) blob(g, x + 12 + (i * (w - 24)) / 6, y - 10 - rand() * 8, 6, ['#e8453c', '#f28ab2', '#ffd23f'][i % 3]);
  g.fillStyle = '#9b5b3a'; g.fillRect(x, y, w, 16);
  inkRect(g, x, y, w, 16, 4);
}
function windowPane(g, x, y, w, h, curtains) {
  g.fillStyle = '#a9d8ef'; g.fillRect(x, y, w, h);
  if (curtains) {
    g.fillStyle = '#fff8ea';
    for (const side of [0, 1]) {
      const sx = side ? x + w : x, dir = side ? -1 : 1;
      g.beginPath(); g.moveTo(sx, y); g.lineTo(sx + dir * w * 0.32, y); g.quadraticCurveTo(sx + dir * w * 0.12, y + h * 0.55, sx + dir * w * 0.2, y + h);
      g.lineTo(sx, y + h); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(43,33,24,0.5)'; g.lineWidth = 3; g.stroke();
    }
  }
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 7;
  ink(g, x + w * 0.35, y + h * 0.55, x + w * 0.6, y + h * 0.2, 2);
  inkRect(g, x, y, w, h, 7);
  g.lineWidth = 4; ink(g, x + w / 2, y, x + w / 2, y + h); ink(g, x, y + h * 0.42, x + w, y + h * 0.42);
  g.lineWidth = 9; ink(g, x - 8, y + h + 5, x + w + 8, y + h + 5, 1);
}

const DOORS = ['#2f6f9e', '#3d7a4a', '#a8342c', '#2b2b2b', '#6b4a8a'];

// Ground floor, 8 m wide x 3 m tall: a front door bay and a window bay with a flower box
export function groundFloor(wall, variant) {
  const [c, g] = canvas(512, 192);
  g.fillStyle = wall; g.fillRect(0, 0, 512, 192);
  bricks(g, 512, 192);
  g.fillStyle = 'rgba(43,33,24,0.18)'; g.fillRect(0, 172, 512, 20); // plinth
  const dx = 92, dw = 72, dy = 48;
  g.fillStyle = DOORS[variant % DOORS.length]; g.fillRect(dx, dy, dw, 192 - dy);
  inkRect(g, dx, dy, dw, 192 - dy, 7);
  g.fillStyle = '#a9d8ef'; g.fillRect(dx + 16, dy + 14, dw - 32, 34); inkRect(g, dx + 16, dy + 14, dw - 32, 34, 4);
  g.lineWidth = 4; inkRect(g, dx + 14, dy + 64, dw - 28, 52, 4);
  blob(g, dx + dw - 12, dy + 92, 5, '#ffd23f');
  g.fillStyle = '#c9b8a0'; g.fillRect(dx - 12, 182, dw + 24, 10); inkRect(g, dx - 12, 182, dw + 24, 10, 4); // doorstep
  g.fillStyle = '#ffd23f'; g.fillRect(dx + dw + 14, dy + 10, 18, 12); inkRect(g, dx + dw + 14, dy + 10, 18, 12, 3); // house number
  windowPane(g, 300, 40, 150, 100, variant % 2 === 0);
  flowerBox(g, 292, 150, 166);
  return toTexture(c, true);
}

// Upper floor, 8 m wide x 3 m tall: two windows, one with curtains, one with a plant
export function upperFloor(wall) {
  const [c, g] = canvas(512, 192);
  g.fillStyle = wall; g.fillRect(0, 0, 512, 192);
  bricks(g, 512, 192);
  windowPane(g, 64, 36, 128, 108, true);
  windowPane(g, 320, 36, 128, 108, false);
  g.fillStyle = '#c8653d'; g.fillRect(366, 112, 36, 30); inkRect(g, 366, 112, 36, 30, 4);
  for (let i = 0; i < 6; i++) blob(g, 372 + i * 5, 104 - rand() * 14, 9, '#5aa84a');
  g.strokeStyle = 'rgba(43,33,24,0.45)'; g.lineWidth = 4; ink(g, 0, 189, 512, 189, 1);
  return toTexture(c, true);
}

// Clay roof tiles, 2 m wide x 1 m tall
export function roofTiles(base) {
  const [c, g] = canvas(256, 128);
  g.fillStyle = base; g.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 4; row++) {
    const y = row * 32 + 32;
    for (let x = row % 2 ? -16 : 0; x < 256; x += 32) {
      g.fillStyle = `rgba(0,0,0,${0.05 + rand() * 0.1})`;
      g.beginPath(); g.arc(x + 16, y - 16, 15, 0, Math.PI); g.fill();
      g.strokeStyle = 'rgba(43,33,24,0.6)'; g.lineWidth = 3;
      g.beginPath(); g.arc(x + 16, y - 16, 15, 0.1, Math.PI - 0.1); g.stroke();
    }
  }
  return toTexture(c, true);
}

// ---------- sprites (drawn with feet at the bottom center) ----------
function sprite(w, h, draw) {
  const [c, g] = canvas(w, h);
  draw(g);
  return toTexture(c);
}

// leaf, light and dot colors: green with apples by default, or autumn shades
export const treeSprite = (leaf = '#4f9a3f', light = '#79c25f', dots = '#e8453c') => sprite(256, 320, (g) => {
  g.lineWidth = 8; g.strokeStyle = INK;
  g.fillStyle = '#8a5a3a'; g.fillRect(112, 190, 32, 126); g.strokeRect(112, 190, 32, 126);
  const blobs = [[128, 104, 80], [68, 146, 56], [188, 146, 56], [128, 172, 62], [92, 92, 44], [168, 96, 44]];
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
  for (const [x, y, r] of blobs) blob(g, x, y, r - 3, leaf);
  for (const [x, y, r] of blobs) blob(g, x - r * 0.3, y - r * 0.32, r * 0.38, light);
  for (let i = 0; i < 6; i++) blob(g, 60 + rand() * 136, 70 + rand() * 120, 6, dots); // apples, or a few odd-colored leaves
});

export const lampSprite = () => sprite(96, 384, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  g.fillStyle = '#3b4a52'; g.fillRect(42, 70, 12, 300); g.strokeRect(42, 70, 12, 300);
  g.fillRect(30, 352, 36, 28); g.strokeRect(30, 352, 36, 28);
  g.beginPath(); g.moveTo(20, 70); g.lineTo(76, 70); g.lineTo(64, 22); g.lineTo(32, 22); g.closePath();
  g.fillStyle = '#3b4a52'; g.fill(); g.stroke();
  g.fillStyle = '#fff3b0'; g.fillRect(34, 40, 28, 26); g.strokeRect(34, 40, 28, 26);
  blob(g, 48, 14, 8, '#3b4a52'); g.beginPath(); g.arc(48, 14, 8, 0, Math.PI * 2); g.stroke();
});

export const bikeSprite = (frame) => sprite(256, 160, (g) => {
  g.lineWidth = 7; g.strokeStyle = INK;
  for (const x of [58, 196]) { g.beginPath(); g.arc(x, 110, 44, 0, Math.PI * 2); g.stroke(); g.lineWidth = 2; for (let a = 0; a < 6; a++) ink(g, x, 110, x + Math.cos(a) * 42, 110 + Math.sin(a) * 42, 0); g.lineWidth = 7; }
  g.strokeStyle = frame; g.lineWidth = 9;
  g.beginPath(); g.moveTo(58, 110); g.lineTo(110, 60); g.lineTo(176, 60); g.lineTo(196, 110); g.moveTo(110, 60); g.lineTo(130, 110); g.lineTo(58, 110); g.moveTo(130, 110); g.lineTo(176, 60); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 7;
  ink(g, 176, 60, 170, 30, 0); ink(g, 156, 28, 186, 30, 0); // handlebar
  g.fillStyle = '#2b2118'; g.fillRect(92, 44, 34, 10); // saddle
  g.fillStyle = '#9b6b3a'; g.fillRect(196, 50, 46, 30); g.strokeRect(196, 50, 46, 30); // front crate, very Dutch
});

export const binSprite = (color) => sprite(96, 128, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK; g.fillStyle = color;
  g.beginPath(); g.moveTo(14, 26); g.lineTo(82, 26); g.lineTo(76, 116); g.lineTo(20, 116); g.closePath(); g.fill(); g.stroke();
  g.fillRect(8, 12, 80, 16); g.strokeRect(8, 12, 80, 16);
  blob(g, 26, 118, 9, '#2b2118'); blob(g, 70, 118, 9, '#2b2118');
});

export const tulipSprite = () => sprite(192, 112, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  for (let i = 0; i < 9; i++) {
    const x = 22 + i * 18.5, top = 26 + rand() * 18;
    g.strokeStyle = '#3d8a3a'; g.lineWidth = 4; ink(g, x, 70, x, top + 10, 2);
    g.fillStyle = ['#e8453c', '#ffd23f', '#f28ab2', '#ff8a3d'][i % 4];
    g.beginPath(); g.moveTo(x - 9, top); g.lineTo(x - 4, top + 6); g.lineTo(x, top - 2); g.lineTo(x + 4, top + 6); g.lineTo(x + 9, top); g.lineTo(x + 8, top + 16); g.lineTo(x - 8, top + 16); g.closePath();
    g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
  }
  g.fillStyle = '#b06a42'; g.fillRect(8, 66, 176, 40); g.lineWidth = 6; g.strokeStyle = INK; g.strokeRect(8, 66, 176, 40);
});

export const cloudSprite = () => sprite(512, 256, (g) => {
  const puffs = [[150, 150, 70], [240, 110, 90], [340, 140, 75], [420, 165, 50], [90, 175, 45]];
  g.lineWidth = 9; g.strokeStyle = INK;
  for (const [x, y, r] of puffs) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
  for (const [x, y, r] of puffs) blob(g, x, y, r - 4, '#ffffff');
  g.fillStyle = '#ffffff'; g.fillRect(90, 175, 330, 40);
  for (const [x, y, r] of puffs) blob(g, x - r * 0.25, y - r * 0.3, r * 0.3, '#eef6fb');
});

export const sunSprite = () => sprite(256, 256, (g) => {
  g.lineWidth = 8; g.strokeStyle = INK;
  for (let a = 0; a < 12; a++) {
    const c = Math.cos(a * Math.PI / 6), s = Math.sin(a * Math.PI / 6);
    g.fillStyle = '#ffb627';
    g.beginPath(); g.moveTo(128 + c * 74, 128 + s * 74); g.lineTo(128 + Math.cos(a * Math.PI / 6 + 0.18) * 120, 128 + Math.sin(a * Math.PI / 6 + 0.18) * 120);
    g.lineTo(128 + Math.cos(a * Math.PI / 6 + 0.36) * 74, 128 + Math.sin(a * Math.PI / 6 + 0.36) * 74); g.closePath(); g.fill(); g.stroke();
  }
  blob(g, 128, 128, 70, '#ffd23f'); g.beginPath(); g.arc(128, 128, 70, 0, Math.PI * 2); g.stroke();
  blob(g, 104, 104, 18, '#fff0a0');
});

// A generic passenger plane on approach to the airport next door (no airline markings)
export const planeSprite = () => sprite(512, 192, (g) => {
  g.lineWidth = 8; g.strokeStyle = INK;
  g.fillStyle = '#dfe7ee'; g.beginPath(); g.moveTo(170, 96); g.lineTo(250, 170); g.lineTo(290, 170); g.lineTo(260, 96); g.closePath(); g.fill(); g.stroke(); // wing
  g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(250, 92, 210, 34, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#dfe7ee'; g.beginPath(); g.moveTo(60, 80); g.lineTo(30, 20); g.lineTo(70, 20); g.lineTo(120, 74); g.closePath(); g.fill(); g.stroke(); // tail
  g.fillStyle = '#2f6fd6'; g.fillRect(60, 96, 360, 10);
  for (let x = 140; x < 400; x += 26) { blob(g, x, 84, 7, '#a9d8ef'); g.lineWidth = 3; g.beginPath(); g.arc(x, 84, 7, 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = '#a9d8ef'; g.beginPath(); g.ellipse(430, 82, 22, 12, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.stroke();
});

export const blobShadow = () => sprite(128, 128, (g) => {
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(43,33,24,0.45)'); grad.addColorStop(1, 'rgba(43,33,24,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
});

export function bubble(text, thought) {
  const [c, g] = canvas(512, 256);
  // Shrink the lettering until it fits; very long lines wrap onto two lines
  let size = 56, lines = [text];
  const fit = () => { g.font = `${size}px "Chewy", sans-serif`; return Math.max(...lines.map((l) => g.measureText(l).width)) <= 420; };
  while (!fit() && size > 40) size -= 2;
  if (!fit()) {
    const words = text.split(' '), mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    size = 46;
    while (!fit() && size > 26) size -= 2;
  }
  const w = Math.min(480, Math.max(...lines.map((l) => g.measureText(l).width)) + 70), x = (512 - w) / 2;
  g.lineWidth = 8; g.strokeStyle = INK; g.fillStyle = '#ffffff';
  g.beginPath(); g.roundRect(x, 20, w, 130, 60); g.fill(); g.stroke();
  if (thought) {
    for (const [cx, cy, r] of [[230, 180, 18], [210, 215, 11], [196, 240, 6]]) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.stroke(); }
  } else {
    g.beginPath(); g.moveTo(225, 145); g.lineTo(205, 230); g.lineTo(270, 146); g.fill(); g.stroke();
    g.fillRect(222, 138, 52, 14);
  }
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, 256, 88 + (i - (lines.length - 1) / 2) * size * 1.05));
  return toTexture(c);
}

export function skyTexture() {
  const [c, g] = canvas(4, 512);
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#5fb3e8'); grad.addColorStop(0.55, '#a8daf3'); grad.addColorStop(1, '#eef7fb');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 512);
  return toTexture(c);
}

// ---------- things on the race road ----------
export const coneSprite = () => sprite(96, 128, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  g.fillStyle = '#ff7a1a'; g.beginPath(); g.moveTo(48, 10); g.lineTo(76, 108); g.lineTo(20, 108); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(37, 48); g.lineTo(59, 48); g.lineTo(64, 68); g.lineTo(32, 68); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#ff7a1a'; g.fillRect(8, 106, 80, 14); g.strokeRect(8, 106, 80, 14);
});

export const boostSprite = () => sprite(128, 128, (g) => {
  g.lineWidth = 7; g.strokeStyle = INK;
  blob(g, 64, 64, 56, '#fff3b0'); g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#ffd23f';
  g.beginPath(); g.moveTo(72, 14); g.lineTo(34, 72); g.lineTo(60, 72); g.lineTo(52, 114); g.lineTo(94, 52); g.lineTo(68, 52); g.closePath(); g.fill(); g.stroke();
});

// Seen from above, laid flat on the street
export const puddleTexture = () => sprite(256, 160, (g) => {
  g.lineWidth = 7; g.strokeStyle = INK; g.fillStyle = '#6fb6e8';
  g.beginPath(); g.ellipse(128, 80, 116, 66, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  blob(g, 92, 62, 22, '#a9d8f5'); blob(g, 162, 98, 12, '#a9d8f5');
});

// ---------- challenges: stars to collect, tennis balls to throw, barriers to jump ----------
export const starSprite = () => sprite(128, 128, (g) => {
  g.lineWidth = 8; g.strokeStyle = INK; g.fillStyle = '#ffd23f';
  g.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 25 : 56, a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(64 + Math.cos(a) * r, 70 + Math.sin(a) * r); }
  g.closePath(); g.fill(); g.stroke();
  blob(g, 52, 54, 8, '#fff7c9');
});

function tennisBall(g, x, y, r) {
  g.lineWidth = Math.max(4, r * 0.16); g.strokeStyle = INK;
  blob(g, x, y, r, '#d7ef3f'); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  g.save(); g.beginPath(); g.arc(x, y, r - 2, 0, Math.PI * 2); g.clip();
  g.strokeStyle = '#ffffff'; g.lineWidth = r * 0.14;
  g.beginPath(); g.arc(x - r * 1.3, y, r, -0.95, 0.95); g.stroke();
  g.beginPath(); g.arc(x + r * 1.3, y, r, Math.PI - 0.95, Math.PI + 0.95); g.stroke();
  g.restore();
}
export const ballSprite = () => sprite(64, 64, (g) => tennisBall(g, 32, 32, 26));
// A little pile of three, to pick up
export const ballsSprite = () => sprite(160, 128, (g) => { tennisBall(g, 48, 90, 32); tennisBall(g, 112, 90, 32); tennisBall(g, 80, 40, 32); });

// Roadworks barrier across all three lanes: jump it!
export const barrierSprite = () => sprite(1024, 192, (g) => {
  g.strokeStyle = INK; g.lineWidth = 14;
  for (const x of [130, 512, 894]) { ink(g, x, 70, x - 36, 186, 1); ink(g, x, 70, x + 36, 186, 1); }
  g.save(); g.beginPath(); g.rect(14, 66, 996, 60); g.clip();
  g.fillStyle = '#ffffff'; g.fillRect(14, 66, 996, 60);
  g.fillStyle = '#e8453c';
  for (let x = -60; x < 1040; x += 72) { g.beginPath(); g.moveTo(x, 126); g.lineTo(x + 36, 126); g.lineTo(x + 96, 66); g.lineTo(x + 60, 66); g.closePath(); g.fill(); }
  g.restore();
  g.lineWidth = 8; g.strokeRect(14, 66, 996, 60);
  for (const x of [130, 894]) { blob(g, x, 38, 22, '#ffb020'); g.beginPath(); g.arc(x, 38, 22, 0, Math.PI * 2); g.stroke(); }
});

// ---------- autumn and ducks ----------
export const leafSprite = (color) => sprite(64, 64, (g) => {
  g.lineWidth = 4; g.strokeStyle = INK; g.fillStyle = color;
  g.beginPath(); g.moveTo(32, 4); g.quadraticCurveTo(62, 22, 32, 60); g.quadraticCurveTo(2, 22, 32, 4); g.closePath(); g.fill(); g.stroke();
  g.lineWidth = 3; ink(g, 32, 10, 32, 58, 0);
});

// A small pond seen from above, with lily pads
export const pondTexture = () => sprite(256, 256, (g) => {
  g.lineWidth = 8; g.strokeStyle = INK; g.fillStyle = '#5fa8e0';
  g.beginPath();
  for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2, r = 112 + Math.sin(a * 3) * 7 + Math.cos(a * 5) * 4; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); }
  g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 4;
  for (const [x, y, w] of [[90, 100, 30], [150, 160, 24], [120, 70, 18]]) ink(g, x - w / 2, y, x + w / 2, y, 2);
  g.strokeStyle = INK; g.lineWidth = 4;
  for (const [x, y] of [[70, 170], [180, 80], [190, 180]]) { blob(g, x, y, 14, '#5aa84a'); g.beginPath(); g.arc(x, y, 14, 0.4, Math.PI * 2); g.lineTo(x, y); g.stroke(); }
});

export const reedSprite = () => sprite(96, 160, (g) => {
  g.lineWidth = 5; g.strokeStyle = INK;
  for (const [x, lean] of [[30, -10], [48, 0], [66, 12]]) {
    g.strokeStyle = '#4f8a3a'; g.lineWidth = 7; ink(g, x, 158, x + lean, 30, 2);
    g.fillStyle = '#7a4a2a'; g.strokeStyle = INK; g.lineWidth = 4;
    g.beginPath(); g.ellipse(x + lean * 0.85, 46, 6, 16, lean / 80, 0, Math.PI * 2); g.fill(); g.stroke();
  }
});

// Drawn facing right
export const duckSprite = () => sprite(128, 96, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(58, 64, 46, 24, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(14, 58); g.lineTo(4, 44); g.lineTo(22, 52); g.fill(); g.stroke(); // tail
  g.fillStyle = '#3f8a4a'; g.beginPath(); g.arc(94, 34, 18, 0, Math.PI * 2); g.fill(); g.stroke(); // head
  g.fillStyle = '#ff9a1a'; g.beginPath(); g.moveTo(108, 34); g.lineTo(126, 40); g.lineTo(108, 44); g.closePath(); g.fill(); g.stroke();
  blob(g, 98, 30, 4, INK);
  g.strokeStyle = 'rgba(43,33,24,0.5)'; g.lineWidth = 4; g.beginPath(); g.arc(56, 60, 18, 0.2, 2.6); g.stroke(); // wing
});
export const ducklingSprite = () => sprite(96, 80, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK; g.fillStyle = '#ffd23f';
  g.beginPath(); g.ellipse(42, 56, 30, 18, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.arc(68, 30, 16, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#ff9a1a'; g.beginPath(); g.moveTo(82, 30); g.lineTo(94, 35); g.lineTo(82, 39); g.closePath(); g.fill(); g.stroke();
  blob(g, 72, 26, 3.5, INK);
});

// ---------- street furniture ----------
export const benchSprite = () => sprite(256, 160, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  g.fillStyle = '#2f3337';
  for (const x of [36, 204]) { g.fillRect(x, 60, 16, 94); g.strokeRect(x, 60, 16, 94); } // iron legs
  g.fillStyle = '#b07a45';
  for (const y of [16, 44]) { g.fillRect(14, y, 228, 20); g.strokeRect(14, y, 228, 20); } // backrest slats
  g.fillStyle = '#9b6b3a'; g.fillRect(6, 92, 244, 22); g.strokeRect(6, 92, 244, 22); // seat
});

export const bushSprite = (dark, light) => sprite(192, 128, (g) => {
  const blobs = [[60, 82, 42], [120, 76, 48], [94, 52, 38], [152, 94, 30], [34, 100, 26]];
  g.lineWidth = 7; g.strokeStyle = INK;
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
  for (const [x, y, r] of blobs) blob(g, x, y, r - 3, dark);
  for (const [x, y, r] of blobs) blob(g, x - r * 0.3, y - r * 0.3, r * 0.35, light);
});

// ---------- more street life ----------
export const pumpkinSprite = () => sprite(128, 112, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  for (const [x, w] of [[40, 30], [88, 30], [64, 34]]) { g.fillStyle = '#f07a1e'; g.beginPath(); g.ellipse(x, 70, w, 36, 0, 0, Math.PI * 2); g.fill(); g.stroke(); }
  g.strokeStyle = 'rgba(43,33,24,0.45)'; g.lineWidth = 3; ink(g, 64, 40, 64, 102, 2);
  g.fillStyle = '#5a7a2a'; g.strokeStyle = INK; g.lineWidth = 5; g.fillRect(58, 22, 12, 18); g.strokeRect(58, 22, 12, 18);
  blob(g, 46, 56, 7, '#ffb060');
});

// The round blue Dutch "bike path" sign on a pole
export const bikeSignSprite = () => sprite(96, 288, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  g.fillStyle = '#9aa3aa'; g.fillRect(43, 80, 10, 204); g.strokeRect(43, 80, 10, 204);
  blob(g, 48, 50, 42, '#2f6fd6'); g.beginPath(); g.arc(48, 50, 42, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#ffffff'; g.lineWidth = 4;
  for (const x of [30, 66]) { g.beginPath(); g.arc(x, 60, 11, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(30, 60); g.lineTo(44, 60); g.lineTo(58, 44); g.lineTo(38, 44); g.lineTo(30, 60); g.moveTo(44, 60); g.lineTo(36, 36); g.moveTo(58, 44); g.lineTo(66, 60); g.moveTo(58, 44); g.lineTo(60, 34); g.stroke();
});

// A red letterbox on a post
export const mailboxSprite = () => sprite(96, 192, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK;
  g.fillStyle = '#5a5f66'; g.fillRect(40, 100, 16, 88); g.strokeRect(40, 100, 16, 88);
  g.fillStyle = '#e8453c'; g.beginPath(); g.roundRect(10, 14, 76, 92, 14); g.fill(); g.stroke();
  g.fillStyle = INK; g.fillRect(26, 40, 44, 8);
  g.fillStyle = '#ff8a7a'; g.fillRect(16, 22, 10, 50);
});

// A cat sitting and watching the race, drawn facing right
export const catSprite = (fur) => sprite(96, 112, (g) => {
  g.lineWidth = 5; g.strokeStyle = INK; g.fillStyle = fur;
  g.beginPath(); g.moveTo(22, 104); g.quadraticCurveTo(4, 96, 10, 70); g.stroke(); // tail
  g.beginPath(); g.ellipse(42, 78, 26, 28, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(48, 30); g.lineTo(52, 8); g.lineTo(62, 24); g.lineTo(74, 10); g.lineTo(76, 32); g.closePath(); g.fill(); g.stroke(); // ears
  g.beginPath(); g.arc(62, 40, 20, 0, Math.PI * 2); g.fill(); g.stroke();
  blob(g, 58, 38, 3.5, INK); blob(g, 72, 38, 3.5, INK);
  g.lineWidth = 2; ink(g, 76, 46, 92, 44, 0); ink(g, 76, 49, 92, 52, 0);
});

// A pigeon, drawn facing right: 0 standing, 1 wings up, 2 wings down
export const pigeonSprite = (pose) => sprite(96, 80, (g) => {
  g.lineWidth = 4; g.strokeStyle = INK;
  if (pose === 1) { g.fillStyle = '#8a929c'; g.beginPath(); g.moveTo(40, 44); g.lineTo(20, 4); g.lineTo(58, 40); g.closePath(); g.fill(); g.stroke(); }
  g.fillStyle = '#9aa3ad'; g.beginPath(); g.ellipse(44, 50, 26, 15, -0.15, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(20, 52); g.lineTo(4, 58); g.lineTo(20, 60); g.fill(); g.stroke(); // tail
  g.fillStyle = '#6f8a8a'; g.beginPath(); g.arc(70, 34, 11, 0, Math.PI * 2); g.fill(); g.stroke(); // head
  g.fillStyle = '#e0a040'; g.beginPath(); g.moveTo(80, 33); g.lineTo(90, 36); g.lineTo(80, 39); g.closePath(); g.fill();
  blob(g, 73, 31, 2.5, INK);
  if (pose === 2) { g.fillStyle = '#8a929c'; g.beginPath(); g.moveTo(40, 50); g.lineTo(22, 78); g.lineTo(58, 52); g.closePath(); g.fill(); g.stroke(); }
  if (!pose) { g.strokeStyle = '#d06a5a'; g.lineWidth = 3; ink(g, 42, 64, 40, 78, 0); ink(g, 50, 64, 52, 78, 0); }
});

// A heap of autumn leaves to ride through
export const leafPileSprite = () => sprite(192, 96, (g) => {
  g.lineWidth = 6; g.strokeStyle = INK; g.fillStyle = '#c9682a';
  g.beginPath(); g.moveTo(6, 92); g.quadraticCurveTo(30, 20, 96, 18); g.quadraticCurveTo(162, 20, 186, 92); g.closePath(); g.fill(); g.stroke();
  const colors = ['#d9822b', '#c9442a', '#e0b12e', '#b8652a'];
  for (let i = 0; i < 40; i++) {
    const x = 24 + rand() * 144, y = 34 + rand() * 54;
    if (Math.abs(x - 96) > (y - 14) * 1.25) continue;
    g.fillStyle = colors[i % 4]; g.beginPath(); g.ellipse(x, y, 9, 5, rand() * 3, 0, Math.PI * 2); g.fill();
    g.lineWidth = 2; g.stroke();
  }
});
