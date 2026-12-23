import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import type { MinigameContext, MinigameInstance } from './types';

interface FallingHazard {
  mesh: THREE.Group;
  telegraph: THREE.Mesh;
  x: number;
  z: number;
  y: number;
  vy: number;
  radius: number;
  warnTime: number;
  impacted: boolean;
}

interface Shockwave {
  mesh: THREE.Mesh;
  radius: number;
  speed: number;
  hitIds: Set<string>;
}

interface BonusStar {
  mesh: THREE.Group;
  x: number;
  z: number;
  phase: number;
}

const ARENA_R = 9.0;
const BOUNDS = { minX: -8.6, maxX: 8.6, minZ: -8.6, maxZ: 8.6 };

export class SuyaStormGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private hazards: FallingHazard[] = [];
  private waves: Shockwave[] = [];
  private stars: BonusStar[] = [];
  private hazardTimer = 0.6;
  private waveTimer = 3.2;
  private starTimer = 1.6;
  private surviveTimer = 2.0;
  private invuln = new Map<string, number>();
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    // Elevated sunset Lagos rooftop arena!
    const roofBase = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_R + 0.7, ARENA_R + 1.2, 6, 48),
      new THREE.MeshStandardMaterial({ color: 0x3b3545, roughness: 0.85 })
    );
    roofBase.position.y = -3.05;
    roofBase.receiveShadow = true;
    this.group.add(roofBase);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_R + 0.3, ARENA_R + 0.4, 0.24, 48),
      new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.75 })
    );
    floor.position.y = -0.12;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Accent rooftop rings
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_R - 0.35, ARENA_R + 0.15, 64),
      new THREE.MeshStandardMaterial({ color: 0xe44d2e, roughness: 0.5, side: THREE.DoubleSide })
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.03;
    this.group.add(rim);

    const centerGrillMark = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.35, 32),
      new THREE.MeshBasicMaterial({ color: 0xf4b400, side: THREE.DoubleSide })
    );
    centerGrillMark.rotation.x = -Math.PI / 2;
    centerGrillMark.position.y = 0.03;
    this.group.add(centerGrillMark);

    // Sculpted rooftop perimeter accents (suya grill, palms, street lamps)
    const grill = assets.cloneProp('skewer-grill-stall', 2.8);
    grill.position.set(0, 0, -ARENA_R - 1.5);
    this.group.add(grill);

    [
      [-10.2, -5.2],
      [10.2, -5.2],
      [-9.8, 5.4],
      [9.8, 5.4],
    ].forEach(([x, z], i) => {
      const palm = assets.cloneProp('palm-tree', 5.8);
      palm.position.set(x, -1.2, z);
      palm.rotation.y = i * 1.4;
      this.group.add(palm);
    });

    // Spawn 4 characters in a circle
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const a = (idx / this.ctx.players.length) * Math.PI * 2 + Math.PI / 4;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2);
      pc.facing = -a;
      pc.visual.rotation.y = pc.facing;
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.spawnStar();
    this.spawnStar();

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 14.5, 14.8),
      new THREE.Vector3(0, 0.3, 0),
      true
    );
  }

  private spawnHazard() {
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * (ARENA_R - 1.3);
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    const isPepper = Math.random() < 0.65;

    const mesh = assets.cloneProp(isPepper ? 'chili-pepper' : 'coconut', isPepper ? 1.55 : 1.35);
    mesh.position.set(x, 14.5, z);
    this.group.add(mesh);

    const teleGeo = new THREE.RingGeometry(0.25, 1.55, 32);
    teleGeo.rotateX(-Math.PI / 2);
    const teleMat = new THREE.MeshBasicMaterial({
      color: 0xe44d2e,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
    });
    const telegraph = new THREE.Mesh(teleGeo, teleMat);
    telegraph.position.set(x, 0.04, z);
    this.group.add(telegraph);

    this.hazards.push({
      mesh,
      telegraph,
      x,
      z,
      y: 14.5,
      vy: 0,
      radius: 1.55,
      warnTime: 0.65,
      impacted: false,
    });
  }

  private spawnShockwave() {
    const geo = new THREE.RingGeometry(0.85, 1.25, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf4b400,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.16;
    this.group.add(mesh);

    this.waves.push({
      mesh,
      radius: 1.0,
      speed: 5.4,
      hitIds: new Set(),
    });
    this.ctx.onCallout('JUMP THE PEPPER WAVE!', '#F4B400');
  }

  private spawnStar() {
    if (this.stars.length >= 4) return;
    const angle = Math.random() * Math.PI * 2;
    const rad = 1.6 + Math.random() * (ARENA_R - 2.6);
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;

    const mesh = assets.cloneProp('star-pickup', 1.05);
    mesh.position.set(x, 0.55, z);
    this.group.add(mesh);
    this.stars.push({ mesh, x, z, phase: Math.random() * Math.PI * 2 });
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; jump: boolean } {
    const pos = pc.root.position;
    let avoidX = 0;
    let avoidZ = 0;
    let jump = false;

    for (const h of this.hazards) {
      const dx = pos.x - h.x;
      const dz = pos.z - h.z;
      const d = Math.hypot(dx, dz);
      if (d < h.radius + 1.8) {
        avoidX += (dx / (d || 1)) * 2.5;
        avoidZ += (dz / (d || 1)) * 2.5;
      }
    }

    const rPos = Math.hypot(pos.x, pos.z);
    for (const w of this.waves) {
      if (Math.abs(w.radius - rPos) < 1.15 && pc.grounded) {
        jump = true;
      }
    }

    if (Math.hypot(avoidX, avoidZ) > 0.25) {
      // Keep away from edge
      if (rPos > ARENA_R - 2.2) {
        avoidX -= pos.x * 0.4;
        avoidZ -= pos.z * 0.4;
      }
      const len = Math.hypot(avoidX, avoidZ) || 1;
      return { x: avoidX / len, z: avoidZ / len, jump };
    }

    // Grab nearest star
    if (this.stars.length > 0) {
      let best = this.stars[0];
      let bestD = Infinity;
      for (const s of this.stars) {
        const d = Math.hypot(s.x - pos.x, s.z - pos.z);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      const dx = best.x - pos.x;
      const dz = best.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: dx / d, z: dz / d, jump };
    }

    return { x: 0, z: 0, jump };
  }

  public update(dt: number, input: InputState, timeLeft: number, active: boolean) {
    this.time += dt;

    if (active) {
      const intensity = 1 + Math.max(0, (34 - timeLeft) / 34) * 0.9;

      // Survival drip points every 2s
      this.surviveTimer -= dt;
      if (this.surviveTimer <= 0) {
        this.surviveTimer = 2.0;
        for (const pc of this.chars) {
          if (pc.stunTimer <= 0) pc.slot.roundScore += 1;
        }
        this.ctx.onScoreChange();
      }

      // Falling fiery peppers & coconuts
      this.hazardTimer -= dt * intensity;
      if (this.hazardTimer <= 0) {
        this.hazardTimer = 0.65;
        this.spawnHazard();
      }

      // Expanding rooftop shockwaves
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveTimer = 5.4;
        this.spawnShockwave();
      }

      // Bonus stars
      this.starTimer -= dt;
      if (this.starTimer <= 0) {
        this.starTimer = 2.8;
        this.spawnStar();
      }
    }

    // Advance hazards
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.mesh.rotation.y += dt * 4;
      if (h.warnTime > 0) {
        h.warnTime -= dt;
        const pulse = 0.75 + Math.sin(this.time * 22) * 0.25;
        h.telegraph.scale.setScalar(pulse);
      } else {
        h.vy += 36 * dt;
        h.y -= h.vy * dt;
        h.mesh.position.y = Math.max(0, h.y);
        if (h.y <= 0.15) {
          // Impact!
          this.ctx.world.spawnBurst(
            new THREE.Vector3(h.x, 0.5, h.z),
            [0xe44d2e, 0xf4b400, 0xfff0c2],
            14,
            6.5,
            16
          );
          for (const pc of this.chars) {
            const inv = this.invuln.get(pc.slot.id) ?? 0;
            if (inv <= 0 && Math.hypot(pc.root.position.x - h.x, pc.root.position.z - h.z) < h.radius + 0.35) {
              this.invuln.set(pc.slot.id, 1.35);
              const dx = pc.root.position.x - h.x;
              const dz = pc.root.position.z - h.z;
              const d = Math.hypot(dx, dz) || 1;
              pc.applyBonk((dx / d) * 7.5, (dz / d) * 7.5, 0.65);
              pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 2);
              this.ctx.onScoreChange();
              if (pc.slot.isLocal) {
                sfx.bonk();
                this.ctx.world.shake(0.45);
                this.ctx.onCallout('TOO SPICY! -2', '#E44D2E');
              }
            }
          }
          this.group.remove(h.mesh);
          this.group.remove(h.telegraph);
          this.hazards.splice(i, 1);
        }
      }
    }

    // Advance shockwaves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.radius += w.speed * dt;
      w.mesh.scale.setScalar(w.radius);
      const mat = w.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - w.radius / (ARENA_R + 1));

      for (const pc of this.chars) {
        if (w.hitIds.has(pc.slot.id)) continue;
        const r = Math.hypot(pc.root.position.x, pc.root.position.z);
        if (Math.abs(r - w.radius) < 0.55) {
          if (pc.root.position.y > 0.62) {
            // Successfully jumped over wave!
            w.hitIds.add(pc.slot.id);
            pc.slot.roundScore += 1;
            this.ctx.onScoreChange();
            if (pc.slot.isLocal) sfx.coin(false);
          } else if ((this.invuln.get(pc.slot.id) ?? 0) <= 0) {
            w.hitIds.add(pc.slot.id);
            this.invuln.set(pc.slot.id, 1.1);
            const nx = pc.root.position.x / (r || 1);
            const nz = pc.root.position.z / (r || 1);
            pc.applyBonk(nx * 6.5, nz * 6.5, 0.55);
            pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 1);
            this.ctx.onScoreChange();
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.32);
            }
          }
        }
      }

      if (w.radius > ARENA_R + 0.8) {
        this.group.remove(w.mesh);
        this.waves.splice(i, 1);
      }
    }

    // Spin bonus stars
    for (const s of this.stars) {
      s.mesh.rotation.y += dt * 3;
      s.mesh.position.y = 0.55 + Math.sin(this.time * 4 + s.phase) * 0.16;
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
        if (input.actionJustPressed && pc.triggerJump(10.2)) {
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
        if (bot.jump) pc.triggerJump(10.2);
        pc.moveWithInput(dt, bot.x, bot.z, 6.5, BOUNDS);
      }

      // Clamp neatly inside circular rooftop
      const r = Math.hypot(pc.root.position.x, pc.root.position.z);
      if (r > ARENA_R - 0.55) {
        const s = (ARENA_R - 0.55) / r;
        pc.root.position.x *= s;
        pc.root.position.z *= s;
      }

      // Collect bonus stars
      for (let i = this.stars.length - 1; i >= 0; i--) {
        const s = this.stars[i];
        if (Math.hypot(pc.root.position.x - s.x, pc.root.position.z - s.z) < 1.15) {
          pc.slot.roundScore += 3;
          this.ctx.onScoreChange();
          if (pc.slot.isLocal) {
            sfx.coin(true);
            this.ctx.onCallout('+3 STAR BONUS!', '#F4B400');
          }
          this.ctx.world.spawnBurst(new THREE.Vector3(s.x, 0.8, s.z), [0xf4b400, 0xfbf7ee], 14, 5.5, 13);
          this.group.remove(s.mesh);
          this.stars.splice(i, 1);
        }
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
