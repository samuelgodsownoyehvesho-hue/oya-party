import * as THREE from 'three';
import { assets, type PropKey } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

interface ProduceItem {
  id: number;
  mesh: THREE.Group;
  key: PropKey;
  value: number;
  x: number;
  z: number;
  carrierId: string | null;
  phase: number;
}

interface DropZone {
  playerId: string;
  x: number;
  z: number;
  beacon: THREE.Mesh;
}

const BOUNDS = { minX: -9.8, maxX: 9.8, minZ: -8.6, maxZ: 8.6 };

export class MarketScrambleGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private items: ProduceItem[] = [];
  private zones: DropZone[] = [];
  private nextItemId = 1;
  private spawnTimer = 0.25;
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    // Sunlit green surround
    const outerGrass = new THREE.Mesh(
      new THREE.CylinderGeometry(36, 40, 2, 48),
      new THREE.MeshStandardMaterial({ color: 0x67b85c, roughness: 0.9 })
    );
    outerGrass.position.y = -1.06;
    outerGrass.receiveShadow = true;
    this.group.add(outerGrass);

    // Checkered Mile 12 terracotta-sandstone courtyard floor
    const tileTex = new THREE.CanvasTexture(makeTiledGround(22, 19, '#F6E6C9', '#EDD7B1', 10, 10));
    tileTex.colorSpace = THREE.SRGBColorSpace;
    const plaza = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.3, 19.6),
      new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.82 })
    );
    plaza.position.y = -0.15;
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Decorative backdrop props (palms, baobab, suya grill stall)
    const deco: Array<[PropKey, number, number, number, number]> = [
      ['palm-tree', 6.4, -13.2, -9.8, 0.5],
      ['palm-tree', 6.2, 13.2, -9.8, -0.6],
      ['baobab-tree', 7.2, 0, -13.4, 0.2],
      ['skewer-grill-stall', 3.1, 0, -10.6, 0],
      ['palm-tree', 5.8, -13.5, 6.2, 1.5],
      ['palm-tree', 5.8, 13.5, 6.2, -1.5],
      ['bush', 1.1, -11.8, 0, 0],
      ['bush', 1.1, 11.8, 0, 1.2],
    ];
    for (const [k, h, x, z, r] of deco) {
      const p = assets.cloneProp(k, h);
      p.position.set(x, 0, z);
      p.rotation.y = r;
      this.group.add(p);
    }

    // 4 Corner Delivery Stalls (one per player!)
    const corners = [
      { x: -7.8, z: -6.6, stallX: -9.8, stallZ: -8.6, rot: Math.PI * 0.25 },
      { x: 7.8, z: -6.6, stallX: 9.8, stallZ: -8.6, rot: -Math.PI * 0.25 },
      { x: -7.8, z: 6.6, stallX: -9.8, stallZ: 8.6, rot: Math.PI * 0.75 },
      { x: 7.8, z: 6.6, stallX: 9.8, stallZ: 8.6, rot: -Math.PI * 0.75 },
    ];

    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const c = corners[idx % corners.length];

      const stall = assets.cloneProp('night-market-stall', 2.8, { tint: slot.colorHex });
      stall.position.set(c.stallX, 0, c.stallZ);
      stall.rotation.y = c.rot;
      this.group.add(stall);

      // Glowing player drop pad
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.7, 1.8, 0.08, 32),
        new THREE.MeshStandardMaterial({
          color: slot.colorHex,
          roughness: 0.4,
          emissive: slot.colorHex,
          emissiveIntensity: 0.22,
        })
      );
      pad.position.set(c.x, 0.04, c.z);
      pad.receiveShadow = true;
      this.group.add(pad);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.78, 2.02, 36),
        new THREE.MeshBasicMaterial({ color: 0xfbf7ee, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(c.x, 0.06, c.z);
      this.group.add(ring);

      this.zones.push({ playerId: slot.id, x: c.x, z: c.z, beacon: pad });

      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(c.x * 0.65, 0, c.z * 0.65);
      pc.facing = Math.atan2(-c.x, -c.z);
      pc.visual.rotation.y = pc.facing;
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    for (let i = 0; i < 8; i++) this.spawnProduce();

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 16.5, 16.0),
      new THREE.Vector3(0, 0.2, 0),
      true
    );
  }

  private spawnProduce() {
    if (this.items.filter((i) => !i.carrierId).length >= 10) return;

    const roll = Math.random();
    let key: PropKey = 'corn-cob';
    let value = 1;
    let targetH = 0.78;

    if (roll < 0.24) {
      key = 'chili-pepper';
      value = 3; // Hot Scotch Bonnet / Pepper = 3 pts!
      targetH = 0.72;
    } else if (roll < 0.5) {
      key = 'fruit-basket';
      value = 2;
      targetH = 0.85;
    } else if (roll < 0.75) {
      key = 'coconut';
      value = 1;
      targetH = 0.62;
    }

    const x = (Math.random() - 0.5) * 11.5;
    const z = (Math.random() - 0.5) * 9.5;

    const mesh = assets.cloneProp(key, targetH);
    mesh.position.set(x, 0.25, z);
    this.group.add(mesh);

    this.items.push({
      id: this.nextItemId++,
      mesh,
      key,
      value,
      x,
      z,
      carrierId: null,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private getCarriedItem(playerId: string): ProduceItem | undefined {
    return this.items.find((i) => i.carrierId === playerId);
  }

  private dropItem(item: ProduceItem, atX: number, atZ: number) {
    const carrier = this.chars.find((c) => c.slot.id === item.carrierId);
    if (carrier) {
      carrier.carryAnchor.remove(item.mesh);
    }
    item.carrierId = null;
    item.x = Math.max(-7.5, Math.min(7.5, atX));
    item.z = Math.max(-6.5, Math.min(6.5, atZ));
    item.mesh.position.set(item.x, 0.25, item.z);
    item.mesh.scale.setScalar(1);
    this.group.add(item.mesh);
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; dash: boolean } {
    const carried = this.getCarriedItem(pc.slot.id);
    const zone = this.zones.find((z) => z.playerId === pc.slot.id)!;
    const pos = pc.root.position;

    if (carried) {
      const dx = zone.x - pos.x;
      const dz = zone.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: dx / d, z: dz / d, dash: d > 5 && Math.random() < 0.02 };
    }

    let best: ProduceItem | null = null;
    let bestScore = -Infinity;
    for (const item of this.items) {
      if (item.carrierId) continue;
      const dist = Math.hypot(item.x - pos.x, item.z - pos.z);
      const s = item.value * 4.5 - dist;
      if (s > bestScore) {
        bestScore = s;
        best = item;
      }
    }

    if (!best) return { x: 0, z: 0, dash: false };
    const dx = best.x - pos.x;
    const dz = best.z - pos.z;
    const d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d, dash: d > 4 && Math.random() < 0.015 };
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;

    // Pulse beacons subtly
    this.zones.forEach((z, idx) => {
      const mat = z.beacon.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.2 + Math.sin(this.time * 4 + idx) * 0.1;
    });

    // Spawn waves of fresh market produce
    this.spawnTimer -= dt;
    if (active && this.spawnTimer <= 0) {
      this.spawnTimer = 1.25;
      this.spawnProduce();
    }

    // Animate loose produce on the plaza
    for (const item of this.items) {
      if (!item.carrierId) {
        item.mesh.rotation.y += dt * 1.9;
        item.mesh.position.y = 0.22 + Math.sin(this.time * 3.8 + item.phase) * 0.1;
      } else {
        item.mesh.rotation.y += dt * 2.4;
      }
    }

    // Update players
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      const carrying = this.getCarriedItem(pc.slot.id);
      const speed = carrying ? 6.6 : 7.8;

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) {
          sfx.jump();
          this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 0.4, 0)), [0xf4b400, 0xfbf7ee], 8, 3.5, 10);
        }
        pc.moveWithInput(dt, input.x, input.z, speed, BOUNDS);
        this.ctx.net.sendState(
          pc.root.position.x,
          pc.root.position.y,
          pc.root.position.z,
          pc.facing,
          pc.getCurrentAnim(),
          pc.slot.roundScore
        );
      } else if (pc.slot.isHuman) {
        const remote = this.ctx.net.remoteStates.get(pc.slot.id);
        if (remote) {
          pc.root.position.lerp(new THREE.Vector3(remote.x, remote.y, remote.z), 1 - Math.exp(-14 * dt));
          pc.facing = remote.facing;
          pc.visual.rotation.y = remote.facing;
          pc.play(remote.anim, 0.1);
          if (remote.roundScore !== pc.slot.roundScore) {
            pc.slot.roundScore = remote.roundScore;
            this.ctx.onScoreChange();
          }
        }
        pc.updateVisuals(dt);
      } else {
        const bot = this.computeBotInput(pc);
        if (bot.dash) pc.triggerDash(bot.x, bot.z, 13.5);
        pc.moveWithInput(dt, bot.x, bot.z, carrying ? 6.0 : 6.9, BOUNDS);
      }

      // Grab loose produce if hands are free
      if (!carrying && pc.stunTimer <= 0) {
        for (const item of this.items) {
          if (item.carrierId) continue;
          if (Math.hypot(pc.root.position.x - item.x, pc.root.position.z - item.z) < 1.15) {
            item.carrierId = pc.slot.id;
            this.group.remove(item.mesh);
            item.mesh.position.set(0, 0, 0);
            pc.carryAnchor.add(item.mesh);
            if (pc.slot.isLocal) {
              sfx.click();
              if (item.value === 3) this.ctx.onCallout('HOT PEPPER! Bank it for +3!', '#E44D2E');
            }
            break;
          }
        }
      }

      // Deliver carried produce to own stall zone
      if (carrying) {
        const zone = this.zones.find((z) => z.playerId === pc.slot.id)!;
        if (Math.hypot(pc.root.position.x - zone.x, pc.root.position.z - zone.z) < 2.05) {
          pc.slot.roundScore += carrying.value;
          this.ctx.onScoreChange();
          pc.carryAnchor.remove(carrying.mesh);
          const idx = this.items.indexOf(carrying);
          if (idx >= 0) this.items.splice(idx, 1);

          this.ctx.world.spawnBurst(
            new THREE.Vector3(zone.x, 1.0, zone.z),
            [pc.slot.colorHex, 0xf4b400, 0xfbf7ee],
            16,
            5.5,
            13
          );
          if (pc.slot.isLocal) {
            sfx.coin(carrying.value >= 3);
            this.ctx.onCallout(`+${carrying.value} BANKED!`, pc.slot.color);
          }
        }
      }
    }

    // Dash-bump stealing between rivals!
    if (active) {
      for (const a of this.chars) {
        if (a.dashTimer <= 0) continue;
        for (const b of this.chars) {
          if (a === b || b.stunTimer > 0) continue;
          const dx = b.root.position.x - a.root.position.x;
          const dz = b.root.position.z - a.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1.35) {
            const nx = dx / (dist || 1);
            const nz = dz / (dist || 1);
            b.applyBonk(nx * 7.5, nz * 7.5, 0.55);
            const dropped = this.getCarriedItem(b.slot.id);
            if (dropped) {
              this.dropItem(dropped, b.root.position.x - nx * 1.4, b.root.position.z - nz * 1.4);
            }
            if (a.slot.isLocal || b.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.28);
            }
          }
        }
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
