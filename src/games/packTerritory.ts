import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { addCornerPalms, addSculptedProp, broadcastLocal, spawnLineup, syncRemotePlayer } from './helpers';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

/* ============================================================================
   25. YABA TURF PAINT (8x8 Graffiti Tile Clash!)
   ============================================================================ */
export class TurfPaintGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private tiles: Array<{ mesh: THREE.Mesh; x: number; z: number; ownerId: string | null }> = [];
  private bombCd = new Map<string, number>();
  private snapTimer = 4.0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const tileGeo = new THREE.BoxGeometry(1.9, 0.25, 1.9);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const x = (c - 3.5) * 2.0;
        const z = (r - 3.5) * 2.0;
        const mesh = new THREE.Mesh(tileGeo, new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.65 }));
        mesh.position.set(x, -0.125, z);
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.tiles.push({ mesh, x, z, ownerId: null });
      }
    }

    addCornerPalms(this.group, 11, 10);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -5.5, z: -5.5 },
      { x: 5.5, z: -5.5 },
      { x: -5.5, z: 5.5 },
      { x: 5.5, z: 5.5 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 16.5, 14.2), new THREE.Vector3(0, 0, 0), true);
  }

  private paintArea(pc: PartyCharacter, radius: number) {
    for (const t of this.tiles) {
      if (Math.hypot(t.x - pc.root.position.x, t.z - pc.root.position.z) <= radius) {
        if (t.ownerId !== pc.slot.id) {
          t.ownerId = pc.slot.id;
          (t.mesh.material as THREE.MeshStandardMaterial).color.setHex(pc.slot.colorHex);
        }
      }
    }
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const bounds = { minX: -7.5, maxX: 7.5, minZ: -7.5, maxZ: 7.5 };

    if (active) {
      this.snapTimer -= dt;
      if (this.snapTimer <= 0) {
        this.snapTimer = 3.5;
        const counts = new Map<string, number>();
        for (const t of this.tiles) {
          if (t.ownerId) counts.set(t.ownerId, (counts.get(t.ownerId) ?? 0) + 1);
        }
        for (const pc of this.chars) {
          const n = counts.get(pc.slot.id) ?? 0;
          pc.slot.roundScore = n;
        }
        this.ctx.onScoreChange();
      }
    }

    for (const pc of this.chars) {
      this.bombCd.set(pc.slot.id, Math.max(0, (this.bombCd.get(pc.slot.id) ?? 0) - dt));
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && (this.bombCd.get(pc.slot.id) ?? 0) <= 0) {
          this.bombCd.set(pc.slot.id, 3.0);
          this.paintArea(pc, 3.2);
          pc.triggerJump(7);
          sfx.goal();
          this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 0.8, 0)), [pc.slot.colorHex, 0xfbf7ee], 18, 6.5, 13);
          this.ctx.onCallout('PAINT SPLASH BOMB!', pc.slot.color);
        }
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        // Chase nearest unpainted or rival tile!
        let target = this.tiles.find((t) => t.ownerId !== pc.slot.id);
        let bd = Infinity;
        for (const t of this.tiles) {
          if (t.ownerId === pc.slot.id) continue;
          const d = Math.hypot(t.x - pc.root.position.x, t.z - pc.root.position.z);
          if (d < bd) {
            bd = d;
            target = t;
          }
        }
        if (target) {
          const dx = target.x - pc.root.position.x;
          const dz = target.z - pc.root.position.z;
          const d = Math.hypot(dx, dz) || 1;
          pc.moveWithInput(dt, dx / d, dz / d, 6.8, bounds);
          if ((this.bombCd.get(pc.slot.id) ?? 0) <= 0 && Math.random() < 0.02) {
            this.bombCd.set(pc.slot.id, 3.5);
            this.paintArea(pc, 3.0);
          }
        }
      }

      this.paintArea(pc, 1.25);
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   26. HARMATTAN ZONE (Moving Shrinking Safe Circle!)
   ============================================================================ */
export class SafeZoneGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private zonePos = new THREE.Vector3(0, 0, 0);
  private zoneTarget = new THREE.Vector3(3, 0, -2);
  private zoneR = 4.6;
  private zoneDisc: THREE.Mesh;
  private zoneRing: THREE.Mesh;
  private tickTimer = 1.0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 18), new THREE.MeshStandardMaterial({ color: 0xc99c6b, roughness: 0.9 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);

    addSculptedProp(this.group, 'baobab-tree', 7.0, -11.5, -8.5);
    addSculptedProp(this.group, 'baobab-tree', 6.8, 11.5, -8.5);
    addCornerPalms(this.group, 11.5, 9.5);

    this.zoneDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40),
      new THREE.MeshBasicMaterial({ color: 0x0b7a4b, transparent: true, opacity: 0.36 })
    );
    this.zoneDisc.rotation.x = -Math.PI / 2;
    this.zoneDisc.position.y = 0.04;
    this.group.add(this.zoneDisc);

    this.zoneRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.04, 48),
      new THREE.MeshBasicMaterial({ color: 0xf4b400, side: THREE.DoubleSide })
    );
    this.zoneRing.rotation.x = -Math.PI / 2;
    this.zoneRing.position.y = 0.06;
    this.group.add(this.zoneRing);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -2.2, z: -2.2 },
      { x: 2.2, z: -2.2 },
      { x: -2.2, z: 2.2 },
      { x: 2.2, z: 2.2 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 14.5), new THREE.Vector3(0, 0.2, 0), true);
  }

  public update(dt: number, input: InputState, timeLeft: number, active: boolean) {
    this.zoneR = Math.max(2.35, 4.6 - ((30 - timeLeft) / 30) * 2.1);

    if (active) {
      const toT = this.zoneTarget.clone().sub(this.zonePos);
      if (toT.length() < 0.6) {
        this.zoneTarget.set((Math.random() - 0.5) * 11, 0, (Math.random() - 0.5) * 9);
      } else {
        this.zonePos.addScaledVector(toT.normalize(), dt * 2.4);
      }

      this.tickTimer -= dt;
      if (this.tickTimer <= 0) {
        this.tickTimer = 1.0;
        for (const pc of this.chars) {
          const inside = Math.hypot(pc.root.position.x - this.zonePos.x, pc.root.position.z - this.zonePos.z) <= this.zoneR;
          if (inside) {
            pc.slot.roundScore += 2;
            if (pc.slot.isLocal) sfx.coin(false);
          } else {
            pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 1);
            if (pc.slot.isLocal) this.ctx.onCallout('OUTSIDE SAFE ZONE!', '#E44D2E');
          }
        }
        this.ctx.onScoreChange();
      }
    }

    this.zoneDisc.position.set(this.zonePos.x, 0.04, this.zonePos.z);
    this.zoneDisc.scale.setScalar(this.zoneR);
    this.zoneRing.position.set(this.zonePos.x, 0.06, this.zonePos.z);
    this.zoneRing.scale.setScalar(this.zoneR);

    const bounds = { minX: -9.2, maxX: 9.2, minZ: -8.2, maxZ: 8.2 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 14.5)) sfx.kick();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const dx = this.zonePos.x - pc.root.position.x;
        const dz = this.zonePos.z - pc.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, dx / d, dz / d, 6.7, bounds);
      }
    }

    // Dash-bump rivals out!
    if (active) {
      for (const a of this.chars) {
        if (a.dashTimer <= 0) continue;
        for (const b of this.chars) {
          if (a === b || b.stunTimer > 0) continue;
          const dx = b.root.position.x - a.root.position.x;
          const dz = b.root.position.z - a.root.position.z;
          const d = Math.hypot(dx, dz);
          if (d < 1.3 && d > 0.01) {
            b.applyBonk((dx / d) * 10, (dz / d) * 10, 0.55);
            if (a.slot.isLocal || b.slot.isLocal) sfx.bonk();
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
   27. NEPA LASER GRID (Sweeping Voltage Beams + Jumpable Low Wires!)
   ============================================================================ */
export class LaserGridGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private beams: Array<{ mesh: THREE.Mesh; axis: 'x' | 'z'; pos: number; vel: number; high: boolean }> = [];
  private stars: Array<{ mesh: THREE.Group; x: number; z: number }> = [];
  private spawnTimer = 0.8;
  private starTimer = 1.4;
  private invuln = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const floorTex = new THREE.CanvasTexture(makeTiledGround(18, 16, '#263238', '#2E3D45', 9, 8));
    floorTex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 16), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.7 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);

    addCornerPalms(this.group, 11, 9.5);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -3.5, z: -2.5 },
      { x: 3.5, z: -2.5 },
      { x: -3.5, z: 2.5 },
      { x: 3.5, z: 2.5 },
    ]);
    this.spawnStar();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 14.2), new THREE.Vector3(0, 0.2, 0), true);
  }

  private spawnBeam() {
    const axis: 'x' | 'z' = Math.random() < 0.5 ? 'x' : 'z';
    const dir = Math.random() < 0.5 ? 1 : -1;
    const pos = dir === 1 ? -9.5 : 9.5;
    const geo = axis === 'x' ? new THREE.CylinderGeometry(0.16, 0.16, 16, 12) : new THREE.CylinderGeometry(0.16, 0.16, 18, 12);
    if (axis === 'x') geo.rotateX(Math.PI / 2);
    else geo.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf4b400 }));
    mesh.position.set(axis === 'x' ? pos : 0, 0.45, axis === 'z' ? pos : 0);
    this.group.add(mesh);
    this.beams.push({ mesh, axis, pos, vel: dir * (5.2 + Math.random() * 2.6), high: false });
  }

  private spawnStar() {
    if (this.stars.length >= 4) return;
    const x = (Math.random() - 0.5) * 14;
    const z = (Math.random() - 0.5) * 12;
    const mesh = assets.cloneProp('star-pickup', 1.0);
    mesh.position.set(x, 0.6, z);
    this.group.add(mesh);
    this.stars.push({ mesh, x, z });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 1.45;
        this.spawnBeam();
      }
      this.starTimer -= dt;
      if (this.starTimer <= 0) {
        this.starTimer = 2.0;
        this.spawnStar();
      }
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.pos += b.vel * dt;
      if (b.axis === 'x') b.mesh.position.x = b.pos;
      else b.mesh.position.z = b.pos;
      if (Math.abs(b.pos) > 10.5) {
        this.group.remove(b.mesh);
        this.beams.splice(i, 1);
      }
    }

    for (const s of this.stars) s.mesh.rotation.y += dt * 3;

    const bounds = { minX: -8.3, maxX: 8.3, minZ: -7.3, maxZ: 7.3 };
    for (const pc of this.chars) {
      const inv = Math.max(0, (this.invuln.get(pc.slot.id) ?? 0) - dt);
      this.invuln.set(pc.slot.id, inv);
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(10.2)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.6, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const s = this.stars[0];
        let jump = false;
        for (const b of this.beams) {
          const dist = b.axis === 'x' ? Math.abs(pc.root.position.x - b.pos) : Math.abs(pc.root.position.z - b.pos);
          if (dist < 1.3) jump = true;
        }
        if (jump) pc.triggerJump(10.2);
        const dx = s ? s.x - pc.root.position.x : 0;
        const dz = s ? s.z - pc.root.position.z : 0;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, s ? dx / d : 0, s ? dz / d : 0, 6.6, bounds);
      }

      if (inv <= 0 && pc.root.position.y < 0.72) {
        for (const b of this.beams) {
          const dist = b.axis === 'x' ? Math.abs(pc.root.position.x - b.pos) : Math.abs(pc.root.position.z - b.pos);
          if (dist < 0.45) {
            this.invuln.set(pc.slot.id, 1.2);
            pc.applyBonk(b.axis === 'x' ? Math.sign(b.vel) * 6 : 0, b.axis === 'z' ? Math.sign(b.vel) * 6 : 0, 0.55);
            pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 1);
            this.ctx.onScoreChange();
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.32);
              this.ctx.onCallout('ZAPPED! JUMP BEAMS!', '#F4B400');
            }
            break;
          }
        }
      }

      for (let i = this.stars.length - 1; i >= 0; i--) {
        const s = this.stars[i];
        if (Math.hypot(pc.root.position.x - s.x, pc.root.position.z - s.z) < 1.15) {
          pc.slot.roundScore += 3;
          this.ctx.onScoreChange();
          if (pc.slot.isLocal) sfx.coin(true);
          this.ctx.world.spawnBurst(new THREE.Vector3(s.x, 0.8, s.z), [0xf4b400, 0xfbf7ee], 12, 5, 13);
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

/* ============================================================================
   28. CRATE DEFUSE (Find & Hold The Active Glowing Box!)
   ============================================================================ */
export class BombDefuseGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private crates: Array<{ x: number; z: number; ring: THREE.Mesh; progress: number }> = [];
  private activeIdx = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 17), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 11.5, 9.5);

    const spots = [
      [-6.5, -5.0],
      [6.5, -5.0],
      [-6.5, 5.0],
      [6.5, 5.0],
    ];
    for (const [x, z] of spots) {
      addSculptedProp(this.group, 'mystery-item-box', 1.35, x, z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.9, 32), new THREE.MeshBasicMaterial({ color: 0x0b7a4b, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.05, z);
      this.group.add(ring);
      this.crates.push({ x, z, ring, progress: 0 });
    }

    this.pickCrate(0);
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -2.2, z: -1.6 },
      { x: 2.2, z: -1.6 },
      { x: -2.2, z: 1.6 },
      { x: 2.2, z: 1.6 },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.2, 14.5), new THREE.Vector3(0, 0.2, 0), true);
  }

  private pickCrate(idx: number) {
    this.activeIdx = idx;
    this.crates.forEach((c, i) => {
      c.ring.visible = i === idx;
      c.progress = 0;
    });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const target = this.crates[this.activeIdx];
    target.ring.scale.setScalar(1 + Math.sin(performance.now() * 0.01) * 0.08);
    const bounds = { minX: -9.2, maxX: 9.2, minZ: -7.8, maxZ: 7.8 };

    for (const pc of this.chars) {
      if (!active) {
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
        const dx = target.x - pc.root.position.x;
        const dz = target.z - pc.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, d > 1.2 ? dx / d : 0, d > 1.2 ? dz / d : 0, 6.7, bounds);
      }

      if (Math.hypot(pc.root.position.x - target.x, pc.root.position.z - target.z) < 2.2) {
        target.progress += dt;
        if (target.progress >= 1.2) {
          pc.slot.roundScore += 5;
          this.ctx.onScoreChange();
          this.ctx.world.spawnBurst(new THREE.Vector3(target.x, 1.4, target.z), [0x0b7a4b, 0xf4b400], 20, 6.5, 12);
          if (pc.slot.isLocal) {
            sfx.goal();
            this.ctx.onCallout('DEFUSED! +5 POINTS!', '#0B7A4B');
          } else {
            sfx.tick(false);
          }
          this.pickCrate((this.activeIdx + 1 + Math.floor(Math.random() * 3)) % this.crates.length);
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
   29. ANKARA TILES (Color Match Survival!)
   ============================================================================ */
export class ColorFloorGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private tiles: Array<{ mesh: THREE.Mesh; x: number; z: number; colorIdx: number }> = [];
  private palette = [
    { name: 'EMERALD', hex: 0x0b7a4b, css: '#0B7A4B' },
    { name: 'DANFO GOLD', hex: 0xf4b400, css: '#D99B00' },
    { name: 'SUYA CORAL', hex: 0xe44d2e, css: '#E44D2E' },
    { name: 'LAGOON BLUE', hex: 0x0284c7, css: '#0284C7' },
    { name: 'ALTÉ VIOLET', hex: 0x7c3aed, css: '#7C3AED' },
  ];
  private targetColorIdx = 0;
  private phase: 'run' | 'drop' = 'run';
  private timer = 3.2;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const water = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshStandardMaterial({ color: 0x1e8ec4, roughness: 0.3 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -2.0;
    this.group.add(water);

    const geo = new THREE.BoxGeometry(2.6, 0.35, 2.6);
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const ci = (r * 2 + c) % this.palette.length;
        const x = (c - 2) * 2.8;
        const z = (r - 2) * 2.8;
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: this.palette[ci].hex, roughness: 0.5 }));
        mesh.position.set(x, -0.175, z);
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.tiles.push({ mesh, x, z, colorIdx: ci });
      }
    }

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -2.8, z: -2.8 },
      { x: 2.8, z: -2.8 },
      { x: -2.8, z: 2.8 },
      { x: 2.8, z: 2.8 },
    ]);
    this.pickTarget();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 15.8, 14.5), new THREE.Vector3(0, -0.2, 0), true);
  }

  private pickTarget() {
    this.phase = 'run';
    this.timer = 3.1;
    this.targetColorIdx = Math.floor(Math.random() * this.palette.length);
    this.tiles.forEach((t) => {
      t.mesh.visible = true;
      t.mesh.position.y = -0.175;
    });
    const p = this.palette[this.targetColorIdx];
    this.ctx.onBanner(`<div class="quiz-banner" style="background:${p.css};border:none;"><div class="quiz-q" style="color:#FBF7EE;">SPRINT TO ${p.name}!!</div></div>`);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.timer -= dt;
      if (this.phase === 'run' && this.timer <= 0) {
        this.phase = 'drop';
        this.timer = 1.6;
        this.tiles.forEach((t) => {
          if (t.colorIdx !== this.targetColorIdx) t.mesh.visible = false;
        });
        for (const pc of this.chars) {
          const safe = this.tiles.some(
            (t) => t.colorIdx === this.targetColorIdx && Math.abs(pc.root.position.x - t.x) < 1.55 && Math.abs(pc.root.position.z - t.z) < 1.55
          );
          if (safe) {
            pc.slot.roundScore += 4;
            pc.triggerJump(7.5);
            if (pc.slot.isLocal) {
              sfx.goal();
              this.ctx.onCallout('SAFE ON ANKARA! +4', '#0B7A4B');
            }
          } else {
            pc.applyBonk(0, 0, 0.7);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.onCallout('DROPPED IN LAGOON!', '#E44D2E');
            }
          }
        }
        this.ctx.onScoreChange();
      } else if (this.phase === 'drop' && this.timer <= 0) {
        this.pickTarget();
      }
    }

    const bounds = { minX: -6.8, maxX: 6.8, minZ: -6.8, maxZ: 6.8 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(9.6)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        let best = this.tiles[0];
        let bd = Infinity;
        for (const t of this.tiles) {
          if (t.colorIdx !== this.targetColorIdx) continue;
          const d = Math.hypot(t.x - pc.root.position.x, t.z - pc.root.position.z);
          if (d < bd) {
            bd = d;
            best = t;
          }
        }
        const dx = best.x - pc.root.position.x;
        const dz = best.z - pc.root.position.z;
        const d = Math.hypot(dx, dz);
        pc.moveWithInput(dt, d > 0.4 ? dx / d : 0, d > 0.4 ? dz / d : 0, 6.7, bounds);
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
   30. ZUMA MEMORY PATH (Safe Stone Bridge!)
   ============================================================================ */
export class MemoryBridgeGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private tiles: Array<{ mesh: THREE.Mesh; row: number; col: number; x: number; z: number; safe: boolean }> = [];
  private safePath: number[] = [];
  private revealTimer = 2.4;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    // Start & Finish Ledges
    const ledgeMat = new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 });
    const startLedge = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 3.4), ledgeMat);
    startLedge.position.set(0, -0.25, 8.8);
    startLedge.receiveShadow = true;
    this.group.add(startLedge);

    const endLedge = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 3.4), new THREE.MeshStandardMaterial({ color: 0xf4b400, roughness: 0.5 }));
    endLedge.position.set(0, -0.25, -8.8);
    endLedge.receiveShadow = true;
    this.group.add(endLedge);
    addSculptedProp(this.group, 'goal-finish-arch', 4.0, 0, -9.2);

    const geo = new THREE.BoxGeometry(2.3, 0.3, 2.3);
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 4; col++) {
        const x = (col - 1.5) * 2.55;
        const z = 6.2 - row * 2.5;
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe6d4b3, roughness: 0.65 }));
        mesh.position.set(x, -0.15, z);
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.tiles.push({ mesh, row, col, x, z, safe: false });
      }
    }

    this.generatePath();
    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -3.6, z: 8.8, facing: Math.PI },
      { x: -1.2, z: 8.8, facing: Math.PI },
      { x: 1.2, z: 8.8, facing: Math.PI },
      { x: 3.6, z: 8.8, facing: Math.PI },
    ]);
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.5, 16.5), new THREE.Vector3(0, 0, -1), true);
  }

  private generatePath() {
    this.safePath = [];
    let col = Math.floor(Math.random() * 4);
    for (let row = 0; row < 6; row++) {
      this.safePath.push(col);
      if (Math.random() < 0.65) {
        col = Math.max(0, Math.min(3, col + (Math.random() < 0.5 ? -1 : 1)));
      }
    }
    this.tiles.forEach((t) => {
      t.safe = this.safePath[t.row] === t.col || Math.abs(this.safePath[t.row] - t.col) === 0;
      (t.mesh.material as THREE.MeshStandardMaterial).color.setHex(t.safe ? 0x0b7a4b : 0xe6d4b3);
    });
    this.revealTimer = 2.6;
    this.ctx.onBanner(`<div class="quiz-banner" style="background:#0B7A4B;border:none;"><div class="quiz-q" style="color:#FBF7EE;">👀 MEMORIZE THE GREEN STONES!!</div></div>`);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active && this.revealTimer > 0) {
      this.revealTimer -= dt;
      if (this.revealTimer <= 0) {
        this.tiles.forEach((t) => (t.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xe6d4b3));
        this.ctx.onBanner(`<div class="quiz-banner"><div class="quiz-q">CROSS THE BRIDGE FROM MEMORY!</div></div>`);
      }
    }

    const bounds = { minX: -5.2, maxX: 5.2, minZ: -9.6, maxZ: 9.8 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(9)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.2, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        // Bots walk the safe path row by row (occasional mistake!)
        const approxRow = Math.max(0, Math.min(5, Math.round((6.2 - pc.root.position.z) / 2.5)));
        const targetCol = this.safePath[approxRow];
        const tx = (targetCol - 1.5) * 2.55;
        const tz = 6.2 - (approxRow + 0.5) * 2.5;
        const dx = tx - pc.root.position.x;
        const dz = tz - pc.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, dx / d, dz / d, 5.4, bounds);
      }

      // Check tile safety!
      if (pc.grounded && pc.root.position.z < 7.3 && pc.root.position.z > -7.3) {
        const hit = this.tiles.find((t) => Math.abs(pc.root.position.x - t.x) < 1.25 && Math.abs(pc.root.position.z - t.z) < 1.25);
        if (hit) {
          if (hit.safe) {
            (hit.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x0b7a4b);
          } else {
            (hit.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xe44d2e);
            pc.root.position.set(pc.root.position.x, 1.2, 8.8);
            pc.applyBonk(0, 2, 0.5);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.onCallout('TRAP STONE! BACK TO START!', '#E44D2E');
            }
          }
        }
      }

      if (pc.root.position.z <= -7.6) {
        pc.slot.roundScore += 7;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(pc.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)), [0xf4b400, 0x0b7a4b], 20, 6.5, 12);
        if (pc.slot.isLocal) {
          sfx.goal();
          this.ctx.onCallout('BRIDGE CROSSED! +7 · NEW PATH!', '#0B7A4B');
        }
        this.chars.forEach((c, i) => c.root.position.set((i - 1.5) * 2.4, 0, 8.8));
        this.generatePath();
        break;
      }
    }
  }

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
