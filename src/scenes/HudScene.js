import { FONT_TITLE, FONT_TEXT, INK, INK_HEX, SURFACE_TEXT, ROADS } from '../config.js';
import { fmtTime, fmtKm } from '../storage.js';

const MINI = 170; // minimap size in px

export class HudScene extends Phaser.Scene {
  constructor() { super('Hud'); }

  init(data) { this.bus = data.bus; this.route = data.route; this.path = data.path; this.cpTotal = data.checkpoints; }

  create() {
    const txt = (size, color = INK) => ({ fontFamily: FONT_TEXT, fontSize: `${size}px`, color, stroke: '#ffffff', strokeThickness: 5 });
    this.panel = this.add.graphics();
    this.timeText = this.add.text(0, 0, '0:00.0', { fontFamily: FONT_TITLE, fontSize: '40px', color: '#ffd23f', stroke: INK, strokeThickness: 6 });
    this.distText = this.add.text(0, 0, '', txt(18));
    this.cpText = this.add.text(0, 0, '', txt(16));
    this.speedText = this.add.text(0, 0, '', { fontFamily: FONT_TITLE, fontSize: '34px', color: '#ffffff', stroke: INK, strokeThickness: 6 });
    this.surfaceText = this.add.text(0, 0, '', txt(18));
    this.hint = this.add.text(0, 0, '', txt(16, '#7a6a55')).setOrigin(0.5, 1);
    this.credit = this.add.text(0, 0, '© OpenStreetMap contributors', txt(11, '#7a6a55')).setOrigin(1, 1);
    this.menuBtn = this.add.text(0, 0, '☰ MENU', { fontFamily: FONT_TITLE, fontSize: '22px', color: '#ffffff', stroke: INK, strokeThickness: 5 })
      .setOrigin(1, 0).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.bus.emit('menu'));

    this.buildMinimap();
    this.layout();
    const onResize = () => this.layout();
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));

    this.bus.on('stats', (s) => this.onStats(s));
    this.bus.once('finish', (f) => this.showFinish(f));
    this.countdown();
  }

  layout() {
    const W = this.scale.width, H = this.scale.height;
    this.small = W < 600;
    const m = 12;
    this.panel.clear();
    this.panel.fillStyle(INK_HEX, 1).fillRoundedRect(m + 3, m + 3, 210, 96, 12);
    this.panel.fillStyle(0xffffff, 0.92).fillRoundedRect(m, m, 210, 96, 12);
    this.panel.lineStyle(3, INK_HEX).strokeRoundedRect(m, m, 210, 96, 12);
    this.timeText.setPosition(m + 12, m + 4);
    this.distText.setPosition(m + 12, m + 48);
    this.cpText.setPosition(m + 12, m + 72);
    const mini = this.small ? 120 : MINI;
    this.mini.setDisplaySize(mini, mini).setPosition(W - m - mini, m);
    this.miniFrame.clear().lineStyle(3, INK_HEX).strokeRect(W - m - mini, m, mini, mini);
    this.miniScaleDisp = mini / MINI;
    this.menuBtn.setPosition(W - m, m + mini + 8);
    this.speedText.setPosition(m + 4, H - 92);
    this.surfaceText.setPosition(m + 4, H - 50);
    this.hint.setPosition(W / 2, H - 14);
    this.credit.setPosition(W - 8, H - 4);
    if (this.finishGroup) this.layoutFinish();
  }

  buildMinimap() {
    const map = this.registry.get('map');
    const p = this.path;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const pad = 120, span = Math.max(x1 - x0, y1 - y0) + pad * 2;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    this.miniView = { x: cx - span / 2, y: cy - span / 2, k: MINI / span };
    const key = 'minimap_' + this.route.id;
    if (!this.textures.exists(key)) {
      const tex = this.textures.createCanvas(key, MINI, MINI);
      const ctx = tex.getContext();
      const { x: ox, y: oy, k } = this.miniView;
      ctx.fillStyle = '#f3ead7';
      ctx.fillRect(0, 0, MINI, MINI);
      ctx.lineCap = ctx.lineJoin = 'round';
      const line = (pts, color, w) => {
        ctx.beginPath();
        ctx.moveTo((pts[0] - ox) * k, (pts[1] - oy) * k);
        for (let i = 2; i < pts.length; i += 2) ctx.lineTo((pts[i] - ox) * k, (pts[i + 1] - oy) * k);
        ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
      };
      for (const r of map.roads) {
        if (r.maxX < ox || r.minX > ox + span || r.maxY < oy || r.minY > oy + span) continue;
        if (r.cls === 'major' || r.cls === 'minor' || r.cls === 'cycleway') line(r.p, r.cls === 'cycleway' ? ROADS.cycleway.fill : '#a9a49b', r.cls === 'major' ? 1.6 : 1);
      }
      line(p, INK, 5);
      line(p, '#ffd23f', 3);
      tex.refresh();
    }
    this.mini = this.add.image(0, 0, key).setOrigin(0);
    this.miniFrame = this.add.graphics();
    this.miniDots = this.add.graphics();
  }

  miniPos(x, y) {
    const { x: ox, y: oy, k } = this.miniView;
    return [this.mini.x + (x - ox) * k * this.miniScaleDisp, this.mini.y + (y - oy) * k * this.miniScaleDisp];
  }

  onStats(s) {
    this.timeText.setText(fmtTime(s.time));
    this.distText.setText(`📍 ${fmtKm(s.remaining)} to go`);
    this.cpText.setText(this.cpTotal > 1 ? `🚩 Checkpoint ${s.cp}/${this.cpTotal - 1}` : '🚩 Straight to the finish!');
    this.speedText.setText(`${s.kmh} km/h`);
    this.surfaceText.setText(SURFACE_TEXT[s.surface] || '');
    this.hint.setText(s.touch ? 'Hold left / right side to steer · both to brake' : '↑ pedal · ← → steer · ↓ / space brake · Esc menu');
    this.miniDots.clear();
    const end = this.miniPos(this.path[this.path.length - 2], this.path[this.path.length - 1]);
    this.miniDots.fillStyle(0xd93a2b).fillCircle(end[0], end[1], 5).lineStyle(2, INK_HEX).strokeCircle(end[0], end[1], 5);
    if (s.next) {
      const [nx, ny] = this.miniPos(s.next.x, s.next.y);
      this.miniDots.lineStyle(2, INK_HEX).strokeCircle(nx, ny, 4);
    }
    const [px, py] = this.miniPos(s.x, s.y);
    this.miniDots.fillStyle(0x2f6fd6).fillCircle(px, py, 5).lineStyle(2, 0xffffff).strokeCircle(px, py, 5);
  }

  countdown() {
    const W = this.scale.width, H = this.scale.height;
    const steps = ['3', '2', '1', 'GO!'];
    steps.forEach((label, i) => this.time.delayedCall(i * 800 + 300, () => {
      const t = this.add.text(W / 2, H * 0.4, label, {
        fontFamily: FONT_TITLE, fontSize: '120px', color: label === 'GO!' ? '#7bd36b' : '#ffd23f', stroke: INK, strokeThickness: 12,
      }).setOrigin(0.5);
      this.tweens.add({ targets: t, scale: { from: 1.6, to: 1 }, alpha: { from: 1, to: 0 }, duration: 750, ease: 'Cubic.Out', onComplete: () => t.destroy() });
      if (label === 'GO!') this.bus.emit('go');
    }));
  }

  showFinish({ time, record, prevBest }) {
    const big = { fontFamily: FONT_TITLE, color: '#ffd23f', stroke: INK, strokeThickness: 8 };
    this.finishBg = this.add.graphics();
    this.finishTitle = this.add.text(0, 0, `${this.route.emoji} YOU MADE IT!`, { ...big, fontSize: '54px' }).setOrigin(0.5);
    this.finishTime = this.add.text(0, 0, fmtTime(time), { ...big, fontSize: '72px', color: '#ffffff' }).setOrigin(0.5);
    this.finishNote = this.add.text(0, 0, record ? (prevBest != null ? '🏆 NEW RECORD!' : '🏆 First time on this route!') : `Record: ${fmtTime(prevBest)}`,
      { fontFamily: FONT_TEXT, fontSize: '24px', color: INK }).setOrigin(0.5);
    const btn = (label, ev) => this.add.text(0, 0, label, { fontFamily: FONT_TITLE, fontSize: '30px', color: '#ffffff', backgroundColor: '#d8644f', padding: { x: 16, y: 8 }, stroke: INK, strokeThickness: 5 })
      .setOrigin(0.5).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.bus.emit(ev));
    this.btnAgain = btn('↻ RACE AGAIN', 'retry');
    this.btnMenu = btn('🗺 DESTINATIONS', 'menu');
    this.finishGroup = [this.finishBg, this.finishTitle, this.finishTime, this.finishNote, this.btnAgain, this.btnMenu];
    this.layoutFinish();
    this.tweens.add({ targets: this.finishGroup, alpha: { from: 0, to: 1 }, duration: 400, delay: 600 });
  }

  layoutFinish() {
    const W = this.scale.width, H = this.scale.height;
    const w = Math.min(W - 32, 460), h = 330, x = W / 2, y = H / 2;
    this.finishBg.clear();
    this.finishBg.fillStyle(INK_HEX).fillRoundedRect(x - w / 2 + 6, y - h / 2 + 6, w, h, 18);
    this.finishBg.fillStyle(0xfff6dc).fillRoundedRect(x - w / 2, y - h / 2, w, h, 18);
    this.finishBg.lineStyle(4, INK_HEX).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 18);
    this.finishTitle.setPosition(x, y - 112).setFontSize(Math.min(54, w / 8));
    this.finishTime.setPosition(x, y - 36);
    this.finishNote.setPosition(x, y + 30);
    this.btnAgain.setPosition(x, y + 84);
    this.btnMenu.setPosition(x, y + 136);
  }
}
