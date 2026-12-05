import { PPM, BIKE, CHECKPOINT_EVERY_M, FONT_TITLE, FONT_SFX, INK, INK_HEX } from '../config.js';
import { decode } from '../MapData.js';
import { ChunkRenderer } from '../ChunkRenderer.js';
import { RouteTracker, trimToEntrance } from '../RouteTracker.js';
import { Bike } from '../Bike.js';
import { riderById, bikeTexture } from '../riders.js';
import { submitTime, getBest } from '../storage.js';

export class RaceScene extends Phaser.Scene {
  constructor() { super('Race'); }

  init(data) { this.routeDef = data.route; this.riderId = data.rider; }

  create() {
    this.map = this.registry.get('map');
    this.cameras.main.setBackgroundColor('#f3ead7');
    const path = trimToEntrance(this.map, decode(this.routeDef.path));
    this.tracker = new RouteTracker(path);
    this.chunks = new ChunkRenderer(this, this.map, path);

    const start = this.tracker.pointAt(0), ahead = this.tracker.pointAt(15);
    const heading = Math.atan2(ahead.y - start.y, ahead.x - start.x);
    this.bike = new Bike(this, start.x, start.y, heading, bikeTexture(this, riderById(this.riderId)));
    this.routeDist = 0;

    this.makeCheckpoints();
    this.banner(this.tracker.pointAt(6), '🏠 START', false);
    this.banner(this.tracker.pointAt(this.tracker.total), `${this.routeDef.emoji} ${this.routeDef.name.toUpperCase()}`, true);
    this.arrow = this.add.graphics().setDepth(30);

    const cam = this.cameras.main;
    this.baseZoom = Phaser.Math.Clamp(Math.min(this.scale.width, this.scale.height) / 720, 0.5, 1.15);
    cam.setZoom(this.baseZoom);
    cam.startFollow(this.bike.sprite, false, 0.12, 0.12);
    const half = (Math.max(this.scale.width, this.scale.height) / this.baseZoom / PPM) / 2;
    this.chunks.update(start.x - half, start.y - half, start.x + half, start.y + half, true);

    this.keys = this.input.keyboard.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,SPACE,ESC,R,ENTER');
    this.touchMode = false;
    this.input.on('pointerdown', (p) => { if (p.wasTouch) this.touchMode = true; });

    this.state = 'countdown';
    this.elapsed = 0;
    this.sfxCooldown = {};
    this.lastSurface = 'route';

    // Message bus between this scene and the HUD
    this.bus = new Phaser.Events.EventEmitter();
    this.bus.once('go', () => { this.state = 'racing'; });
    this.bus.on('retry', () => this.scene.restart({ route: this.routeDef, rider: this.riderId }));
    this.bus.on('menu', () => this.scene.start('Menu'));
    this.scene.launch('Hud', { bus: this.bus, route: this.routeDef, path, checkpoints: this.checkpoints.length });
    this.events.once('shutdown', () => {
      this.scene.stop('Hud');
      this.bus.removeAllListeners();
      this.chunks.destroy();
    });
  }

  makeCheckpoints() {
    const total = this.tracker.total;
    this.checkpoints = [];
    for (let d = CHECKPOINT_EVERY_M; d < total - 150; d += CHECKPOINT_EVERY_M) this.checkpoints.push({ d, ...this.tracker.pointAt(d), r: 18 });
    this.checkpoints.push({ d: total, ...this.tracker.pointAt(total), r: 22, finish: true });
    for (const cp of this.checkpoints) {
      if (cp.finish) continue;
      cp.g = this.add.graphics().setDepth(15).setPosition(cp.x * PPM, cp.y * PPM);
      cp.g.lineStyle(5, INK_HEX, 0.6).strokeCircle(0, 0, cp.r * PPM * 0.6);
      cp.g.lineStyle(3, 0xffffff, 0.9).strokeCircle(0, 0, cp.r * PPM * 0.6);
    }
    this.cpIndex = 0;
    this.highlightNext();
  }

  highlightNext() {
    const cp = this.checkpoints[this.cpIndex];
    if (!cp || !cp.g) return;
    cp.g.clear();
    cp.g.fillStyle(0xffd23f, 0.25).fillCircle(0, 0, cp.r * PPM * 0.6);
    cp.g.lineStyle(6, INK_HEX, 0.8).strokeCircle(0, 0, cp.r * PPM * 0.6);
    cp.g.lineStyle(4, 0xffd23f, 1).strokeCircle(0, 0, cp.r * PPM * 0.6);
    this.tweens.add({ targets: cp.g, scale: { from: 0.9, to: 1.1 }, yoyo: true, repeat: -1, duration: 500 });
  }

  // Checkered line across the route, with a label
  banner(pt, label, isFinish) {
    const g = this.add.graphics().setDepth(14).setPosition(pt.x * PPM, pt.y * PPM).setRotation(pt.angle);
    const sq = 1.2 * PPM, rows = 2, cols = 12;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        g.fillStyle((r + c) % 2 ? 0xffffff : INK_HEX).fillRect((r - rows / 2) * sq, (c - cols / 2) * sq, sq, sq);
      }
    g.lineStyle(2, INK_HEX).strokeRect((-rows / 2) * sq, (-cols / 2) * sq, rows * sq, cols * sq);
    const offX = Math.cos(pt.angle - Math.PI / 2) * 11 * PPM, offY = Math.sin(pt.angle - Math.PI / 2) * 11 * PPM;
    this.add.text(pt.x * PPM + offX, pt.y * PPM + offY, label, {
      fontFamily: FONT_TITLE, fontSize: isFinish ? '44px' : '32px', color: isFinish ? '#ffd23f' : '#ffffff', stroke: INK, strokeThickness: 7,
    }).setOrigin(0.5).setDepth(40).setAngle(-4);
  }

  readInput() {
    const k = this.keys;
    let steer = (k.LEFT.isDown || k.A.isDown ? -1 : 0) + (k.RIGHT.isDown || k.D.isDown ? 1 : 0);
    let gas = k.UP.isDown || k.W.isDown;
    let brake = k.DOWN.isDown || k.S.isDown || k.SPACE.isDown;
    if (this.touchMode) {
      // Phone: auto-pedal; hold left/right half of the screen to steer, both to brake
      gas = true;
      let l = false, r = false;
      for (const p of this.input.manager.pointers) if (p.isDown) (p.x < this.scale.width / 2 ? (l = true) : (r = true));
      if (l && r) brake = true; else steer = l ? -1 : r ? 1 : steer;
    }
    return { gas, brake, steer };
  }

  sfx(word, color, key = word) {
    const now = this.time.now;
    if ((this.sfxCooldown[key] || 0) > now) return;
    this.sfxCooldown[key] = now + 1500;
    const t = this.add.text(this.bike.sprite.x, this.bike.sprite.y - 30, word, {
      fontFamily: FONT_SFX, fontSize: '40px', color, stroke: INK, strokeThickness: 8,
    }).setOrigin(0.5).setDepth(50).setAngle(Phaser.Math.Between(-14, 14));
    this.tweens.add({ targets: t, y: t.y - 60, scale: { from: 0.4, to: 1.2 }, alpha: { from: 1, to: 0 }, duration: 900, ease: 'Back.Out', onComplete: () => t.destroy() });
  }

  update(time, deltaMs) {
    const dt = Math.min(deltaMs / 1000, 0.05);
    if (Phaser.Input.Keyboard.JustDown(this.keys.ESC)) { this.scene.start('Menu'); return; }
    if (this.state === 'finished' && (Phaser.Input.Keyboard.JustDown(this.keys.R) || Phaser.Input.Keyboard.JustDown(this.keys.ENTER))) {
      this.bus.emit('retry'); return;
    }

    const input = this.state === 'racing' ? this.readInput() : { gas: false, brake: this.state === 'finished', steer: 0 };
    const nearRoute = this.routeDist < 3;
    const surfaceAt = (x, y) => {
      const s = this.map.surfaceAt(x, y);
      return nearRoute && s.speed < 0.9 && s.kind !== 'building' ? { kind: 'route', speed: 0.9 } : s;
    };
    const { bonk, surface } = this.bike.step(dt, input, surfaceAt);
    if (this.state === 'racing') this.elapsed += dt;

    if (bonk) { this.sfx('BONK!', '#ffffff'); this.cameras.main.shake(150, 0.006); }
    if (surface.kind !== this.lastSurface && this.bike.speed > 3) {
      if (surface.kind === 'water') this.sfx('SPLASH!', '#7cc7e8');
      else if (['green', 'forest', 'farmland', 'ground'].includes(surface.kind)) this.sfx('BUMPY!', '#a9d68b', 'bumpy');
      else if (surface.kind === 'cycleway' && this.bike.speed > 12) this.sfx('ZOOM!', '#ffd23f');
    }
    this.lastSurface = surface.kind;

    // Progress, checkpoints, finish
    const prog = this.tracker.project(this.bike.x, this.bike.y);
    this.routeDist = prog.dist;
    const cp = this.checkpoints[this.cpIndex];
    if (this.state === 'racing' && cp) {
      const d = Math.hypot(this.bike.x - cp.x, this.bike.y - cp.y);
      const passedAlong = !cp.finish && prog.along > cp.d + 20 && prog.dist < 25;
      if (d < cp.r || passedAlong) {
        if (cp.g) { this.tweens.killTweensOf(cp.g); cp.g.destroy(); }
        if (cp.finish) this.finish();
        else { this.cpIndex++; this.highlightNext(); this.sfx('✔', '#7bd36b', 'cp' + this.cpIndex); }
      }
    }

    // Arrow toward the next checkpoint
    const next = this.checkpoints[this.cpIndex];
    this.arrow.clear();
    if (next && this.state === 'racing') {
      const a = Math.atan2(next.y - this.bike.y, next.x - this.bike.x);
      if (Math.hypot(next.x - this.bike.x, next.y - this.bike.y) > 25) {
        const R = 46, cx = this.bike.sprite.x + Math.cos(a) * R, cy = this.bike.sprite.y + Math.sin(a) * R;
        const pt = (ang, len) => [cx + Math.cos(a + ang) * len, cy + Math.sin(a + ang) * len];
        const [x1, y1] = pt(0, 14), [x2, y2] = pt(2.4, 11), [x3, y3] = pt(-2.4, 11);
        this.arrow.fillStyle(0xffd23f).lineStyle(3, INK_HEX).fillTriangle(x1, y1, x2, y2, x3, y3).strokeTriangle(x1, y1, x2, y2, x3, y3);
      }
    }

    // Zoom out a little at speed, then keep the visible map tiles loaded
    const cam = this.cameras.main;
    const targetZoom = this.baseZoom * (1.05 - 0.22 * Math.min(1, Math.abs(this.bike.speed) / BIKE.maxSpeed));
    cam.setZoom(Phaser.Math.Linear(cam.zoom, targetZoom, Math.min(1, dt * 2)));
    const v = cam.worldView;
    this.chunks.update(v.x / PPM, v.y / PPM, (v.x + v.width) / PPM, (v.y + v.height) / PPM);

    this.bus.emit('stats', {
      time: this.elapsed,
      remaining: this.state === 'finished' ? 0 : Math.max(0, this.tracker.total - prog.along),
      cp: Math.min(this.cpIndex, this.checkpoints.length - 1),
      kmh: Math.max(0, Math.round(this.bike.speed * BIKE.kmhFactor)),
      surface: surface.kind,
      x: this.bike.x, y: this.bike.y,
      next: next ? { x: next.x, y: next.y } : null,
      touch: this.touchMode,
    });
  }

  finish() {
    this.state = 'finished';
    const prevBest = getBest(this.routeDef.id);
    const record = submitTime(this.routeDef.id, this.elapsed);
    this.sfx('ARRIVED!', '#ffd23f');
    this.bus.emit('finish', { time: this.elapsed, record, prevBest });
  }
}
