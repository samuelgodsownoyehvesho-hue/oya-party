import * as THREE from 'three';
import { assets } from './assets';
import { getCharacterById } from './roster';

export type AnimName = 'idle' | 'walk' | 'run' | 'jump' | 'wave';

export interface PlayerSlot {
  id: string;
  name: string;
  charId: string;
  isHuman: boolean;
  isLocal: boolean;
  color: string;
  colorHex: number;
  totalScore: number;
  roundScore: number;
  team?: number; // 0 or 1 for Street Ball
}

function makeNameBadgeTexture(label: string, accent: string, isLocal: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Pill background
  const padX = 24;
  ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
  const textW = Math.min(280, ctx.measureText(label).width);
  const pillW = Math.max(120, textW + padX * 2 + 24);
  const pillH = 60;
  const x = (canvas.width - pillW) / 2;
  const y = 18;
  const r = 30;

  ctx.save();
  ctx.shadowColor = 'rgba(22, 35, 28, 0.25)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = isLocal ? '#16231C' : '#FBF7EE';
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, r);
  ctx.fill();
  ctx.restore();

  // Accent border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(x + 2.5, y + 2.5, pillW - 5, pillH - 5, r - 2);
  ctx.stroke();

  // Color dot
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(x + 26, y + pillH / 2, 9, 0, Math.PI * 2);
  ctx.fill();

  // Name text
  ctx.fillStyle = isLocal ? '#FBF7EE' : '#16231C';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label.slice(0, 12), x + 46, y + pillH / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PartyCharacter {
  public root: THREE.Group;
  public visual: THREE.Group;
  public carryAnchor: THREE.Group;
  public slot: PlayerSlot;

  public velocity = new THREE.Vector3();
  public facing = 0;
  public grounded = true;
  public stunTimer = 0;
  public dashTimer = 0;
  public dashCooldown = 0;
  public eliminated = false;

  private mixer: THREE.AnimationMixer;
  private actions = new Map<AnimName, THREE.AnimationAction>();
  private currentAnim: AnimName = 'idle';
  private ringMesh: THREE.Mesh;
  private shadowMesh: THREE.Mesh;
  private badgeSprite: THREE.Sprite | null = null;
  private squash = 1;

  constructor(slot: PlayerSlot, showBadge = true) {
    this.slot = slot;
    this.root = new THREE.Group();

    const { wrapper, animations } = assets.cloneCharacter(slot.charId);
    this.visual = wrapper;
    this.root.add(this.visual);

    this.carryAnchor = new THREE.Group();
    this.carryAnchor.position.set(0, 1.85, 0.12);
    this.visual.add(this.carryAnchor);

    // Subtle colored ground ring so players immediately recognize themselves in chaos
    const charDef = getCharacterById(slot.charId);
    const ringColor = slot.colorHex || charDef.accentHex;
    const ringGeo = new THREE.RingGeometry(0.46, 0.62, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: slot.isLocal ? 0.92 : 0.62,
      side: THREE.DoubleSide,
    });
    this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
    this.ringMesh.position.y = 0.03;
    this.root.add(this.ringMesh);

    // Soft contact shadow disk
    const shadowGeo = new THREE.CircleGeometry(0.48, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x16231c,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.y = 0.02;
    this.root.add(this.shadowMesh);

    if (showBadge) {
      const tex = makeNameBadgeTexture(
        slot.isLocal ? `${slot.name} ★` : slot.name,
        slot.color,
        slot.isLocal
      );
      const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      this.badgeSprite = new THREE.Sprite(spriteMat);
      this.badgeSprite.scale.set(2.15, 0.54, 1);
      this.badgeSprite.position.set(0, 2.25, 0);
      this.badgeSprite.renderOrder = 20;
      this.root.add(this.badgeSprite);
    }

    // Bind skeletal animations (idle, walk, run, jump, wave)
    this.mixer = new THREE.AnimationMixer(this.visual);
    for (const clip of animations) {
      const key = clip.name.toLowerCase() as AnimName;
      if (['idle', 'walk', 'run', 'jump', 'wave'].includes(key)) {
        const action = this.mixer.clipAction(clip);
        this.actions.set(key, action);
      }
    }

    const idle = this.actions.get('idle');
    if (idle) {
      idle.play();
      this.currentAnim = 'idle';
    }
  }

  public setRingColor(hex: number) {
    (this.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
  }

  public play(name: AnimName, fade = 0.14) {
    if (this.currentAnim === name) return;
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.actions.get(this.currentAnim);
    next.reset();
    if (name === 'jump') {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
    }
    next.play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, fade, false);
    }
    this.currentAnim = name;
  }

  public triggerJump(strength = 9.4): boolean {
    if (!this.grounded || this.stunTimer > 0) return false;
    this.velocity.y = strength;
    this.grounded = false;
    this.squash = 1.24;
    this.play('jump', 0.08);
    return true;
  }

  public triggerDash(dirX: number, dirZ: number, speed = 13.5): boolean {
    if (this.dashCooldown > 0 || this.stunTimer > 0) return false;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 0.05 ? dirX / len : Math.sin(this.facing);
    const nz = len > 0.05 ? dirZ / len : Math.cos(this.facing);
    this.velocity.x = nx * speed;
    this.velocity.z = nz * speed;
    this.facing = Math.atan2(nx, nz);
    this.dashTimer = 0.22;
    this.dashCooldown = 1.1;
    this.squash = 1.18;
    return true;
  }

  public applyBonk(knockX: number, knockZ: number, duration = 0.65) {
    this.stunTimer = Math.max(this.stunTimer, duration);
    this.velocity.x = knockX;
    this.velocity.z = knockZ;
    this.velocity.y = 6.2;
    this.grounded = false;
    this.squash = 0.72;
  }

  public moveWithInput(
    dt: number,
    inX: number,
    inZ: number,
    maxSpeed: number,
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  ) {
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      this.velocity.x *= Math.exp(-3.6 * dt);
      this.velocity.z *= Math.exp(-3.6 * dt);
      this.visual.rotation.y += dt * 13;
    } else if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.visual.rotation.y = this.facing;
    } else {
      const targetVx = inX * maxSpeed;
      const targetVz = inZ * maxSpeed;
      const accel = 1 - Math.exp(-15 * dt);
      this.velocity.x += (targetVx - this.velocity.x) * accel;
      this.velocity.z += (targetVz - this.velocity.z) * accel;

      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      if (speed > 0.35) {
        const targetAngle = Math.atan2(this.velocity.x, this.velocity.z);
        let diff = targetAngle - this.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facing += diff * (1 - Math.exp(-14 * dt));
      }
      this.visual.rotation.y = this.facing;
    }

    // Gravity
    this.velocity.y -= 26 * dt;

    this.root.position.x += this.velocity.x * dt;
    this.root.position.z += this.velocity.z * dt;
    this.root.position.y += this.velocity.y * dt;

    if (this.root.position.y <= 0) {
      if (!this.grounded && this.velocity.y < -3) {
        this.squash = 0.82;
      }
      this.root.position.y = 0;
      this.velocity.y = 0;
      this.grounded = true;
    }

    // Arena clamp
    this.root.position.x = Math.max(bounds.minX, Math.min(bounds.maxX, this.root.position.x));
    this.root.position.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, this.root.position.z));

    // Animation selection
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (!this.grounded) {
      this.play('jump', 0.08);
    } else if (horizSpeed > maxSpeed * 0.55) {
      this.play('run', 0.12);
    } else if (horizSpeed > 0.45) {
      this.play('walk', 0.14);
    } else {
      this.play('idle', 0.16);
    }

    this.updateVisuals(dt);
  }

  public updateVisuals(dt: number) {
    this.mixer.update(dt);

    // Squash & stretch recovery
    this.squash += (1 - this.squash) * (1 - Math.exp(-12 * dt));
    const inv = 1 / Math.sqrt(this.squash);
    this.visual.scale.set(inv, this.squash, inv);

    // Keep ring & contact shadow on floor y=0 even while jumping
    const h = Math.max(0, this.root.position.y);
    this.ringMesh.position.y = 0.03 - h;
    this.shadowMesh.position.y = 0.02 - h;
    const shadowScale = Math.max(0.45, 1 - h * 0.16);
    this.shadowMesh.scale.setScalar(shadowScale);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.24 * shadowScale;
  }

  public getCurrentAnim(): AnimName {
    return this.currentAnim;
  }

  public dispose() {
    if (this.badgeSprite) {
      const mat = this.badgeSprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
  }
}
