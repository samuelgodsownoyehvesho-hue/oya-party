import * as THREE from 'three';
import { assets, type PropKey } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { addCornerPalms, addSculptedProp, broadcastLocal, spawnLineup, syncRemotePlayer } from './helpers';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

/* ============================================================================
   31. OSHODI SLALOM (Auto-Scroll High-Speed Lane Weave!)
   ============================================================================ */
export class OkadaSlalomGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private obstacles: Array<{ mesh: THREE.Group; x: number; z: number; isCoin: boolean }> = [];
  private spawnTimer = 0.25;
  private invuln = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const road = new THREE.Mesh(new THREE.BoxGeometry(15, 0.5, 42), new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.85 }));
    road.position.y = -0.25;
    road.receiveShadow = true;
    this.group.add(road);

    for (let z = -16; z <= 16; z += 8) {
      addSculptedProp(this.group, 'palm-tree', 5.6, -9.2, z);
      addSculptedProp(this.group, 'palm-tree', 5.6, 9.2, z, Math.PI);
    }

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.2, z: 6.2, facing: Math.PI },
      { x: -1.4, z: 6.2, facing: Math.PI },
      { x: 1.4, z: 6.2, facing: Math.PI },
      { x: 4.2, z: 6.2, facing: Math.PI },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 9.2, 15.8), new THREE.Vector3(0, 0.6, -4), true);
  }

  private spawnItem() {
    const laneX = [-4.6, -1.6, 1.6, 4.6][Math.floor(Math.random() * 4)];
    const isCoin = Math.random() < 0.56;
    const key: PropKey = isCoin ? 'spinning-coin' : Math.random() < 0.5 ? 'taxi' : 'compact-car';
    const mesh = assets.cloneProp(key, isCoin ? 0.85 : 1.55);
    mesh.position.set(laneX, isCoin ? 0.5 : 0, -21);
    this.group.add(mesh);
    this.obstacles.push({ mesh, x: laneX, z: -21, isCoin });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0.42;
        this.spawnItem();
      }
    }

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.z += 15.5 * dt;
      o.mesh.position.z = o.z;
      if (o.isCoin) o.mesh.rotation.y += dt * 4;
      if (o.z > 13) {
        this.group.remove(o.mesh);
        this.obstacles.splice(i, 1);
      }
    }

    const bounds = { minX: -6.2, maxX: 6.2, minZ: 4.5, maxZ: 7.4 };
    for (const pc of this.chars) {
      const inv = Math.max(0, (this.invuln.get(pc.slot.id) ?? 0) - dt);
      this.invuln.set(pc.slot.id, inv);
      pc.visual.visible = inv <= 0 || Math.floor(performance.now() * 0.02) % 2 === 0;
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(9.8)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z * 0.4, 8.6, bounds);
        pc.play(pc.grounded ? 'run' : 'jump', 0.08);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        let steer = 0;
        for (const o of this.obstacles) {
          if (!o.isCoin && o.z < pc.root.position.z && o.z > pc.root.position.z - 8 && Math.abs(o.x - pc.root.position.x) < 1.8) {
            steer += pc.root.position.x >= o.x ? 1.5 : -1.5;
          } else if (o.isCoin && o.z < pc.root.position.z && o.z > pc.root.position.z - 10) {
            steer += Math.sign(o.x - pc.root.position.x) * 0.4;
          }
        }
        pc.moveWithInput(dt, Math.max(-1, Math.min(1, steer)), 0, 7.2, bounds);
        pc.play('run', 0.08);
      }

      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const o = this.obstacles[i];
        if (Math.hypot(pc.root.position.x - o.x, pc.root.position.z - o.z) < (o.isCoin ? 1.25 : 1.35)) {
          if (o.isCoin) {
            pc.slot.roundScore += 2;
            this.ctx.onScoreChange();
            if (pc.slot.isLocal) sfx.coin(false);
            this.group.remove(o.mesh);
            this.obstacles.splice(i, 1);
          } else if (inv <= 0 && pc.root.position.y < 1.25) {
            this.invuln.set(pc.slot.id, 1.3);
            pc.applyBonk(0, 4, 0.5);
            pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 1);
            this.ctx.onScoreChange();
            if (pc.slot.isLocal) {
              sfx.horn();
              sfx.bonk();
              this.ctx.world.shake(0.35);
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

/* ============================================================================
   32. PURE WATER CATCH (Sky Drop Rush!)
   ============================================================================ */
export class WaterCatchGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private drops: Array<{ mesh: THREE.Group; shadow: THREE.Mesh; x: number; y: number; z: number; kind: 'good' | 'gold' | 'bomb' }> = [];
  private spawnTimer = 0.25;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(19, 0.4, 16), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 11.2, 9.2);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -3.5, z: -2.2 },
      { x: 3.5, z: -2.2 },
      { x: -3.5, z: 2.2 },
      { x: 3.5, z: 2.2 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.5, 14.8), new THREE.Vector3(0, 0.4, 0), true);
  }

  private spawnDrop() {
    const r = Math.random();
    const kind: 'good' | 'gold' | 'bomb' = r < 0.22 ? 'bomb' : r < 0.45 ? 'gold' : 'good';
    const x = (Math.random() - 0.5) * 15;
    const z = (Math.random() - 0.5) * 12;
    const key: PropKey = kind === 'bomb' ? 'firework-rocket' : kind === 'gold' ? 'star-pickup' : 'fruit-basket';
    const mesh = assets.cloneProp(key, kind === 'gold' ? 0.95 : 0.85);
    mesh.position.set(x, 12, z);
    this.group.add(mesh);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 24),
      new THREE.MeshBasicMaterial({ color: kind === 'bomb' ? 0xe44d2e : kind === 'gold' ? 0xf4b400 : 0x0284c7, transparent: true, opacity: 0.55 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(x, 0.04, z);
    this.group.add(shadow);
    this.drops.push({ mesh, shadow, x, y: 12, z, kind });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0.52;
        this.spawnDrop();
      }
    }

    const bounds = { minX: -8.8, maxX: 8.8, minZ: -7.2, maxZ: 7.2 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const good = this.drops.filter((d) => d.kind !== 'bomb').sort((a, b) => a.y - b.y)[0];
        if (good) {
          const dx = good.x - pc.root.position.x;
          const dz = good.z - pc.root.position.z;
          const len = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / len, dz / len, 6.6, bounds);
        }
      }
    }

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.y -= 5.8 * dt;
      d.mesh.position.y = Math.max(0, d.y);
      d.mesh.rotation.y += dt * 3;
      if (d.y <= 1.35) {
        let caught = false;
        for (const pc of this.chars) {
          if (Math.hypot(pc.root.position.x - d.x, pc.root.position.z - d.z) < 1.3) {
            caught = true;
            if (d.kind === 'bomb') {
              pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 2);
              pc.applyBonk(0, 0, 0.5);
              if (pc.slot.isLocal) {
                sfx.bonk();
                this.ctx.onCallout('BOOM! -2', '#E44D2E');
              }
            } else {
              const pts = d.kind === 'gold' ? 3 : 1;
              pc.slot.roundScore += pts;
              if (pc.slot.isLocal) sfx.coin(d.kind === 'gold');
            }
            this.ctx.onScoreChange();
            this.ctx.world.spawnBurst(new THREE.Vector3(d.x, 1, d.z), [d.kind === 'bomb' ? 0xe44d2e : 0xf4b400], 10, 5, 12);
            break;
          }
        }
        if (caught || d.y <= 0.1) {
          this.group.remove(d.mesh);
          this.group.remove(d.shadow);
          this.drops.splice(i, 1);
        }
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   33. SUYA GRILL MASTER (Timed Skewer Flip!)
   ============================================================================ */
export class SuyaFlipGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private grills: Array<{ x: number; z: number; ring: THREE.Mesh; cook: number }> = [];

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 16), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.8 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 11.5, 9);

    const spots = [
      [-6.0, -4.2],
      [6.0, -4.2],
      [-6.0, 4.2],
      [6.0, 4.2],
    ];
    for (const [x, z] of spots) {
      addSculptedProp(this.group, 'skewer-grill-stall', 2.6, x, z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.65, 2.1, 32), new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.06, z);
      this.group.add(ring);
      this.grills.push({ x, z, ring, cook: Math.random() * 0.5 });
    }

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -2.2, z: -1.5 },
      { x: 2.2, z: -1.5 },
      { x: -2.2, z: 1.5 },
      { x: 2.2, z: 1.5 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.8, 14.8), new THREE.Vector3(0, 0.4, 0), true);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      for (const g of this.grills) {
        g.cook += dt * 0.28;
        if (g.cook > 1.35) g.cook = 0; // burnt -> fresh meat
        const mat = g.ring.material as THREE.MeshBasicMaterial;
        if (g.cook >= 0.65 && g.cook <= 1.05) mat.color.setHex(0x0b7a4b); // PERFECT READY GREEN!
        else if (g.cook > 1.05) mat.color.setHex(0xe44d2e); // BURNT RED!
        else mat.color.setHex(0xf4b400); // COOKING GOLD
      }
    }

    const bounds = { minX: -9, maxX: 9, minZ: -7.2, maxZ: 7.2 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      let wantFlip = false;
      if (pc.slot.isLocal) {
        wantFlip = input.actionJustPressed;
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const ready = this.grills.find((g) => g.cook >= 0.62 && g.cook <= 1.05) ?? this.grills[0];
        const dx = ready.x - pc.root.position.x;
        const dz = ready.z - pc.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, d > 1.8 ? dx / d : 0, d > 1.8 ? dz / d : 0, 6.6, bounds);
        if (d < 2.5 && ready.cook >= 0.68 && ready.cook <= 1.02) wantFlip = true;
      }

      if (wantFlip) {
        const near = this.grills.find((g) => Math.hypot(pc.root.position.x - g.x, pc.root.position.z - g.z) < 2.8);
        if (near) {
          if (near.cook >= 0.65 && near.cook <= 1.05) {
            near.cook = 0;
            pc.slot.roundScore += 4;
            pc.triggerJump(6.5);
            this.ctx.onScoreChange();
            this.ctx.world.spawnBurst(new THREE.Vector3(near.x, 1.5, near.z), [0x0b7a4b, 0xf4b400], 16, 6, 12);
            if (pc.slot.isLocal) {
              sfx.goal();
              this.ctx.onCallout('PERFECT SUYA SERVED! +4', '#0B7A4B');
            }
          } else {
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.onCallout(near.cook > 1.05 ? 'BURNT!' : 'NOT READY YET — WAIT FOR GREEN!', '#E44D2E');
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

/* ============================================================================
   34. CMS MOTOR PARK (3 Glowing Parking Bays for 4 Players!)
   ============================================================================ */
export class KekeParkGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private bays: Array<{ x: number; z: number; pad: THREE.Mesh; claimedBy: string | null }> = [];
  private timer = 4.2;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const lot = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 17), new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.85 }));
    lot.position.y = -0.2;
    lot.receiveShadow = true;
    this.group.add(lot);
    addSculptedProp(this.group, 'city-bus', 2.8, -11.5, -5.5, 0.2, 0xf4b400);
    addSculptedProp(this.group, 'taxi', 1.8, 11.2, -5.0, -0.4);
    addCornerPalms(this.group, 12.2, 9.5);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -3, z: -2 },
      { x: 3, z: -2 },
      { x: -3, z: 2 },
      { x: 3, z: 2 },
    ]);
    this.spawnBays();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 14.5), new THREE.Vector3(0, 0.2, 0), true);
  }

  private spawnBays() {
    this.bays.forEach((b) => this.group.remove(b.pad));
    this.bays = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.random();
      const r = 4.5 + Math.random() * 2.2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r * 0.85;
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.1, 2.6),
        new THREE.MeshStandardMaterial({ color: 0x0b7a4b, emissive: 0x0b7a4b, emissiveIntensity: 0.45 })
      );
      pad.position.set(x, 0.05, z);
      this.group.add(pad);
      this.bays.push({ x, z, pad, claimedBy: null });
    }
    this.timer = 4.2;
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.timer -= dt;
      if (this.timer <= 0 || this.bays.every((b) => b.claimedBy)) {
        for (const pc of this.chars) {
          if (this.bays.some((b) => b.claimedBy === pc.slot.id)) {
            pc.slot.roundScore += 4;
          }
        }
        this.ctx.onScoreChange();
        sfx.horn();
        this.spawnBays();
      }
    }

    const bounds = { minX: -9.2, maxX: 9.2, minZ: -7.8, maxZ: 7.8 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      const parked = this.bays.find((b) => b.claimedBy === pc.slot.id);
      if (parked) {
        pc.root.position.lerp(new THREE.Vector3(parked.x, 0, parked.z), 0.25);
        pc.play('wave', 0.1);
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const open = this.bays.filter((b) => !b.claimedBy);
        if (open.length) {
          const b = open[0];
          const dx = b.x - pc.root.position.x;
          const dz = b.z - pc.root.position.z;
          const d = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / d, dz / d, 6.8, bounds);
        }
      }

      for (const b of this.bays) {
        if (!b.claimedBy && Math.hypot(pc.root.position.x - b.x, pc.root.position.z - b.z) < 1.35) {
          b.claimedBy = pc.slot.id;
          (b.pad.material as THREE.MeshStandardMaterial).color.setHex(pc.slot.colorHex);
          if (pc.slot.isLocal) {
            sfx.coin(true);
            this.ctx.onCallout('PARKED! +4', '#0B7A4B');
          }
          break;
        }
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   35. GEN FUEL & CRANK (Bring Fuel + Slam Space 3x!)
   ============================================================================ */
export class GenCrankGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private stations: Array<{ playerId: string; x: number; z: number; cranks: number; light: THREE.Mesh }> = [];
  private hasFuel = new Set<string>();
  private fuelModels = new Map<string, THREE.Group>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 17), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 11.5, 9.5);

    // Center Fuel Depot
    const depot = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.2, 0.1, 32), new THREE.MeshStandardMaterial({ color: 0xf4b400, emissive: 0xf4b400, emissiveIntensity: 0.3 }));
    depot.position.y = 0.05;
    this.group.add(depot);
    addSculptedProp(this.group, 'loot-bag', 1.25, 0, 0, 0, 0xf4b400);

    const corners = [
      { x: -7.2, z: -5.5 },
      { x: 7.2, z: -5.5 },
      { x: -7.2, z: 5.5 },
      { x: 7.2, z: 5.5 },
    ];
    this.chars = spawnLineup(
      this.group,
      this.ctx.players,
      corners.map((c) => ({ x: c.x * 0.65, z: c.z * 0.65 }))
    );

    this.chars.forEach((pc, i) => {
      const c = corners[i % corners.length];
      addSculptedProp(this.group, 'mystery-item-box', 1.4, c.x, c.z, 0, pc.slot.colorHex);
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 16), new THREE.MeshBasicMaterial({ color: 0x334155 }));
      light.position.set(c.x, 1.9, c.z);
      this.group.add(light);
      this.stations.push({ playerId: pc.slot.id, x: c.x, z: c.z, cranks: 0, light });
    });

    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 14.8), new THREE.Vector3(0, 0.3, 0), true);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const bounds = { minX: -9.2, maxX: 9.2, minZ: -7.8, maxZ: 7.8 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      const st = this.stations.find((s) => s.playerId === pc.slot.id)!;
      const fueled = this.hasFuel.has(pc.slot.id);
      let crankNow = false;

      if (pc.slot.isLocal) {
        crankNow = input.actionJustPressed;
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const tx = fueled ? st.x : 0;
        const tz = fueled ? st.z : 0;
        const dx = tx - pc.root.position.x;
        const dz = tz - pc.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, d > 1.4 ? dx / d : 0, d > 1.4 ? dz / d : 0, 6.7, bounds);
        if (fueled && d < 2.2 && Math.random() < 0.08) crankNow = true;
      }

      if (!fueled && Math.hypot(pc.root.position.x, pc.root.position.z) < 2.3) {
        this.hasFuel.add(pc.slot.id);
        const can = assets.cloneProp('loot-bag', 0.72, { tint: 0xf4b400 });
        pc.carryAnchor.add(can);
        this.fuelModels.set(pc.slot.id, can);
        if (pc.slot.isLocal) {
          sfx.click();
          this.ctx.onCallout('RUN TO YOUR GEN & TAP SPACE 3×!', '#F4B400');
        }
      }

      if (fueled && crankNow && Math.hypot(pc.root.position.x - st.x, pc.root.position.z - st.z) < 2.5) {
        st.cranks++;
        pc.triggerJump(4.5);
        if (pc.slot.isLocal) sfx.kick();
        if (st.cranks >= 3) {
          st.cranks = 0;
          this.hasFuel.delete(pc.slot.id);
          const m = this.fuelModels.get(pc.slot.id);
          if (m) pc.carryAnchor.remove(m);
          pc.slot.roundScore += 5;
          this.ctx.onScoreChange();
          (st.light.material as THREE.MeshBasicMaterial).color.setHex(0xf4b400);
          this.ctx.world.spawnBurst(new THREE.Vector3(st.x, 1.8, st.z), [0xf4b400, 0x0b7a4b], 18, 6, 12);
          if (pc.slot.isLocal) {
            sfx.goal();
            this.ctx.onCallout('UP NEPA!! POWER RESTORED +5', '#0B7A4B');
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

/* ============================================================================
   36. ALABA AUCTION (Mystery Crates with Subtle Visual Tells!)
   ============================================================================ */
export class BarterBidGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private crates: Array<{ x: number; mesh: THREE.Group; ring: THREE.Mesh; reward: number }> = [];
  private phase: 'pick' | 'reveal' = 'pick';
  private timer = 4.5;
  private botTarget = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 15), new THREE.MeshStandardMaterial({ color: 0xf6e6c9, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 11.5, 8.5);

    [-6.0, 0, 6.0].forEach((x) => {
      const mesh = addSculptedProp(this.group, 'mystery-item-box', 1.65, x, -2.0);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.3, 32), new THREE.MeshBasicMaterial({ color: 0xf4b400, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.05, -2.0);
      this.group.add(ring);
      this.crates.push({ x, mesh, ring, reward: 2 });
    });

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.5, z: 4.5 },
      { x: -1.5, z: 4.5 },
      { x: 1.5, z: 4.5 },
      { x: 4.5, z: 4.5 },
    ]);
    this.newAuction();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 12.2, 14.5), new THREE.Vector3(0, 0.5, -1), true);
  }

  private newAuction() {
    this.phase = 'pick';
    this.timer = 4.5;
    const rewards = [6, 2, -2].sort(() => Math.random() - 0.5);
    this.crates.forEach((c, i) => {
      c.reward = rewards[i];
      (c.ring.material as THREE.MeshBasicMaterial).color.setHex(0xf4b400);
    });
    this.botTarget.clear();
    for (const pc of this.chars) {
      if (!pc.slot.isHuman) this.botTarget.set(pc.slot.id, Math.floor(Math.random() * 3));
    }
    this.ctx.onBanner(`<div class="quiz-banner"><div class="quiz-q">LOOK FOR GOLD SPARKLES — PICK YOUR CRATE!</div></div>`);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    // Subtle gold sparkle clue above the +6 Jackpot crate!
    if (active && this.phase === 'pick') {
      const jackpot = this.crates.find((c) => c.reward === 6);
      if (jackpot && Math.random() < 0.14) {
        this.ctx.world.spawnBurst(new THREE.Vector3(jackpot.x, 1.9, -2.0), [0xf4b400, 0xfbf7ee], 2, 2.5, 6);
      }
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 'reveal';
        this.timer = 2.0;
        this.crates.forEach((c) => {
          (c.ring.material as THREE.MeshBasicMaterial).color.setHex(c.reward === 6 ? 0x0b7a4b : c.reward > 0 ? 0xf4b400 : 0xe44d2e);
        });
        for (const pc of this.chars) {
          const picked = this.crates.find((c) => Math.hypot(pc.root.position.x - c.x, pc.root.position.z - -2.0) < 2.55);
          if (picked) {
            pc.slot.roundScore = Math.max(0, pc.slot.roundScore + picked.reward);
            if (pc.slot.isLocal) {
              if (picked.reward > 0) {
                sfx.goal();
                this.ctx.onCallout(picked.reward === 6 ? 'JACKPOT CRATE! +6' : 'DECENT FIND! +2', '#0B7A4B');
              } else {
                sfx.bonk();
                this.ctx.onCallout('EMPTY TRAP CRATE! -2', '#E44D2E');
              }
            }
          }
        }
        this.ctx.onScoreChange();
      }
    } else if (active && this.phase === 'reveal') {
      this.timer -= dt;
      if (this.timer <= 0) this.newAuction();
    }

    const bounds = { minX: -9, maxX: 9, minZ: -6, maxZ: 6.5 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const c = this.crates[this.botTarget.get(pc.slot.id) ?? 0];
        const dx = c.x - pc.root.position.x;
        const dz = -2.0 - pc.root.position.z;
        const d = Math.hypot(dx, dz);
        pc.moveWithInput(dt, d > 1 ? dx / d : 0, d > 1 ? dz / d : 0, 6.6, bounds);
      }
    }
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
