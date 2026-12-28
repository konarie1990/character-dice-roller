import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { HeroConfig, HeroId } from '../data/heroes';

export interface FaceDescriptor {
  normal: THREE.Vector3;
  value: number;
}

export interface BuiltDieAsset {
  group: THREE.Group;
  shape: CANNON.Box;
  faces: FaceDescriptor[];
  radius: number;
  dispose: () => void;
}

interface CachedD6Template {
  bodyGeometry: THREE.BoxGeometry;
  materials: THREE.MeshStandardMaterial[];
  textures: THREE.CanvasTexture[];
  edgeGeometry: THREE.EdgesGeometry;
  edgeMaterial: THREE.LineBasicMaterial;
  capGeometry: THREE.BoxGeometry;
  capMaterial: THREE.MeshStandardMaterial;
  capPositions: THREE.Vector3[];
  shape: CANNON.Box;
  faces: FaceDescriptor[];
  radius: number;
}

const d6TemplateCache = new Map<HeroId, CachedD6Template>();

const D6_SIZE = 1.62;
const D6_HALF = D6_SIZE / 2;

const D6_FACES: FaceDescriptor[] = [
  { normal: new THREE.Vector3(1, 0, 0), value: 3 },
  { normal: new THREE.Vector3(-1, 0, 0), value: 4 },
  { normal: new THREE.Vector3(0, 1, 0), value: 6 },
  { normal: new THREE.Vector3(0, -1, 0), value: 1 },
  { normal: new THREE.Vector3(0, 0, 1), value: 2 },
  { normal: new THREE.Vector3(0, 0, -1), value: 5 },
];

// Matches Three.js BoxGeometry material index order: +X, -X, +Y, -Y, +Z, -Z
const D6_PIP_ORDER = [3, 4, 6, 1, 2, 5] as const;

/**
 * Draws a tactile weathered bone-ivory D6 face matching the two dice
 * featured across all five hero anime videos, accented with hero trim.
 */
function createD6FaceTexture(
  pips: number,
  hero: HeroConfig,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createRadialGradient(
    size * 0.44,
    size * 0.42,
    14,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  if (pips === 6) {
    bg.addColorStop(0, '#FFFBEB');
    bg.addColorStop(0.65, '#F5E7C4');
    bg.addColorStop(1, '#D7C192');
  } else {
    bg.addColorStop(0, '#F7F1DF');
    bg.addColorStop(0.68, '#E7DCB9');
    bg.addColorStop(1, '#CBB991');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle carved bone grain speckles
  ctx.fillStyle = 'rgba(65, 50, 30, 0.055)';
  for (let i = 0; i < 42; i++) {
    const px = ((i * 67 + 19) % 236) + 10;
    const py = ((i * 131 + 37) % 236) + 10;
    const r = (i % 3) + 1;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hero-accent border & subtle carved inner bezel
  ctx.strokeStyle = hero.accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(13, 13, size - 26, size - 26);

  ctx.strokeStyle = 'rgba(20, 14, 8, 0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(21, 21, size - 42, size - 42);

  const c = size / 2;
  const off = size * 0.235;
  const pipMap: Record<number, [number, number][]> = {
    1: [[c, c]],
    2: [
      [c - off, c - off],
      [c + off, c + off],
    ],
    3: [
      [c - off, c - off],
      [c, c],
      [c + off, c + off],
    ],
    4: [
      [c - off, c - off],
      [c + off, c - off],
      [c - off, c + off],
      [c + off, c + off],
    ],
    5: [
      [c - off, c - off],
      [c + off, c - off],
      [c, c],
      [c - off, c + off],
      [c + off, c + off],
    ],
    6: [
      [c - off, c - off],
      [c + off, c - off],
      [c - off, c],
      [c + off, c],
      [c - off, c + off],
      [c + off, c + off],
    ],
  };

  const coords = pipMap[pips] ?? [];
  const pipRadius = pips === 1 ? 28 : 20;

  for (const [px, py] of coords) {
    // Bottom highlight for carved depth
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.beginPath();
    ctx.arc(px + 2, py + 2.5, pipRadius, 0, Math.PI * 2);
    ctx.fill();

    // Main pip body (6 gets vibrant hero accent color!)
    ctx.fillStyle = pips === 6 ? hero.dieTrimHex : hero.dieInkHex;
    ctx.beginPath();
    ctx.arc(px, py, pipRadius, 0, Math.PI * 2);
    ctx.fill();

    // Specular glint inside pip
    ctx.fillStyle = pips === 6 ? hero.secondaryHex : 'rgba(255,255,255,0.24)';
    ctx.beginPath();
    ctx.arc(px - pipRadius * 0.26, py - pipRadius * 0.26, pipRadius * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function getOrBuildD6Template(hero: HeroConfig, maxAnisotropy: number): CachedD6Template {
  const existing = d6TemplateCache.get(hero.id);
  if (existing) return existing;

  const textures: THREE.CanvasTexture[] = [];
  const materials = D6_PIP_ORDER.map((pips) => {
    const tex = createD6FaceTexture(pips, hero, maxAnisotropy);
    textures.push(tex);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.34,
      metalness: 0.08,
    });
  });

  const bodyGeometry = new THREE.BoxGeometry(D6_SIZE, D6_SIZE, D6_SIZE);
  const edgeGeometry = new THREE.EdgesGeometry(bodyGeometry, 20);
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(hero.accentHex),
  });

  const capGeometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const capMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hero.accentHex),
    metalness: 0.88,
    roughness: 0.2,
    emissive: new THREE.Color(hero.dieGlowHex),
    emissiveIntensity: 0.28,
  });

  const capPositions: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        capPositions.push(
          new THREE.Vector3(sx * (D6_HALF - 0.065), sy * (D6_HALF - 0.065), sz * (D6_HALF - 0.065))
        );
      }
    }
  }

  const tpl: CachedD6Template = {
    bodyGeometry,
    materials,
    textures,
    edgeGeometry,
    edgeMaterial,
    capGeometry,
    capMaterial,
    capPositions,
    shape: new CANNON.Box(new CANNON.Vec3(D6_HALF, D6_HALF, D6_HALF)),
    faces: D6_FACES,
    radius: D6_HALF * Math.SQRT2,
  };

  d6TemplateCache.set(hero.id, tpl);
  return tpl;
}

/** Pre-warms D6 textures and GPU geometry for a hero so cut transitions have 0ms latency. */
export function prewarmD6Template(hero: HeroConfig, maxAnisotropy: number): void {
  getOrBuildD6Template(hero, maxAnisotropy);
}

/** Instantiates a composite 3-part 3D D6 sharing cached GPU resources. */
export function createD6Asset(hero: HeroConfig, maxAnisotropy: number): BuiltDieAsset {
  const tpl = getOrBuildD6Template(hero, maxAnisotropy);
  const group = new THREE.Group();

  const bodyMesh = new THREE.Mesh(tpl.bodyGeometry, tpl.materials);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const edgeLines = new THREE.LineSegments(tpl.edgeGeometry, tpl.edgeMaterial);
  edgeLines.scale.setScalar(1.005);
  group.add(edgeLines);

  const caps = new THREE.InstancedMesh(tpl.capGeometry, tpl.capMaterial, tpl.capPositions.length);
  const dummy = new THREE.Object3D();
  tpl.capPositions.forEach((p, idx) => {
    dummy.position.copy(p);
    dummy.updateMatrix();
    caps.setMatrixAt(idx, dummy.matrix);
  });
  caps.instanceMatrix.needsUpdate = true;
  caps.computeBoundingSphere();
  group.add(caps);

  return {
    group,
    shape: tpl.shape,
    faces: tpl.faces,
    radius: tpl.radius,
    dispose: () => {
      caps.dispose();
    },
  };
}

export function disposeAllD6Templates(): void {
  d6TemplateCache.forEach((tpl) => {
    tpl.bodyGeometry.dispose();
    tpl.edgeGeometry.dispose();
    tpl.edgeMaterial.dispose();
    tpl.capGeometry.dispose();
    tpl.capMaterial.dispose();
    tpl.materials.forEach((m) => m.dispose());
    tpl.textures.forEach((t) => t.dispose());
  });
  d6TemplateCache.clear();
}

const _tmpNormal = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

export function readD6Value(asset: BuiltDieAsset, quaternion: THREE.Quaternion): number {
  let bestDot = -Infinity;
  let bestVal = 1;
  for (const face of asset.faces) {
    _tmpNormal.copy(face.normal).applyQuaternion(quaternion);
    const d = _tmpNormal.dot(_worldUp);
    if (d > bestDot) {
      bestDot = d;
      bestVal = face.value;
    }
  }
  return bestVal;
}
