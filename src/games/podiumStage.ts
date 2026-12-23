import * as THREE from 'three';
import { assets } from '../core/assets';
import { PartyCharacter, type PlayerSlot } from '../core/character';
import type { WorldScene } from '../core/scene';

export class PodiumStage {
  private group = new THREE.Group();
  private chars: PartyCharacter[] = [];
  private confettiTimer = 0;
  private time = 0;

  constructor(private world: WorldScene, ranked: PlayerSlot[]) {
    this.world.clearStage();
    this.world.setSkyMood('sunset');
    this.world.stageRoot.add(this.group);

    // Warm festive courtyard floor
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 30, 2, 48),
      new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 })
    );
    floor.position.y = -1;
    floor.receiveShadow = true;
    this.group.add(floor);

    const carpet = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.5, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b7a4b, roughness: 0.7 })
    );
    carpet.position.y = 0.04;
    carpet.receiveShadow = true;
    this.group.add(carpet);

    // Framing palms & festive stalls
    const props: Array<[Parameters<typeof assets.cloneProp>[0], number, number, number, number]> = [
      ['palm-tree', 6.5, -8.5, -5.5, 0.4],
      ['palm-tree', 6.5, 8.5, -5.5, -0.8],
      ['baobab-tree', 7.2, 0, -10.5, 0.2],
      ['night-market-stall', 3.1, -8.2, 0.8, 1.2],
      ['skewer-grill-stall', 3.1, 8.2, 0.8, -1.2],
      ['street-light', 5.2, -5.2, -4.6, 0.3],
      ['street-light', 5.2, 5.2, -4.6, -0.3],
    ];
    for (const [k, h, x, z, r] of props) {
      const p = assets.cloneProp(k, h);
      p.position.set(x, 0, z);
      p.rotation.y = r;
      this.group.add(p);
    }

    // Stepped podium placements (1st center tall, 2nd left, 3rd right, 4th far right)
    const spots = [
      { x: 0, z: 0, h: 1.75, col: 0xf4b400 },
      { x: -2.4, z: 0.3, h: 1.15, col: 0xdbe2e8 },
      { x: 2.4, z: 0.3, h: 0.75, col: 0xd9864e },
      { x: 4.5, z: 0.9, h: 0.38, col: 0x0b7a4b },
    ];

    ranked.slice(0, 4).forEach((slot, idx) => {
      const sp = spots[idx];
      const step = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.15, sp.h, 32),
        new THREE.MeshStandardMaterial({ color: sp.col, roughness: 0.38, metalness: 0.14 })
      );
      step.position.set(sp.x, sp.h / 2, sp.z);
      step.castShadow = true;
      step.receiveShadow = true;
      this.group.add(step);

      const pc = new PartyCharacter(slot, true);
      pc.root.position.set(sp.x, sp.h, sp.z);
      pc.facing = 0;
      pc.visual.rotation.y = 0;
      pc.play(idx === 0 ? 'wave' : 'idle', 0.05);
      this.group.add(pc.root);
      this.chars.push(pc);
    });

    this.world.setCameraGoal(
      new THREE.Vector3(0, 3.6, 10.2),
      new THREE.Vector3(0, 2.0, 0),
      true
    );
  }

  public update(dt: number) {
    this.time += dt;
    this.confettiTimer -= dt;

    if (this.confettiTimer <= 0) {
      this.confettiTimer = 0.55;
      this.world.spawnBurst(
        new THREE.Vector3((Math.random() - 0.5) * 4, 4.6, (Math.random() - 0.5) * 1.5),
        [0xf4b400, 0x0b7a4b, 0xe44d2e, 0x0284c7, 0xfbf7ee],
        16,
        5.5,
        8.5
      );
    }

    const camX = Math.sin(this.time * 0.4) * 1.8;
    this.world.setCameraGoal(
      new THREE.Vector3(camX, 3.5, 9.8),
      new THREE.Vector3(0, 1.9, 0)
    );

    this.chars.forEach((pc, idx) => {
      if (idx === 0 && Math.sin(this.time * 3.5) > 0.85 && pc.grounded) {
        pc.velocity.y = 5.4;
        pc.grounded = false;
        pc.play('jump', 0.08);
      }
      if (!pc.grounded) {
        const baseY = idx === 0 ? 1.75 : idx === 1 ? 1.15 : idx === 2 ? 0.75 : 0.38;
        pc.velocity.y -= 20 * dt;
        pc.root.position.y += pc.velocity.y * dt;
        if (pc.root.position.y <= baseY) {
          pc.root.position.y = baseY;
          pc.velocity.y = 0;
          pc.grounded = true;
          pc.play('wave', 0.12);
        }
      }
      pc.updateVisuals(dt);
    });
  }

  public dispose() {
    this.chars.forEach((c) => c.dispose());
    this.world.clearStage();
  }
}
