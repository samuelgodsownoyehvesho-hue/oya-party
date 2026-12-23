import * as THREE from 'three';
import { assets } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

interface QuizQuestion {
  q: string;
  options: [string, string, string];
  answer: 0 | 1 | 2;
}

const QUESTIONS: QuizQuestion[] = [
  { q: 'Which Nigerian city is nicknamed the "Centre of Excellence"?', options: ['Abuja', 'Lagos', 'Port Harcourt'], answer: 1 },
  { q: 'What colour are Lagos iconic Danfo buses?', options: ['Yellow & Black', 'Green & White', 'Red & Gold'], answer: 0 },
  { q: 'Which staple gives Nigerian Jollof its rich red colour?', options: ['Spinach', 'Tomato & Pepper', 'Coconut Milk'], answer: 1 },
  { q: 'What is the capital city of Nigeria?', options: ['Lagos', 'Kano', 'Abuja'], answer: 2 },
  { q: 'Which Nigerian music genre took over global charts?', options: ['Afrobeats', 'Polka', 'Bluegrass'], answer: 0 },
  { q: 'What does "Oya!" mean in Nigerian street slang?', options: ['Goodnight', 'Let’s go / Hurry!', 'Thank you'], answer: 1 },
  { q: 'Which spicy skewered street meat is famous at night?', options: ['Suya', 'Puff-Puff', 'Moi-Moi'], answer: 0 },
  { q: 'What is the name of Nigeria’s national football team?', options: ['Black Stars', 'Super Eagles', 'Indomitable Lions'], answer: 1 },
  { q: 'Which Lagos market is famous for bulk fresh produce?', options: ['Mile 12', 'Third Mainland', 'Lekki Toll'], answer: 0 },
  { q: 'What sweet fried dough balls are a staple at Nigerian parties?', options: ['Garri', 'Puff-Puff', 'Egusi'], answer: 1 },
];

const BOUNDS = { minX: -9.8, maxX: 9.8, minZ: -6.8, maxZ: 6.8 };

function makePadLabelTexture(letter: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#FBF7EE';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 228, 228);
  ctx.fillStyle = '#FBF7EE';
  ctx.font = '800 130px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class QuizRushGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private pads: Array<{ x: number; z: number; mesh: THREE.Mesh; idx: number }> = [];
  private deck: QuizQuestion[];
  private qIdx = 0;
  private phase: 'choose' | 'reveal' = 'choose';
  private phaseTimer = 5.5;
  private botPicks = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    this.deck = [...QUESTIONS].sort(() => Math.random() - 0.5);

    // Sunlit Trivia Stage
    const floorTex = new THREE.CanvasTexture(makeTiledGround(22, 16, '#FAF1DB', '#EFE1BE', 11, 8));
    floorTex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.4, 16),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 })
    );
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Sculpted Quiz Show Props (Mystery Item Boxes, Palms & Paper Lanterns!)
    [-8.5, 0, 8.5].forEach((x) => {
      const box = assets.cloneProp('mystery-item-box', 1.3);
      box.position.set(x, 0, -7.2);
      this.group.add(box);
      const lantern = assets.cloneProp('paper-lantern', 1.1);
      lantern.position.set(x, 3.8, -7.0);
      this.group.add(lantern);
    });
    const palmL = assets.cloneProp('palm-tree', 6.0);
    palmL.position.set(-12.2, 0, -6.2);
    this.group.add(palmL);
    const palmR = assets.cloneProp('palm-tree', 6.0);
    palmR.position.set(12.2, 0, -6.2);
    this.group.add(palmR);

    // 3 Giant Color-Coded 3D Answer Pads: A (Emerald), B (Danfo Gold), C (Suya Coral)
    const padSpecs = [
      { x: -6.4, z: 0.6, letter: 'A', bg: '#0B7A4B' },
      { x: 0.0, z: 0.6, letter: 'B', bg: '#D99B00' },
      { x: 6.4, z: 0.6, letter: 'C', bg: '#E44D2E' },
    ];
    padSpecs.forEach((ps, idx) => {
      const tex = makePadLabelTexture(ps.letter, ps.bg);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 0.16, 5.2),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 })
      );
      mesh.position.set(ps.x, 0.08, ps.z);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.pads.push({ x: ps.x, z: ps.z, mesh, idx });
    });

    // Spawn 4 characters at the front
    this.ctx.players.forEach((slot, idx) => {
      slot.roundScore = 0;
      const pc = new PartyCharacter(slot, true);
      pc.root.position.set((idx - 1.5) * 2.6, 0, 5.2);
      pc.facing = Math.PI;
      pc.visual.rotation.y = Math.PI;
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.loadQuestion(0);

    this.ctx.world.setCameraGoal(
      new THREE.Vector3(0, 13.8, 14.2),
      new THREE.Vector3(0, 0.4, -0.4),
      true
    );
  }

  private loadQuestion(idx: number) {
    this.qIdx = idx % this.deck.length;
    this.phase = 'choose';
    this.phaseTimer = 5.4;
    const q = this.deck[this.qIdx];

    // Reset pads flush
    this.pads.forEach((p) => {
      p.mesh.position.y = 0.08;
      p.mesh.scale.set(1, 1, 1);
    });

    // Assign bot guesses (70% smart, 30% funny chaos)
    this.botPicks.clear();
    for (const pc of this.chars) {
      if (!pc.slot.isHuman) {
        const pick = Math.random() < 0.72 ? q.answer : Math.floor(Math.random() * 3);
        this.botPicks.set(pc.slot.id, pick);
      }
    }

    this.renderBanner(q, false);
  }

  private renderBanner(q: QuizQuestion, revealed: boolean) {
    const letters = ['A', 'B', 'C'];
    const colors = ['#0B7A4B', '#D99B00', '#E44D2E'];
    this.ctx.onBanner(`
      <div class="quiz-banner">
        <div class="quiz-q">${q.q}</div>
        <div class="quiz-opts">
          ${q.options
            .map((opt, i) => {
              const isAns = i === q.answer;
              const dim = revealed && !isAns ? 'opacity:0.35;' : '';
              const glow = revealed && isAns ? 'outline:3px solid #16231C;transform:scale(1.04);' : '';
              return `<span class="quiz-opt" style="background:${colors[i]};${dim}${glow}"><strong>${letters[i]}</strong> ${opt}</span>`;
            })
            .join('')}
        </div>
      </div>
    `);
  }

  private padIndexAt(x: number, z: number): number {
    for (const p of this.pads) {
      if (Math.abs(x - p.x) <= 2.65 && Math.abs(z - p.z) <= 2.65) return p.idx;
    }
    return -1;
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    const q = this.deck[this.qIdx];

    if (active) {
      this.phaseTimer -= dt;
      if (this.phase === 'choose' && this.phaseTimer <= 0) {
        this.phase = 'reveal';
        this.phaseTimer = 2.0;
        this.renderBanner(q, true);

        // Drop wrong pads slightly & award +5 to everyone on the right pad!
        this.pads.forEach((p) => {
          if (p.idx !== q.answer) {
            p.mesh.position.y = -0.35;
          } else {
            this.ctx.world.spawnBurst(
              new THREE.Vector3(p.x, 1.2, p.z),
              [0xf4b400, 0x0b7a4b, 0xfbf7ee],
              22,
              6.5,
              12
            );
          }
        });

        for (const pc of this.chars) {
          const stood = this.padIndexAt(pc.root.position.x, pc.root.position.z);
          if (stood === q.answer) {
            pc.slot.roundScore += 5;
            pc.triggerJump(8.2);
            pc.play('wave', 0.08);
            if (pc.slot.isLocal) {
              sfx.goal();
              this.ctx.onCallout('CORRECT! +5 POINTS!', '#0B7A4B');
            }
          } else {
            pc.applyBonk((Math.random() - 0.5) * 4, 4, 0.5);
            if (pc.slot.isLocal) {
              sfx.bonk();
              this.ctx.world.shake(0.3);
              this.ctx.onCallout(`ANSWER WAS ${['A', 'B', 'C'][q.answer]}!`, '#E44D2E');
            }
          }
        }
        this.ctx.onScoreChange();
      } else if (this.phase === 'reveal' && this.phaseTimer <= 0) {
        this.loadQuestion(this.qIdx + 1);
      }
    }

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }

      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 13.5)) {
          sfx.jump();
        }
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
          if (remote.roundScore !== pc.slot.roundScore) {
            pc.slot.roundScore = remote.roundScore;
            this.ctx.onScoreChange();
          }
        }
        pc.updateVisuals(dt);
      } else {
        const pickIdx = this.botPicks.get(pc.slot.id) ?? 0;
        const pad = this.pads[pickIdx];
        const dx = pad.x - pc.root.position.x;
        const dz = pad.z - pc.root.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.2) {
          pc.moveWithInput(dt, dx / d, dz / d, 6.8, BOUNDS);
        } else {
          pc.moveWithInput(dt, 0, 0, 6.8, BOUNDS);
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
