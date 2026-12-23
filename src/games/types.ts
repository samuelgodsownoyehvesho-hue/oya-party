import type { WorldScene } from '../core/scene';
import type { InputState } from '../core/input';
import type { PlayerSlot } from '../core/character';
import type { NetClient } from '../core/net';

export interface MinigameContext {
  world: WorldScene;
  players: PlayerSlot[];
  net: NetClient;
  onScoreChange: () => void;
  onCallout: (text: string, color?: string) => void;
  onBanner: (html: string | null) => void;
}

export interface MinigameInstance {
  update(dt: number, input: InputState, timeLeft: number, active: boolean): void;
  dispose(): void;
}

export function makeTiledGround(
  _width: number,
  _depth: number,
  colorA: string,
  colorB: string,
  tilesX = 12,
  tilesZ = 12
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const tw = c.width / tilesX;
  const th = c.height / tilesZ;
  for (let y = 0; y < tilesZ; y++) {
    for (let x = 0; x < tilesX; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? colorA : colorB;
      ctx.fillRect(x * tw, y * th, tw, th);
    }
  }
  return c;
}
