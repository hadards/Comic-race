import { FONT_TITLE, FONT_TEXT, INK, INK_HEX } from '../config.js';
import { RIDERS, bikeTexture } from '../riders.js';
import { getBest, getRider, setRider, fmtTime, fmtKm } from '../storage.js';

const stars = (m) => '★'.repeat(m < 2000 ? 1 : m < 5000 ? 2 : m < 6500 ? 3 : 4);

export class MenuScene extends Phaser.Scene {
  constructor() { super('Menu'); }

  create() {
    this.cameras.main.setBackgroundColor('#f3ead7');
    this.rider = getRider();
    const onResize = () => this.scene.restart();
    this.scale.once('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));

    const W = this.scale.width, H = this.scale.height;
    const u = Math.min(W / 480, H / 820, 1.6); // layout unit

    // A red Dutch bike path across the top, behind the title
    const band = this.add.graphics();
    band.fillStyle(INK_HEX).fillRect(-50, H * 0.04 - 4, W + 100, 92 * u + 8);
    band.fillStyle(0xd8644f).fillRect(-50, H * 0.04, W + 100, 92 * u);
    band.lineStyle(3 * u, 0xffffff, 0.9);
    for (let x = 0; x < W; x += 40 * u) band.lineBetween(x, H * 0.04 + 46 * u, x + 20 * u, H * 0.04 + 46 * u);
    band.setAngle(-3);

    this.add.text(W / 2, H * 0.04 + 46 * u, 'EINDHOVEN BIKE RACE', {
      fontFamily: FONT_TITLE, fontSize: `${Math.round(Math.min(W * 0.1, 64 * u))}px`, color: '#ffd23f', stroke: INK, strokeThickness: 8 * u,
    }).setOrigin(0.5).setAngle(-3).setShadow(4 * u, 4 * u, '#2b2118', 0, true, true);

    this.add.text(W / 2, H * 0.04 + 112 * u, '🚩 All routes leave from the same start', {
      fontFamily: FONT_TEXT, fontSize: `${Math.round(20 * u)}px`, color: INK,
    }).setOrigin(0.5);

    // Rider picker
    const ry = H * 0.04 + 165 * u;
    this.add.text(W / 2, ry, "WHO'S RIDING?", { fontFamily: FONT_TITLE, fontSize: `${Math.round(24 * u)}px`, color: INK }).setOrigin(0.5);
    const gap = Math.min(W / (RIDERS.length + 0.5), 90 * u);
    this.riderMarks = [];
    RIDERS.forEach((r, i) => {
      const x = W / 2 + (i - (RIDERS.length - 1) / 2) * gap, y = ry + 52 * u;
      const ring = this.add.circle(x, y, 30 * u, 0xffd23f).setStrokeStyle(3 * u, INK_HEX);
      this.add.image(x, y, bikeTexture(this, r)).setAngle(-90).setScale(0.75 * u);
      this.add.text(x, y + 40 * u, r.name, { fontFamily: FONT_TEXT, fontSize: `${Math.round(17 * u)}px`, color: INK }).setOrigin(0.5);
      this.add.zone(x, y + 10 * u, gap, 90 * u).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.pickRider(r.id));
      this.riderMarks.push({ id: r.id, ring });
    });
    this.pickRider(this.rider);

    // Destinations
    const routes = this.registry.get('routes').routes;
    const top = ry + 120 * u, bottom = H - 34 * u;
    const cardH = Math.min(76 * u, (bottom - top) / routes.length - 10 * u);
    const cardW = Math.min(W - 32, 440 * u);
    routes.forEach((route, i) => this.card(route, i, W / 2, top + i * (cardH + 10 * u) + cardH / 2, cardW, cardH, u));

    this.add.text(W / 2, H - 14 * u, 'Map data © OpenStreetMap contributors', {
      fontFamily: FONT_TEXT, fontSize: `${Math.round(12 * u)}px`, color: '#7a6a55',
    }).setOrigin(0.5);

    // Keyboard: 1-5 = destination, ←/→ = rider
    this.input.keyboard.on('keydown', (e) => {
      const n = Number(e.key);
      if (n >= 1 && n <= routes.length) this.go(routes[n - 1]);
      const idx = RIDERS.findIndex((r) => r.id === this.rider);
      if (e.key === 'ArrowLeft') this.pickRider(RIDERS[(idx + RIDERS.length - 1) % RIDERS.length].id);
      if (e.key === 'ArrowRight') this.pickRider(RIDERS[(idx + 1) % RIDERS.length].id);
    });
  }

  pickRider(id) {
    this.rider = id;
    setRider(id);
    for (const m of this.riderMarks) m.ring.setFillStyle(m.id === id ? 0xffd23f : 0xffffff, m.id === id ? 1 : 0.6);
  }

  card(route, i, x, y, w, h, u) {
    const g = this.add.graphics();
    const paint = (hover) => {
      g.clear();
      g.fillStyle(INK_HEX, 1).fillRoundedRect(x - w / 2 + 4 * u, y - h / 2 + 4 * u, w, h, 12 * u);
      g.fillStyle(hover ? 0xffd23f : 0xffffff, 1).fillRoundedRect(x - w / 2, y - h / 2, w, h, 12 * u);
      g.lineStyle(3 * u, INK_HEX).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 12 * u);
    };
    paint(false);
    const fs = Math.round(Math.min(22 * u, h * 0.34));
    this.add.text(x - w / 2 + 14 * u, y - h * 0.18, `${i + 1}. ${route.emoji} ${route.name}`, { fontFamily: FONT_TEXT, fontSize: `${fs}px`, color: INK }).setOrigin(0, 0.5);
    this.add.text(x - w / 2 + 14 * u, y + h * 0.22, `${route.area} · ${fmtKm(route.length)}`, { fontFamily: FONT_TEXT, fontSize: `${Math.round(fs * 0.72)}px`, color: '#7a6a55' }).setOrigin(0, 0.5);
    this.add.text(x + w / 2 - 14 * u, y - h * 0.18, stars(route.length), { fontFamily: FONT_TEXT, fontSize: `${Math.round(fs * 0.85)}px`, color: '#e0662a' }).setOrigin(1, 0.5);
    const best = getBest(route.id);
    this.add.text(x + w / 2 - 14 * u, y + h * 0.22, best != null ? `🏆 ${fmtTime(best)}` : 'no time yet', { fontFamily: FONT_TEXT, fontSize: `${Math.round(fs * 0.72)}px`, color: '#7a6a55' }).setOrigin(1, 0.5);
    this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true })
      .on('pointerover', () => paint(true)).on('pointerout', () => paint(false))
      .on('pointerdown', () => this.go(route));
  }

  go(route) { this.scene.start('Race', { route, rider: this.rider }); }
}
