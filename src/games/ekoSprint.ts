import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

interface RollingBall {
  mesh: THREE.Group;
  x: number;
  z: number;
  vx: number;
}

const START_Z = 14.5;
const FINISH_Z = -14.5;
const BOUNDS = { minX: -6.8, maxX: 6.8, minZ: FINISH_Z - 1.0, maxZ: START_Z + 1.0 };

export class EkoSprintGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private bumpers: Array<{ x: number; z: number }> = [];
  private balls: RollingBall[] = [];
  private boostPads: Array<{ x: number; z: number }> = [];
  private invuln = new Map<string, number>();
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    // Coastal Victoria Island ocean around boardwalk
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x2299cc, roughness: 0.3 })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -1.6;
    this.group.add(sea);

    // Sunlit Obstacle Course Boardwalk Deck!
    const deckTex = new THREE.CanvasTexture(makeTiledGround(15, 34, '#FAF0D7', '#EFE0BA', 6, 14));
    deckTex.colorSpace = THREE.SRGBColorSpace;
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 1.5, 34),
      new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.78 })
    );
    deck.position.y = -0.75;
    deck.receiveShadow = true;
    this.group.add(deck);

    // Sculpted Goal Finish Arch at the North End!
    const arch = assets.cloneProp('goal-finish-arch', 4.6);
    arch.position.set(0, 0, FINISH_Z);
    this.group.add(arch);

    // Finish line checkered banner strip
    const finishStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(14.4, 1.1),
      new THREE.MeshBasicMaterial({ color: 0xf4b400 })
    );
    finishStrip.rotation.x = -Math.PI / 2;
    finishStrip.position.set(0, 0.03, FINISH_Z + 0.3);
    this.group.add(finishStrip);

    // Palms lining both edges of the VI boardwalk
    for (let z = -14; z <= 14; z += 7) {
      const pL = assets.cloneProp('palm-tree', 5.4);
      pL.position.set(-8.6, -0.4, z);
      this.group.add(pL);
      const pR = assets.cloneProp('palm-tree', 5.4);
      pR.position.set(8.6, -0.4, z);
      pR.rotation.y = Math.PI;
      this.group.add(pR);
    }

    // Sculpted Bumper Bouncers & Bowling Pin Gates!
    const bumperSpots = [
      [-3.4, 8.2],
      [3.4, 8.2],
      [0, 3.8],
      [-4.2, -1.0],
      [4.2, -1.0],
      [-2.2, -7.2],
      [2.2, -7.2],
    ];
    for (const [x, z] of bumperSpots) {
      const b = assets.cloneProp('bumper-bouncer', 1.25);
      b.position.set(x, 0, z);
      this.group.add(b);
      this.bumpers.push({ x, z });
    }

    // Bowling pin accents on shoulders
    [-6.0, 6.0].forEach((x) => {
      [-10, -4, 4, 10].forEach((z) => {
        const pin = assets.cloneProp('bowling-pin', 1.15);
        pin.position.set(x, 0, z);
        this.group.add(pin);
      });
    });

    // Emerald Speed Boost Pads
    const padSpots = [
      [0, 9.8],
      [-3.8, 1.5],
      [3.8, -4.4],
      [0, -10.5],
    ];
    for (const [x, z] of padSpots) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.08, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x0b7a4b, emissive: 0x0b7a4b, emissiveIntensity: 0.35 })
      );
      pad.position.set(x, 0.04, z);
      this.group.add(pad);
      this.boostPads.push({ x, z });
    }

    // 3 Giant Rolling Beach Balls patrolling horizontally across the course!
    [
      { z: 6.0, vx: 6.2 },
      { z: -3.2, vx: -7.2 },
      { z: -10.0, vx: 6.8 },
    ].forEach((spec, idx) => {
      const mesh = assets.cloneProp('beach-ball', 1.55);
      mesh.position.set((idx - 1) * 3, 0, spec.z);
      this.group.add(mesh);
      this.balls.push({ mesh, x: (idx - 1) * 3, z: spec.z, vx: spec.vx });
    });

    // Spawn 4 sprinters at start line!
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set((idx - 1.5) * 2.8, 0, START_Z);
      pc.facing = Math.PI;
      pc.visual.rotation.y = Math.PI;
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 10.5, START_Z + 11.5),
      new THREE.Vector3(0, 0.6, START_Z - 5),
      true
    );
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; jump: boolean } {
    const pos = pc.root.position;
    let steerX = 0;
    let jump = false;

    for (const b of this.bumpers) {
      if (pos.z > b.z && pos.z - b.z < 3.4 && Math.abs(pos.x - b.x) < 1.5) {
        steerX += pos.x >= b.x ? 1.5 : -1.5;
      }
    }
    for (const ball of this.balls) {
      if (Math.abs(pos.z - ball.z) < 2.2 && Math.abs(pos.x - ball.x) < 2.2) {
        jump = true;
      }
    }

    const len = Math.hypot(steerX, -1) || 1;
    return { x: steerX / len, z: -1 / len, jump };
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.time += dt;

    // Roll beach balls side-to-side
    for (const ball of this.balls) {
      ball.x += ball.vx * dt;
      if (ball.x > 6.2) {
        ball.x = 6.2;
        ball.vx = -Math.abs(ball.vx);
      } else if (ball.x < -6.2) {
        ball.x = -6.2;
        ball.vx = Math.abs(ball.vx);
      }
      ball.mesh.position.x = ball.x;
      ball.mesh.rotation.z -= ball.vx * dt * 1.1;
    }

    let localZ = START_Z;

    for (const pc of this.chars) {
      const inv = Math.max(0, (this.invuln.get(pc.slot.id) ?? 0) - dt);
      this.invuln.set(pc.slot.id, inv);
      pc.visual.visible = inv <= 0 || Math.floor(this.time * 16) % 2 === 0;

      if (pc.slot.isLocal) localZ = pc.root.position.z;

      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerJump(10.0)) {
          sfx.jump();
        }
        pc.moveWithInput(dt, input.x, input.z, 7.6, BOUNDS);
        localZ = pc.root.position.z;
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
        if (bot.jump) pc.triggerJump(10.0);
        pc.moveWithInput(dt, bot.x, bot.z, 6.7, BOUNDS);
      }

      // Speed boost pads!
      for (const pad of this.boostPads) {
        if (Math.abs(pc.root.position.x - pad.x) < 1.2 && Math.abs(pc.root.position.z - pad.z) < 1.2) {
          pc.velocity.z = Math.min(pc.velocity.z, -14.5);
        }
      }

      // Bumper bouncers!
      for (const b of this.bumpers) {
        const dx = pc.root.position.x - b.x;
        const dz = pc.root.position.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15) {
          pc.velocity.x = (dx / (d || 1)) * 10;
          pc.velocity.z = (dz / (d || 1)) * 10;
          if (pc.slot.isLocal) sfx.kick();
        }
      }

      // Rolling beach ball bump!
      if (inv <= 0 && pc.root.position.y < 1.25) {
        for (const ball of this.balls) {
          if (Math.hypot(pc.root.position.x - ball.x, pc.root.position.z - ball.z) < 1.18) {
            this.invuln.set(pc.slot.id, 1.1);
            pc.applyBonk(Math.sign(ball.vx) * 6, 6.5, 0.55);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.32);
            }
          }
        }
      }

      // Crossed the Goal Finish Arch! +6 lap bonus & warp cleanly to Start for next rapid-fire sprint!
      if (pc.root.position.z <= FINISH_Z + 0.5) {
        pc.slot.roundScore += 6;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(
          new THREE.Vector3(pc.root.position.x, 1.4, FINISH_Z),
          [0x0b7a4b, 0xf4b400, 0xfbf7ee],
          20,
          7,
          12
        );
        if (pc.slot.isLocal) {
          sfx.goal();
          this.ctx.onCallout('LAP COMPLETE! +6 · GO AGAIN!', '#0B7A4B');
        }
        pc.root.position.z = START_Z;
        pc.velocity.set(0, 0, 0);
      }
    }

    // Dynamic chase camera smoothly following the local sprinter!
    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 10.2, localZ + 11.2),
      new THREE.Vector3(0, 0.6, localZ - 5.5)
    );
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
