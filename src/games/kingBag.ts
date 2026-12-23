import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

const BOUNDS = { minX: -9.6, maxX: 9.6, minZ: -8.2, maxZ: 8.2 };

export class KingBagGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private bag: THREE.Group;
  private bagPos = new THREE.Vector3(0, 0.3, 0);
  private carrierIdx: number | null = null;
  private stealCooldown = 0;
  private scoreTick = 0.85;
  private crownRing: THREE.Mesh;
  private bumpers: Array<{ x: number; z: number }> = [];
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    // Sunlit Victoria Island courtyard
    const tex = new THREE.CanvasTexture(makeTiledGround(21, 18, '#FBF1DA', '#EFE0BD', 10, 10));
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(21, 0.35, 18),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 })
    );
    floor.position.y = -0.175;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Sculpted palms, park benches & bouncy obstacles
    [
      [-11.5, -9.2],
      [11.5, -9.2],
      [-11.5, 9.2],
      [11.5, 9.2],
    ].forEach(([x, z], i) => {
      const p = assets.cloneProp('palm-tree', 6.2);
      p.position.set(x, 0, z);
      p.rotation.y = i;
      this.group.add(p);
    });

    [
      [-4.8, -3.5],
      [4.8, -3.5],
      [-4.8, 3.5],
      [4.8, 3.5],
    ].forEach(([x, z]) => {
      const b = assets.cloneProp('bumper-bouncer', 1.15);
      b.position.set(x, 0, z);
      this.group.add(b);
      this.bumpers.push({ x, z });
    });

    const benchN = assets.cloneProp('park-bench', 1.0);
    benchN.position.set(0, 0, -9.2);
    this.group.add(benchN);

    // The Gleaming Sculpted Loot Bag!
    this.bag = assets.cloneProp('loot-bag', 1.05);
    this.bag.position.copy(this.bagPos);
    this.group.add(this.bag);

    this.crownRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.32, 36),
      new THREE.MeshBasicMaterial({ color: 0xf4b400, side: THREE.DoubleSide })
    );
    this.crownRing.rotation.x = -Math.PI / 2;
    this.crownRing.position.y = 0.05;
    this.group.add(this.crownRing);

    // Spawn 4 characters in corners
    const corners = [
      { x: -6.8, z: -5.4 },
      { x: 6.8, z: -5.4 },
      { x: -6.8, z: 5.4 },
      { x: 6.8, z: 5.4 },
    ];
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const c = corners[idx % corners.length];
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(c.x, 0, c.z);
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 15.2, 15.0),
      new THREE.Vector3(0, 0.3, 0),
      true
    );
  }

  private setCarrier(idx: number) {
    if (this.carrierIdx !== null) {
      this.chars[this.carrierIdx].carryAnchor.remove(this.bag);
    } else {
      this.group.remove(this.bag);
    }
    this.carrierIdx = idx;
    this.bag.position.set(0, 0, 0);
    this.chars[idx].carryAnchor.add(this.bag);
    this.stealCooldown = 0.85;
    this.ctx.world.spawnBurst(
      this.chars[idx].root.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
      [0xf4b400, 0x0b7a4b, 0xfbf7ee],
      14,
      5.5,
      12
    );
  }

  private computeBotInput(pc: PartyCharacter, idx: number): { x: number; z: number; dash: boolean } {
    const pos = pc.root.position;
    if (this.carrierIdx === null) {
      const dx = this.bagPos.x - pos.x;
      const dz = this.bagPos.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: dx / d, z: dz / d, dash: d > 3.5 && Math.random() < 0.03 };
    }
    if (idx === this.carrierIdx) {
      // Evade nearest chaser
      let near = this.chars[(idx + 1) % this.chars.length];
      let nd = Infinity;
      this.chars.forEach((o, oi) => {
        if (oi === idx) return;
        const d = Math.hypot(o.root.position.x - pos.x, o.root.position.z - pos.z);
        if (d < nd) {
          nd = d;
          near = o;
        }
      });
      let dx = pos.x - near.root.position.x;
      let dz = pos.z - near.root.position.z;
      if (Math.abs(pos.x) > 7.4) dx -= Math.sign(pos.x) * 2.4;
      if (Math.abs(pos.z) > 6.2) dz -= Math.sign(pos.z) * 2.4;
      const d = Math.hypot(dx, dz) || 1;
      return { x: dx / d, z: dz / d, dash: nd < 3.2 };
    } else {
      const cPos = this.chars[this.carrierIdx].root.position;
      const dx = cPos.x - pos.x;
      const dz = cPos.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: dx / d, z: dz / d, dash: d < 4.5 && Math.random() < 0.03 };
    }
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;
    this.stealCooldown = Math.max(0, this.stealCooldown - dt);
    this.bag.rotation.y += dt * 3;

    if (this.carrierIdx !== null) {
      const c = this.chars[this.carrierIdx];
      this.crownRing.position.set(c.root.position.x, 0.06, c.root.position.z);
      this.crownRing.scale.setScalar(1 + Math.sin(this.time * 8) * 0.1);
    } else {
      this.bag.position.y = 0.25 + Math.sin(this.time * 4) * 0.14;
      this.crownRing.position.set(this.bagPos.x, 0.06, this.bagPos.z);
    }

    if (active && this.carrierIdx !== null) {
      this.scoreTick -= dt;
      if (this.scoreTick <= 0) {
        this.scoreTick = 0.85;
        const king = this.chars[this.carrierIdx];
        king.slot.roundScore += 1;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(
          king.root.position.clone().add(new THREE.Vector3(0, 2.1, 0)),
          [0xf4b400, 0xfbf7ee],
          4,
          3.2,
          10
        );
        if (king.slot.isLocal) sfx.coin(false);
      }
    }

    this.chars.forEach((pc, idx) => {
      if (!active) {
        pc.updateVisuals(dt);
        return;
      }

      const speed = idx === this.carrierIdx ? 7.1 : 7.8; // Slight chaser advantage for non-stop steals!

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
          if (remote.roundScore !== pc.slot.roundScore) {
            pc.slot.roundScore = remote.roundScore;
            this.ctx.onScoreChange();
          }
        }
        pc.updateVisuals(dt);
      } else {
        const bot = this.computeBotInput(pc, idx);
        if (bot.dash) pc.triggerDash(bot.x, bot.z, 13.5);
        pc.moveWithInput(dt, bot.x, bot.z, speed * 0.9, BOUNDS);
      }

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

      // Grab loose bag from center
      if (this.carrierIdx === null && Math.hypot(pc.root.position.x - this.bagPos.x, pc.root.position.z - this.bagPos.z) < 1.35) {
        this.setCarrier(idx);
        sfx.coin(true);
        if (pc.slot.isLocal) this.ctx.onCallout('YOU GOT THE BAG! RUN!', '#F4B400');
      }
    });

    // Stealing the Loot Bag!
    if (active && this.carrierIdx !== null && this.stealCooldown <= 0) {
      const king = this.chars[this.carrierIdx];
      for (let i = 0; i < this.chars.length; i++) {
        if (i === this.carrierIdx) continue;
        const ch = this.chars[i];
        const dx = king.root.position.x - ch.root.position.x;
        const dz = king.root.position.z - ch.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.28) {
          king.applyBonk((dx / (dist || 1)) * 6.5, (dz / (dist || 1)) * 6.5, 0.45);
          this.setCarrier(i);
          sfx.bonk();
          if (ch.slot.isLocal) {
            this.ctx.world.shake(0.25);
            this.ctx.onCallout('BAG STOLEN! HOLD IT!', '#0B7A4B');
          } else if (king.slot.isLocal) {
            this.ctx.world.shake(0.32);
            this.ctx.onCallout('THEY SNATCHED YOUR BAG!', '#E44D2E');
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
