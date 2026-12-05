// Shared constants. World logic is in meters; rendering uses PPM pixels per meter.
export const PPM = 8;
export const CHUNK_M = 128;
export const INK = '#2b2118';
export const INK_HEX = 0x2b2118;

export const FONT_TITLE = '"Bangers", sans-serif';
export const FONT_TEXT = '"Chewy", "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
export const FONT_SFX = '"Luckiest Guy", sans-serif';

// hw = half width in meters, speed = top-speed multiplier on that surface
export const ROADS = {
  path:     { hw: 1.4, fill: '#f1e4c6', speed: 0.75 },
  track:    { hw: 1.8, fill: '#cdb68a', speed: 0.65 },
  service:  { hw: 2.6, fill: '#bdb8ae', speed: 0.85 },
  minor:    { hw: 3.6, fill: '#aaa59c', speed: 0.85 },
  major:    { hw: 5.5, fill: '#918c84', speed: 0.8 },
  cycleway: { hw: 2.0, fill: '#d8644f', speed: 1.0 }, // Dutch red bike paths
};
export const ROAD_ORDER = ['path', 'track', 'service', 'minor', 'major', 'cycleway'];

export const AREAS = {
  farmland: { fill: '#eadfa4', speed: 0.45 },
  green:    { fill: '#a9d68b', speed: 0.5 },
  pitch:    { fill: '#8fcf78', speed: 0.6 },
  forest:   { fill: '#6db257', speed: 0.4 },
  water:    { fill: '#7cc7e8', edge: '#3a8fb7', speed: 0.25 },
};
export const GROUND = { fill: '#f3ead7', speed: 0.6 };
export const BUILDING_FILLS = ['#e9b07a', '#d98b6a', '#f0d29a', '#c97a5e', '#e8c4a0', '#dba58c'];

export const SURFACE_TEXT = {
  cycleway: '🟥 Bike path: full speed!', route: '🚲 On the route', major: '🚗 Big road', minor: '🏘️ Street',
  service: '🏘️ Street', path: '🚶 Footpath: slower', track: '🟫 Dirt track: slower', green: '🌱 Grass: slow!',
  forest: '🌲 Forest: very slow!', farmland: '🌾 Field: slow!', pitch: '⚽ Sports field', water: '💦 In the water!!',
  ground: '🏡 Off-road: slow', building: '',
};

// Bike handling
export const BIKE = { maxSpeed: 21, accel: 7.5, brake: 16, coast: 2.5, turnRate: 2.8, offroadDrag: 2.2, kmhFactor: 1.45 };
export const CHECKPOINT_EVERY_M = 300;
