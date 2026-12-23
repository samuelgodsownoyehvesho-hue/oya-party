import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { addCornerPalms, addSculptedProp, broadcastLocal, spawnLineup, syncRemotePlayer } from './helpers';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

/* ============================================================================
   13. LASTMA STOP! (Red Light, Green Light Crossing)
   ============================================================================ */
export class LastmaStopGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private lightState: 'green' | 'yellow' | 'red' = 'green';
  private timer = 2.6;
  private beaconMat: THREE.MeshStandardMaterial;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const tex = new THREE.CanvasTexture(makeTiledGround(16, 26, '#F4E3C1', '#EAD5AD', 6, 10));
    tex.colorSpace = THREE.SRGBColorSpace;
    const road = new THREE.Mesh(new THREE.BoxGeometry(16, 0.4, 26), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    road.position.y = -0.2;
    road.receiveShadow = true;
    this.group.add(road);

    addSculptedProp(this.group, 'goal-finish-arch', 4.4, 0, -11.5);
    addSculptedProp(this.group, 'street-light', 5.2, -7.2, -10.5, 0);
    addSculptedProp(this.group, 'street-light', 5.2, 7.2, -10.5, 0);
    addCornerPalms(this.group, 10.5, 11.5);

    this.beaconMat = new THREE.MeshStandardMaterial({ color: 0x0b7a4b, emissive: 0x0b7a4b, emissiveIntensity: 0.9 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 24), this.beaconMat);
    beacon.position.set(0, 5.2, -11.5);
    this.group.add(beacon);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.5, z: 10.5, facing: Math.PI },
      { x: -1.5, z: 10.5, facing: Math.PI },
      { x: 1.5, z: 10.5, facing: Math.PI },
      { x: 4.5, z: 10.5, facing: Math.PI },
    ]);

    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 12.5, 18.5), new THREE.Vector3(0, 0.8, -2), true);
    this.updateBanner();
  }

  private updateBanner() {
    const map = {
      green: { bg: '#0B7A4B', text: 'GREEN LIGHT — OYA RUN!' },
      yellow: { bg: '#D99B00', text: 'YELLOW — SLOW DOWN!' },
      red: { bg: '#DC2626', text: 'RED LIGHT — FREEZE!!' },
    }[this.lightState];
    this.ctx.onBanner(`<div class="quiz-banner" style="background:${map.bg};color:#FBF7EE;border:none;"><div class="quiz-q" style="color:#FBF7EE;">${map.text}</div></div>`);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (this.lightState === 'green') {
          this.lightState = 'yellow';
          this.timer = 0.72;
          this.beaconMat.color.setHex(0xf4b400);
          this.beaconMat.emissive.setHex(0xf4b400);
          sfx.tick(false);
        } else if (this.lightState === 'yellow') {
          this.lightState = 'red';
          this.timer = 1.65 + Math.random() * 0.9;
          this.beaconMat.color.setHex(0xdc2626);
          this.beaconMat.emissive.setHex(0xdc2626);
          sfx.horn();
        } else {
          this.lightState = 'green';
          this.timer = 1.9 + Math.random() * 1.4;
          this.beaconMat.color.setHex(0x0b7a4b);
          this.beaconMat.emissive.setHex(0x0b7a4b);
          sfx.tick(true);
        }
        this.updateBanner();
      }
    }

    const bounds = { minX: -7.2, maxX: 7.2, minZ: -11.8, maxZ: 11.4 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && this.lightState !== 'red') pc.triggerDash(input.x, input.z || -1, 13);
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const moveZ = this.lightState === 'green' ? -1 : this.lightState === 'yellow' && Math.random() < 0.15 ? -0.5 : 0;
        pc.moveWithInput(dt, 0, moveZ, 6.9, bounds);
      }

      if (this.lightState === 'red' && pc.stunTimer <= 0 && Math.hypot(pc.velocity.x, pc.velocity.z) > 1.35) {
        pc.applyBonk(0, 9.5, 0.85);
        pc.root.position.z = Math.min(10.8, pc.root.position.z + 3.8);
        if (pc.slot.isLocal) {
          sfx.bonk();
          this.ctx.world.shake(0.38);
          this.ctx.onCallout('CAUGHT MOVING! BACK UP!', '#DC2626');
        }
      }

      if (pc.root.position.z <= -10.8) {
        pc.slot.roundScore += 6;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)), [0x0b7a4b, 0xf4b400], 20, 6.5, 12);
        if (pc.slot.isLocal) {
          sfx.goal();
          this.ctx.onCallout('CROSSED SAFE! +6', '#0B7A4B');
        }
        pc.root.position.z = 10.6;
      }
    }
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   14. SUMO SHOVE (Lekki Elevated Ring-Out)
   ============================================================================ */
export class SumoShoveGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private ringR = 6.6;
  private surviveTick = 2.0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const water = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshStandardMaterial({ color: 0x1e8ec4, roughness: 0.3 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -2.2;
    this.group.add(water);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(this.ringR, this.ringR + 0.4, 2.2, 48), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.75 }));
    ring.position.y = -1.1;
    ring.receiveShadow = true;
    this.group.add(ring);

    const edge = new THREE.Mesh(new THREE.RingGeometry(this.ringR - 0.55, this.ringR, 48), new THREE.MeshBasicMaterial({ color: 0xe44d2e, side: THREE.DoubleSide }));
    edge.rotation.x = -Math.PI / 2;
    edge.position.y = 0.03;
    this.group.add(edge);

    addCornerPalms(this.group, 10.5, 8.5);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -3.2, z: -2.4 },
      { x: 3.2, z: -2.4 },
      { x: -3.2, z: 2.4 },
      { x: 3.2, z: 2.4 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 13.5, 13.2), new THREE.Vector3(0, 0.2, 0), true);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.surviveTick -= dt;
      if (this.surviveTick <= 0) {
        this.surviveTick = 2.0;
        this.chars.forEach((c) => (c.slot.roundScore += 1));
        this.ctx.onScoreChange();
      }
    }

    const bounds = { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 15.5)) sfx.kick();
        pc.moveWithInput(dt, input.x, input.z, 7.2, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        // Chase nearest rival while avoiding rim
        const pos = pc.root.position;
        let target = this.chars.find((o) => o !== pc)!;
        let bd = Infinity;
        for (const o of this.chars) {
          if (o === pc) continue;
          const d = Math.hypot(o.root.position.x - pos.x, o.root.position.z - pos.z);
          if (d < bd) {
            bd = d;
            target = o;
          }
        }
        let dx = target.root.position.x - pos.x;
        let dz = target.root.position.z - pos.z;
        if (Math.hypot(pos.x, pos.z) > this.ringR - 1.6) {
          dx = -pos.x;
          dz = -pos.z;
        }
        const len = Math.hypot(dx, dz) || 1;
        if (bd < 2.6 && Math.random() < 0.04) pc.triggerDash(dx / len, dz / len, 14.5);
        pc.moveWithInput(dt, dx / len, dz / len, 6.4, bounds);
      }

      // Ring-out splash!
      if (Math.hypot(pc.root.position.x, pc.root.position.z) > this.ringR + 0.35) {
        this.ctx.world.spawnBurst(pc.root.position.clone(), [0x38bdf8, 0xfbf7ee], 18, 7, 14);
        pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 2);
        this.ctx.onScoreChange();
        if (pc.slot.isLocal) {
          sfx.bonk();
          this.ctx.world.shake(0.4);
          this.ctx.onCallout('RING OUT! -2', '#E44D2E');
        }
        const a = Math.random() * Math.PI * 2;
        pc.root.position.set(Math.cos(a) * 2.5, 2.5, Math.sin(a) * 2.5);
        pc.velocity.set(0, 0, 0);
      }
    }

    // Power-Shove collisions!
    if (active) {
      for (let i = 0; i < this.chars.length; i++) {
        for (let j = i + 1; j < this.chars.length; j++) {
          const a = this.chars[i];
          const b = this.chars[j];
          const dx = b.root.position.x - a.root.position.x;
          const dz = b.root.position.z - a.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1.25 && dist > 0.01) {
            const nx = dx / dist;
            const nz = dz / dist;
            const aDash = a.dashTimer > 0;
            const bDash = b.dashTimer > 0;
            const fA = bDash ? 12.5 : 5.5;
            const fB = aDash ? 12.5 : 5.5;
            a.applyBonk(-nx * fA, -nz * fA, bDash ? 0.55 : 0.2);
            b.applyBonk(nx * fB, nz * fB, aDash ? 0.55 : 0.2);
            if (aDash) {
              a.slot.roundScore += 2;
              this.ctx.onScoreChange();
            }
            if (bDash) {
              b.slot.roundScore += 2;
              this.ctx.onScoreChange();
            }
            if (a.slot.isLocal || b.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.26);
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
   15. EGG & SPOON BALANCE (Inter-House Sports)
   ============================================================================ */
export class EggBalanceGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private eggs = new Map<string, THREE.Group>();
  private wobble = new Map<string, number>();
  private targetDir = new Map<string, 1 | -1>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const track = new THREE.Mesh(new THREE.BoxGeometry(24, 0.35, 14), new THREE.MeshStandardMaterial({ color: 0xc96b3b, roughness: 0.85 }));
    track.position.y = -0.175;
    track.receiveShadow = true;
    this.group.add(track);

    // West & East Checkpoints
    [-9.5, 9.5].forEach((x, idx) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 13.4), new THREE.MeshBasicMaterial({ color: idx === 0 ? 0x0b7a4b : 0xf4b400 }));
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(x, 0.03, 0);
      this.group.add(strip);
    });

    addCornerPalms(this.group, 13.2, 8.8);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -9.2, z: -4.2, facing: Math.PI / 2 },
      { x: -9.2, z: -1.4, facing: Math.PI / 2 },
      { x: -9.2, z: 1.4, facing: Math.PI / 2 },
      { x: -9.2, z: 4.2, facing: Math.PI / 2 },
    ]);

    for (const pc of this.chars) {
      const egg = assets.cloneProp('coconut', 0.65, { tint: 0xfbf7ee });
      pc.carryAnchor.add(egg);
      this.eggs.set(pc.slot.id, egg);
      this.wobble.set(pc.slot.id, 0);
      this.targetDir.set(pc.slot.id, 1);
    }

    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.5, 15.5), new THREE.Vector3(0, 0.4, 0), true);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const bounds = { minX: -10.5, maxX: 10.5, minZ: -6.2, maxZ: 6.2 };
    let localWobble = 0;

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      let w = this.wobble.get(pc.slot.id) ?? 0;

      if (pc.slot.isLocal) {
        if (input.actionJustPressed) {
          w = Math.max(0, w - 0.35);
          sfx.click();
        }
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const dir = this.targetDir.get(pc.slot.id) ?? 1;
        const throttle = w > 0.55 ? 0.35 : 0.72;
        pc.moveWithInput(dt, dir * throttle, 0, 7.6, bounds);
      }

      const speed = Math.hypot(pc.velocity.x, pc.velocity.z);
      if (speed > 5.4) w += (speed - 5.2) * dt * 0.42;
      else w = Math.max(0, w - dt * 0.65);

      const egg = this.eggs.get(pc.slot.id)!;
      egg.position.x = Math.sin(performance.now() * 0.025) * w * 0.35;
      egg.rotation.z = Math.sin(performance.now() * 0.025) * w * 0.55;

      if (w >= 1.0) {
        w = 0;
        const dir = this.targetDir.get(pc.slot.id) ?? 1;
        pc.root.position.x = dir === 1 ? -9.2 : 9.2;
        pc.applyBonk(0, 0, 0.5);
        if (pc.slot.isLocal) {
          sfx.bonk();
          this.ctx.onCallout('EGG DROPPED! Go smoother or tap Space!', '#E44D2E');
        }
      }

      const dir = this.targetDir.get(pc.slot.id) ?? 1;
      if ((dir === 1 && pc.root.position.x > 8.9) || (dir === -1 && pc.root.position.x < -8.9)) {
        this.targetDir.set(pc.slot.id, dir === 1 ? -1 : 1);
        pc.slot.roundScore += 5;
        w = 0;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)), [0xf4b400, 0x0b7a4b], 16, 5.5, 12);
        if (pc.slot.isLocal) {
          sfx.goal();
          this.ctx.onCallout(`CHECKPOINT! +5 · TURN BACK!`, '#0B7A4B');
        }
      }

      this.wobble.set(pc.slot.id, w);
      if (pc.slot.isLocal) localWobble = w;
    }

    if (active) {
      const pct = Math.round(localWobble * 100);
      const col = pct > 70 ? '#E44D2E' : pct > 40 ? '#D99B00' : '#0B7A4B';
      this.ctx.onBanner(`<div class="quiz-banner" style="padding:10px 18px;"><div class="quiz-q" style="font-size:0.95rem;">Egg Stability · <span style="color:${col}">${100 - pct}%</span> (Don’t sprint nonstop · Space steadies!)</div></div>`);
    }
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   16. OWAMBE CHAIRS (Musical Chairs!)
   ============================================================================ */
export class MusicalChairsGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private chairs: Array<{ x: number; z: number; mesh: THREE.Group; ring: THREE.Mesh; claimedBy: string | null }> = [];
  private state: 'music' | 'grab' = 'music';
  private timer = 3.2;
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.2, 0.4, 48), new THREE.MeshStandardMaterial({ color: 0xf6e6c9, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);

    addSculptedProp(this.group, 'mixing-desk', 1.6, 0, -9.2);
    addSculptedProp(this.group, 'bongo-drums', 1.3, -3.2, -9.0);
    addSculptedProp(this.group, 'wedding-cake', 2.0, 3.5, -8.8);
    addCornerPalms(this.group, 11, 9);

    // 3 Sculpted Benches for 4 Players!
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const x = Math.cos(a) * 3.4;
      const z = Math.sin(a) * 3.4;
      const mesh = addSculptedProp(this.group, 'park-bench', 1.0, x, z, -a + Math.PI / 2);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.4, 32), new THREE.MeshBasicMaterial({ color: 0x0b7a4b, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.05, z);
      ring.visible = false;
      this.group.add(ring);
      this.chairs.push({ x, z, mesh, ring, claimedBy: null });
    }

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -6.4, z: 0 },
      { x: 6.4, z: 0 },
      { x: 0, z: -6.4 },
      { x: 0, z: 6.4 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.5, 14.2), new THREE.Vector3(0, 0.3, 0), true);
    this.updateBanner();
  }

  private updateBanner() {
    if (this.state === 'music') {
      this.ctx.onBanner(`<div class="quiz-banner" style="background:#7C3AED;color:#FBF7EE;border:none;"><div class="quiz-q" style="color:#FBF7EE;">🎵 MUSIC PLAYING — KEEP CIRCLING OUTSIDE!</div></div>`);
    } else {
      this.ctx.onBanner(`<div class="quiz-banner" style="background:#0B7A4B;color:#FBF7EE;border:none;"><div class="quiz-q" style="color:#FBF7EE;">🪑 MUSIC STOPPED — GRAB A GREEN BENCH!</div></div>`);
    }
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;
    if (active) {
      this.timer -= dt;
      if (this.state === 'music' && this.timer <= 0) {
        this.state = 'grab';
        this.timer = 3.2;
        this.chairs.forEach((c) => {
          c.claimedBy = null;
          c.ring.visible = true;
        });
        sfx.horn();
        this.updateBanner();
      } else if (this.state === 'grab' && (this.timer <= 0 || this.chairs.every((c) => c.claimedBy))) {
        // Award +4 to seated players!
        for (const pc of this.chars) {
          const seated = this.chairs.some((c) => c.claimedBy === pc.slot.id);
          if (seated) {
            pc.slot.roundScore += 4;
            pc.triggerJump(7);
          } else {
            pc.applyBonk(0, 0, 0.65);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.onCallout('NO SEAT! NEXT ROUND!', '#E44D2E');
            }
          }
        }
        this.ctx.onScoreChange();
        this.state = 'music';
        this.timer = 2.6 + Math.random() * 1.8;
        this.chairs.forEach((c) => {
          c.claimedBy = null;
          c.ring.visible = false;
        });
        this.updateBanner();
      }
    }

    const bounds = { minX: -8.6, maxX: 8.6, minZ: -8.6, maxZ: 8.6 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      const seated = this.chairs.find((c) => c.claimedBy === pc.slot.id);
      if (seated) {
        pc.root.position.lerp(new THREE.Vector3(seated.x, 0.25, seated.z), 0.2);
        pc.play('wave', 0.1);
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        if (this.state === 'music') {
          const a = Math.atan2(pc.root.position.z, pc.root.position.x) + 0.55;
          const tx = Math.cos(a) * 6.5;
          const tz = Math.sin(a) * 6.5;
          const dx = tx - pc.root.position.x;
          const dz = tz - pc.root.position.z;
          const d = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / d, dz / d, 6.4, bounds);
        } else {
          const open = this.chairs.filter((c) => !c.claimedBy);
          if (open.length) {
            let best = open[0];
            let bd = Infinity;
            for (const c of open) {
              const d = Math.hypot(c.x - pc.root.position.x, c.z - pc.root.position.z);
              if (d < bd) {
                bd = d;
                best = c;
              }
            }
            const dx = best.x - pc.root.position.x;
            const dz = best.z - pc.root.position.z;
            const d = Math.hypot(dx, dz) || 1;
            pc.moveWithInput(dt, dx / d, dz / d, 7.0, bounds);
          }
        }
      }

      // Push out of center during music phase
      const r = Math.hypot(pc.root.position.x, pc.root.position.z);
      if (this.state === 'music' && r < 5.1) {
        const s = 5.1 / (r || 0.1);
        pc.root.position.x *= s;
        pc.root.position.z *= s;
      }

      // Claim open chair!
      if (this.state === 'grab') {
        for (const ch of this.chairs) {
          if (!ch.claimedBy && Math.hypot(pc.root.position.x - ch.x, pc.root.position.z - ch.z) < 1.35) {
            ch.claimedBy = pc.slot.id;
            ch.ring.visible = false;
            this.ctx.world.spawnBurst(new THREE.Vector3(ch.x, 1, ch.z), [0x0b7a4b, 0xf4b400], 14, 5, 12);
            if (pc.slot.isLocal) {
              sfx.coin(true);
              this.ctx.onCallout('SEAT SECURED! +4', '#0B7A4B');
            }
            break;
          }
        }
      }
    }
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   17. DJ SAYS! (Simon Says Danceoff)
   ============================================================================ */
export class SimonDanceGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private cmd: 'JUMP' | 'RUN' | 'FREEZE' | 'SPACE' = 'JUMP';
  private cmdTimer = 2.8;
  private fulfilled = new Set<string>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const stage = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9, 0.4, 40), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.72 }));
    stage.position.y = -0.2;
    stage.receiveShadow = true;
    this.group.add(stage);

    addSculptedProp(this.group, 'mixing-desk', 1.7, 0, -6.8);
    addSculptedProp(this.group, 'bongo-drums', 1.3, -3.2, -6.6);
    addSculptedProp(this.group, 'bongo-drums', 1.3, 3.2, -6.6);
    addCornerPalms(this.group, 10.5, 7.5);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -3.6, z: 1.5 },
      { x: -1.2, z: 1.5 },
      { x: 1.2, z: 1.5 },
      { x: 3.6, z: 1.5 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 8.8, 12.6), new THREE.Vector3(0, 1.0, -1), true);
    this.nextCommand();
  }

  private nextCommand() {
    const list: Array<typeof this.cmd> = ['JUMP', 'RUN', 'FREEZE', 'SPACE'];
    this.cmd = list[Math.floor(Math.random() * list.length)];
    this.cmdTimer = 2.7;
    this.fulfilled.clear();
    const label = {
      JUMP: 'DJ SAYS: JUMP NOW! (Press Space)',
      RUN: 'DJ SAYS: KEEP RUNNING! (Move around!)',
      FREEZE: 'DJ SAYS: FREEZE STILL! (Hands off!)',
      SPACE: 'DJ SAYS: SPIN JUMP! (Press Space)',
    }[this.cmd];
    const col = this.cmd === 'FREEZE' ? '#DC2626' : this.cmd === 'RUN' ? '#0B7A4B' : '#7C3AED';
    this.ctx.onBanner(`<div class="quiz-banner" style="background:${col};border:none;"><div class="quiz-q" style="color:#FBF7EE;">🎧 ${label}</div></div>`);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const bounds = { minX: -7.2, maxX: 7.2, minZ: -4.2, maxZ: 5.5 };
    if (active) {
      this.cmdTimer -= dt;
      if (this.cmdTimer <= 0) {
        // Evaluate Freeze or Run awards
        for (const pc of this.chars) {
          const moving = Math.hypot(pc.velocity.x, pc.velocity.z) > 1.2;
          let ok = false;
          if (this.cmd === 'FREEZE') ok = !moving && pc.grounded;
          else if (this.cmd === 'RUN') ok = moving;
          else ok = this.fulfilled.has(pc.slot.id);

          if (ok) {
            pc.slot.roundScore += 3;
            this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)), [0xf4b400, 0x0b7a4b], 10, 4.5, 11);
            if (pc.slot.isLocal) sfx.coin(true);
          } else if (pc.slot.isLocal) {
            sfx.bonk();
            this.ctx.onCallout('MISSED THE BEAT!', '#E44D2E');
          }
        }
        this.ctx.onScoreChange();
        this.nextCommand();
      }
    }

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(9.6)) {
          sfx.jump();
          if (this.cmd === 'JUMP' || this.cmd === 'SPACE') this.fulfilled.add(pc.slot.id);
        }
        pc.moveWithInput(dt, input.x, input.z, 7.2, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const smart = Math.random() < 0.85;
        if ((this.cmd === 'JUMP' || this.cmd === 'SPACE') && smart && Math.random() < 0.08 && pc.triggerJump(9.6)) {
          this.fulfilled.add(pc.slot.id);
        }
        const runAmt = this.cmd === 'RUN' ? 1 : this.cmd === 'FREEZE' ? 0 : 0.2;
        const a = performance.now() * 0.002 + this.chars.indexOf(pc);
        pc.moveWithInput(dt, Math.cos(a) * runAmt, Math.sin(a) * runAmt, 6.2, bounds);
      }
    }
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   18. OYA! QUICK DRAW (Lightning Reaction Duel)
   ============================================================================ */
export class QuickDrawGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private phase: 'wait' | 'go' | 'result' = 'wait';
  private timer = 2.4;
  private reacted: string[] = [];
  private falseStarted = new Set<string>();
  private botReactTimes = new Map<string, number>();
  private goElapsed = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);

    addSculptedProp(this.group, 'skewer-grill-stall', 3.0, -7.5, -4.5, 0.4);
    addSculptedProp(this.group, 'night-market-stall', 3.0, 7.5, -4.5, -0.4);
    addCornerPalms(this.group, 10.5, 7);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.5, z: 1.0 },
      { x: -1.5, z: 1.0 },
      { x: 1.5, z: 1.0 },
      { x: 4.5, z: 1.0 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 6.2, 11.8), new THREE.Vector3(0, 1.2, 0), true);
    this.startDuel();
  }

  private startDuel() {
    this.phase = 'wait';
    this.timer = 1.6 + Math.random() * 2.5;
    this.reacted = [];
    this.falseStarted.clear();
    this.goElapsed = 0;
    this.botReactTimes.clear();
    for (const pc of this.chars) {
      if (!pc.slot.isHuman) this.botReactTimes.set(pc.slot.id, 0.22 + Math.random() * 0.45);
    }
    this.ctx.onBanner(`<div class="quiz-banner" style="background:#D99B00;border:none;"><div class="quiz-q" style="color:#16231C;">WAIT FOR IT… DO NOT PRESS SPACE YET!</div></div>`);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      if (this.phase === 'wait') {
        this.timer -= dt;
        if (input.actionJustPressed) {
          const local = this.chars.find((c) => c.slot.isLocal);
          if (local && !this.falseStarted.has(local.slot.id)) {
            this.falseStarted.add(local.slot.id);
            local.applyBonk(0, 2, 0.6);
            sfx.bonk();
            this.ctx.onCallout('TOO EARLY! FALSE START!', '#DC2626');
          }
        }
        if (this.timer <= 0) {
          this.phase = 'go';
          this.timer = 1.6;
          sfx.tick(true);
          this.ctx.onBanner(`<div class="quiz-banner" style="background:#0B7A4B;border:none;"><div class="quiz-q" style="color:#FBF7EE;font-size:1.7rem;">⚡ OYA!! PRESS SPACE NOW!! ⚡</div></div>`);
        }
      } else if (this.phase === 'go') {
        this.goElapsed += dt;
        this.timer -= dt;
        const local = this.chars.find((c) => c.slot.isLocal);
        if (local && input.actionJustPressed && !this.falseStarted.has(local.slot.id) && !this.reacted.includes(local.slot.id)) {
          this.recordReaction(local);
        }
        for (const pc of this.chars) {
          if (!pc.slot.isHuman && !this.reacted.includes(pc.slot.id)) {
            if (this.goElapsed >= (this.botReactTimes.get(pc.slot.id) ?? 0.5)) {
              this.recordReaction(pc);
            }
          }
        }
        if (this.timer <= 0 || this.reacted.length >= this.chars.length - this.falseStarted.size) {
          this.phase = 'result';
          this.timer = 1.3;
        }
      } else {
        this.timer -= dt;
        if (this.timer <= 0) this.startDuel();
      }
    }

    for (const pc of this.chars) {
      if (!pc.grounded) {
        pc.velocity.y -= 24 * dt;
        pc.root.position.y += pc.velocity.y * dt;
        if (pc.root.position.y <= 0) {
          pc.root.position.y = 0;
          pc.velocity.y = 0;
          pc.grounded = true;
          pc.play('idle', 0.12);
        }
      }
      pc.updateVisuals(dt);
    }
  }

  private recordReaction(pc: PartyCharacter) {
    const rank = this.reacted.length;
    this.reacted.push(pc.slot.id);
    const pts = [5, 3, 2, 1][rank] ?? 1;
    pc.slot.roundScore += pts;
    this.ctx.onScoreChange();
    pc.triggerJump(9.5);
    this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)), [0xf4b400, 0x0b7a4b], 14, 5.5, 12);
    if (pc.slot.isLocal) {
      sfx.goal();
      this.ctx.onCallout(`#${rank + 1} FASTEST! (${Math.round(this.goElapsed * 1000)}ms) +${pts}`, '#0B7A4B');
    }
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
