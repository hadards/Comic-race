// The family as top-down cyclists. Placeholder art until the real comic sprites are generated.
import { INK_HEX } from './config.js';

export const RIDERS = [
  { id: 'hadar', name: 'Hadar', shirt: 0xffffff, hair: 0x4a2c1a, skin: 0xc98d68, frame: 0x2f6fd6, curly: true, streak: 0xe6e6e6 },
  { id: 'einav', name: 'Einav', shirt: 0xf08db0, hair: 0x7a4a2a, skin: 0xf0c2a0, frame: 0x9b59b6, long: true },
  { id: 'eitan', name: 'Eitan', shirt: 0x262626, hair: 0xe0662a, skin: 0xf2c4a4, frame: 0x27ae60, spiky: true },
  { id: 'erez', name: 'Erez', shirt: 0x4caf50, hair: 0x5a3420, skin: 0xc98d68, frame: 0x34495e, curly: true },
  { id: 'barak', name: 'Barak', shirt: 0xd93a2b, hair: 0xf0d27a, skin: 0xf5cfb0, frame: 0x2d7fe0 },
];

export const riderById = (id) => RIDERS.find((r) => r.id === id) || RIDERS[0];

// Texture points right (+x). Drawn at 2x and displayed at half scale for crisp edges.
export function bikeTexture(scene, rider) {
  const key = 'bike_' + rider.id;
  if (scene.textures.exists(key)) return key;
  const S = 2, s = (v) => v * S;
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.2).fillEllipse(s(25), s(16), s(40), s(14));
  // wheels
  g.fillStyle(INK_HEX).fillRoundedRect(s(2), s(11.5), s(14), s(5), s(2.5)).fillRoundedRect(s(32), s(11.5), s(14), s(5), s(2.5));
  // frame and handlebar
  g.lineStyle(s(3), INK_HEX).lineBetween(s(9), s(14), s(39), s(14));
  g.lineStyle(s(1.8), rider.frame).lineBetween(s(9), s(14), s(39), s(14));
  g.lineStyle(s(2.6), INK_HEX).lineBetween(s(35), s(5), s(35), s(23));
  // arms
  g.lineStyle(s(3.2), INK_HEX).lineBetween(s(23), s(8), s(35), s(6)).lineBetween(s(23), s(20), s(35), s(22));
  g.lineStyle(s(2), rider.skin).lineBetween(s(23), s(8), s(35), s(6)).lineBetween(s(23), s(20), s(35), s(22));
  // body
  g.fillStyle(rider.shirt).fillEllipse(s(21), s(14), s(13), s(19));
  g.lineStyle(s(1.2), INK_HEX).strokeEllipse(s(21), s(14), s(13), s(19));
  // head + hair
  const hx = s(23), hy = s(14);
  if (rider.long) {
    g.fillStyle(rider.hair).fillEllipse(s(17), hy, s(12), s(11));
    g.lineStyle(s(1), INK_HEX).strokeEllipse(s(17), hy, s(12), s(11));
  }
  if (rider.curly) {
    g.fillStyle(rider.hair);
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 5) g.fillCircle(hx + Math.cos(a) * s(5.5), hy + Math.sin(a) * s(5.5), s(3));
  }
  if (rider.spiky) {
    g.fillStyle(rider.hair);
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
      const c = Math.cos(a), n = Math.sin(a);
      g.fillTriangle(hx + c * s(9), hy + n * s(9), hx - n * s(3), hy + c * s(3), hx + n * s(3), hy - c * s(3));
    }
  }
  g.fillStyle(rider.hair).fillCircle(hx, hy, s(6));
  g.lineStyle(s(1.2), INK_HEX).strokeCircle(hx, hy, s(6));
  if (rider.streak) g.fillStyle(rider.streak).fillCircle(hx + s(3.5), hy - s(3.5), s(2.4)); // Hadar's front-left grey streak
  g.generateTexture(key, s(48), s(28));
  g.destroy();
  return key;
}
