import { MapData } from '../MapData.js';
import { FONT_TITLE, INK } from '../config.js';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  preload() {
    const { width, height } = this.scale;
    const label = this.add.text(width / 2, height / 2, 'LOADING EINDHOVEN… 0%', {
      fontFamily: FONT_TITLE, fontSize: '36px', color: '#ffd23f', stroke: INK, strokeThickness: 6,
    }).setOrigin(0.5);
    this.load.on('progress', (v) => label.setText(`LOADING EINDHOVEN… ${Math.round(v * 100)}%`));
    this.load.json('map', 'data/map.json');
    this.load.json('routes', 'data/routes.json');
  }

  create() {
    this.registry.set('map', new MapData(this.cache.json.get('map')));
    this.registry.set('routes', this.cache.json.get('routes'));
    this.scene.start('Menu');
  }
}
