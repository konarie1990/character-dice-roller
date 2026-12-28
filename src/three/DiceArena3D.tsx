import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as CANNON from 'cannon-es';
import { HEROES, type HeroConfig, type HeroId } from '../data/heroes';
import {
  createD6Asset,
  disposeAllD6Templates,
  prewarmD6Template,
  readD6Value,
  type BuiltDieAsset,
} from './diceGeometry';
import { soundEngine } from '../audio/soundEngine';

export interface DiceArena3DHandle {
  /**
   * Starts the 3D physics toss in the background ~320ms BEFORE the video cuts,
   * warming the WebGL render loop and advancing the initial airborne drop so the
   * dice are already mid-action slamming into the arena on Frame 1 of the cut!
   */
  prelaunchBehindVideo: (hero: HeroConfig) => void;
  /**
   * Called synchronously on the exact rAF frame the video hides: unmutes impact SFX,
   * bursts sparks, and hands full visibility to the already-live 60fps 3D dice!
   */
  revealCutNow: () => void;
  /**
   * Instant 3D toss (Quick 3D / Re-Roll / Skip): launches and pre-steps initial
   * drop synchronously so dice are already hurtling onto the stone floor on Frame 1.
   */
  launchInstantRoll: (hero: HeroConfig) => void;
  /** Stops the background physics loop when returning to Hero idle */
  pauseArena: () => void;
}

export interface DiceArena3DProps {
  hero: HeroConfig;
  onSettled: (values: [number, number]) => void;
  onArenaTap?: () => void;
}

interface ActiveDie {
  asset: BuiltDieAsset;
  body: CANNON.Body;
  shadowMesh: THREE.Mesh;
}

interface SparkParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

// Module-scope scratch math objects (zero GC in render loop)
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 0.3, 0);
const _clusterCenter = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _tmpQuat = new THREE.Quaternion();
const _tmpColorA = new THREE.Color();
const _darkBaseColor = new THREE.Color('#090B11');

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createArenaFloorTexture(hero: HeroConfig, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const s = size / 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 20, c, c, c);
  grad.addColorStop(0, '#232838');
  grad.addColorStop(0.55, '#171B27');
  grad.addColorStop(0.88, '#10131C');
  grad.addColorStop(1, '#090B11');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2 * s;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(ang) * 115 * s, c + Math.sin(ang) * 115 * s);
    ctx.lineTo(c + Math.cos(ang) * 470 * s, c + Math.sin(ang) * 470 * s);
    ctx.stroke();
  }

  ctx.strokeStyle = hero.accentHex;
  ctx.globalAlpha = 0.56;
  ctx.lineWidth = 6 * s;
  ctx.beginPath();
  ctx.arc(c, c, 370 * s, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.arc(c, c, 344 * s, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, 155 * s, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = c + Math.cos(a) * 255 * s;
    const y = c + Math.sin(a) * 255 * s;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.globalAlpha = 0.72;
  ctx.fillStyle = hero.secondaryHex;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const gx = c + Math.cos(a) * 357 * s;
    const gy = c + Math.sin(a) * 357 * s;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -10 * s);
    ctx.lineTo(7 * s, 0);
    ctx.lineTo(0, 10 * s);
    ctx.lineTo(-7 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.3)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export const DiceArena3D = forwardRef<DiceArena3DHandle, DiceArena3DProps>(function DiceArena3D(
  { hero, onSettled, onArenaTap },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  const heroRef = useRef(hero);
  heroRef.current = hero;
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;

  const engineApiRef = useRef<
    (DiceArena3DHandle & { prepareHero: (h: HeroConfig) => void }) | null
  >(null);

  useImperativeHandle(
    ref,
    () => ({
      prelaunchBehindVideo: (h) => engineApiRef.current?.prelaunchBehindVideo(h),
      revealCutNow: () => engineApiRef.current?.revealCutNow(),
      launchInstantRoll: (h) => engineApiRef.current?.launchInstantRoll(h),
      pauseArena: () => engineApiRef.current?.pauseArena(),
    }),
    []
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => setWebglLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(heroRef.current.deepHex).lerp(new THREE.Color('#090B11'), 0.55);
    scene.background = bgColor;
    scene.fog = new THREE.FogExp2(bgColor.getHex(), 0.032);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 90);
    camera.position.set(0, 11.4, 9.4);
    camera.lookAt(0, 0.3, -0.2);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x161a26, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(6, 15, 7);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(new THREE.Color(heroRef.current.accentHex), 1.65);
    rimLight.position.set(-7, 8, -9);
    scene.add(rimLight);

    const arenaGlowLight = new THREE.PointLight(
      new THREE.Color(heroRef.current.dieGlowHex),
      4.5,
      22,
      1.5
    );
    arenaGlowLight.position.set(0, 3.2, 0);
    scene.add(arenaGlowLight);

    // ==================== COMPOSITE OCTAGONAL BATTLE ARENA ====================
    const arenaRadius = 5.6;
    const arenaGroup = new THREE.Group();
    scene.add(arenaGroup);

    const outerGroundGeo = new THREE.CircleGeometry(48, 32);
    const outerGroundMat = new THREE.MeshStandardMaterial({
      color: 0x0a0d14,
      roughness: 0.92,
      metalness: 0.08,
    });
    const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.06;
    arenaGroup.add(outerGround);

    const floorTexCache = new Map<HeroId, THREE.CanvasTexture>();
    const getFloorTex = (h: HeroConfig): THREE.CanvasTexture => {
      let tex = floorTexCache.get(h.id);
      if (!tex) {
        tex = createArenaFloorTexture(h, maxAnisotropy);
        floorTexCache.set(h.id, tex);
      }
      return tex;
    };

    const floorGeo = new THREE.CylinderGeometry(arenaRadius + 0.35, arenaRadius + 0.85, 0.5, 8);
    const floorTopMat = new THREE.MeshStandardMaterial({
      map: getFloorTex(heroRef.current),
      roughness: 0.62,
      metalness: 0.16,
    });
    const floorSideMat = new THREE.MeshStandardMaterial({
      color: 0x181d2b,
      roughness: 0.78,
      metalness: 0.24,
    });
    const floorSlab = new THREE.Mesh(floorGeo, [floorSideMat, floorTopMat, floorSideMat]);
    floorSlab.position.y = -0.25;
    floorSlab.rotation.y = Math.PI / 8;
    floorSlab.receiveShadow = true;
    arenaGroup.add(floorSlab);

    const wallStoneMat = new THREE.MeshStandardMaterial({
      color: 0x1e2436,
      roughness: 0.58,
      metalness: 0.25,
    });
    const trimAccentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(heroRef.current.accentHex),
      emissive: new THREE.Color(heroRef.current.dieGlowHex),
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.85,
    });

    const sideLen = 2 * arenaRadius * Math.tan(Math.PI / 8);
    const wallVisualGeo = new THREE.BoxGeometry(sideLen + 0.3, 1.15, 0.52);
    const trimBarGeo = new THREE.BoxGeometry(sideLen + 0.1, 0.11, 0.58);
    const pillarGeo = new THREE.CylinderGeometry(0.36, 0.46, 1.65, 6);
    const crystalGeo = new THREE.OctahedronGeometry(0.24, 0);

    // Consolidate 32 static arena pieces into 4 InstancedMeshes (87% fewer draw calls)
    const wallInstances = new THREE.InstancedMesh(wallVisualGeo, wallStoneMat, 8);
    wallInstances.castShadow = !isSoftwareGl;
    wallInstances.receiveShadow = true;

    const trimInstances = new THREE.InstancedMesh(trimBarGeo, trimAccentMat, 8);
    const pillarInstances = new THREE.InstancedMesh(pillarGeo, wallStoneMat, 8);
    pillarInstances.castShadow = !isSoftwareGl;
    const crystalInstances = new THREE.InstancedMesh(crystalGeo, trimAccentMat, 8);

    const cornerR = arenaRadius / Math.cos(Math.PI / 8);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const wx = Math.cos(ang) * arenaRadius;
      const wz = Math.sin(ang) * arenaRadius;
      const rotY = -ang + Math.PI / 2;

      _dummyObj.position.set(wx, 0.575, wz);
      _dummyObj.rotation.set(0, rotY, 0);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      wallInstances.setMatrixAt(i, _dummyObj.matrix);

      _dummyObj.position.set(wx, 1.17, wz);
      _dummyObj.updateMatrix();
      trimInstances.setMatrixAt(i, _dummyObj.matrix);

      const cornerAng = ang + Math.PI / 8;
      const px = Math.cos(cornerAng) * cornerR;
      const pz = Math.sin(cornerAng) * cornerR;

      _dummyObj.position.set(px, 0.825, pz);
      _dummyObj.rotation.set(0, 0, 0);
      _dummyObj.updateMatrix();
      pillarInstances.setMatrixAt(i, _dummyObj.matrix);

      _dummyObj.position.set(px, 1.92, pz);
      _dummyObj.updateMatrix();
      crystalInstances.setMatrixAt(i, _dummyObj.matrix);
    }

    wallInstances.instanceMatrix.needsUpdate = true;
    trimInstances.instanceMatrix.needsUpdate = true;
    pillarInstances.instanceMatrix.needsUpdate = true;
    crystalInstances.instanceMatrix.needsUpdate = true;
    wallInstances.computeBoundingSphere();
    trimInstances.computeBoundingSphere();
    pillarInstances.computeBoundingSphere();
    crystalInstances.computeBoundingSphere();

    arenaGroup.add(wallInstances, trimInstances, pillarInstances, crystalInstances);

    // ==================== 3D ELEMENTAL SPARK POOL ====================
    const MAX_SPARKS = 80;
    const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(heroRef.current.secondaryHex),
    });
    const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    sparkMesh.frustumCulled = false;
    scene.add(sparkMesh);

    const sparks: SparkParticle[] = Array.from({ length: MAX_SPARKS }, () => ({
      pos: new THREE.Vector3(0, -100, 0),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.4,
      scale: 0,
    }));
    let sparkCursor = 0;
    let sparksDirty = true;

    const spawnImpactSparks = (x: number, y: number, z: number, intensity: number) => {
      const count = Math.min(14, Math.max(4, Math.round(intensity * 1.4)));
      for (let i = 0; i < count; i++) {
        const s = sparks[sparkCursor];
        sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
        s.pos.set(x, Math.max(0.1, y), z);
        const a = Math.random() * Math.PI * 2;
        const spd = 2.2 + Math.random() * (3.5 + intensity * 0.45);
        s.vel.set(Math.cos(a) * spd, 2.8 + Math.random() * 4.5, Math.sin(a) * spd);
        s.maxLife = 0.28 + Math.random() * 0.3;
        s.life = s.maxLife;
        s.scale = 0.7 + Math.random() * 0.85;
      }
      sparksDirty = true;
    };

    // ==================== SNAPPY CANNON-ES PHYSICS WORLD ====================
    const world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -44, 0),
      allowSleep: false,
    });
    world.broadphase = new CANNON.SAPBroadphase(world);
    (world.solver as CANNON.GSSolver).iterations = 14;

    const dicePhysMat = new CANNON.Material('dice');
    const floorPhysMat = new CANNON.Material('floor');
    const wallPhysMat = new CANNON.Material('wall');

    world.addContactMaterial(
      new CANNON.ContactMaterial(dicePhysMat, floorPhysMat, {
        friction: 0.38,
        restitution: 0.46,
      })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(dicePhysMat, wallPhysMat, {
        friction: 0.24,
        restitution: 0.65,
      })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(dicePhysMat, dicePhysMat, {
        friction: 0.3,
        restitution: 0.56,
      })
    );

    const floorBody = new CANNON.Body({ mass: 0, material: floorPhysMat });
    floorBody.addShape(new CANNON.Plane());
    floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(floorBody);

    const innerBound = arenaRadius - 0.36;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const wallBody = new CANNON.Body({ mass: 0, material: wallPhysMat });
      wallBody.addShape(new CANNON.Plane());
      wallBody.position.set(Math.cos(ang) * innerBound, 0, Math.sin(ang) * innerBound);
      const inwardDir = new THREE.Vector3(-Math.cos(ang), 0, -Math.sin(ang));
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), inwardDir);
      wallBody.quaternion.set(q.x, q.y, q.z, q.w);
      world.addBody(wallBody);
    }

    const contactShadowTex = createContactShadowTexture();
    const contactShadowGeo = new THREE.PlaneGeometry(2.9, 2.9);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });

    // ==================== PERSISTENT 2D6 POOL & LOOP STATE ====================
    let activeDice: ActiveDie[] = [];
    let currentDiceHeroId: HeroId | null = null;
    let loopRunning = false;
    let loopToken = 0;
    let isRolling = false;
    let isHiddenPrelaunch = false;
    let rollElapsed = 0;
    let settledDuration = 0;
    let postSettleElapsed = 0;
    let cameraZoomedIn = false;
    let shakeEnergy = 0;

    const clearDice = () => {
      for (const d of activeDice) {
        scene.remove(d.asset.group);
        scene.remove(d.shadowMesh);
        world.removeBody(d.body);
        d.asset.dispose();
      }
      activeDice = [];
      currentDiceHeroId = null;
    };

    const ensureTwoD6ForHero = (h: HeroConfig) => {
      if (currentDiceHeroId === h.id && activeDice.length === 2) return;
      clearDice();
      currentDiceHeroId = h.id;

      for (let i = 0; i < 2; i++) {
        const asset = createD6Asset(h, maxAnisotropy);
        scene.add(asset.group);

        const shadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.position.y = 0.015;
        scene.add(shadowMesh);

        const body = new CANNON.Body({
          mass: 1.4,
          shape: asset.shape,
          material: dicePhysMat,
          linearDamping: 0.16,
          angularDamping: 0.2,
        });

        body.addEventListener(
          'collide',
          (ev: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
            if (!isRolling || isHiddenPrelaunch) return;
            const speed = Math.abs(ev.contact.getImpactVelocityAlongNormal());
            if (speed > 1.35) {
              const isDieToDie = ev.body.mass > 0;
              soundEngine.playDiceImpact(speed, isDieToDie);
              spawnImpactSparks(body.position.x, body.position.y - 0.3, body.position.z, speed);
              if (speed > 7.5) {
                shakeEnergy = Math.min(0.45, shakeEnergy + speed * 0.018);
              }
            }
          }
        );

        world.addBody(body);
        activeDice.push({ asset, body, shadowMesh });
      }
    };

    const updateHeroAtmosphere = (h: HeroConfig) => {
      _tmpColorA.set(h.deepHex).lerp(_darkBaseColor, 0.55);
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(_tmpColorA);
      } else {
        scene.background = _tmpColorA.clone();
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(_tmpColorA);
      }
      rimLight.color.set(h.accentHex);
      arenaGlowLight.color.set(h.dieGlowHex);
      trimAccentMat.color.set(h.accentHex);
      trimAccentMat.emissive.set(h.dieGlowHex);
      sparkMat.color.set(h.secondaryHex);

      const cachedFloor = getFloorTex(h);
      if (floorTopMat.map !== cachedFloor) {
        floorTopMat.map = cachedFloor;
        floorTopMat.needsUpdate = true;
      }
    };

    const prepareHero = (h: HeroConfig) => {
      prewarmD6Template(h, maxAnisotropy);
      updateHeroAtmosphere(h);
      ensureTwoD6ForHero(h);
    };

    const syncMeshesToBodies = () => {
      for (const d of activeDice) {
        const p = d.body.position;
        const q = d.body.quaternion;

        const distSq = p.x * p.x + p.z * p.z;
        const maxR = innerBound - 0.35;
        if (distSq > maxR * maxR) {
          const dist = Math.sqrt(distSq);
          p.x = (p.x / dist) * maxR;
          p.z = (p.z / dist) * maxR;
        }
        if (p.y < 0.25) p.y = 0.25;

        d.asset.group.position.set(p.x, p.y, p.z);
        d.asset.group.quaternion.set(q.x, q.y, q.z, q.w);

        d.shadowMesh.position.set(p.x, 0.015, p.z);
        d.shadowMesh.scale.setScalar(Math.max(0.45, 1 - p.y * 0.09));
      }
    };

    const resetThrowPhysics = (h: HeroConfig, prestepFrames: number) => {
      prepareHero(h);

      const isPortrait = camera.aspect < 0.85;
      camera.position.set(0, isPortrait ? 13.0 : 10.8, isPortrait ? 10.2 : 9.0);
      _camCurrentLook.set(0, 0.35, -0.35);
      camera.lookAt(_camCurrentLook);

      cameraZoomedIn = false;
      isRolling = true;
      rollElapsed = 0;
      settledDuration = 0;
      postSettleElapsed = 0;
      shakeEnergy = 0.42;

      const sideOffsets = [-1.15, 1.15];
      activeDice.forEach((d, i) => {
        const startX = sideOffsets[i] + (Math.random() - 0.5) * 0.45;
        const startY = 3.8 + i * 0.65 + Math.random() * 0.4;
        const startZ = 3.8 + (Math.random() - 0.5) * 0.4;

        d.body.position.set(startX, startY, startZ);
        d.body.quaternion.setFromEuler(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2
        );
        d.body.velocity.set(
          -startX * 1.5 + (Math.random() - 0.5) * 5.6,
          -5.5 - Math.random() * 2.2,
          -12.4 - Math.random() * 4.2
        );
        d.body.angularVelocity.set(
          (Math.random() - 0.5) * 28,
          (Math.random() - 0.5) * 28,
          (Math.random() - 0.5) * 28
        );
      });

      // Optionally fast-forward initial airborne drop so dice hit the arena on Frame 1!
      for (let f = 0; f < prestepFrames; f++) {
        world.step(1 / 60);
      }
      syncMeshesToBodies();
    };

    // ==================== PACED ANIMATION LOOP ====================
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();

    const cancelScheduledFrame = () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      frameId = 0;
    };

    function afterDraw(token: number, cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed || token !== loopToken) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = (token: number) => {
      if (disposed || !loopRunning || token !== loopToken) {
        return;
      }

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (isRolling) {
        world.step(1 / 60, dt, 4);
        syncMeshesToBodies();
      }

      let maxMotion = 0;
      _clusterCenter.set(0, 0, 0);
      for (const d of activeDice) {
        _clusterCenter.x += d.body.position.x;
        _clusterCenter.z += d.body.position.z;
        if (isRolling) {
          const spd = d.body.velocity.length() + d.body.angularVelocity.length();
          if (spd > maxMotion) maxMotion = spd;
        }
      }
      if (activeDice.length > 0) {
        _clusterCenter.divideScalar(activeDice.length);
      }

      if (isRolling && !isHiddenPrelaunch && activeDice.length === 2) {
        rollElapsed += dt;
        if (rollElapsed > 1.45) {
          for (const d of activeDice) {
            d.body.velocity.scale(0.92, d.body.velocity);
            d.body.angularVelocity.scale(0.9, d.body.angularVelocity);
          }
        }

        if (maxMotion < 0.26 && rollElapsed > 0.45) {
          settledDuration += dt;
        } else {
          settledDuration = 0;
        }

        if (settledDuration > 0.2 || rollElapsed > 3.1) {
          isRolling = false;
          cameraZoomedIn = true;
          postSettleElapsed = 0;
          const v0 = readD6Value(
            activeDice[0].asset,
            _tmpQuat.set(
              activeDice[0].body.quaternion.x,
              activeDice[0].body.quaternion.y,
              activeDice[0].body.quaternion.z,
              activeDice[0].body.quaternion.w
            )
          );
          const v1 = readD6Value(
            activeDice[1].asset,
            _tmpQuat.set(
              activeDice[1].body.quaternion.x,
              activeDice[1].body.quaternion.y,
              activeDice[1].body.quaternion.z,
              activeDice[1].body.quaternion.w
            )
          );
          for (const d of activeDice) {
            spawnImpactSparks(d.body.position.x, d.body.position.y + 0.3, d.body.position.z, 7);
          }
          onSettledRef.current([v0, v1]);
        }
      }

      // Update 3D sparks only when sparks are active (zero wasted GPU buffer uploads when idle)
      let anySparkAlive = false;
      if (sparksDirty) {
        for (let i = 0; i < MAX_SPARKS; i++) {
          const s = sparks[i];
          if (s.life > 0) {
            anySparkAlive = true;
            s.life -= dt;
            s.vel.y -= 15 * dt;
            s.pos.addScaledVector(s.vel, dt);
            if (s.pos.y < 0.08) {
              s.pos.y = 0.08;
              s.vel.y *= -0.4;
            }
            const t = Math.max(0, s.life / s.maxLife);
            _dummyObj.position.copy(s.pos);
            _dummyObj.scale.setScalar(s.scale * t);
            _dummyObj.rotation.set(s.life * 7, s.life * 5, 0);
          } else {
            _dummyObj.position.set(0, -100, 0);
            _dummyObj.scale.setScalar(0.0001);
          }
          _dummyObj.updateMatrix();
          sparkMesh.setMatrixAt(i, _dummyObj.matrix);
        }
        sparkMesh.instanceMatrix.needsUpdate = true;
        if (!anySparkAlive) {
          sparksDirty = false;
        }
      }

      const isPortrait = camera.aspect < 0.85;
      if (cameraZoomedIn) {
        const cx = THREE.MathUtils.clamp(_clusterCenter.x, -2.5, 2.5);
        const cz = THREE.MathUtils.clamp(_clusterCenter.z, -2.5, 2.5);
        _camTargetPos.set(cx * 0.72, isPortrait ? 9.4 : 7.6, cz + (isPortrait ? 5.8 : 4.6));
        _camLookTarget.set(cx, 0.28, cz);
      } else {
        _camTargetPos.set(0, isPortrait ? 13.0 : 10.8, isPortrait ? 10.2 : 9.0);
        _camLookTarget.set(0, 0.35, -0.35);
      }

      shakeEnergy = THREE.MathUtils.damp(shakeEnergy, 0, 10, dt);
      const sx = shakeEnergy > 0.01 ? (Math.random() - 0.5) * shakeEnergy : 0;
      const sy = shakeEnergy > 0.01 ? (Math.random() - 0.5) * shakeEnergy : 0;

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x + sx, 5.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y + sy, 5.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, 5.2, dt);

      _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camLookTarget.x, 6.0, dt);
      _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camLookTarget.y, 6.0, dt);
      _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camLookTarget.z, 6.0, dt);
      camera.lookAt(_camCurrentLook);

      arenaGlowLight.intensity = 4.2 + Math.sin(now * 0.004) * 0.55;

      // Skip software rasterization while hidden behind video; physics still advances cleanly!
      const shouldRender = !(isHiddenPrelaunch && isSoftwareGl);
      if (shouldRender) {
        renderer.render(scene, camera);
      }

      // Auto-sleep render loop once settled dice + camera zoom + sparks have completely finished
      if (!isRolling && !isHiddenPrelaunch) {
        postSettleElapsed += dt;
        const camDistSq = camera.position.distanceToSquared(_camTargetPos);
        if (postSettleElapsed > 1.35 && camDistSq < 0.002 && !anySparkAlive && shakeEnergy < 0.01) {
          loopRunning = false;
          frameId = 0;
          return;
        }
      }

      if (isSoftwareGl && shouldRender) {
        afterDraw(token, () => tick(token));
      } else {
        frameId = requestAnimationFrame(() => tick(token));
      }
    };

    const ensureLoopRunning = () => {
      if (disposed) return;
      if (loopRunning && frameId !== 0) return;
      cancelScheduledFrame();
      loopToken += 1;
      const myToken = loopToken;
      loopRunning = true;
      lastTime = performance.now();
      frameId = requestAnimationFrame(() => tick(myToken));
    };

    const prelaunchBehindVideo = (h: HeroConfig) => {
      isHiddenPrelaunch = true;
      // Launch silently behind the video ~320ms ahead so physics & GPU are warm before cut
      resetThrowPhysics(h, 2);
      ensureLoopRunning();
    };

    const revealCutNow = () => {
      if (!isRolling) {
        isHiddenPrelaunch = false;
        resetThrowPhysics(heroRef.current, 10);
      } else {
        isHiddenPrelaunch = false;
        rollElapsed = 0;
        shakeEnergy = 0.45;
      }
      spawnImpactSparks(0, 1.8, 1.2, 12);
      ensureLoopRunning();
    };

    const launchInstantRoll = (h: HeroConfig) => {
      isHiddenPrelaunch = false;
      // Pre-step 10 frames (~165ms) so dice are IMMEDIATELY slamming into the stone floor on Frame 1!
      resetThrowPhysics(h, 10);
      spawnImpactSparks(0, 1.8, 1.2, 12);
      ensureLoopRunning();
    };

    const pauseArena = () => {
      loopRunning = false;
      loopToken += 1;
      cancelScheduledFrame();
      isRolling = false;
      isHiddenPrelaunch = false;
    };

    // Only build the active hero synchronously on mount for instant startup
    prepareHero(heroRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Lazily pre-warm the remaining 4 heroes one-by-one during idle frames so hero switches are 0ms
    const idleTimers: number[] = [];
    const remainingHeroes = HEROES.filter((h) => h.id !== heroRef.current.id);
    remainingHeroes.forEach((h, idx) => {
      const t = window.setTimeout(() => {
        if (disposed) return;
        prewarmD6Template(h, maxAnisotropy);
        getFloorTex(h);
      }, 280 + idx * 180);
      idleTimers.push(t);
    });

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width === 0 || rect.height === 0) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
      if (!loopRunning && !disposed && activeDice.length > 0 && !isSoftwareGl) {
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    engineApiRef.current = {
      prelaunchBehindVideo,
      revealCutNow,
      launchInstantRoll,
      pauseArena,
      prepareHero,
    };

    return () => {
      disposed = true;
      loopRunning = false;
      loopToken += 1;
      cancelScheduledFrame();
      idleTimers.forEach((t) => window.clearTimeout(t));
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      clearDice();
      disposeAllD6Templates();
      floorTexCache.forEach((tex) => tex.dispose());
      floorTexCache.clear();
      wallInstances.dispose();
      trimInstances.dispose();
      pillarInstances.dispose();
      crystalInstances.dispose();
      sparkMesh.dispose();
      outerGroundGeo.dispose();
      outerGroundMat.dispose();
      floorGeo.dispose();
      floorTopMat.dispose();
      floorSideMat.dispose();
      wallStoneMat.dispose();
      trimAccentMat.dispose();
      wallVisualGeo.dispose();
      trimBarGeo.dispose();
      pillarGeo.dispose();
      crystalGeo.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      contactShadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineApiRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineApiRef.current?.prepareHero(hero);
  }, [hero]);

  return (
    <div
      className="relative w-full h-full select-none"
      onClick={() => {
        if (onArenaTap) onArenaTap();
      }}
    >
      <div ref={mountRef} className="w-full h-full cursor-pointer" />

      {webglLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090B11] text-center p-6">
          <p className="font-display text-2xl font-extrabold tracking-wide text-white">
            3D Arena Recovering
          </p>
          <p className="mt-2 text-sm text-slate-400">
            Graphics context was interrupted. Roll again to restore the arena.
          </p>
        </div>
      )}
    </div>
  );
});
