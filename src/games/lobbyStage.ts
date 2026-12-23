import * as THREE from 'three';
import { assets } from '../core/assets';
import { PartyCharacter } from '../core/character';
import { CHARACTERS, getCharacterById } from '../core/roster';
import type { WorldScene } from '../core/scene';

export class LobbyStage {
  private group = new THREE.Group();
  private lineup: PartyCharacter[] = [];
  private spotlightChar: PartyCharacter | null = null;
  private spotlightCharId = '';
  private spotlightPedestal: THREE.Group;
  private mode: 'title' | 'lobby' = 'title';
  private time = 0;
  private waveTimers: number[] = [];

  constructor(private world: WorldScene) {
    this.world.clearStage();
    this.world.setSkyMood('golden');
    this.world.stageRoot.add(this.group);

    // Sunlit green terrain island
    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(42, 46, 3, 48),
      new THREE.MeshStandardMaterial({ color: 0x67b85c, roughness: 0.88 })
    );
    grass.position.y = -1.55;
    grass.receiveShadow = true;
    this.group.add(grass);

    // Warm sunlit terracotta-cream Lagos courtyard plaza
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 12.1, 0.24, 48),
      new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.78 })
    );
    plaza.position.y = -0.1;
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Decorative emerald & danfo gold courtyard border rings
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(10.6, 11.3, 64),
      new THREE.MeshStandardMaterial({ color: 0x0b7a4b, roughness: 0.7, side: THREE.DoubleSide })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.03;
    outerRing.receiveShadow = true;
    this.group.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(7.6, 7.9, 64),
      new THREE.MeshStandardMaterial({ color: 0xf4b400, roughness: 0.55, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.03;
    this.group.add(innerRing);

    // Sculpted Lagos environment props (zero blocky placeholders!)
    const addProp = (
      key: Parameters<typeof assets.cloneProp>[0],
      h: number,
      x: number,
      z: number,
      rotY = 0,
      tint?: number
    ) => {
      const p = assets.cloneProp(key, h, tint !== undefined ? { tint } : undefined);
      p.position.set(x, 0, z);
      p.rotation.y = rotY;
      this.group.add(p);
      return p;
    };

    // Sculpted Danfo-yellow Lagos bus parked along the back avenue
    addProp('city-bus', 3.4, -7.2, -10.4, Math.PI * 0.42, 0xf4b400);

    // Market stall & Suya skewer grill stall framing the courtyard
    addProp('night-market-stall', 3.2, -9.2, -2.5, Math.PI * 0.36);
    addProp('skewer-grill-stall', 3.1, 8.8, -3.4, -Math.PI * 0.35);

    // Lush palms, iconic baobab, and tropical bushes
    addProp('baobab-tree', 7.4, 9.6, -11.0, 0.4);
    addProp('palm-tree', 6.5, -12.6, -6.2, 0.8);
    addProp('palm-tree', 5.8, 12.2, 1.5, -0.5);
    addProp('palm-tree', 6.2, -11.8, 4.8, 1.9);
    addProp('palm-tree', 6.8, 4.4, -13.2, 2.4);
    addProp('bush', 1.1, -9.8, 1.8, 0.3);
    addProp('bush', 1.2, 9.8, 1.2, 1.4);
    addProp('bush', 0.95, 1.8, -11.8, 0.8);

    // Street lights & park benches
    addProp('street-light', 5.6, -6.0, -7.6, 0.4);
    addProp('street-light', 5.6, 6.6, -7.4, -0.5);
    addProp('park-bench', 1.0, -5.8, 6.8, 2.5);
    addProp('park-bench', 1.0, 6.4, 6.5, -2.4);

    // Spawn all 6 sculpted animated characters in a lively semicircle for the title screen!
    CHARACTERS.forEach((c, idx) => {
      const t = (idx / (CHARACTERS.length - 1)) - 0.5; // -0.5 .. 0.5
      const angle = t * Math.PI * 0.72;
      const radius = 4.65;
      const pc = new PartyCharacter(
        {
          id: c.id,
          name: c.name,
          charId: c.id,
          isHuman: false,
          isLocal: false,
          color: c.color,
          colorHex: c.accentHex,
          totalScore: 0,
          roundScore: 0,
        },
        false
      );
      pc.root.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * 2.1 - 1.4);
      pc.facing = -angle * 0.5;
      pc.visual.rotation.y = pc.facing;
      pc.play(idx % 2 === 0 ? 'wave' : 'idle', 0.05);
      this.group.add(pc.root);
      this.lineup.push(pc);
      this.waveTimers.push(1.2 + idx * 0.9);
    });

    // Dedicated golden spotlight pedestal for Character Select / Lobby
    this.spotlightPedestal = new THREE.Group();
    this.spotlightPedestal.position.set(-1.9, 0, 2.5);
    this.spotlightPedestal.visible = false;

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.55, 0.34, 40),
      new THREE.MeshStandardMaterial({ color: 0xf4b400, roughness: 0.32, metalness: 0.18 })
    );
    base.position.y = 0.17;
    base.castShadow = true;
    base.receiveShadow = true;
    this.spotlightPedestal.add(base);

    const topDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.22, 0.06, 40),
      new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.6 })
    );
    topDisc.position.y = 0.35;
    topDisc.receiveShadow = true;
    this.spotlightPedestal.add(topDisc);

    this.group.add(this.spotlightPedestal);
  }

  public setMode(mode: 'title' | 'lobby', selectedCharId?: string) {
    this.mode = mode;
    if (mode === 'title') {
      this.spotlightPedestal.visible = false;
      this.lineup.forEach((c) => (c.root.visible = true));
      if (this.spotlightChar) this.spotlightChar.root.visible = false;
    } else {
      this.spotlightPedestal.visible = true;
      this.lineup.forEach((c) => (c.root.visible = false));
      if (selectedCharId) {
        this.showCharacter(selectedCharId);
      }
    }
  }

  public showCharacter(charId: string) {
    if (this.spotlightCharId === charId && this.spotlightChar) {
      this.spotlightChar.root.visible = true;
      this.spotlightChar.triggerJump(6.2);
      return;
    }

    if (this.spotlightChar) {
      this.spotlightPedestal.remove(this.spotlightChar.root);
      this.spotlightChar.dispose();
    }

    const def = getCharacterById(charId);
    const pc = new PartyCharacter(
      {
        id: 'preview',
        name: def.name,
        charId: def.id,
        isHuman: true,
        isLocal: true,
        color: def.color,
        colorHex: def.accentHex,
        totalScore: 0,
        roundScore: 0,
      },
      false
    );
    pc.root.position.set(0, 0.38, 0);
    pc.facing = 0.25;
    pc.visual.rotation.y = 0.25;
    pc.play('wave', 0.08);
    this.spotlightPedestal.add(pc.root);
    this.spotlightChar = pc;
    this.spotlightCharId = charId;

    const worldPos = new THREE.Vector3();
    this.spotlightPedestal.getWorldPosition(worldPos);
    worldPos.y += 1.2;
    this.world.spawnBurst(worldPos, [def.accentHex, 0xf4b400, 0xfbf7ee], 14, 4.5, 11);
  }

  public update(dt: number) {
    this.time += dt;

    if (this.mode === 'title') {
      // Gentle scenic showcase orbit framing all 6 sculpted characters
      const camX = Math.sin(this.time * 0.22) * 3.1;
      const camZ = 9.8 + Math.cos(this.time * 0.22) * 0.7;
      this.world.setCameraGoal(
        new THREE.Vector3(camX, 3.65, camZ),
        new THREE.Vector3(0, 1.35, -1.2)
      );

      this.lineup.forEach((pc, idx) => {
        this.waveTimers[idx] -= dt;
        if (this.waveTimers[idx] <= 0) {
          this.waveTimers[idx] = 3.2 + Math.random() * 2.8;
          if (Math.random() < 0.45) {
            pc.triggerJump(6.2);
          } else {
            pc.play(pc.getCurrentAnim() === 'wave' ? 'idle' : 'wave', 0.18);
          }
        }
        // Simple jump gravity for title showcase hops
        if (!pc.grounded) {
          pc.velocity.y -= 24 * dt;
          pc.root.position.y += pc.velocity.y * dt;
          if (pc.root.position.y <= 0) {
            pc.root.position.y = 0;
            pc.velocity.y = 0;
            pc.grounded = true;
            pc.play('wave', 0.12);
          }
        }
        pc.updateVisuals(dt);
      });
    } else {
      // Lobby / Character Select: frame spotlight pedestal cleanly on the left so drawer sits on right
      const isNarrow = window.innerWidth < 860;
      const camPos = isNarrow
        ? new THREE.Vector3(-1.9, 2.35, 6.9)
        : new THREE.Vector3(-0.35, 2.1, 6.85);
      const lookPos = isNarrow
        ? new THREE.Vector3(-1.9, 1.25, 2.5)
        : new THREE.Vector3(-0.5, 1.32, 2.5);
      this.world.setCameraGoal(camPos, lookPos);

      if (this.spotlightChar) {
        this.spotlightChar.facing += dt * 0.48;
        this.spotlightChar.visual.rotation.y = this.spotlightChar.facing;
        if (!this.spotlightChar.grounded) {
          this.spotlightChar.velocity.y -= 24 * dt;
          this.spotlightChar.root.position.y += this.spotlightChar.velocity.y * dt;
          if (this.spotlightChar.root.position.y <= 0.38) {
            this.spotlightChar.root.position.y = 0.38;
            this.spotlightChar.velocity.y = 0;
            this.spotlightChar.grounded = true;
            this.spotlightChar.play('wave', 0.12);
          }
        }
        this.spotlightChar.updateVisuals(dt);
      }
    }
  }

  public dispose() {
    this.lineup.forEach((c) => c.dispose());
    this.spotlightChar?.dispose();
    this.world.clearStage();
  }
}
