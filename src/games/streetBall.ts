import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import type { MinigameContext, MinigameInstance } from './types';

const PITCH_X = 11.2;
const PITCH_Z = 7.4;
const GOAL_HALF_W = 2.65;
const BOUNDS = { minX: -PITCH_X + 0.5, maxX: PITCH_X - 0.5, minZ: -PITCH_Z + 0.5, maxZ: PITCH_Z - 0.5 };

export class StreetBallGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private ball: THREE.Group;
  private ballPos = new THREE.Vector3(0, 0.52, 0);
  private ballVel = new THREE.Vector3(0, 0, 0);
  private goalCooldown = 0;
  private time = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    // Outer compound grass
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(38, 42, 2, 48),
      new THREE.MeshStandardMaterial({ color: 0x5ca953, roughness: 0.9 })
    );
    outer.position.y = -1.06;
    outer.receiveShadow = true;
    this.group.add(outer);

    // Iconic Nigerian compound red-earth & emerald-turf street football pitch!
    const pitchCanvas = document.createElement('canvas');
    pitchCanvas.width = 1024;
    pitchCanvas.height = 640;
    const pctx = pitchCanvas.getContext('2d')!;
    // Sun-baked laterite pitch with vibrant turf stripes
    for (let i = 0; i < 10; i++) {
      pctx.fillStyle = i % 2 === 0 ? '#4AA351' : '#3E9346';
      pctx.fillRect((i * 1024) / 10, 0, 1024 / 10 + 1, 640);
    }
    // Crisp chalk pitch lines
    pctx.strokeStyle = 'rgba(251, 247, 238, 0.92)';
    pctx.lineWidth = 10;
    pctx.strokeRect(24, 24, 976, 592);
    pctx.beginPath();
    pctx.moveTo(512, 24);
    pctx.lineTo(512, 616);
    pctx.stroke();
    pctx.beginPath();
    pctx.arc(512, 320, 96, 0, Math.PI * 2);
    pctx.stroke();
    // Goal boxes
    pctx.strokeRect(24, 175, 130, 290);
    pctx.strokeRect(870, 175, 130, 290);

    const pitchTex = new THREE.CanvasTexture(pitchCanvas);
    pitchTex.colorSpace = THREE.SRGBColorSpace;
    const pitch = new THREE.Mesh(
      new THREE.BoxGeometry(PITCH_X * 2 + 1.2, 0.24, PITCH_Z * 2 + 1.2),
      new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.85 })
    );
    pitch.position.y = -0.12;
    pitch.receiveShadow = true;
    this.group.add(pitch);

    // Sculpted Goal Nets (West = Team Emerald, East = Team Danfo Gold)
    const goalWest = assets.cloneProp('goal-net', 2.6, { tint: 0x0b7a4b });
    goalWest.position.set(-PITCH_X - 0.85, 0, 0);
    goalWest.rotation.y = Math.PI / 2;
    this.group.add(goalWest);

    const goalEast = assets.cloneProp('goal-net', 2.6, { tint: 0xf4b400 });
    goalEast.position.set(PITCH_X + 0.85, 0, 0);
    goalEast.rotation.y = -Math.PI / 2;
    this.group.add(goalEast);

    // Surrounding compound benches, palms, market stalls & street lights
    const env: Array<[Parameters<typeof assets.cloneProp>[0], number, number, number, number]> = [
      ['palm-tree', 6.4, -14.5, -9.8, 0.2],
      ['palm-tree', 6.4, 14.5, -9.8, -0.5],
      ['palm-tree', 6.0, -14.5, 9.8, 1.3],
      ['palm-tree', 6.0, 14.5, 9.8, -1.2],
      ['park-bench', 1.0, -5.5, -9.5, 0],
      ['park-bench', 1.0, 5.5, -9.5, 0],
      ['night-market-stall', 3.0, 0, -10.8, 0],
      ['street-light', 5.5, -10.5, -9.4, Math.PI],
      ['street-light', 5.5, 10.5, -9.4, Math.PI],
    ];
    for (const [k, h, x, z, r] of env) {
      const p = assets.cloneProp(k, h);
      p.position.set(x, 0, z);
      p.rotation.y = r;
      this.group.add(p);
    }

    // Sculpted Soccer Ball
    this.ball = assets.cloneProp('soccer-ball', 1.05);
    this.ball.position.copy(this.ballPos);
    this.group.add(this.ball);

    // Assign 2v2 teams cleanly: Team 0 (Emerald, defends West, scores East) vs Team 1 (Gold, defends East, scores West)
    const starts = [
      { x: -4.6, z: -2.2, team: 0 },
      { x: 4.6, z: -2.2, team: 1 },
      { x: -4.6, z: 2.2, team: 0 },
      { x: 4.6, z: 2.2, team: 1 },
    ];

    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const st = starts[idx % starts.length];
      slot.team = st.team;
      const pc = new PartyCharacter(slot, true);
      pc.setRingColor(st.team === 0 ? 0x0b7a4b : 0xf4b400);
      pc.root.position.set(st.x, 0, st.z);
      pc.facing = st.team === 0 ? Math.PI / 2 : -Math.PI / 2;
      pc.visual.rotation.y = pc.facing;
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 14.5, 16.2),
      new THREE.Vector3(0, 0.3, 0),
      true
    );
  }

  private resetKickoff() {
    this.ballPos.set(0, 0.55, 0);
    this.ballVel.set(0, 4.5, 0);
    const starts = [
      { x: -4.6, z: -2.2 },
      { x: 4.6, z: -2.2 },
      { x: -4.6, z: 2.2 },
      { x: 4.6, z: 2.2 },
    ];
    this.chars.forEach((pc, idx) => {
      const st = starts[idx % starts.length];
      pc.root.position.set(st.x, 0, st.z);
      pc.velocity.set(0, 0, 0);
    });
  }

  private computeBotInput(pc: PartyCharacter): { x: number; z: number; kick: boolean } {
    const team = pc.slot.team ?? 0;
    const attackGoalX = team === 0 ? PITCH_X : -PITCH_X;
    // Aim for spot just behind the ball relative to opponent's goal
    const toGoalX = attackGoalX - this.ballPos.x;
    const toGoalZ = 0 - this.ballPos.z;
    const gLen = Math.hypot(toGoalX, toGoalZ) || 1;
    const targetX = this.ballPos.x - (toGoalX / gLen) * 0.95;
    const targetZ = this.ballPos.z - (toGoalZ / gLen) * 0.95;

    const dx = targetX - pc.root.position.x;
    const dz = targetZ - pc.root.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const distBall = Math.hypot(this.ballPos.x - pc.root.position.x, this.ballPos.z - pc.root.position.z);
    return {
      x: dx / d,
      z: dz / d,
      kick: distBall < 1.5 && Math.sign(this.ballPos.x - pc.root.position.x) === (team === 0 ? 1 : -1),
    };
  }

  public update(dt: number, input: InputState, timeLeft: number, active: boolean) {
    this.time += dt;
    if (this.goalCooldown > 0) {
      this.goalCooldown -= dt;
      if (this.goalCooldown <= 0) this.resetKickoff();
    }

    const isGolden = timeLeft <= 10;

    // Update characters
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      let wantKick = false;
      if (pc.slot.isLocal) {
        wantKick = input.actionJustPressed;
        pc.moveWithInput(dt, input.x, input.z, 7.8, BOUNDS);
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
        const bot = this.computeBotInput(pc);
        wantKick = bot.kick;
        pc.moveWithInput(dt, bot.x, bot.z, 6.6, BOUNDS);
      }

      // Ball touch & Power Kick!
      if (this.goalCooldown <= 0) {
        const dx = this.ballPos.x - pc.root.position.x;
        const dz = this.ballPos.z - pc.root.position.z;
        const dist = Math.hypot(dx, dz);
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);

        if (wantKick && dist < 1.95) {
          this.ballVel.x = nx * 17.5 + pc.velocity.x * 0.45;
          this.ballVel.z = nz * 17.5 + pc.velocity.z * 0.45;
          this.ballVel.y = 4.6;
          pc.triggerJump(4.5);
          sfx.kick();
          this.ctx.world.shake(0.2);
          this.ctx.world.spawnBurst(this.ballPos.clone(), [0xf4b400, 0xfbf7ee], 10, 5, 14);
        } else if (dist < 1.18) {
          const push = 9.2;
          this.ballVel.x = nx * push + pc.velocity.x * 0.65;
          this.ballVel.z = nz * push + pc.velocity.z * 0.65;
          this.ballVel.y = Math.max(this.ballVel.y, 1.4);
          if (pc.slot.isLocal) sfx.kick();
        }
      }
    }

    // Ball physics
    if (active) {
      this.ballVel.y -= 22 * dt;
      this.ballPos.addScaledVector(this.ballVel, dt);
      this.ballVel.x *= Math.exp(-1.55 * dt);
      this.ballVel.z *= Math.exp(-1.55 * dt);

      if (this.ballPos.y < 0.02) {
        this.ballPos.y = 0.02;
        if (Math.abs(this.ballVel.y) > 1.8) {
          this.ballVel.y = -this.ballVel.y * 0.58;
        } else {
          this.ballVel.y = 0;
        }
      }

      // North & South sideline bounce
      if (this.ballPos.z < -PITCH_Z + 0.5) {
        this.ballPos.z = -PITCH_Z + 0.5;
        this.ballVel.z = Math.abs(this.ballVel.z) * 0.8;
      } else if (this.ballPos.z > PITCH_Z - 0.5) {
        this.ballPos.z = PITCH_Z - 0.5;
        this.ballVel.z = -Math.abs(this.ballVel.z) * 0.8;
      }

      // Goal detection vs endline bounce
      const inGoalMouth = Math.abs(this.ballPos.z) < GOAL_HALF_W;
      if (this.goalCooldown <= 0 && inGoalMouth && Math.abs(this.ballPos.x) > PITCH_X - 0.15) {
        const scoringTeam = this.ballPos.x > 0 ? 0 : 1; // East goal = Team 0 scored!
        const pts = isGolden ? 10 : 5;
        this.chars.forEach((c) => {
          if (c.slot.team === scoringTeam) {
            c.slot.roundScore += pts;
            c.triggerJump(8.2);
          }
        });
        this.ctx.onScoreChange();
        sfx.goal();
        this.ctx.world.shake(0.45);
        this.ctx.world.spawnBurst(
          this.ballPos.clone().add(new THREE.Vector3(0, 1.2, 0)),
          scoringTeam === 0 ? [0x0b7a4b, 0xfbf7ee, 0xf4b400] : [0xf4b400, 0xe44d2e, 0xfbf7ee],
          28,
          8,
          12
        );
        this.ctx.onCallout(
          `${scoringTeam === 0 ? 'EMERALD' : 'GOLD'} GOAL! +${pts}`,
          scoringTeam === 0 ? '#0B7A4B' : '#F4B400'
        );
        this.goalCooldown = 1.4;
      } else if (!inGoalMouth) {
        if (this.ballPos.x < -PITCH_X + 0.5) {
          this.ballPos.x = -PITCH_X + 0.5;
          this.ballVel.x = Math.abs(this.ballVel.x) * 0.8;
        } else if (this.ballPos.x > PITCH_X - 0.5) {
          this.ballPos.x = PITCH_X - 0.5;
          this.ballVel.x = -Math.abs(this.ballVel.x) * 0.8;
        }
      }

      // Roll ball smoothly
      this.ball.position.copy(this.ballPos);
      this.ball.rotation.z -= this.ballVel.x * dt * 1.4;
      this.ball.rotation.x += this.ballVel.z * dt * 1.4;
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
