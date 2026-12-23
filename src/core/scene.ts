import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  spin: THREE.Vector3;
  gravity: number;
}

export class WorldScene {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public stageRoot: THREE.Group;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private particles: Particle[] = [];
  private particleGroup: THREE.Group;
  private particleGeo: THREE.OctahedronGeometry;
  private skyMesh: THREE.Mesh;

  private camTargetPos = new THREE.Vector3(0, 10, 14);
  private camTargetLook = new THREE.Vector3(0, 1, 0);
  private camCurrentLook = new THREE.Vector3(0, 1, 0);
  private shakeIntensity = 0;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffe9c7, 36, 98);

    this.camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.1,
      200
    );
    this.camera.position.copy(this.camTargetPos);

    // Sunlit tropical sky dome gradient
    const skyGeo = new THREE.SphereGeometry(120, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x3a9bd5) },
        midColor: { value: new THREE.Color(0x9bd7e8) },
        horizonColor: { value: new THREE.Color(0xffe4b8) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = mix(horizonColor, midColor, smoothstep(-0.05, 0.28, h));
          col = mix(col, topColor, smoothstep(0.25, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    // Warm golden Lagos lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xfff7e6, 0xc78f5c, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.05);
    this.sunLight.position.set(16, 26, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 90;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    // Soft cool rim fill so dark-skinned characters and outfits always pop with crisp silhouette
    const fillLight = new THREE.DirectionalLight(0x9bd6ff, 0.55);
    fillLight.position.set(-14, 12, -16);
    this.scene.add(fillLight);

    this.stageRoot = new THREE.Group();
    this.scene.add(this.stageRoot);

    this.particleGroup = new THREE.Group();
    this.scene.add(this.particleGroup);
    this.particleGeo = new THREE.OctahedronGeometry(0.14, 0);

    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  public setSkyMood(mood: 'day' | 'sunset' | 'golden') {
    const mat = this.skyMesh.material as THREE.ShaderMaterial;
    if (mood === 'sunset') {
      mat.uniforms.topColor.value.setHex(0x314a9a);
      mat.uniforms.midColor.value.setHex(0xf28d68);
      mat.uniforms.horizonColor.value.setHex(0xffd280);
      this.scene.fog = new THREE.Fog(0xffc98b, 38, 100);
      this.sunLight.color.setHex(0xffd7a3);
      this.sunLight.intensity = 2.15;
    } else if (mood === 'golden') {
      mat.uniforms.topColor.value.setHex(0x2885c7);
      mat.uniforms.midColor.value.setHex(0x88d4e3);
      mat.uniforms.horizonColor.value.setHex(0xffe7b8);
      this.scene.fog = new THREE.Fog(0xffe9c7, 36, 98);
      this.sunLight.color.setHex(0xfff1d6);
      this.sunLight.intensity = 2.05;
    } else {
      mat.uniforms.topColor.value.setHex(0x278bd6);
      mat.uniforms.midColor.value.setHex(0x90d9f5);
      mat.uniforms.horizonColor.value.setHex(0xfff4d6);
      this.scene.fog = new THREE.Fog(0xf7ecd8, 42, 105);
      this.sunLight.color.setHex(0xfff8e6);
      this.sunLight.intensity = 2.0;
    }
  }

  public clearStage() {
    while (this.stageRoot.children.length > 0) {
      this.stageRoot.remove(this.stageRoot.children[0]);
    }
    this.clearParticles();
  }

  public clearParticles() {
    for (const p of this.particles) {
      this.particleGroup.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
  }

  public setCameraGoal(pos: THREE.Vector3, lookAt: THREE.Vector3, snap = false) {
    this.camTargetPos.copy(pos);
    this.camTargetLook.copy(lookAt);
    if (snap) {
      this.camera.position.copy(pos);
      this.camCurrentLook.copy(lookAt);
      this.camera.lookAt(lookAt);
    }
  }

  public shake(amount: number) {
    this.shakeIntensity = Math.max(this.shakeIntensity, amount);
  }

  public spawnBurst(
    pos: THREE.Vector3,
    colors: number[],
    count = 14,
    speed = 6,
    gravity = 16
  ) {
    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.35,
        metalness: 0.1,
        emissive: col,
        emissiveIntensity: 0.2,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(0.65 + Math.random() * 0.9);
      this.particleGroup.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.75) * speed;
      const vel = new THREE.Vector3(
        Math.cos(angle) * horiz,
        speed * (0.65 + Math.random() * 0.75),
        Math.sin(angle) * horiz
      );

      this.particles.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10
        ),
        gravity,
      });
    }
  }

  public update(dt: number) {
    const smooth = 1 - Math.exp(-5.5 * dt);
    this.camera.position.lerp(this.camTargetPos, smooth);
    this.camCurrentLook.lerp(this.camTargetLook, smooth);

    if (this.shakeIntensity > 0.002) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.6);
    }

    this.camera.lookAt(this.camCurrentLook);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particleGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.01, fade));
    }

    this.renderer.render(this.scene, this.camera);
  }
}
