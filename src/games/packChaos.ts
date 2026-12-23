import * as THREE from 'three';
import { assets, type PropKey } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { addCornerPalms, addSculptedProp, broadcastLocal, spawnLineup, syncRemotePlayer } from './helpers';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

/* ============================================================================
   37. PEPPER DODGEBALL (Grab & Launch Straight Chili Shots at Rivals!)
   ============================================================================ */
export class PepperDodgeGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private pickups: Array<{ mesh: THREE.Group; x: number; z: number }> = [];
  private shots: Array<{ mesh: THREE.Group; x: number; z: number; vx: number; vz: number; ownerId: string; life: number }> = [];
  private ammo = new Map<string, boolean>();
  private ammoVisual = new Map<string, THREE.Group>();
  private spawnTimer = 0.5;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const tex = new THREE.CanvasTexture(makeTiledGround(20, 16, '#F4E3C1', '#E8D2AA', 10, 8));
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 11.5, 9.2);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -6, z: -4 },
      { x: 6, z: -4 },
      { x: -6, z: 4 },
      { x: 6, z: 4 },
    ]);
    for (let i = 0; i < 6; i++) this.spawnPickup();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 14.5), new THREE.Vector3(0, 0.3, 0), true);
  }

  private spawnPickup() {
    if (this.pickups.length >= 6) return;
    const x = (Math.random() - 0.5) * 14;
    const z = (Math.random() - 0.5) * 10;
    const mesh = assets.cloneProp('chili-pepper', 0.9);
    mesh.position.set(x, 0.4, z);
    this.group.add(mesh);
    this.pickups.push({ mesh, x, z });
  }

  private throwShot(pc: PartyCharacter) {
    if (!this.ammo.get(pc.slot.id)) return;
    this.ammo.set(pc.slot.id, false);
    const av = this.ammoVisual.get(pc.slot.id);
    if (av) pc.carryAnchor.remove(av);

    const nx = Math.sin(pc.facing);
    const nz = Math.cos(pc.facing);
    const mesh = assets.cloneProp('chili-pepper', 1.0);
    const sx = pc.root.position.x + nx * 0.9;
    const sz = pc.root.position.z + nz * 0.9;
    mesh.position.set(sx, 0.95, sz);
    this.group.add(mesh);
    this.shots.push({ mesh, x: sx, z: sz, vx: nx * 19, vz: nz * 19, ownerId: pc.slot.id, life: 1.4 });
    if (pc.slot.isLocal) sfx.kick();
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 1.2;
        this.spawnPickup();
      }
    }
    for (const p of this.pickups) p.mesh.rotation.y += dt * 3;

    const bounds = { minX: -9.2, maxX: 9.2, minZ: -7.2, maxZ: 7.2 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed) this.throwShot(pc);
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        if (this.ammo.get(pc.slot.id)) {
          const target = this.chars.find((o) => o !== pc)!;
          const dx = target.root.position.x - pc.root.position.x;
          const dz = target.root.position.z - pc.root.position.z;
          const d = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / d, dz / d, 6.5, bounds);
          if (d < 7.5 && Math.random() < 0.04) this.throwShot(pc);
        } else if (this.pickups.length) {
          const p = this.pickups[0];
          const dx = p.x - pc.root.position.x;
          const dz = p.z - pc.root.position.z;
          const d = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / d, dz / d, 6.8, bounds);
        }
      }

      if (!this.ammo.get(pc.slot.id)) {
        for (let i = this.pickups.length - 1; i >= 0; i--) {
          const p = this.pickups[i];
          if (Math.hypot(pc.root.position.x - p.x, pc.root.position.z - p.z) < 1.2) {
            this.ammo.set(pc.slot.id, true);
            this.group.remove(p.mesh);
            this.pickups.splice(i, 1);
            const carry = assets.cloneProp('chili-pepper', 0.8);
            pc.carryAnchor.add(carry);
            this.ammoVisual.set(pc.slot.id, carry);
            if (pc.slot.isLocal) sfx.click();
            break;
          }
        }
      }
    }

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.mesh.position.set(s.x, 0.95, s.z);
      s.mesh.rotation.y += dt * 14;

      let hit = false;
      for (const pc of this.chars) {
        if (pc.slot.id === s.ownerId) continue;
        if (Math.hypot(pc.root.position.x - s.x, pc.root.position.z - s.z) < 1.15) {
          hit = true;
          pc.applyBonk(Math.sign(s.vx) * 8, Math.sign(s.vz) * 8, 0.65);
          const owner = this.chars.find((c) => c.slot.id === s.ownerId);
          if (owner) {
            owner.slot.roundScore += 4;
            this.ctx.onScoreChange();
            if (owner.slot.isLocal) {
              sfx.goal();
              this.ctx.onCallout('DIRECT PEPPER HIT! +4', '#DC2626');
            }
          }
          if (pc.slot.isLocal) {
            sfx.bonk();
            this.ctx.world.shake(0.38);
          }
          this.ctx.world.spawnBurst(new THREE.Vector3(s.x, 1, s.z), [0xdc2626, 0xf4b400], 16, 6.5, 13);
          break;
        }
      }

      if (hit || s.life <= 0 || Math.abs(s.x) > 10.5 || Math.abs(s.z) > 8.5) {
        this.group.remove(s.mesh);
        this.shots.splice(i, 1);
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   38. OLUMO ROCK RUN (Rolling Giant Boulders Downhill!)
   ============================================================================ */
export class BoulderEscapeGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private boulders: Array<{ mesh: THREE.Group; x: number; z: number; speed: number; small: boolean }> = [];
  private spawnTimer = 0.4;
  private invuln = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const trail = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.5, 32), new THREE.MeshStandardMaterial({ color: 0xc29362, roughness: 0.88 }));
    trail.position.y = -0.25;
    trail.receiveShadow = true;
    this.group.add(trail);

    addSculptedProp(this.group, 'goal-finish-arch', 4.4, 0, -14.2);
    for (let z = -12; z <= 12; z += 8) {
      addSculptedProp(this.group, 'baobab-tree', 5.8, -9.8, z);
      addSculptedProp(this.group, 'palm-tree', 5.8, 9.8, z);
    }

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.2, z: 13.5, facing: Math.PI },
      { x: -1.4, z: 13.5, facing: Math.PI },
      { x: 1.4, z: 13.5, facing: Math.PI },
      { x: 4.2, z: 13.5, facing: Math.PI },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 11.2, 24), new THREE.Vector3(0, 0.5, 8), true);
  }

  private spawnBoulder() {
    const x = (Math.random() - 0.5) * 11.2;
    const small = Math.random() < 0.4;
    const mesh = assets.cloneProp('coconut', small ? 1.15 : 2.15);
    mesh.position.set(x, 0, -16);
    this.group.add(mesh);
    this.boulders.push({ mesh, x, z: -16, speed: small ? 11.5 : 8.5, small });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0.52;
        this.spawnBoulder();
      }
    }

    for (let i = this.boulders.length - 1; i >= 0; i--) {
      const b = this.boulders[i];
      b.z += b.speed * dt;
      b.mesh.position.z = b.z;
      b.mesh.rotation.x += dt * b.speed * 0.8;
      if (b.z > 16) {
        this.group.remove(b.mesh);
        this.boulders.splice(i, 1);
      }
    }

    let localZ = 13.5;
    const bounds = { minX: -6.2, maxX: 6.2, minZ: -15, maxZ: 14.2 };
    for (const pc of this.chars) {
      const inv = Math.max(0, (this.invuln.get(pc.slot.id) ?? 0) - dt);
      this.invuln.set(pc.slot.id, inv);
      if (pc.slot.isLocal) localZ = pc.root.position.z;
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(10.0)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        localZ = pc.root.position.z;
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        let dodgeX = 0;
        let jump = false;
        for (const b of this.boulders) {
          if (b.z < pc.root.position.z && pc.root.position.z - b.z < 5.5 && Math.abs(b.x - pc.root.position.x) < 1.9) {
            dodgeX += pc.root.position.x >= b.x ? 1.6 : -1.6;
            if (b.small) jump = true;
          }
        }
        if (jump) pc.triggerJump(10.0);
        const len = Math.hypot(dodgeX, -1) || 1;
        pc.moveWithInput(dt, dodgeX / len, -1 / len, 6.5, bounds);
      }

      if (inv <= 0) {
        for (const b of this.boulders) {
          const hitH = b.small ? 0.9 : 1.75;
          if (pc.root.position.y < hitH && Math.hypot(pc.root.position.x - b.x, pc.root.position.z - b.z) < (b.small ? 0.95 : 1.35)) {
            this.invuln.set(pc.slot.id, 1.3);
            pc.applyBonk(0, 9.5, 0.6);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.4);
            }
          }
        }
      }

      if (pc.root.position.z <= -13.6) {
        pc.slot.roundScore += 8;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(new THREE.Vector3(pc.root.position.x, 1.5, -13.6), [0xf4b400, 0x0b7a4b], 20, 7, 12);
        if (pc.slot.isLocal) {
          sfx.goal();
          this.ctx.onCallout('OLUMO SUMMIT! +8', '#0B7A4B');
        }
        pc.root.position.z = 13.5;
      }
    }

    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 10.6, localZ + 11.2), new THREE.Vector3(0, 0.5, localZ - 5.5));
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   39. WHACK-A-BASKET (Apapa Dock 3x3 Pop-Up Smash!)
   ============================================================================ */
export class WhackCrateGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private holes: Array<{ x: number; z: number; prop: THREE.Group | null; kind: 'fruit' | 'star' | 'bomb' | null; timer: number }> = [];

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const dock = new THREE.Mesh(new THREE.BoxGeometry(17, 0.5, 17), new THREE.MeshStandardMaterial({ color: 0xc9965b, roughness: 0.82 }));
    dock.position.y = -0.25;
    dock.receiveShadow = true;
    this.group.add(dock);
    addCornerPalms(this.group, 11, 10.5);

    for (let r = -1; r <= 1; r++) {
      for (let c = -1; c <= 1; c++) {
        const x = c * 4.4;
        const z = r * 4.4;
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.4, 0.08, 24), new THREE.MeshStandardMaterial({ color: 0x263238 }));
        pad.position.set(x, 0.04, z);
        this.group.add(pad);
        this.holes.push({ x, z, prop: null, kind: null, timer: 0.5 + Math.random() * 1.5 });
      }
    }

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -2.2, z: -2.2 },
      { x: 2.2, z: -2.2 },
      { x: -2.2, z: 2.2 },
      { x: 2.2, z: 2.2 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 13.8), new THREE.Vector3(0, 0.2, 0), true);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      for (const h of this.holes) {
        h.timer -= dt;
        if (h.prop && h.timer <= 0) {
          this.group.remove(h.prop);
          h.prop = null;
          h.kind = null;
          h.timer = 0.8 + Math.random() * 1.4;
        } else if (!h.prop && h.timer <= 0) {
          const r = Math.random();
          h.kind = r < 0.22 ? 'bomb' : r < 0.45 ? 'star' : 'fruit';
          const key: PropKey = h.kind === 'bomb' ? 'firework-rocket' : h.kind === 'star' ? 'star-pickup' : 'fruit-basket';
          h.prop = assets.cloneProp(key, 1.15);
          h.prop.position.set(h.x, 0.1, h.z);
          this.group.add(h.prop);
          h.timer = 2.0 + Math.random() * 0.9;
        }
        if (h.prop) h.prop.rotation.y += dt * 3;
      }
    }

    const bounds = { minX: -7.6, maxX: 7.6, minZ: -7.6, maxZ: 7.6 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      let smash = false;
      if (pc.slot.isLocal) {
        smash = input.actionJustPressed;
        if (smash) pc.triggerJump(6.2);
        pc.moveWithInput(dt, input.x, input.z, 8.0, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const good = this.holes.find((h) => h.prop && h.kind !== 'bomb');
        if (good) {
          const dx = good.x - pc.root.position.x;
          const dz = good.z - pc.root.position.z;
          const d = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / d, dz / d, 6.8, bounds);
          if (d < 1.8) smash = true;
        }
      }

      if (smash) {
        const hit = this.holes.find((h) => h.prop && Math.hypot(pc.root.position.x - h.x, pc.root.position.z - h.z) < 2.1);
        if (hit && hit.prop) {
          this.group.remove(hit.prop);
          if (hit.kind === 'bomb') {
            pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 2);
            pc.applyBonk(0, 0, 0.55);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.onCallout('FIREWORK! -2', '#DC2626');
            }
          } else {
            const pts = hit.kind === 'star' ? 4 : 2;
            pc.slot.roundScore += pts;
            if (pc.slot.isLocal) {
              sfx.coin(hit.kind === 'star');
              if (hit.kind === 'star') this.ctx.onCallout('GOLD SMASH! +4', '#F4B400');
            }
          }
          this.ctx.onScoreChange();
          this.ctx.world.spawnBurst(new THREE.Vector3(hit.x, 1, hit.z), [hit.kind === 'bomb' ? 0xdc2626 : 0xf4b400], 12, 5.5, 13);
          hit.prop = null;
          hit.kind = null;
          hit.timer = 1.0 + Math.random();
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
   40. MARINA VORTEX (Pull/Push Gravity Swirl + Orbiting Coins!)
   ============================================================================ */
export class MagnetVortexGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private coins: Array<{ mesh: THREE.Group; angle: number; r: number }> = [];
  private pullDir = -1; // -1 pulls inward, +1 pushes outward
  private flipTimer = 5.0;
  private swirlMesh: THREE.Mesh;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 9.2, 0.5, 48), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.75 }));
    deck.position.y = -0.25;
    deck.receiveShadow = true;
    this.group.add(deck);

    const pit = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.1, 32), new THREE.MeshBasicMaterial({ color: 0x16231c }));
    pit.position.y = 0.03;
    this.group.add(pit);

    this.swirlMesh = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.35, 36), new THREE.MeshBasicMaterial({ color: 0x0284c7, side: THREE.DoubleSide }));
    this.swirlMesh.rotation.x = -Math.PI / 2;
    this.swirlMesh.position.y = 0.06;
    this.group.add(this.swirlMesh);

    addCornerPalms(this.group, 11.5, 9.2);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -5.2, z: 0 },
      { x: 5.2, z: 0 },
      { x: 0, z: -5.2 },
      { x: 0, z: 5.2 },
    ]);

    for (let i = 0; i < 8; i++) this.spawnCoin();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.8, 14.2), new THREE.Vector3(0, 0.2, 0), true);
  }

  private spawnCoin() {
    const angle = Math.random() * Math.PI * 2;
    const r = 3.2 + Math.random() * 4.5;
    const mesh = assets.cloneProp('spinning-coin', 0.8);
    mesh.position.set(Math.cos(angle) * r, 0.55, Math.sin(angle) * r);
    this.group.add(mesh);
    this.coins.push({ mesh, angle, r });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.flipTimer -= dt;
      if (this.flipTimer <= 0) {
        this.flipTimer = 5.0;
        this.pullDir *= -1;
        (this.swirlMesh.material as THREE.MeshBasicMaterial).color.setHex(this.pullDir < 0 ? 0x0284c7 : 0xe44d2e);
        this.ctx.onCallout(this.pullDir < 0 ? 'VORTEX PULLING INWARD!' : 'VORTEX PUSHING OUTWARD!', this.pullDir < 0 ? '#0284C7' : '#E44D2E');
      }
    }

    for (const c of this.coins) {
      c.angle += dt * 0.75;
      c.mesh.position.x = Math.cos(c.angle) * c.r;
      c.mesh.position.z = Math.sin(c.angle) * c.r;
      c.mesh.rotation.y += dt * 3;
    }

    const bounds = { minX: -9.5, maxX: 9.5, minZ: -9.5, maxZ: 9.5 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      const r = Math.hypot(pc.root.position.x, pc.root.position.z) || 0.1;
      const rx = pc.root.position.x / r;
      const rz = pc.root.position.z / r;

      // Apply vortex force!
      pc.root.position.x += rx * this.pullDir * 3.1 * dt;
      pc.root.position.z += rz * this.pullDir * 3.1 * dt;

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const c = this.coins[0];
        let tx = c ? Math.cos(c.angle) * c.r : 5;
        let tz = c ? Math.sin(c.angle) * c.r : 0;
        if (r < 3.0) {
          tx = rx * 6;
          tz = rz * 6;
        } else if (r > 7.4) {
          tx = 0;
          tz = 0;
        }
        const dx = tx - pc.root.position.x;
        const dz = tz - pc.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, dx / d, dz / d, 6.8, bounds);
      }

      // Check pit or edge fall!
      const nr = Math.hypot(pc.root.position.x, pc.root.position.z);
      if (nr < 1.75 || nr > 8.95) {
        pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 2);
        this.ctx.onScoreChange();
        if (pc.slot.isLocal) {
          sfx.bonk();
          this.ctx.world.shake(0.35);
          this.ctx.onCallout('SUCKED IN! -2', '#E44D2E');
        }
        const a = Math.random() * Math.PI * 2;
        pc.root.position.set(Math.cos(a) * 5.0, 1.5, Math.sin(a) * 5.0);
      }

      // Grab orbiting coins
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];
        if (Math.hypot(pc.root.position.x - c.mesh.position.x, pc.root.position.z - c.mesh.position.z) < 1.15) {
          pc.slot.roundScore += 2;
          this.ctx.onScoreChange();
          if (pc.slot.isLocal) sfx.coin(false);
          this.ctx.world.spawnBurst(c.mesh.position.clone(), [0xf4b400, 0xfbf7ee], 8, 4.5, 12);
          this.group.remove(c.mesh);
          this.coins.splice(i, 1);
          this.spawnCoin();
        }
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
