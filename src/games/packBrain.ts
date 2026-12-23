import * as THREE from 'three';
import { assets, type PropKey } from '../core/assets';
import { sfx } from '../core/audio';
import { PartyCharacter } from '../core/character';
import type { InputState } from '../core/input';
import {
  addCornerPalms,
  broadcastLocal,
  makeTextCanvasTexture,
  spawnLineup,
  syncRemotePlayer,
} from './helpers';
import { makeTiledGround, type MinigameContext, type MinigameInstance } from './types';

/* ============================================================================
   41. BALOGUN COUNT (Flash-Count Target Props -> Sprint To A/B/C!)
   ============================================================================ */
export class CountCrowdGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private pads: Array<{ x: number; z: number; mesh: THREE.Mesh; idx: number }> = [];
  private spawnedProps: THREE.Group[] = [];
  private phase: 'show' | 'pick' | 'reveal' = 'show';
  private timer = 3.4;
  private correctPad = 0;
  private options: number[] = [4, 5, 6];
  private targetLabel = 'Coconuts';
  private botPicks = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const tex = new THREE.CanvasTexture(makeTiledGround(22, 16, '#FAF1DB', '#EFE1BE', 11, 8));
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(22, 0.4, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 12.2, 9.2);

    const padSpecs = [
      { x: -6.4, z: 2.2, letter: 'A', bg: '#0B7A4B' },
      { x: 0, z: 2.2, letter: 'B', bg: '#D99B00' },
      { x: 6.4, z: 2.2, letter: 'C', bg: '#E44D2E' },
    ];
    padSpecs.forEach((ps, idx) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(5.0, 0.16, 4.6),
        new THREE.MeshStandardMaterial({ map: makeTextCanvasTexture(ps.letter, ps.bg), roughness: 0.55 })
      );
      mesh.position.set(ps.x, 0.08, ps.z);
      this.group.add(mesh);
      this.pads.push({ x: ps.x, z: ps.z, mesh, idx });
    });

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.2, z: 5.8 },
      { x: -1.4, z: 5.8 },
      { x: 1.4, z: 5.8 },
      { x: 4.2, z: 5.8 },
    ]);
    this.startRound();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.2, 15.0), new THREE.Vector3(0, 0.3, -0.5), true);
  }

  private startRound() {
    this.spawnedProps.forEach((m) => this.group.remove(m));
    this.spawnedProps = [];
    this.phase = 'show';
    this.timer = 3.5;

    const types: Array<{ key: PropKey; name: string }> = [
      { key: 'coconut', name: 'Coconuts' },
      { key: 'chili-pepper', name: 'Red Peppers' },
      { key: 'corn-cob', name: 'Corn Cobs' },
    ];
    const target = types[Math.floor(Math.random() * types.length)];
    const decoy = types.find((t) => t.key !== target.key)!;
    this.targetLabel = target.name;

    const count = 4 + Math.floor(Math.random() * 5); // 4..8
    const decoys = 3 + Math.floor(Math.random() * 3);

    for (let i = 0; i < count; i++) {
      const m = assets.cloneProp(target.key, 1.15);
      m.position.set((Math.random() - 0.5) * 14, 0.2, -5.6 + Math.random() * 3.8);
      this.group.add(m);
      this.spawnedProps.push(m);
    }
    for (let i = 0; i < decoys; i++) {
      const m = assets.cloneProp(decoy.key, 1.0);
      m.position.set((Math.random() - 0.5) * 14, 0.2, -5.6 + Math.random() * 3.8);
      this.group.add(m);
      this.spawnedProps.push(m);
    }

    const wrong1 = Math.max(2, count - 1);
    const wrong2 = count + 1;
    const arr = [count, wrong1, wrong2].sort(() => Math.random() - 0.5);
    this.options = arr;
    this.correctPad = arr.indexOf(count);

    this.botPicks.clear();
    for (const pc of this.chars) {
      if (!pc.slot.isHuman) this.botPicks.set(pc.slot.id, Math.random() < 0.72 ? this.correctPad : Math.floor(Math.random() * 3));
    }

    this.ctx.onBanner(`<div class="quiz-banner"><div class="quiz-q">👀 COUNT THE ${this.targetLabel.toUpperCase()} FAST!!</div></div>`);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.timer -= dt;
      if (this.phase === 'show' && this.timer <= 0) {
        this.phase = 'pick';
        this.timer = 4.2;
        this.spawnedProps.forEach((m) => (m.visible = false));
        const cols = ['#0B7A4B', '#D99B00', '#E44D2E'];
        const letters = ['A', 'B', 'C'];
        this.ctx.onBanner(`
          <div class="quiz-banner">
            <div class="quiz-q">How many ${this.targetLabel} did you see?</div>
            <div class="quiz-opts">
              ${this.options.map((n, i) => `<span class="quiz-opt" style="background:${cols[i]}"><strong>${letters[i]}</strong> ${n}</span>`).join('')}
            </div>
          </div>
        `);
      } else if (this.phase === 'pick' && this.timer <= 0) {
        this.phase = 'reveal';
        this.timer = 1.8;
        for (const pc of this.chars) {
          const pad = this.pads.find((p) => Math.abs(pc.root.position.x - p.x) < 2.6 && Math.abs(pc.root.position.z - p.z) < 2.4);
          if (pad && pad.idx === this.correctPad) {
            pc.slot.roundScore += 5;
            pc.triggerJump(8);
            if (pc.slot.isLocal) {
              sfx.goal();
              this.ctx.onCallout(`SHARP EYE! ${this.options[this.correctPad]} · +5`, '#0B7A4B');
            }
          } else if (pc.slot.isLocal) {
            sfx.bonk();
            this.ctx.onCallout(`IT WAS ${this.options[this.correctPad]}!`, '#E44D2E');
          }
        }
        this.ctx.onScoreChange();
      } else if (this.phase === 'reveal' && this.timer <= 0) {
        this.startRound();
      }
    }

    const bounds = { minX: -9.5, maxX: 9.5, minZ: -6.5, maxZ: 6.8 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 13.5)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else if (this.phase === 'pick') {
        const p = this.pads[this.botPicks.get(pc.slot.id) ?? 0];
        const dx = p.x - pc.root.position.x;
        const dz = p.z - pc.root.position.z;
        const d = Math.hypot(dx, dz);
        pc.moveWithInput(dt, d > 1 ? dx / d : 0, d > 1 ? dz / d : 0, 6.8, bounds);
      } else {
        pc.moveWithInput(dt, 0, 0, 6.8, bounds);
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
   42. SPOT THE FAKE (Odd One Out 4-Pedestal Race!)
   ============================================================================ */
export class OddOneOutGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private spots = [
    { x: -6.2, z: -4.4 },
    { x: 6.2, z: -4.4 },
    { x: -6.2, z: 4.4 },
    { x: 6.2, z: 4.4 },
  ];
  private propMeshes: THREE.Group[] = [];
  private oddIdx = 0;

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('golden');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 16), new THREE.MeshStandardMaterial({ color: 0xf6e6c9, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 11.5, 9.2);

    for (const s of this.spots) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.2, 0.1, 32), new THREE.MeshStandardMaterial({ color: 0x0b7a4b, roughness: 0.5 }));
      pad.position.set(s.x, 0.05, s.z);
      this.group.add(pad);
    }

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -1.8, z: -1.4 },
      { x: 1.8, z: -1.4 },
      { x: -1.8, z: 1.4 },
      { x: 1.8, z: 1.4 },
    ]);
    this.nextPuzzle();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 14.8, 14.6), new THREE.Vector3(0, 0.3, 0), true);
  }

  private nextPuzzle() {
    this.propMeshes.forEach((m) => this.group.remove(m));
    this.propMeshes = [];
    const pairs: Array<[PropKey, PropKey]> = [
      ['chili-pepper', 'corn-cob'],
      ['fruit-basket', 'cooking-pot'],
      ['soccer-ball', 'beach-ball'],
      ['wedding-cake', 'fried-chicken'],
      ['bongo-drums', 'bowling-pin'],
    ];
    const [same, odd] = pairs[Math.floor(Math.random() * pairs.length)];
    this.oddIdx = Math.floor(Math.random() * 4);
    this.spots.forEach((s, i) => {
      const m = assets.cloneProp(i === this.oddIdx ? odd : same, 1.55);
      m.position.set(s.x, 0.15, s.z);
      this.group.add(m);
      this.propMeshes.push(m);
    });
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    this.propMeshes.forEach((m) => (m.rotation.y += dt * 1.8));
    const oddSpot = this.spots[this.oddIdx];
    const bounds = { minX: -9, maxX: 9, minZ: -7.2, maxZ: 7.2 };

    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 15)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const dx = oddSpot.x - pc.root.position.x;
        const dz = oddSpot.z - pc.root.position.z;
        const d = Math.hypot(dx, dz) || 1;
        pc.moveWithInput(dt, dx / d, dz / d, 6.2, bounds);
      }

      if (Math.hypot(pc.root.position.x - oddSpot.x, pc.root.position.z - oddSpot.z) < 2.2) {
        pc.slot.roundScore += 5;
        this.ctx.onScoreChange();
        this.ctx.world.spawnBurst(new THREE.Vector3(oddSpot.x, 1.5, oddSpot.z), [0xf4b400, 0x7c3aed], 18, 6.5, 12);
        if (pc.slot.isLocal) {
          sfx.goal();
          this.ctx.onCallout('SPOTTED FIRST! +5', '#7C3AED');
        } else {
          sfx.tick(false);
        }
        this.nextPuzzle();
        break;
      }
    }
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}

/* ============================================================================
   43. CONDUCTOR CHANGE (Quick Naira Math Dash!)
   ============================================================================ */
export class MathDashGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private pads: Array<{ x: number; z: number; mesh: THREE.Mesh; idx: number }> = [];
  private phase: 'choose' | 'reveal' = 'choose';
  private timer = 5.2;
  private correctPad = 0;
  private answerVal = 0;
  private botPicks = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('day');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(22, 0.4, 16), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 12.2, 9.2);

    const specs = [
      { x: -6.4, z: 0.6, l: 'A', bg: '#0B7A4B' },
      { x: 0, z: 0.6, l: 'B', bg: '#D99B00' },
      { x: 6.4, z: 0.6, l: 'C', bg: '#E44D2E' },
    ];
    specs.forEach((ps, idx) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(5.0, 0.16, 5.0),
        new THREE.MeshStandardMaterial({ map: makeTextCanvasTexture(ps.l, ps.bg), roughness: 0.55 })
      );
      mesh.position.set(ps.x, 0.08, ps.z);
      this.group.add(mesh);
      this.pads.push({ x: ps.x, z: ps.z, mesh, idx });
    });

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.2, z: 5.2 },
      { x: -1.4, z: 5.2 },
      { x: 1.4, z: 5.2 },
      { x: 4.2, z: 5.2 },
    ]);
    this.nextMath();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 13.8, 14.2), new THREE.Vector3(0, 0.4, -0.4), true);
  }

  private nextMath() {
    this.phase = 'choose';
    this.timer = 5.2;
    const paidOptions = [500, 1000, 2000];
    const paid = paidOptions[Math.floor(Math.random() * paidOptions.length)];
    const fareSteps = [150, 200, 250, 300, 350, 400, 450, 600, 750].filter((f) => f < paid);
    const fare = fareSteps[Math.floor(Math.random() * fareSteps.length)];
    const change = paid - fare;
    this.answerVal = change;

    const opts = [change, change + 100, Math.max(50, change - 50)].sort(() => Math.random() - 0.5);
    this.correctPad = opts.indexOf(change);
    const cols = ['#0B7A4B', '#D99B00', '#E44D2E'];
    const letters = ['A', 'B', 'C'];

    this.botPicks.clear();
    for (const pc of this.chars) {
      if (!pc.slot.isHuman) this.botPicks.set(pc.slot.id, Math.random() < 0.72 ? this.correctPad : Math.floor(Math.random() * 3));
    }

    this.ctx.onBanner(`
      <div class="quiz-banner">
        <div class="quiz-q">🚌 Fare is ₦${fare}, passenger pays ₦${paid} — What is their change?</div>
        <div class="quiz-opts">
          ${opts.map((v, i) => `<span class="quiz-opt" style="background:${cols[i]}"><strong>${letters[i]}</strong> ₦${v}</span>`).join('')}
        </div>
      </div>
    `);
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      this.timer -= dt;
      if (this.phase === 'choose' && this.timer <= 0) {
        this.phase = 'reveal';
        this.timer = 1.8;
        for (const pc of this.chars) {
          const pad = this.pads.find((p) => Math.abs(pc.root.position.x - p.x) < 2.6 && Math.abs(pc.root.position.z - p.z) < 2.6);
          if (pad && pad.idx === this.correctPad) {
            pc.slot.roundScore += 5;
            pc.triggerJump(8);
            if (pc.slot.isLocal) {
              sfx.goal();
              this.ctx.onCallout(`EXACT CHANGE ₦${this.answerVal}! +5`, '#0B7A4B');
            }
          } else if (pc.slot.isLocal) {
            sfx.bonk();
            this.ctx.onCallout(`CHANGE WAS ₦${this.answerVal}!`, '#E44D2E');
          }
        }
        this.ctx.onScoreChange();
      } else if (this.phase === 'reveal' && this.timer <= 0) {
        this.nextMath();
      }
    }

    const bounds = { minX: -9.5, maxX: 9.5, minZ: -6.5, maxZ: 6.8 };
    for (const pc of this.chars) {
      if (!active) {
        pc.updateVisuals(dt);
        continue;
      }
      if (pc.slot.isLocal) {
        if (input.actionJustPressed && pc.triggerDash(input.x, input.z, 13.5)) sfx.jump();
        pc.moveWithInput(dt, input.x, input.z, 7.8, bounds);
        broadcastLocal(pc, this.ctx.net);
      } else if (pc.slot.isHuman) {
        syncRemotePlayer(pc, this.ctx.net, dt, this.ctx.onScoreChange);
      } else {
        const p = this.pads[this.botPicks.get(pc.slot.id) ?? 0];
        const dx = p.x - pc.root.position.x;
        const dz = p.z - pc.root.position.z;
        const d = Math.hypot(dx, dz);
        pc.moveWithInput(dt, d > 1 ? dx / d : 0, d > 1 ? dz / d : 0, 6.8, bounds);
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
   44. LAGOS TIMEKEEPER (Blind Stop-The-Clock at Exactly 5.00s!)
   ============================================================================ */
export class StopClockGame implements MinigameInstance {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private phase: 'run' | 'reveal' = 'run';
  private clock = 0;
  private revealTimer = 0;
  private stops = new Map<string, number>();
  private botTargets = new Map<string, number>();

  constructor(private ctx: MinigameContext) {
    this.ctx.world.clearStage();
    this.ctx.world.setSkyMood('sunset');
    this.ctx.world.stageRoot.add(this.group);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 }));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.group.add(floor);
    addCornerPalms(this.group, 10.8, 7.2);

    this.chars = spawnLineup(this.group, this.ctx.players, [
      { x: -4.5, z: 1.0 },
      { x: -1.5, z: 1.0 },
      { x: 1.5, z: 1.0 },
      { x: 4.5, z: 1.0 },
    ]);
    this.startTrial();
    this.ctx.world.setCameraGoal(new THREE.Vector3(0, 6.2, 11.8), new THREE.Vector3(0, 1.2, 0), true);
  }

  private startTrial() {
    this.phase = 'run';
    this.clock = 0;
    this.stops.clear();
    this.botTargets.clear();
    for (const pc of this.chars) {
      if (!pc.slot.isHuman) this.botTargets.set(pc.slot.id, 4.35 + Math.random() * 1.3);
    }
  }

  public update(dt: number, input: InputState, _timeLeft: number, active: boolean) {
    if (active) {
      if (this.phase === 'run') {
        this.clock += dt;
        const hidden = this.clock >= 2.0;
        const local = this.chars.find((c) => c.slot.isLocal)!;
        const localStopped = this.stops.has(local.slot.id);

        if (input.actionJustPressed && !localStopped) {
          this.stops.set(local.slot.id, this.clock);
          local.triggerJump(8);
          sfx.click();
          this.ctx.onCallout('LOCKED IN!', '#0B7A4B');
        }

        for (const pc of this.chars) {
          if (!pc.slot.isHuman && !this.stops.has(pc.slot.id) && this.clock >= (this.botTargets.get(pc.slot.id) ?? 5.0)) {
            this.stops.set(pc.slot.id, this.clock);
            pc.triggerJump(7);
          }
        }

        const display = hidden ? '?.?? s' : `${this.clock.toFixed(2)} s`;
        this.ctx.onBanner(`
          <div class="quiz-banner">
            <div class="quiz-q" style="font-size:1.55rem;font-variant-numeric:tabular-nums;">⏱️ ${display} · Target: 5.00 s</div>
            <div style="font-size:0.85rem;font-weight:700;color:#52635A;margin-top:4px;">${localStopped ? 'Locked! Waiting for reveal…' : 'Count in your head & press SPACE at 5.00s!'}</div>
          </div>
        `);

        if (this.clock >= 6.8 || this.stops.size >= this.chars.length) {
          this.phase = 'reveal';
          this.revealTimer = 2.4;
          const ranked = [...this.chars]
            .map((pc) => ({ pc, val: this.stops.get(pc.slot.id) ?? 9.99, err: Math.abs((this.stops.get(pc.slot.id) ?? 9.99) - 5.0) }))
            .sort((a, b) => a.err - b.err);

          const pts = [6, 4, 2, 1];
          ranked.forEach((r, idx) => {
            r.pc.slot.roundScore += pts[idx] ?? 1;
          });
          this.ctx.onScoreChange();
          sfx.goal();

          const localRes = ranked.find((r) => r.pc.slot.isLocal);
          if (localRes) {
            this.ctx.onCallout(`YOU STOPPED AT ${localRes.val.toFixed(2)}s!`, '#0B7A4B');
          }
          this.ctx.onBanner(`
            <div class="quiz-banner">
              <div class="quiz-q">🏆 Closest to 5.00s: ${ranked[0].pc.slot.name} (${ranked[0].val.toFixed(2)}s)</div>
            </div>
          `);
        }
      } else {
        this.revealTimer -= dt;
        if (this.revealTimer <= 0) this.startTrial();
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

  public dispose() {
    this.ctx.onBanner(null);
    this.chars.forEach((c) => c.dispose());
    this.ctx.world.clearStage();
  }
}
