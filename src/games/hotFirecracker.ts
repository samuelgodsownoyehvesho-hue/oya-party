import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

const BOUNDS = { minX: -9.2, maxX: 9.2, minZ: -8.0, maxZ: 8.0 };

export class HotFirecrackerGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private rocket: THREE.Group;
  private holderIdx = 0;
  private fuseTimer = 7.0;
  private tagCooldown = 0;
  private sparkTimer = 0;
  private bumpers: Array<{ x: number; z: number }> = [];
  private dangerRing: THREE.Mesh;
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    // Sunlit Detty December compound courtyard
    const tex = new THREE.CanvasTexture(makeTiledGround(20, 18, '#F6E6C9', '#E9D3AD', 8, 8));
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.35, 18),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })
    );
    floor.position.y = -0.175;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Perimeter palms & lanterns
    [
      [-11.2, -9.2],
      [11.2, -9.2],
      [-11.2, 9.2],
      [11.2, 9.2],
    ].forEach(([x, z], i) => {
      const p = assets.cloneProp('palm-tree', 6.0);
      p.position.set(x, 0, z);
      p.rotation.y = i;
      this.group.add(p);
    });

    // 4 Bouncy bumpers in courtyard
    [
      [-4.2, -3.2],
      [4.2, -3.2],
      [-4.2, 3.2],
      [4.2, 3.2],
    ].forEach(([x, z]) => {
      const b = assets.cloneProp('bumper-bouncer', 1.2);
      b.position.set(x, 0, z);
      this.group.add(b);
      this.bumpers.push({ x, z });
    });

    // Spawn 4 players
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const a = (idx / this.ctx.players.length) * Math.PI * 2 + 0.5;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(Math.cos(a) * 5.2, 0, Math.sin(a) * 4.5);
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    // Sculpted Firework Rocket ("The Banger")
    this.rocket = assets.cloneProp('firework-rocket', 1.25);
    this.dangerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.35, 32),
      new THREE.MeshBasicMaterial({ color: 0xe44d2e, side: THREE.DoubleSide })
    );
    this.dangerRing.rotation.x = -Math.PI / 2;
    this.dangerRing.position.y = 0.05;
    this.group.add(this.dangerRing);

    this.assignHolder(Math.floor(Math.random() * this.chars.length));

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 15.2, 15.0),
      new THREE.Vector3(0, 0.3, 0),
      true
    );
  }

  private assignHolder(idx: number) {
    this.chars.forEach((c) => c.carryAnchor.remove(this.rocket));
    this.holderIdx = idx;
    this.chars[idx].carryAnchor.add(this.rocket);
    this.tagCooldown = 0.65;
  }

  private computeBotInput(pc: PartyCharacter, idx: number): { x: number; z: number; dash: boolean } {
    const pos = pc.root.position;
    if (idx === this.holderIdx) {
      // Chase closest other player!
      let best: PartyCharacter | null = null;
      let bd = Infinity;
      this.chars.forEach((o, oi) => {
        if (oi === idx) return;
        const d = Math.hypot(o.root.position.x - pos.x, o.root.position.z - pos.z);
        if (d < bd) {
          bd = d;
          best = o;
        }
      });
      if (!best) return { x: 0, z: 0, dash: false };
      const target = (best as PartyCharacter).root.position;
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: dx / d, z: dz / d, dash: d < 4.5 && Math.random() < 0.04 };
    } else {
      // Flee holder!
      const h = this.chars[this.holderIdx].root.position;
      let dx = pos.x - h.x;
      let dz = pos.z - h.z;
      // Nudge away from walls so bots don't trap themselves in corners
      if (Math.abs(pos.x) > 7.2) dx -= Math.sign(pos.x) * 2.2;
      if (Math.abs(pos.z) > 6.2) dz -= Math.sign(pos.z) * 2.2;
      const d = Math.hypot(dx, dz) || 1;
      return { x: dx / d, z: dz / d, dash: Math.hypot(pos.x - h.x, pos.z - h.z) < 3.6 };
    }
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;
    this.tagCooldown = Math.max(0, this.tagCooldown - dt);

    const holder = this.chars[this.holderIdx];
    this.dangerRing.position.x = holder.root.position.x;
    this.dangerRing.position.z = holder.root.position.z;
    const pulseSpeed = this.fuseTimer < 2.5 ? 24 : 10;
    this.dangerRing.scale.setScalar(1 + Math.sin(this.time * pulseSpeed) * 0.16);
    this.rocket.rotation.y += dt * 5;

    if (active) {
      this.fuseTimer -= dt;
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.sparkTimer = this.fuseTimer < 2.5 ? 0.1 : 0.25;
        this.ctx.world.spawnBurst(
          holder.root.position.clone().add(new THREE.Vector3(0, 2.3, 0)),
          [0xe44d2e, 0xf4b400, 0xfbf7ee],
          4,
          3.2,
          9
        );
        if (this.fuseTimer < 2.5) sfx.tick(false);
      }

      // BOOM!!
      if (this.fuseTimer <= 0) {
        this.ctx.world.spawnBurst(
          holder.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)),
          [0xe44d2e, 0xf4b400, 0x0b7a4b, 0x7c3aed, 0xfbf7ee],
          32,
          9,
          12
        );
        holder.applyBonk((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, 0.9);
        this.ctx.world.shake(0.55);
        sfx.bonk();

        this.chars.forEach((c, ci) => {
          if (ci !== this.holderIdx) {
            c.slot.roundScore += 4;
            c.triggerJump(6.5);
          }
        });
        this.ctx.onScoreChange();
        this.ctx.onCallout(
          holder.slot.isLocal ? 'GBOSA! You held the banger!' : `${holder.slot.name} POPPED! +4`,
          holder.slot.isLocal ? '#E44D2E' : '#0B7A4B'
        );

        this.fuseTimer = 6.5;
        const nextIdx = (this.holderIdx + 1 + Math.floor(Math.random() * 3)) % this.chars.length;
        this.assignHolder(nextIdx);
      }
    }

    // Update players
    this.chars.forEach((pc, idx) => {
      if (!active) {
        pc.updateVisuals(dt);
        return;
      }

      const speed = idx === this.holderIdx ? 8.3 : 7.3; // Holder slightly faster for exciting chases!

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) {
          sfx.jump();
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
        }
        pc.updateVisuals(dt);
      } else {
        const bot = this.computeBotInput(pc, idx);
        if (bot.dash) pc.triggerDash(bot.x, bot.z, 13.5);
        pc.moveWithInput(dt, bot.x, bot.z, speed * 0.9, BOUNDS);
      }

      // Bumper bounce
      for (const b of this.bumpers) {
        const dx = pc.root.position.x - b.x;
        const dz = pc.root.position.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15) {
          pc.velocity.x = (dx / (d || 1)) * 11;
          pc.velocity.z = (dz / (d || 1)) * 11;
          if (pc.slot.isLocal) sfx.kick();
        }
      }
    });

    // Tag passing check
    if (active && this.tagCooldown <= 0) {
      const hPos = this.chars[this.holderIdx].root.position;
      for (let i = 0; i < this.chars.length; i++) {
        if (i === this.holderIdx) continue;
        const oPos = this.chars[i].root.position;
        if (Math.hypot(oPos.x - hPos.x, oPos.z - hPos.z) < 1.25) {
          this.assignHolder(i);
          sfx.click();
          this.ctx.world.spawnBurst(oPos.clone().add(new THREE.Vector3(0, 1.4, 0)), [0xf4b400, 0xe44d2e], 10, 4.5, 12);
          if (this.chars[i].slot.isLocal) {
            this.ctx.onCallout('YOU HAVE THE BANGER! PASS IT!', '#E44D2E');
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
