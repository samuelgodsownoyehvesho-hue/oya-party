import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

interface VipTable {
  x: number;
  z: number;
  pad: THREE.Mesh;
  ring: THREE.Mesh;
  name: string;
}

interface Bumper {
  mesh: THREE.Group;
  x: number;
  z: number;
}

const BOUNDS = { minX: -9.6, maxX: 9.6, minZ: -8.2, maxZ: 8.2 };

export class JollofExpressGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private carrying = new Map<string, THREE.Group>();
  private tables: VipTable[] = [];
  private bumpers: Bumper[] = [];
  private activeTableIdx = 0;
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    // Warm sunlit Buka plaza
    const tex = new THREE.CanvasTexture(makeTiledGround(22, 19, '#F9EBD0', '#EED8B2', 10, 10));
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.35, 19),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })
    );
    floor.position.y = -0.175;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Central Giant Sculpted Party Jollof Cooking Pot!
    const potPad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.15, 2.3, 0.12, 36),
      new THREE.MeshStandardMaterial({ color: 0xe44d2e, roughness: 0.45, emissive: 0xe44d2e, emissiveIntensity: 0.18 })
    );
    potPad.position.y = 0.06;
    this.group.add(potPad);

    const pot = assets.cloneProp('cooking-pot', 1.65);
    pot.position.set(0, 0.12, 0);
    this.group.add(pot);

    // 4 Sculpted Bumper Bouncers mid-courtyard to dodge!
    [
      [-3.8, 0],
      [3.8, 0],
      [0, -3.6],
      [0, 3.6],
    ].forEach(([x, z]) => {
      const b = assets.cloneProp('bumper-bouncer', 1.15);
      b.position.set(x, 0, z);
      this.group.add(b);
      this.bumpers.push({ mesh: b, x, z });
    });

    // 4 Corner VIP Guest Tables
    const specs = [
      { x: -7.5, z: -6.0, name: 'VIP TABLE 1' },
      { x: 7.5, z: -6.0, name: 'VIP TABLE 2' },
      { x: -7.5, z: 6.0, name: 'VIP TABLE 3' },
      { x: 7.5, z: 6.0, name: 'VIP TABLE 4' },
    ];
    for (const s of specs) {
      const stall = assets.cloneProp('night-market-stall', 2.6);
      stall.position.set(s.x * 1.25, 0, s.z * 1.22);
      stall.rotation.y = Math.atan2(-s.x, -s.z);
      this.group.add(stall);

      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.85, 2.0, 0.1, 32),
        new THREE.MeshStandardMaterial({ color: 0x0b7a4b, roughness: 0.4, emissive: 0x0b7a4b, emissiveIntensity: 0.1 })
      );
      pad.position.set(s.x, 0.05, s.z);
      this.group.add(pad);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.95, 2.25, 36),
        new THREE.MeshBasicMaterial({ color: 0xf4b400, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(s.x, 0.08, s.z);
      this.group.add(ring);

      this.tables.push({ ...s, pad, ring });
    }

    this.selectVipTable(0);

    // Spawn 4 characters around central kitchen
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const a = (idx / this.ctx.players.length) * Math.PI * 2 + Math.PI / 4;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2);
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 15.8, 15.5),
      new THREE.Vector3(0, 0.2, 0),
      true
    );
  }

  private selectVipTable(idx: number) {
    this.activeTableIdx = idx;
    this.tables.forEach((t, i) => {
      const lit = i === idx;
      const mat = t.pad.material as THREE.MeshStandardMaterial;
      mat.color.setHex(lit ? 0xf4b400 : 0x8ea398);
      mat.emissive.setHex(lit ? 0xf4b400 : 0x000000);
      mat.emissiveIntensity = lit ? 0.55 : 0;
      t.ring.visible = lit;
    });
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; dash: boolean } {
    const hasPlate = this.carrying.has(pc.slot.id);
    const target = hasPlate ? this.tables[this.activeTableIdx] : { x: 0, z: 0 };
    const dx = target.x - pc.root.position.x;
    const dz = target.z - pc.root.position.z;
    const d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d, dash: d > 4.5 && Math.random() < 0.025 };
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;
    const vip = this.tables[this.activeTableIdx];
    vip.ring.scale.setScalar(1 + Math.sin(this.time * 8) * 0.07);

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) {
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
        if (bot.dash) pc.triggerDash(bot.x, bot.z, 13.5);
        pc.moveWithInput(dt, bot.x, bot.z, 6.6, BOUNDS);
      }

      // Bumper bouncers knock you back with comic bounce!
      for (const b of this.bumpers) {
        const dx = pc.root.position.x - b.x;
        const dz = pc.root.position.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15) {
          pc.velocity.x = (dx / (d || 1)) * 11;
          pc.velocity.z = (dz / (d || 1)) * 11;
          pc.triggerJump(5.5);
          if (pc.slot.isLocal) sfx.kick();
        }
      }

      // Scoop hot Jollof & Fried Chicken at center pot
      if (!this.carrying.has(pc.slot.id) && Math.hypot(pc.root.position.x, pc.root.position.z) < 2.25) {
        const plate = assets.cloneProp('fried-chicken', 0.78);
        pc.carryAnchor.add(plate);
        this.carrying.set(pc.slot.id, plate);
        if (pc.slot.isLocal) {
          sfx.click();
          this.ctx.onCallout(`RUSH TO ${vip.name}!`, '#E44D2E');
        }
      }

      // Deliver to lit VIP Table!
      const plate = this.carrying.get(pc.slot.id);
      if (plate && Math.hypot(pc.root.position.x - vip.x, pc.root.position.z - vip.z) < 2.1) {
        pc.carryAnchor.remove(plate);
        this.carrying.delete(pc.slot.id);
        pc.slot.roundScore += 4;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(new THREE.Vector3(vip.x, 1.2, vip.z), [0xf4b400, 0xe44d2e, 0x0b7a4b], 18, 6, 12);
        if (pc.slot.isLocal) {
          sfx.coin(true);
          this.ctx.onCallout('PARTY JOLLOF SERVED! +4', '#0B7A4B');
        } else {
          sfx.tick(false);
        }
        // Switch active VIP table!
        const nextIdx = (this.activeTableIdx + 1 + Math.floor(Math.random() * 3)) % this.tables.length;
        this.selectVipTable(nextIdx);
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
