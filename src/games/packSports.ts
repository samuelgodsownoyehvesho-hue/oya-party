import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { addCornerPalms, addSculptedProp, broadcastLocal, spawnLineup, syncRemotePlayer } from './helpers';
import type { MinigameContext, MinigameInstance } from './types';

/* ============================================================================
   19. BAR BEACH VOLLEY (Elegushi Beach Ball Spike)
   ============================================================================ */
export class BeachVolleyGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private ball: THREE.Group;
  private bPos = new THREE.Vector3(-3, 5.5, 0);
  private bVel = new THREE.Vector3(2.5, 0, 0);
  private shadowRing: THREE.Mesh;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const sand = new THREE.Mesh(new THREE.BoxGeometry(22, 0.4, 15), new THREE.MeshStandardMaterial({ color: 0xf6deab, roughness: 0.9 }));
    sand.position.y = -0.2;
    sand.receiveShadow = true;
    this.group.add(sand);

    // Center volleyball net
    const net = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 14.5), new THREE.MeshStandardMaterial({ color: 0xfbf7ee, transparent: true, opacity: 0.72 }));
    net.position.set(0, 1.35, 0);
    this.group.add(net);

    addCornerPalms(this.group, 12.2, 8.8);
    this.ball = assets.cloneProp('beach-ball', 1.45);
    this.group.add(this.ball);

    this.shadowRing = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.95, 28), new THREE.MeshBasicMaterial({ color: 0x16231c, transparent: true, opacity: 0.4, side: THREE.DoubleSide }));
    this.shadowRing.rotation.x = -Math.PI / 2;
    this.shadowRing.position.y = 0.04;
    this.group.add(this.shadowRing);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -5.2, z: -2.2 },
      { x: 5.2, z: -2.2 },
      { x: -5.2, z: 2.2 },
      { x: 5.2, z: 2.2 },
    ]);
    this.chars.forEach((c, i) => {
      c.slot.team = i % 2;
      c.setRingColor(c.slot.team === 0 ? 0x0b7a4b : 0xf4b400);
    });
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 13.5, 16.5), new THREE.Vector3(0, 1.2, 0), true);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      const isLeft = pc.slot.team === 0;
      const bounds = { minX: isLeft ? -10 : 0.7, maxX: isLeft ? -0.7 : 10, minZ: -6.5, maxZ: 6.5 };

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(10.2)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const tx = (isLeft && this.bPos.x < 0) || (!isLeft && this.bPos.x > 0) ? this.bPos.x : isLeft ? -5 : 5;
        const tz = (isLeft && this.bPos.x < 0) || (!isLeft && this.bPos.x > 0) ? this.bPos.z : 0;
        const dx = tx - pc.root.position.x;
        const dz = tz - pc.root.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.6 && this.bPos.y < 3.5 && pc.grounded) pc.triggerJump(9.5);
        pc.moveWithInput(dt, d > 0.3 ? dx / d : 0, d > 0.3 ? dz / d : 0, 6.6, bounds);
      }

      // Hit ball over net!
      const dx = this.bPos.x - pc.root.position.x;
      const dz = this.bPos.z - pc.root.position.z;
      const dy = this.bPos.y - (pc.root.position.y + 1.1);
      if (Math.hypot(dx, dz, dy) < 1.65) {
        const dirX = isLeft ? 1 : -1;
        this.bVel.set(dirX * (8.5 + Math.random() * 2.5), 11.2, dz * 3.2);
        sfx.kick();
        this.ctx.world.spawnBurst(this.bPos.clone(), [0xf4b400, 0xfbf7ee], 8, 4.5, 12);
      }
    }

    if (active) {
      this.bVel.y -= 15.5 * dt;
      this.bPos.addScaledVector(this.bVel, dt);
      if (Math.abs(this.bPos.z) > 6.5) {
        this.bPos.z = Math.sign(this.bPos.z) * 6.5;
        this.bVel.z *= -0.85;
      }
      if (Math.abs(this.bPos.x) > 10.2) {
        this.bPos.x = Math.sign(this.bPos.x) * 10.2;
        this.bVel.x *= -0.85;
      }
      if (Math.abs(this.bPos.x) < 0.6 && this.bPos.y < 2.65) {
        this.bVel.x = Math.sign(this.bPos.x || 1) * Math.max(4, Math.abs(this.bVel.x));
      }

      if (this.bPos.y <= 0.1) {
        const scoringTeam = this.bPos.x > 0 ? 0 : 1;
        this.chars.forEach((c) => {
          if (c.slot.team === scoringTeam) c.slot.roundScore += 4;
        });
        this.ctx.onScoreChange();
        sfx.goal();
        this.ctx.world.spawnBurst(this.bPos.clone(), [0x0b7a4b, 0xf4b400], 20, 7, 12);
        this.ctx.onCallout(`${scoringTeam === 0 ? 'EMERALD' : 'GOLD'} SPIKE POINT! +4`, scoringTeam === 0 ? '#0B7A4B' : '#F4B400');
        this.bPos.set(scoringTeam === 0 ? -4 : 4, 6.5, 0);
        this.bVel.set(scoringTeam === 0 ? 3 : -3, 1, 0);
      }

      this.ball.position.copy(this.bPos);
      this.ball.rotation.x += dt * 3;
      this.shadowRing.position.set(this.bPos.x, 0.04, this.bPos.z);
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   20. IKEJA PIN SMASH (Bowling Brawl)
   ============================================================================ */
export class PinSmashGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private pins: Array<{ mesh: THREE.Group; x: number; z: number; down: boolean }> = [];
  private balls: Array<{ mesh: THREE.Group; x: number; z: number; vx: number; vz: number; ownerId: string; life: number }> = [];
  private shotCd = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const lane = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 22), new THREE.MeshStandardMaterial({ color: 0xe8c78f, roughness: 0.55 }));
    lane.position.y = -0.2;
    lane.receiveShadow = true;
    this.group.add(lane);

    addCornerPalms(this.group, 11.5, 11);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -5.4, z: 8.2, facing: Math.PI },
      { x: -1.8, z: 8.2, facing: Math.PI },
      { x: 1.8, z: 8.2, facing: Math.PI },
      { x: 5.4, z: 8.2, facing: Math.PI },
    ]);
    this.spawnWave();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 13.5, 17.5), new THREE.Vector3(0, 0.4, -1), true);
  }

  private spawnWave() {
    this.pins.forEach((p) => this.group.remove(p.mesh));
    this.pins = [];
    for (let row = 0; row < 3; row++) {
      for (let col = -3; col <= 3; col++) {
        if ((row + col) % 2 !== 0) continue;
        const x = col * 2.1 + (Math.random() - 0.5) * 0.4;
        const z = -8.0 + row * 2.8;
        const mesh = addSculptedProp(this.group, 'bowling-pin', 1.45, x, z);
        this.pins.push({ mesh, x, z, down: false });
      }
    }
  }

  private shoot(pc: PartyCharacter) {
    if ((this.shotCd.get(pc.slot.id) ?? 0) > 0) return;
    this.shotCd.set(pc.slot.id, 0.72);
    const mesh = assets.cloneProp('soccer-ball', 0.9, { tint: pc.slot.colorHex });
    mesh.position.set(pc.root.position.x, 0.45, pc.root.position.z - 0.8);
    this.group.add(mesh);
    this.balls.push({ mesh, x: pc.root.position.x, z: pc.root.position.z - 0.8, vx: 0, vz: -17.5, ownerId: pc.slot.id, life: 1.5 });
    if (pc.slot.isLocal) sfx.kick();
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const bounds = { minX: -7.8, maxX: 7.8, minZ: 4.5, maxZ: 9.2 };

    for (const pc of this.chars) {
      this.shotCd.set(pc.slot.id, Math.max(0, (this.shotCd.get(pc.slot.id) ?? 0) - dt));
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed) this.shoot(pc);
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const up = this.pins.filter((p) => !p.down);
        if (up.length) {
          const t = up[this.chars.indexOf(pc) % up.length];
          const dx = t.x - pc.root.position.x;
          pc.moveWithInput(dt, Math.abs(dx) > 0.4 ? Math.sign(dx) : 0, 0, 6.2, bounds);
          if (Math.abs(dx) < 0.7) this.shoot(pc);
        }
      }
    }

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, 0.45, b.z);
      b.mesh.rotation.x -= dt * 16;

      for (const p of this.pins) {
        if (!p.down && Math.hypot(b.x - p.x, b.z - p.z) < 1.15) {
          p.down = true;
          this.group.remove(p.mesh);
          const owner = this.chars.find((c) => c.slot.id === b.ownerId);
          if (owner) {
            owner.slot.roundScore += 2;
            this.ctx.onScoreChange();
            if (owner.slot.isLocal) sfx.coin(false);
          }
          this.ctx.world.spawnBurst(new THREE.Vector3(p.x, 0.8, p.z), [0xf4b400, 0xe44d2e, 0xfbf7ee], 10, 5.5, 13);
        }
      }

      if (b.life <= 0 || b.z < -11.5) {
        this.group.remove(b.mesh);
        this.balls.splice(i, 1);
      }
    }

    if (active && this.pins.every((p) => p.down)) {
      this.ctx.onCallout('STRIKE! NEW RACK!', '#F4B400');
      sfx.goal();
      this.spawnWave();
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   21. COCONUT TOSS (Badagry Target Hoops)
   ============================================================================ */
export class CoconutTossGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private hoops: Array<{ mesh: THREE.Mesh; x: number; z: number; vx: number; pts: number }> = [];
  private shots: Array<{ mesh: THREE.Group; pos: THREE.Vector3; vel: THREE.Vector3; ownerId: string }> = [];
  private cd = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const sea = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshStandardMaterial({ color: 0x2094c6, roughness: 0.3 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -1.2;
    this.group.add(sea);

    const pier = new THREE.Mesh(new THREE.BoxGeometry(18, 1.3, 6), new THREE.MeshStandardMaterial({ color: 0xc9965b, roughness: 0.8 }));
    pier.position.set(0, -0.65, 7.5);
    pier.receiveShadow = true;
    this.group.add(pier);

    addCornerPalms(this.group, 10.5, 8.5);

    [
      { z: -2.0, vx: 4.5, pts: 3, col: 0x0b7a4b },
      { z: -5.5, vx: -6.2, pts: 5, col: 0xf4b400 },
      { z: -8.5, vx: 7.5, pts: 7, col: 0xe44d2e },
    ].forEach((h) => {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.22, 12, 32), new THREE.MeshStandardMaterial({ color: h.col, emissive: h.col, emissiveIntensity: 0.25 }));
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(0, 0.2, h.z);
      this.group.add(mesh);
      this.hoops.push({ mesh, x: 0, z: h.z, vx: h.vx, pts: h.pts });
    });

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -5.2, z: 7.5, facing: Math.PI },
      { x: -1.8, z: 7.5, facing: Math.PI },
      { x: 1.8, z: 7.5, facing: Math.PI },
      { x: 5.2, z: 7.5, facing: Math.PI },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 12.2, 16.5), new THREE.Vector3(0, 0.2, -1), true);
  }

  private lob(pc: PartyCharacter) {
    if ((this.cd.get(pc.slot.id) ?? 0) > 0) return;
    this.cd.set(pc.slot.id, 0.85);
    const mesh = assets.cloneProp('coconut', 0.82);
    const pos = new THREE.Vector3(pc.root.position.x, 1.5, pc.root.position.z - 0.5);
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.shots.push({ mesh, pos, vel: new THREE.Vector3(0, 9.6, -12.8), ownerId: pc.slot.id });
    pc.triggerJump(4.5);
    if (pc.slot.isLocal) sfx.jump();
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    for (const h of this.hoops) {
      h.x += h.vx * dt;
      if (Math.abs(h.x) > 7.5) {
        h.x = Math.sign(h.x) * 7.5;
        h.vx *= -1;
      }
      h.mesh.position.x = h.x;
    }

    const bounds = { minX: -7.6, maxX: 7.6, minZ: 6.2, maxZ: 8.6 };
    for (const pc of this.chars) {
      this.cd.set(pc.slot.id, Math.max(0, (this.cd.get(pc.slot.id) ?? 0) - dt));
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed) this.lob(pc);
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const h = this.hoops[this.chars.indexOf(pc) % this.hoops.length];
        const dx = h.x - pc.root.position.x;
        pc.moveWithInput(dt, Math.abs(dx) > 0.5 ? Math.sign(dx) : 0, 0, 6.4, bounds);
        if (Math.abs(dx) < 1.2) this.lob(pc);
      }
    }

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.vel.y -= 18 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.x -= dt * 8;

      if (s.pos.y <= 0.35) {
        for (const h of this.hoops) {
          if (Math.hypot(s.pos.x - h.x, s.pos.z - h.z) < 1.75) {
            const owner = this.chars.find((c) => c.slot.id === s.ownerId);
            if (owner) {
              owner.slot.roundScore += h.pts;
              this.ctx.onScoreChange();
              if (owner.slot.isLocal) {
                sfx.coin(true);
                this.ctx.onCallout(`SPLASH HOOP! +${h.pts}`, '#F4B400');
              }
            }
            this.ctx.world.spawnBurst(s.pos.clone(), [0xf4b400, 0x0b7a4b], 14, 6, 12);
            break;
          }
        }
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
   22. PENALTY BLITZ (Beat The Sweeping Keeper!)
   ============================================================================ */
export class PenaltyKickGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private keeper: PartyCharacter;
  private keeperX = 0;
  private keeperDir = 1;
  private shots: Array<{ mesh: THREE.Group; pos: THREE.Vector3; vel: THREE.Vector3; ownerId: string }> = [];
  private cd = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const grass = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 22), new THREE.MeshStandardMaterial({ color: 0x439c4c, roughness: 0.85 }));
    grass.position.y = -0.2;
    grass.receiveShadow = true;
    this.group.add(grass);

    addSculptedProp(this.group, 'goal-net', 3.4, 0, -9.2, 0);
    addCornerPalms(this.group, 11.5, 10.5);

    this.keeper = new PartyCharacter(
      { id: 'keeper', name: 'Keeper', charId: 'musa', isHuman: false, isLocal: false, color: '#E44D2E', colorHex: 0xe44d2e, totalScore: 0, roundScore: 0 },
      false
    );
    this.keeper.root.position.set(0, 0, -7.8);
    this.group.add(this.keeper.root);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.8, z: 6.5, facing: Math.PI },
      { x: -1.6, z: 6.5, facing: Math.PI },
      { x: 1.6, z: 6.5, facing: Math.PI },
      { x: 4.8, z: 6.5, facing: Math.PI },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 10.5, 16.5), new THREE.Vector3(0, 1.0, -3), true);
  }

  private shoot(pc: PartyCharacter) {
    if ((this.cd.get(pc.slot.id) ?? 0) > 0) return;
    this.cd.set(pc.slot.id, 0.9);
    const mesh = assets.cloneProp('soccer-ball', 0.85);
    const pos = new THREE.Vector3(pc.root.position.x, 0.45, pc.root.position.z - 0.8);
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.shots.push({ mesh, pos, vel: new THREE.Vector3((0 - pos.x) * 0.28, 3.2, -19.5), ownerId: pc.slot.id });
    if (pc.slot.isLocal) sfx.kick();
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.keeperX += this.keeperDir * 6.8 * dt;
    if (Math.abs(this.keeperX) > 3.6) {
      this.keeperX = Math.sign(this.keeperX) * 3.6;
      this.keeperDir *= -1;
    }
    this.keeper.root.position.x = this.keeperX;
    this.keeper.play('run', 0.1);
    this.keeper.updateVisuals(dt);

    const bounds = { minX: -5.8, maxX: 5.8, minZ: 5.0, maxZ: 7.8 };
    for (const pc of this.chars) {
      this.cd.set(pc.slot.id, Math.max(0, (this.cd.get(pc.slot.id) ?? 0) - dt));
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed) this.shoot(pc);
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const aimX = -Math.sign(this.keeperX || 1) * 3.2;
        const dx = aimX - pc.root.position.x;
        pc.moveWithInput(dt, Math.abs(dx) > 0.5 ? Math.sign(dx) : 0, 0, 6.0, bounds);
        if (Math.random() < 0.03) this.shoot(pc);
      }
    }

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.vel.y -= 9 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.pos.y = Math.max(0.42, s.pos.y);
      s.mesh.position.copy(s.pos);

      // Saved by keeper?
      if (Math.abs(s.pos.z - -7.8) < 0.85 && Math.abs(s.pos.x - this.keeperX) < 1.35) {
        sfx.bonk();
        this.ctx.world.spawnBurst(s.pos.clone(), [0xe44d2e, 0xfbf7ee], 10, 5, 12);
        this.group.remove(s.mesh);
        this.shots.splice(i, 1);
        continue;
      }

      // Goal!
      if (s.pos.z <= -8.8) {
        if (Math.abs(s.pos.x) < 4.5) {
          const owner = this.chars.find((c) => c.slot.id === s.ownerId);
          if (owner) {
            const topBin = Math.abs(s.pos.x) > 2.6;
            const pts = topBin ? 6 : 4;
            owner.slot.roundScore += pts;
            this.ctx.onScoreChange();
            if (owner.slot.isLocal) {
              sfx.goal();
              this.ctx.onCallout(topBin ? 'TOP BIN! +6' : 'GOAL! +4', '#0B7A4B');
            }
          }
          this.ctx.world.spawnBurst(s.pos.clone(), [0x0b7a4b, 0xf4b400], 18, 6.5, 12);
        }
        this.group.remove(s.mesh);
        this.shots.splice(i, 1);
      }
    }
  }

  public dispose() {
    this.keeper.dispose();
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   23. BUMPER POOL (Surulere Corner Pockets!)
   ============================================================================ */
export class BumperBilliardsGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private balls: Array<{ mesh: THREE.Group; pos: THREE.Vector3; vel: THREE.Vector3; lastHitBy: string | null; gold: boolean }> = [];
  private pockets = [
    { x: -8.2, z: -6.2 },
    { x: 8.2, z: -6.2 },
    { x: -8.2, z: 6.2 },
    { x: 8.2, z: 6.2 },
  ];

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const table = new THREE.Mesh(new THREE.BoxGeometry(19, 0.4, 15), new THREE.MeshStandardMaterial({ color: 0x0b7a4b, roughness: 0.72 }));
    table.position.y = -0.2;
    table.receiveShadow = true;
    this.group.add(table);

    for (const p of this.pockets) {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.1, 24), new THREE.MeshBasicMaterial({ color: 0x16231c }));
      hole.position.set(p.x, 0.05, p.z);
      this.group.add(hole);
      const rim = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.65, 24), new THREE.MeshBasicMaterial({ color: 0xf4b400, side: THREE.DoubleSide }));
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(p.x, 0.07, p.z);
      this.group.add(rim);
    }

    addCornerPalms(this.group, 12, 9.5);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -3.5, z: -2.5 },
      { x: 3.5, z: -2.5 },
      { x: -3.5, z: 2.5 },
      { x: 3.5, z: 2.5 },
    ]);

    for (let i = 0; i < 8; i++) this.spawnBall(i === 0);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 14.5), new THREE.Vector3(0, 0.2, 0), true);
  }

  private spawnBall(gold: boolean) {
    const mesh = assets.cloneProp(gold ? 'beach-ball' : 'soccer-ball', gold ? 1.15 : 0.95, gold ? { tint: 0xf4b400 } : undefined);
    const pos = new THREE.Vector3((Math.random() - 0.5) * 10, 0.5, (Math.random() - 0.5) * 7);
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.balls.push({ mesh, pos, vel: new THREE.Vector3(), lastHitBy: null, gold });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const bounds = { minX: -8.6, maxX: 8.6, minZ: -6.6, maxZ: 6.6 };

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 15)) sfx.kick();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const b = this.balls[0];
        if (b) {
          const dx = b.pos.x - pc.root.position.x;
          const dz = b.pos.z - pc.root.position.z;
          const d = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / d, dz / d, 6.4, bounds);
        }
      }

      for (const b of this.balls) {
        const dx = b.pos.x - pc.root.position.x;
        const dz = b.pos.z - pc.root.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15 && d > 0.01) {
          const power = pc.dashTimer > 0 ? 16 : 9.5;
          b.vel.set((dx / d) * power, 0, (dz / d) * power);
          b.lastHitBy = pc.slot.id;
          if (pc.slot.isLocal) sfx.kick();
        }
      }
    }

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.pos.addScaledVector(b.vel, dt);
      b.vel.multiplyScalar(Math.exp(-1.5 * dt));
      if (Math.abs(b.pos.x) > 8.6) {
        b.pos.x = Math.sign(b.pos.x) * 8.6;
        b.vel.x *= -0.85;
      }
      if (Math.abs(b.pos.z) > 6.6) {
        b.pos.z = Math.sign(b.pos.z) * 6.6;
        b.vel.z *= -0.85;
      }
      b.mesh.position.copy(b.pos);

      const potted = this.pockets.some((p) => Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < 1.55);
      if (potted) {
        const scorer = this.chars.find((c) => c.slot.id === b.lastHitBy);
        if (scorer) {
          const pts = b.gold ? 5 : 2;
          scorer.slot.roundScore += pts;
          this.ctx.onScoreChange();
          if (scorer.slot.isLocal) {
            sfx.coin(b.gold);
            this.ctx.onCallout(b.gold ? 'GOLDEN BALL POTTED! +5' : 'POCKET! +2', '#F4B400');
          }
        }
        this.ctx.world.spawnBurst(b.pos.clone(), [0xf4b400, 0xfbf7ee], 14, 5.5, 12);
        this.group.remove(b.mesh);
        this.balls.splice(i, 1);
        this.spawnBall(b.gold);
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   24. COMPOUND TUG (2v2 Rope Pull Showdown!)
   ============================================================================ */
export class TugOfWarGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private rope: THREE.Mesh;
  private knot: THREE.Mesh;
  private ropeX = 0;
  private botPullTimer = 0;
  private pulsePhase = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    // Two grassy banks with splash pit in the middle!
    const bankL = new THREE.Mesh(new THREE.BoxGeometry(10, 1.5, 10), new THREE.MeshStandardMaterial({ color: 0x67b85c, roughness: 0.85 }));
    bankL.position.set(-7.5, -0.75, 0);
    bankL.receiveShadow = true;
    this.group.add(bankL);

    const bankR = new THREE.Mesh(new THREE.BoxGeometry(10, 1.5, 10), new THREE.MeshStandardMaterial({ color: 0x67b85c, roughness: 0.85 }));
    bankR.position.set(7.5, -0.75, 0);
    bankR.receiveShadow = true;
    this.group.add(bankR);

    const pit = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x1e8ec4, roughness: 0.25 }));
    pit.position.set(0, -0.9, 0);
    this.group.add(pit);

    addCornerPalms(this.group, 11.5, 6.5);

    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 15, 12), new THREE.MeshStandardMaterial({ color: 0xd9a05b, roughness: 0.85 }));
    this.rope.rotation.z = Math.PI / 2;
    this.rope.position.y = 0.95;
    this.group.add(this.rope);

    this.knot = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 16), new THREE.MeshStandardMaterial({ color: 0xe44d2e, emissive: 0xe44d2e, emissiveIntensity: 0.3 }));
    this.knot.position.y = 0.95;
    this.group.add(this.knot);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.2, z: -0.7, facing: Math.PI / 2 },
      { x: 4.2, z: -0.7, facing: -Math.PI / 2 },
      { x: -6.0, z: 0.7, facing: Math.PI / 2 },
      { x: 6.0, z: 0.7, facing: -Math.PI / 2 },
    ]);
    this.chars.forEach((c, i) => {
      c.slot.team = i % 2;
      c.setRingColor(c.slot.team === 0 ? 0x0b7a4b : 0xf4b400);
    });

    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 7.6, 13.8), new THREE.Vector3(0, 0.8, 0), true);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.pulsePhase += dt * 4.5;
    const sweetSpot = Math.sin(this.pulsePhase) > 0.55;

    if (active) {
      this.ctx.onBanner(`<div class="quiz-banner" style="padding:10px 18px;background:${sweetSpot ? '#0B7A4B' : '#FBF7EE'};"><div class="quiz-q" style="color:${sweetSpot ? '#FBF7EE' : '#16231C'};font-size:1.05rem;">${sweetSpot ? '🔥 GREEN PULSE — TAP SPACE FOR 2× PULL!' : 'TAP SPACE FAST TO YANK THE ROPE!'}</div></div>`);

      if (input.actionJustPressed) {
        const local = this.chars.find((c) => c.slot.isLocal);
        const dir = local?.slot.team === 0 ? -1 : 1;
        this.ropeX += dir * (sweetSpot ? 0.52 : 0.28);
        sfx.kick();
        this.ctx.world.shake(0.14);
      }

      // Rival & teammate bots tug steadily
      this.botPullTimer -= dt;
      if (this.botPullTimer <= 0) {
        this.botPullTimer = 0.22;
        for (const c of this.chars) {
          if (!c.slot.isHuman) {
            this.ropeX += (c.slot.team === 0 ? -1 : 1) * (0.14 + Math.random() * 0.14);
          }
        }
      }

      if (Math.abs(this.ropeX) >= 3.2) {
        const winnerTeam = this.ropeX < 0 ? 0 : 1;
        this.chars.forEach((c) => {
          if (c.slot.team === winnerTeam) c.slot.roundScore += 5;
        });
        this.ctx.onScoreChange();
        sfx.goal();
        this.ctx.world.spawnBurst(new THREE.Vector3(0, 1.2, 0), [0x0b7a4b, 0xf4b400, 0x38bdf8], 26, 7, 12);
        this.ctx.onCallout(`${winnerTeam === 0 ? 'EMERALD' : 'GOLD'} TEAM YANKED THEM IN! +5`, winnerTeam === 0 ? '#0B7A4B' : '#F4B400');
        this.ropeX = 0;
      }
    }

    this.rope.position.x = this.ropeX;
    this.knot.position.x = this.ropeX;
    const baseOffsets = [-4.2, 4.2, -6.0, 6.0];
    this.chars.forEach((c, idx) => {
      c.root.position.x = baseOffsets[idx] + this.ropeX;
      c.play(active ? 'run' : 'idle', 0.1);
      c.updateVisuals(dt);
    });
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
