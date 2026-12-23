import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

interface FloorZone {
  x: number;
  z: number;
  color: number;
  label: string;
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
}

interface SprayCoin {
  mesh: THREE.Group;
  x: number;
  z: number;
  phase: number;
}

const BOUNDS = { minX: -8.6, maxX: 8.6, minZ: -7.4, maxZ: 7.4 };

export class OwambeSprayGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private zones: FloorZone[] = [];
  private coins: SprayCoin[] = [];
  private activeZoneIdx = 0;
  private beatTimer = 4.2;
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    // Festive Owambe banquet hall floor
    const floorTex = new THREE.CanvasTexture(makeTiledGround(20, 18, '#FAF0DA', '#F1DEC0', 10, 10));
    floorTex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.4, 17.5),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72 })
    );
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // DJ Booth Stage & Sculpted Owambe Props (Mixing Desk, Bongo Drums, Wedding Cake, Paper Lanterns!)
    const dj = assets.cloneProp('mixing-desk', 1.7);
    dj.position.set(0, 0, -8.5);
    this.group.add(dj);

    const drumsL = assets.cloneProp('bongo-drums', 1.4);
    drumsL.position.set(-3.8, 0, -8.3);
    this.group.add(drumsL);

    const drumsR = assets.cloneProp('bongo-drums', 1.4);
    drumsR.position.set(3.8, 0, -8.3);
    this.group.add(drumsR);

    const cake = assets.cloneProp('wedding-cake', 2.2);
    cake.position.set(8.6, 0, -6.8);
    this.group.add(cake);

    [-7.5, -2.5, 2.5, 7.5].forEach((x) => {
      const lantern = assets.cloneProp('paper-lantern', 1.2);
      lantern.position.set(x, 4.4, -7.8);
      this.group.add(lantern);
    });

    const palmL = assets.cloneProp('palm-tree', 5.8);
    palmL.position.set(-10.5, 0, -6.8);
    this.group.add(palmL);

    const palmR = assets.cloneProp('palm-tree', 5.8);
    palmR.position.set(10.5, 0, -6.8);
    this.group.add(palmR);

    // 4 Dancefloor Spotlight Pads
    const zoneSpecs = [
      { x: -4.8, z: -3.2, color: 0x0b7a4b, label: 'EMERALD FLOOR' },
      { x: 4.8, z: -3.2, color: 0xf4b400, label: 'GOLD VIP' },
      { x: -4.8, z: 3.4, color: 0x7c3aed, label: 'ALTÉ CORNER' },
      { x: 4.8, z: 3.4, color: 0xe44d2e, label: 'SUYA GROOVE' },
    ];

    for (const zs of zoneSpecs) {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(2.65, 2.8, 0.08, 40),
        new THREE.MeshStandardMaterial({
          color: zs.color,
          roughness: 0.45,
          emissive: zs.color,
          emissiveIntensity: 0.1,
        })
      );
      pad.position.set(zs.x, 0.04, zs.z);
      pad.receiveShadow = true;
      this.group.add(pad);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.75, 3.05, 48),
        new THREE.MeshBasicMaterial({ color: 0xfbf7ee, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(zs.x, 0.07, zs.z);
      this.group.add(ring);

      this.zones.push({ ...zs, mesh: pad, ring });
    }

    this.pickNextZone();

    // Spawn 4 characters in center
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set((idx - 1.5) * 2.2, 0, 0.2);
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 14.5, 14.5),
      new THREE.Vector3(0, 0.3, -0.4),
      true
    );
  }

  private pickNextZone() {
    let next = Math.floor(Math.random() * this.zones.length);
    if (next === this.activeZoneIdx) next = (next + 1) % this.zones.length;
    this.activeZoneIdx = next;
    this.beatTimer = 4.2;
    this.zones.forEach((z, idx) => {
      const active = idx === this.activeZoneIdx;
      const mat = z.mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = active ? 0.65 : 0.06;
      mat.opacity = active ? 1 : 0.55;
      mat.transparent = !active;
      z.ring.visible = active;
    });
  }

  private spawnSprayShower(x: number, z: number) {
    for (let i = 0; i < 4; i++) {
      if (this.coins.length >= 12) break;
      const cx = x + (Math.random() - 0.5) * 5.2;
      const cz = z + (Math.random() - 0.5) * 5.2;
      const mesh = assets.cloneProp('spinning-coin', 0.72);
      mesh.position.set(cx, 0.5, cz);
      this.group.add(mesh);
      this.coins.push({ mesh, x: cx, z: cz, phase: Math.random() * Math.PI * 2 });
    }
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; dance: boolean } {
    const z = this.zones[this.activeZoneIdx];
    const dx = z.x - pc.root.position.x;
    const dz = z.z - pc.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.8) {
      return { x: 0, z: 0, dance: Math.random() < 0.04 };
    }
    return { x: dx / dist, z: dz / dist, dance: false };
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;

    // Pulse active spotlight ring
    const az = this.zones[this.activeZoneIdx];
    az.ring.scale.setScalar(1 + Math.sin(this.time * 9) * 0.06);

    if (active) {
      this.beatTimer -= dt;
      if (this.beatTimer <= 0) {
        // Beat Drop! Spray everyone inside the active spotlight!
        let scoredLocal = false;
        for (const pc of this.chars) {
          if (Math.hypot(pc.root.position.x - az.x, pc.root.position.z - az.z) <= 2.95) {
            pc.slot.roundScore += 3;
            pc.triggerJump(6.8);
            pc.play('wave', 0.08);
            if (pc.slot.isLocal) scoredLocal = true;
          }
        }
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(new THREE.Vector3(az.x, 1.4, az.z), [az.color, 0xf4b400, 0xfbf7ee], 22, 6.5, 11);
        this.spawnSprayShower(az.x, az.z);
        if (scoredLocal) {
          sfx.goal();
          this.ctx.onCallout('SPRAYED! +3 ON THE BEAT!', '#0B7A4B');
        } else {
          sfx.tick(false);
        }
        this.pickNextZone();
        this.ctx.onCallout(`MOVE TO ${this.zones[this.activeZoneIdx].label}!`, '#7C3AED');
      }
    }

    for (const c of this.coins) {
      c.mesh.rotation.y += dt * 3;
      c.mesh.position.y = 0.45 + Math.sin(this.time * 4 + c.phase) * 0.14;
    }

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed) {
          const inZone = Math.hypot(pc.root.position.x - az.x, pc.root.position.z - az.z) <= 2.95;
          if (inZone && pc.grounded) {
            pc.triggerJump(6.5);
            pc.play('wave', 0.08);
            sfx.click();
          } else if (pc.triggerDash(input.x, input.z, 13.5)) {
            sfx.jump();
          }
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
        if (bot.dance) pc.triggerJump(6.2);
        pc.moveWithInput(dt, bot.x, bot.z, 6.7, BOUNDS);
      }

      // Grab sprayed naira coins
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];
        if (Math.hypot(pc.root.position.x - c.x, pc.root.position.z - c.z) < 1.15) {
          pc.slot.roundScore += 1;
          this.ctx.onScoreChange();
          if (pc.slot.isLocal) sfx.coin(false);
          this.ctx.world.spawnBurst(new THREE.Vector3(c.x, 0.7, c.z), [0xf4b400, 0xfbf7ee], 8, 4, 12);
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
