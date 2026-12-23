import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import type { MinigameContext, MinigameInstance } from './types';

interface Coin {
  mesh: THREE.Group;
  x: number;
  z: number;
  phase: number;
}

const ARENA_R = 8.4;
const BOUNDS = { minX: -8.2, maxX: 8.2, minZ: -8.2, maxZ: 8.2 };

export class GenSweepGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private sweepPivot = new THREE.Group();
  private sweepAngle = 0;
  private secondArmPivot = new THREE.Group();
  private secondAngle = Math.PI;
  private coins: Coin[] = [];
  private coinTimer = 0.6;
  private surviveTimer = 2.0;
  private invuln = new Map<string, number>();
  private clearedIds = new Set<string>();
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    // Sunlit circular rooftop deck
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_R + 0.5, ARENA_R + 1.0, 4, 48),
      new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 })
    );
    deck.position.y = -2;
    deck.receiveShadow = true;
    this.group.add(deck);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_R - 0.3, ARENA_R + 0.25, 64),
      new THREE.MeshStandardMaterial({ color: 0xf4b400, roughness: 0.45, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    this.group.add(ring);

    // Center hub + sculpted rotating sweeper bar
    const hub = assets.cloneProp('rotating-sweeper-bar', 2.4);
    this.sweepPivot.add(hub);

    // Visible bright sweeping foam-padded beam aligned with pivot X axis
    const barMat = new THREE.MeshStandardMaterial({ color: 0xe44d2e, roughness: 0.35 });
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, ARENA_R * 1.9, 16), barMat);
    barMesh.rotation.z = Math.PI / 2;
    barMesh.position.y = 0.52;
    barMesh.castShadow = true;
    this.sweepPivot.add(barMesh);
    this.group.add(this.sweepPivot);

    // Second counter-rotating golden arm (activates after 12s!)
    const arm2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, ARENA_R * 1.85, 16),
      new THREE.MeshStandardMaterial({ color: 0xf4b400, roughness: 0.35 })
    );
    arm2.rotation.z = Math.PI / 2;
    arm2.position.y = 0.48;
    arm2.castShadow = true;
    this.secondArmPivot.add(arm2);
    this.secondArmPivot.visible = false;
    this.group.add(this.secondArmPivot);

    // Palms & lanterns outside the deck
    [
      [-10.2, -5.8],
      [10.2, -5.8],
      [-10.2, 5.8],
      [10.2, 5.8],
    ].forEach(([x, z], i) => {
      const palm = assets.cloneProp('palm-tree', 6.2);
      palm.position.set(x, -1.8, z);
      palm.rotation.y = i;
      this.group.add(palm);
    });

    // Spawn 4 characters around mid-radius
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const a = (idx / this.ctx.players.length) * Math.PI * 2 + 0.4;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(Math.cos(a) * 5.0, 0, Math.sin(a) * 5.0);
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    for (let i = 0; i < 6; i++) this.spawnCoin();

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 14.2, 14.2),
      new THREE.Vector3(0, 0.4, 0),
      true
    );
  }

  private spawnCoin() {
    if (this.coins.length >= 8) return;
    const a = Math.random() * Math.PI * 2;
    const r = 2.6 + Math.random() * (ARENA_R - 3.8);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const mesh = assets.cloneProp('spinning-coin', 0.78);
    mesh.position.set(x, 0.65, z);
    this.group.add(mesh);
    this.coins.push({ mesh, x, z, phase: Math.random() * Math.PI * 2 });
  }

  private distToBar(px: number, pz: number, barAngle: number): { perp: number; along: number } {
    // Bar lies along (cos(-angle), sin(-angle)) in XZ because Three rotation.y rotates +X toward -Z
    const bx = Math.cos(barAngle);
    const bz = -Math.sin(barAngle);
    const along = px * bx + pz * bz;
    const perp = Math.abs(-px * bz + pz * bx);
    return { perp, along };
  }

  private computeBotInput(pc: PartyCharacter, secondActive: boolean): { x: number; z: number; jump: boolean } {
    const pos = pc.root.position;
    let jump = false;

    const d1 = this.distToBar(pos.x, pos.z, this.sweepAngle);
    if (d1.perp < 1.35 && Math.abs(d1.along) < ARENA_R) jump = true;
    if (secondActive) {
      const d2 = this.distToBar(pos.x, pos.z, this.secondAngle);
      if (d2.perp < 1.35 && Math.abs(d2.along) < ARENA_R) jump = true;
    }

    if (this.coins.length > 0) {
      let best = this.coins[0];
      let bd = Infinity;
      for (const c of this.coins) {
        const d = Math.hypot(c.x - pos.x, c.z - pos.z);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      const dx = best.x - pos.x;
      const dz = best.z - pos.z;
      const len = Math.hypot(dx, dz) || 1;
      return { x: dx / len, z: dz / len, jump };
    }
    return { x: 0, z: 0, jump };
  }

  public update(dt: number, input: InputState, timeLeft: number, active: boolean) {
    this.time += dt;
    const elapsed = 32 - timeLeft;
    const secondActive = active && elapsed > 11;
    if (secondActive && !this.secondArmPivot.visible) {
      this.secondArmPivot.visible = true;
      this.ctx.onCallout('SECOND BAR ACTIVATED!', '#F4B400');
      sfx.horn();
    }

    const speed = active ? 1.25 + (elapsed / 32) * 1.15 : 0.35;
    this.sweepAngle += speed * dt;
    this.sweepPivot.rotation.y = this.sweepAngle;

    if (secondActive) {
      this.secondAngle -= (speed * 0.72) * dt;
      this.secondArmPivot.rotation.y = this.secondAngle;
    }

    if (active) {
      this.coinTimer -= dt;
      if (this.coinTimer <= 0) {
        this.coinTimer = 1.2;
        this.spawnCoin();
      }
      this.surviveTimer -= dt;
      if (this.surviveTimer <= 0) {
        this.surviveTimer = 2.0;
        for (const pc of this.chars) {
          if (pc.stunTimer <= 0) pc.slot.roundScore += 1;
        }
        this.ctx.onScoreChange();
      }
    }

    for (const c of this.coins) {
      c.mesh.rotation.y += dt * 3;
      c.mesh.position.y = 0.6 + Math.sin(this.time * 4 + c.phase) * 0.14;
    }

    for (const pc of this.chars) {
      const inv = Math.max(0, (this.invuln.get(pc.slot.id) ?? 0) - dt);
      this.invuln.set(pc.slot.id, inv);
      pc.visual.visible = inv <= 0 || Math.floor(this.time * 16) % 2 === 0;

      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(10.5)) {
          sfx.jump();
        }
        pc.moveWithInput(dt, input.x, input.z, 7.2, BOUNDS);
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
        const bot = this.computeBotInput(pc, secondActive);
        if (bot.jump) pc.triggerJump(10.5);
        pc.moveWithInput(dt, bot.x, bot.z, 6.4, BOUNDS);
      }

      // Keep outside hub and inside circular deck
      const r = Math.hypot(pc.root.position.x, pc.root.position.z);
      if (r < 1.65) {
        const s = 1.65 / (r || 0.01);
        pc.root.position.x *= s;
        pc.root.position.z *= s;
      } else if (r > ARENA_R - 0.55) {
        const s = (ARENA_R - 0.55) / r;
        pc.root.position.x *= s;
        pc.root.position.z *= s;
      }

      // Check bar collision / clean jump
      const bars = secondActive ? [this.sweepAngle, this.secondAngle] : [this.sweepAngle];
      bars.forEach((angle, bIdx) => {
        const key = `${pc.slot.id}-${bIdx}`;
        const d = this.distToBar(pc.root.position.x, pc.root.position.z, angle);
        if (d.perp < 0.52 && Math.abs(d.along) > 1.3 && Math.abs(d.along) < ARENA_R) {
          if (pc.root.position.y > 0.72) {
            if (!this.clearedIds.has(key)) {
              this.clearedIds.add(key);
              pc.slot.roundScore += 1;
              this.ctx.onScoreChange();
              if (pc.slot.isLocal) sfx.coin(false);
            }
          } else if (inv <= 0) {
            this.invuln.set(pc.slot.id, 1.3);
            const pushX = pc.root.position.x / (r || 1);
            const pushZ = pc.root.position.z / (r || 1);
            pc.applyBonk(pushX * 7.5, pushZ * 7.5, 0.6);
            pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 1);
            this.ctx.onScoreChange();
            this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 0.9, 0)), [0xe44d2e, 0xf4b400], 14, 6, 15);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.38);
              this.ctx.onCallout('SWEPT! Jump higher!', '#E44D2E');
            }
          }
        } else if (d.perp > 1.4) {
          this.clearedIds.delete(key);
        }
      });

      // Collect floating coins
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];
        if (Math.hypot(pc.root.position.x - c.x, pc.root.position.z - c.z) < 1.15) {
          pc.slot.roundScore += 2;
          this.ctx.onScoreChange();
          if (pc.slot.isLocal) sfx.coin(true);
          this.ctx.world.spawnBurst(new THREE.Vector3(c.x, 0.8, c.z), [0xf4b400, 0xfbf7ee], 10, 4.5, 12);
          this.group.remove(c.mesh);
          this.coins.splice(i, 1);
        }
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
