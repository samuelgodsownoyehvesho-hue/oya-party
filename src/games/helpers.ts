import * as THREE from 'three';
import { assets, type PropKey } from '../core/assets';
import { PartyCharacter, type PlayerSlot } from '../core/character';
import type { NetClient } from '../core/net';

export function syncRemotePlayer(
  pc: PartyCharacter,
  net: NetClient,
  dt: number,
  onScoreChange: () => void
) {
  const remote = net.remoteStates.get(pc.slot.id);
  if (remote) {
    pc.root.position.lerp(
      new THREE.Vector3(remote.x, remote.y, remote.z),
      1 - Math.exp(-14 * dt)
    );
    pc.facing = remote.facing;
    pc.visual.rotation.y = remote.facing;
    pc.play(remote.anim, 0.1);
    if (remote.roundScore !== pc.slot.roundScore) {
      pc.slot.roundScore = remote.roundScore;
      onScoreChange();
    }
  }
  pc.updateVisuals(dt);
}

export function broadcastLocal(pc: PartyCharacter, net: NetClient) {
  net.sendState(
    pc.root.position.x,
    pc.root.position.y,
    pc.root.position.z,
    pc.facing,
    pc.getCurrentAnim(),
    pc.slot.roundScore
  );
}

export function makeTextCanvasTexture(
  text: string,
  bg: string,
  fg = '#FBF7EE',
  fontSize = 116
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#FBF7EE';
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.fillStyle = fg;
  ctx.font = `800 ${fontSize}px "Bricolage Grotesque", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function addCornerPalms(group: THREE.Group, distX = 11.5, distZ = 9.5) {
  [
    [-distX, -distZ],
    [distX, -distZ],
    [-distX, distZ],
    [distX, distZ],
  ].forEach(([x, z], i) => {
    const p = assets.cloneProp('palm-tree', 5.8);
    p.position.set(x, 0, z);
    p.rotation.y = i * 1.4;
    group.add(p);
  });
}

export function spawnLineup(
  group: THREE.Group,
  players: PlayerSlot[],
  positions: Array<{ x: number; z: number; facing?: number }>
): PartyCharacter[] {
  return players.map((slot, idx) => {
    slot.roundScore = 0;
    const pos = positions[idx % positions.length];
    const pc = new PartyCharacter(slot, true);
    pc.root.position.set(pos.x, 0, pos.z);
    if (pos.facing !== undefined) {
      pc.facing = pos.facing;
      pc.visual.rotation.y = pos.facing;
    }
    group.add(pc.root);
    return pc;
  });
}

export function addSculptedProp(
  group: THREE.Group,
  key: PropKey,
  height: number,
  x: number,
  z: number,
  rotY = 0,
  tint?: number
): THREE.Group {
  const m = assets.cloneProp(key, height, tint !== undefined ? { tint } : undefined);
  m.position.set(x, 0, z);
  m.rotation.y = rotY;
  group.add(m);
  return m;
}
