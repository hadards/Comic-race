import { BootScene } from './scenes/BootScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { RaceScene } from './scenes/RaceScene.js';
import { HudScene } from './scenes/HudScene.js';

// Canvas text needs the comic fonts loaded before the first scene draws
await Promise.all(['Bangers', 'Chewy', 'Luckiest Guy'].map((f) => document.fonts.load(`32px "${f}"`)));

window.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#f3ead7',
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  input: { activePointers: 3 },
  scene: [BootScene, MenuScene, RaceScene, HudScene],
});
