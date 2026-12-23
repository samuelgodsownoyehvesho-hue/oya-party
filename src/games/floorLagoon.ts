import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import type { MinigameContext, MinigameInstance } from './types';

interface HexTile {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  state: 'solid' | 'shaking' | 'gone';
  timer: number;
  baseColor: number;
}

interface StarItem {
  mesh: THREE.Group;
  x: number;
  z: number;
  phase: number;
}

const BOUNDS = { minX: -9.5, maxX: 9.5, minZ: -8.5, maxZ: 8.5 };
const TILE_R = 1.18;

export class FloorLagoonGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private tiles: HexTile[] = [];
  private stars: StarItem[] = [];
  private surviveTimer = 1.8;
  private starTimer = 1.8;
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    // Sparkling blue Lagos Lagoon below
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x1e8ec4, roughness: 0.28, metalness: 0.12 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -2.2;
    this.group.add(water);

    // Framing lagoon palms on side islets
    [
      [-12.2, -6.5],
      [12.2, -6.5],
      [-12.2, 6.5],
      [12.2, 6.5],
    ].forEach(([x, z], i) => {
      const islet = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.6, 2.6, 16),
        new THREE.MeshStandardMaterial({ color: 0xebd3a7, roughness: 0.85 })
      );
      islet.position.set(x, -1.6, z);
      this.group.add(islet);

      const palm = assets.cloneProp('palm-tree', 5.8);
      palm.position.set(x, -0.3, z);
      palm.rotation.y = i * 1.4;
      this.group.add(palm);
    });

    // Build hexagonal floating boardwalk deck!
    const hexGeo = new THREE.CylinderGeometry(TILE_R, TILE_R * 0.94, 0.34, 6);
    const palette = [0xf4b400, 0x0b7a4b, 0x0284c7, 0xf4e3c1];
    const dx = TILE_R * 1.92;
    const dz = TILE_R * 1.66;

    for (let row = -3; row <= 3; row++) {
      const cols = 7 - Math.abs(row);
      for (let col = 0; col < cols; col++) {
        const x = (col - (cols - 1) / 2) * dx;
        const z = row * dz;
        const baseColor = palette[Math.abs(row + col) % palette.length];
        const mesh = new THREE.Mesh(
          hexGeo,
          new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.5 })
        );
        mesh.position.set(x, -0.17, z);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        this.group.add(mesh);
        this.tiles.push({ mesh, x, z, state: 'solid', timer: 0, baseColor });
      }
    }

    // Spawn 4 characters on four outer hexes
    const starts = [
      { x: -3.6, z: -2.6 },
      { x: 3.6, z: -2.6 },
      { x: -3.6, z: 2.6 },
      { x: 3.6, z: 2.6 },
    ];
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const st = starts[idx % starts.length];
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(st.x, 0, st.z);
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.spawnStar();
    this.spawnStar();

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 15.2, 14.2),
      new THREE.Vector3(0, -0.2, 0),
      true
    );
  }

  private spawnStar() {
    if (this.stars.length >= 3) return;
    const solid = this.tiles.filter((t) => t.state === 'solid');
    if (!solid.length) return;
    const t = solid[Math.floor(Math.random() * solid.length)];
    const mesh = assets.cloneProp('star-pickup', 1.0);
    mesh.position.set(t.x, 0.55, t.z);
    this.group.add(mesh);
    this.stars.push({ mesh, x: t.x, z: t.z, phase: Math.random() * Math.PI * 2 });
  }

  private findTileUnder(x: number, z: number): HexTile | null {
    for (const t of this.tiles) {
      if (t.state === 'gone') continue;
      if (Math.hypot(x - t.x, z - t.z) < TILE_R * 0.96) return t;
    }
    return null;
  }

  private respawnOnSolidTile(pc: PartyCharacter) {
    const solid = this.tiles.filter((t) => t.state === 'solid');
    const pick = solid.length ? solid[Math.floor(Math.random() * solid.length)] : this.tiles[0];
    pick.state = 'solid';
    pick.mesh.visible = true;
    pick.mesh.position.y = -0.17;
    (pick.mesh.material as THREE.MeshStandardMaterial).color.setHex(pick.baseColor);
    pc.root.position.set(pick.x, 2.2, pick.z);
    pc.velocity.set(0, 0, 0);
    pc.grounded = false;
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; jump: boolean } {
    const pos = pc.root.position;
    // Prefer solid tiles close to center or stars
    let bestTile: HexTile | null = null;
    let bestScore = -Infinity;
    for (const t of this.tiles) {
      if (t.state !== 'solid') continue;
      const dist = Math.hypot(t.x - pos.x, t.z - pos.z);
      if (dist < 0.8) continue;
      let score = -dist - Math.hypot(t.x, t.z) * 0.12;
      for (const s of this.stars) {
        if (Math.hypot(s.x - t.x, s.z - t.z) < 1.2) score += 6;
      }
      if (score > bestScore) {
        bestScore = score;
        bestTile = t;
      }
    }
    if (!bestTile) return { x: 0, z: 0, jump: false };
    const dx = bestTile.x - pos.x;
    const dz = bestTile.z - pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const tileNow = this.findTileUnder(pos.x, pos.z);
    return { x: dx / d, z: dz / d, jump: !tileNow || (tileNow.state === 'shaking' && d > 2.0) };
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;

    // Update hex tile shake -> drop -> regenerate after 5.5s so match stays lively!
    for (const t of this.tiles) {
      if (t.state === 'shaking') {
        t.timer -= dt;
        t.mesh.position.y = -0.17 - Math.abs(Math.sin(this.time * 36)) * 0.08;
        if (t.timer <= 0) {
          t.state = 'gone';
          t.timer = 5.5;
          t.mesh.visible = false;
        }
      } else if (t.state === 'gone') {
        t.timer -= dt;
        if (t.timer <= 0) {
          t.state = 'solid';
          t.mesh.visible = true;
          t.mesh.position.y = -0.17;
          (t.mesh.material as THREE.MeshStandardMaterial).color.setHex(t.baseColor);
        }
      }
    }

    if (active) {
      this.surviveTimer -= dt;
      if (this.surviveTimer <= 0) {
        this.surviveTimer = 1.8;
        for (const pc of this.chars) {
          if (pc.root.position.y >= -0.2) pc.slot.roundScore += 1;
        }
        this.ctx.onScoreChange();
      }
      this.starTimer -= dt;
      if (this.starTimer <= 0) {
        this.starTimer = 2.6;
        this.spawnStar();
      }
    }

    for (const s of this.stars) {
      s.mesh.rotation.y += dt * 3;
      s.mesh.position.y = 0.55 + Math.sin(this.time * 4 + s.phase) * 0.14;
    }

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(9.6)) {
          sfx.jump();
        }
        pc.moveWithInput(dt, input.x, input.z, 7.1, BOUNDS);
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
        if (bot.jump) pc.triggerJump(9.6);
        pc.moveWithInput(dt, bot.x, bot.z, 6.3, BOUNDS);
      }

      // Check tile footing!
      const under = this.findTileUnder(pc.root.position.x, pc.root.position.z);
      if (under && pc.grounded) {
        if (under.state === 'solid') {
          under.state = 'shaking';
          under.timer = 0.68;
          (under.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xe44d2e);
        }
      } else if (!under && pc.root.position.y <= 0.05) {
        // Splash into Lagos Lagoon!
        this.ctx.world.spawnBurst(
          new THREE.Vector3(pc.root.position.x, -0.8, pc.root.position.z),
          [0x38bdf8, 0xfbf7ee, 0x0284c7],
          16,
          6.5,
          14
        );
        pc.slot.roundScore = Math.max(0, pc.slot.roundScore - 2);
        this.ctx.onScoreChange();
        if (pc.slot.isLocal) {
          sfx.bonk();
          this.ctx.world.shake(0.32);
          this.ctx.onCallout('SPLASH! -2', '#0284C7');
        }
        this.respawnOnSolidTile(pc);
      }

      // Star collection
      for (let i = this.stars.length - 1; i >= 0; i--) {
        const s = this.stars[i];
        if (Math.hypot(pc.root.position.x - s.x, pc.root.position.z - s.z) < 1.15) {
          pc.slot.roundScore += 3;
          this.ctx.onScoreChange();
          if (pc.slot.isLocal) {
            sfx.coin(true);
            this.ctx.onCallout('+3 LAGOON STAR!', '#F4B400');
          }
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
