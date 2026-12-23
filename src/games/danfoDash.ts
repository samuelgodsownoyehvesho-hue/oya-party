import * as THREE from 'three';
import { assets, type PropKey } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import type { MinigameContext, MinigameInstance } from './types';

interface Vehicle {
  mesh: THREE.Group;
  laneZ: number;
  dir: 1 | -1;
  speed: number;
  halfLen: number;
  halfWid: number;
}

interface Pickup {
  mesh: THREE.Group;
  x: number;
  z: number;
  isStar: boolean;
  value: number;
  phase: number;
}

const LANES = [-6.0, -3.0, 0.0, 3.0, 6.0];
const BOUNDS = { minX: -10.5, maxX: 10.5, minZ: -8.2, maxZ: 8.2 };

export class DanfoDashGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private vehicles: Vehicle[] = [];
  private pickups: Pickup[] = [];
  private spawnTimer = 0.4;
  private pickupTimer = 0.2;
  private invuln = new Map<string, number>();
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    // Lagos Lagoon water backdrop beneath Third Mainland highway
    const lagoon = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x2a97c7, roughness: 0.35, metalness: 0.1 })
    );
    lagoon.rotation.x = -Math.PI / 2;
    lagoon.position.y = -1.4;
    this.group.add(lagoon);

    // Asphalt highway deck
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(58, 1.4, 17.5),
      new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.85 })
    );
    road.position.y = -0.7;
    road.receiveShadow = true;
    this.group.add(road);

    // Warm sunlit pedestrian sidewalks (north & south)
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 });
    [-9.8, 9.8].forEach((z) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(58, 1.56, 2.5), curbMat);
      curb.position.set(0, -0.68, z);
      curb.receiveShadow = true;
      this.group.add(curb);
    });

    // Crisp dashed lane markings
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xfbf7ee });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xf4b400 });
    for (let i = 0; i < LANES.length - 1; i++) {
      const lineZ = (LANES[i] + LANES[i + 1]) / 2;
      for (let x = -24; x <= 24; x += 4.2) {
        const dash = new THREE.Mesh(
          new THREE.PlaneGeometry(2.1, 0.18),
          i === 1 || i === 2 ? yellowMat : lineMat
        );
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(x, 0.02, lineZ);
        this.group.add(dash);
      }
    }

    // Palm trees, street lights & market stalls along the expressway edge
    for (let x = -18; x <= 18; x += 9) {
      const palmN = assets.cloneProp('palm-tree', 5.8);
      palmN.position.set(x, 0.1, -10.5);
      palmN.rotation.y = x * 0.5;
      this.group.add(palmN);

      const lightN = assets.cloneProp('street-light', 5.4);
      lightN.position.set(x + 4.5, 0.1, -9.4);
      lightN.rotation.y = Math.PI;
      this.group.add(lightN);
    }

    const stall = assets.cloneProp('night-market-stall', 3.0);
    stall.position.set(-13.5, 0.1, -10.2);
    this.group.add(stall);

    const grill = assets.cloneProp('skewer-grill-stall', 3.0);
    grill.position.set(13.5, 0.1, -10.2);
    this.group.add(grill);

    // Spawn players cleanly on the safe southern sidewalk
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set((idx - 1.5) * 3.4, 0, 7.6);
      pc.facing = Math.PI;
      pc.visual.rotation.y = Math.PI;
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    // Seed initial coins & a few vehicles
    for (let i = 0; i < 8; i++) this.spawnPickup();
    for (let i = 0; i < 4; i++) this.spawnVehicle(true);

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 14.5, 16.5),
      new THREE.Vector3(0, 0.5, -0.5),
      true
    );
  }

  private spawnVehicle(midRoad = false) {
    const laneIdx = Math.floor(Math.random() * LANES.length);
    const laneZ = LANES[laneIdx];
    const dir: 1 | -1 = laneIdx % 2 === 0 ? 1 : -1;

    const roll = Math.random();
    let key: PropKey = 'taxi';
    let targetH = 1.75;
    let halfLen = 2.15;
    let halfWid = 0.95;
    let tint: number | undefined;

    if (roll < 0.34) {
      key = 'city-bus';
      targetH = 2.65;
      halfLen = 4.3;
      halfWid = 1.15;
      tint = 0xf4b400; // Iconic Danfo gold!
    } else if (roll < 0.62) {
      key = 'delivery-van';
      targetH = 2.15;
      halfLen = 2.45;
      halfWid = 1.05;
      tint = 0xf4b400;
    } else if (roll < 0.82) {
      key = 'taxi';
      targetH = 1.65;
      halfLen = 2.25;
      halfWid = 0.98;
    } else {
      key = 'compact-car';
      targetH = 1.5;
      halfLen = 1.85;
      halfWid = 0.92;
      tint = Math.random() < 0.5 ? 0x0b7a4b : 0xe44d2e;
    }

    const startX = midRoad
      ? (Math.random() - 0.5) * 26
      : dir === 1
      ? -27 - Math.random() * 5
      : 27 + Math.random() * 5;

    // Avoid overlapping an existing vehicle in same lane
    for (const v of this.vehicles) {
      if (Math.abs(v.laneZ - laneZ) < 0.5 && Math.abs(v.mesh.position.x - startX) < v.halfLen + halfLen + 4.5) {
        return;
      }
    }

    const mesh = assets.cloneProp(key, targetH, tint !== undefined ? { tint } : undefined);
    mesh.position.set(startX, 0, laneZ);
    // Vehicle GLBs align along Z, so rotate ±90° to travel along X
    mesh.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
    this.group.add(mesh);

    const baseSpeed = key === 'city-bus' ? 8.2 : key === 'delivery-van' ? 9.6 : 11.4;
    this.vehicles.push({
      mesh,
      laneZ,
      dir,
      speed: baseSpeed + Math.random() * 3.2,
      halfLen,
      halfWid,
    });
  }

  private spawnPickup() {
    if (this.pickups.length >= 12) return;
    const isStar = Math.random() < 0.24;
    const laneZ = LANES[Math.floor(Math.random() * LANES.length)];
    const x = (Math.random() - 0.5) * 18.5;

    const mesh = assets.cloneProp(isStar ? 'star-pickup' : 'spinning-coin', isStar ? 1.05 : 0.72);
    mesh.position.set(x, 0.55, laneZ);
    this.group.add(mesh);

    this.pickups.push({
      mesh,
      x,
      z: laneZ,
      isStar,
      value: isStar ? 3 : 1,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; jump: boolean } {
    const pos = pc.root.position;
    // Check immediate vehicle danger in current lane
    let dangerX = 0;
    let dangerZ = 0;
    let jump = false;

    for (const v of this.vehicles) {
      if (Math.abs(v.laneZ - pos.z) < v.halfWid + 1.0) {
        const dx = pos.x - v.mesh.position.x;
        // Approaching vehicle!
        if (Math.sign(dx) === v.dir && Math.abs(dx) < v.halfLen + 5.8) {
          dangerZ += pos.z > 0 ? -1.4 : 1.4;
          dangerX += v.dir * 0.4;
          if (Math.abs(dx) < v.halfLen + 1.8) jump = true;
        }
      }
    }

    if (Math.hypot(dangerX, dangerZ) > 0.2) {
      const len = Math.hypot(dangerX, dangerZ);
      return { x: dangerX / len, z: dangerZ / len, jump };
    }

    // Otherwise chase highest-value nearest pickup
    let best: Pickup | null = null;
    let bestScore = -Infinity;
    for (const p of this.pickups) {
      const dist = Math.hypot(p.x - pos.x, p.z - pos.z);
      const val = p.value * 4 - dist;
      if (val > bestScore) {
        bestScore = val;
        best = p;
      }
    }

    if (!best) return { x: 0, z: 0, jump: false };
    const dx = best.x - pos.x;
    const dz = best.z - pos.z;
    const d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d, jump: false };
  }

  public update(dt: number, input: InputState, timeLeft: number, active: boolean) {
    this.time += dt;

    // Speed ramp near end of round
    const heat = active ? 1 + Math.max(0, (34 - timeLeft) / 34) * 0.35 : 0.45;

    // Spawn & advance vehicles
    this.spawnTimer -= dt * heat;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.68 + Math.random() * 0.42;
      this.spawnVehicle(false);
    }

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      v.mesh.position.x += v.dir * v.speed * heat * dt;
      // Subtle suspension bounce
      v.mesh.position.y = Math.abs(Math.sin(this.time * 12 + i)) * 0.04;
      if (Math.abs(v.mesh.position.x) > 33) {
        this.group.remove(v.mesh);
        this.vehicles.splice(i, 1);
      }
    }

    // Spin & bob pickups
    this.pickupTimer -= dt;
    if (active && this.pickupTimer <= 0) {
      this.pickupTimer = 0.9;
      this.spawnPickup();
    }
    for (const p of this.pickups) {
      p.mesh.rotation.y += dt * 2.6;
      p.mesh.position.y = 0.45 + Math.sin(this.time * 4 + p.phase) * 0.16;
    }

    // Update players
    for (const pc of this.chars) {
      const inv = Math.max(0, (this.invuln.get(pc.slot.id) ?? 0) - dt);
      this.invuln.set(pc.slot.id, inv);
      pc.visual.visible = inv <= 0 || Math.floor(this.time * 16) % 2 === 0;

      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(9.2)) {
          sfx.jump();
        }
        pc.moveWithInput(dt, input.x, input.z, 7.6, BOUNDS);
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
        if (bot.jump) pc.triggerJump(9.2);
        pc.moveWithInput(dt, bot.x, bot.z, 6.7, BOUNDS);
      }

      // Coin / star pickup check
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const p = this.pickups[i];
        if (Math.hypot(pc.root.position.x - p.x, pc.root.position.z - p.z) < 1.15) {
          pc.slot.roundScore += p.value;
          this.ctx.onScoreChange();
          if (pc.slot.isLocal) {
            sfx.coin(p.isStar);
            if (p.isStar) this.ctx.onCallout('+3 STAR!', '#F4B400');
          }
          this.ctx.world.spawnBurst(
            new THREE.Vector3(p.x, 0.8, p.z),
            p.isStar ? [0xf4b400, 0xfff5c0] : [0xf4b400, 0x0b7a4b],
            12,
            5,
            14
          );
          this.group.remove(p.mesh);
          this.pickups.splice(i, 1);
        }
      }

      // Vehicle collision check
      if (inv <= 0 && pc.root.position.y < 1.35) {
        for (const v of this.vehicles) {
          const dx = Math.abs(pc.root.position.x - v.mesh.position.x);
          const dz = Math.abs(pc.root.position.z - v.laneZ);
          if (dx < v.halfLen + 0.42 && dz < v.halfWid + 0.35) {
            this.invuln.set(pc.slot.id, 1.45);
            const pushZ = pc.root.position.z >= v.laneZ ? 7.5 : -7.5;
            pc.applyBonk(v.dir * 6.5, pushZ, 0.6);
            if (pc.slot.roundScore > 0) {
              pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 1);
              this.ctx.onScoreChange();
            }
            this.ctx.world.spawnBurst(
              pc.root.position.clone().add(new THREE.Vector3(0, 1, 0)),
              [0xe44d2e, 0xf4b400, 0xfbf7ee],
              16,
              6.5,
              15
            );
            if (pc.slot.isLocal) {
              sfx.horn();
              sfx.bonk();
              this.ctx.world.shake(0.45);
              this.ctx.onCallout('GBAM! Watch that Danfo!', '#E44D2E');
            }
            break;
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
