// Arcade top-down bike: pedal, brake, steer. Surfaces change the top speed; buildings block.
import { PPM, BIKE } from './config.js';

const SCALE = 0.75; // comic-sized: bigger than a real bike so the rider reads well

export class Bike {
  constructor(scene, x, y, heading, textureKey) {
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.speed = 0;
    this.pedal = 0;
    this.sprite = scene.add.image(x * PPM, y * PPM, textureKey).setScale(SCALE).setDepth(20);
  }

  // input: { gas, brake, steer (-1..1) }; surfaceAt(x, y) -> { kind, speed }
  step(dt, input, surfaceAt) {
    const here = surfaceAt(this.x, this.y);
    const top = BIKE.maxSpeed * Math.max(here.speed, 0.2);

    if (input.brake) this.speed -= BIKE.brake * dt * (this.speed > 0 ? 1 : 0.3);
    else if (input.gas && this.speed < top) this.speed = Math.min(top, this.speed + BIKE.accel * dt);
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), BIKE.coast * dt);
    if (this.speed > top) this.speed -= (this.speed - top) * Math.min(1, BIKE.offroadDrag * dt);
    this.speed = Math.max(-3, this.speed);

    const grip = Math.min(1, Math.abs(this.speed) / 5);
    this.heading += input.steer * BIKE.turnRate * grip * Math.sign(this.speed || 1) * dt;

    const nx = this.x + Math.cos(this.heading) * this.speed * dt;
    const ny = this.y + Math.sin(this.heading) * this.speed * dt;
    let bonk = false;
    if (surfaceAt(nx, ny).kind !== 'building') { this.x = nx; this.y = ny; }
    else if (surfaceAt(nx, this.y).kind !== 'building') { this.x = nx; this.speed *= 0.7; }
    else if (surfaceAt(this.x, ny).kind !== 'building') { this.y = ny; this.speed *= 0.7; }
    else { bonk = Math.abs(this.speed) > 4; this.speed *= -0.3; }

    this.pedal += this.speed * dt;
    this.sprite.setPosition(this.x * PPM, this.y * PPM);
    this.sprite.rotation = this.heading;
    this.sprite.scaleY = SCALE * (1 + Math.sin(this.pedal * 1.6) * 0.04 * Math.min(1, this.speed / 4));
    return { bonk, surface: here };
  }
}
