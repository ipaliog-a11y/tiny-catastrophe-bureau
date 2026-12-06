import * as THREE from 'three';
import type { BlockKind, FixtureKind, PropKind } from '../sim/types.ts';
import { cutBorder, fiberOnly, hashSeed, paperTexture } from './textures.ts';

/**
 * Original procedural cardstock for the bureau.
 * The material rules — dead-matte slabs, darkened cut edges, a pale lit lip —
 * follow the MIT-licensed papercraft look (https://github.com/xikhar/papercraft).
 */

export const PAL = {
  stock: '#f4e7d0',
  cream: '#f7f0e2',
  navy: '#314863',
  manilla: '#e6c98a',
  red: '#b55245',
  green: '#5f7f64',
  brass: '#c4923e',
  ink: '#2c241c',
  kraft: '#c4a06a',
  kraftDeep: '#8d6438',
  carbon: '#d7e2ec',
  leaf: '#6e8b63',
  cat: '#e0bb96',
  folder: '#efd39a',
  bell: '#e0bc68',
  drawer: '#7a5436',
  blot: '#1d2430',
};

export interface Rig {
  root: THREE.Group;
  hinge?: THREE.Object3D;
  spin?: THREE.Object3D;
  parts: Record<string, THREE.Object3D>;
}

export function edgeHex(hex: string): string {
  const c = new THREE.Color(hex);
  const umber = new THREE.Color('#2b1a0e');
  c.lerp(umber, 0.42);
  c.multiplyScalar(0.78);
  return `#${c.getHexString()}`;
}

export function lambert(hex: string, map?: THREE.Texture, seed = 1): THREE.MeshLambertMaterial {
  const color = new THREE.Color(hex);
  const warm = ((seed % 7) - 3) / 90;
  color.offsetHSL(warm * 0.15, 0, warm);
  const mat = new THREE.MeshLambertMaterial({ color, map: map ?? null });
  return mat;
}

export function slab(
  w: number,
  h: number,
  d: number,
  hex: string,
  seed: string,
  map?: THREE.Texture,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const face = lambert(hex, map ?? fiberOnly(hex), hashSeed(seed));
  const edge = lambert(edgeHex(hex), fiberOnly(edgeHex(hex)), hashSeed(seed + '-e'));
  const mesh = new THREE.Mesh(geo, [edge, edge, face, edge, face, face]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const lip = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.92, Math.min(0.014, h * 0.08), 0.012),
    lambert('#f6ead4', undefined, 2),
  );
  lip.castShadow = false;
  lip.position.set(0, h * 0.5 - 0.004, d * 0.5);
  mesh.add(lip);
  return mesh;
}

function sit(mesh: THREE.Object3D, y: number): THREE.Object3D {
  mesh.position.y = y;
  return mesh;
}

function nose(color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = slab(0.1, 0.08, 0.1, color, `nose-${x}-${z}-${color}`);
  mesh.position.set(x, y, z);
  return mesh;
}

/** A chunky arrow whose nose is local +Z, the direction the piece will send the chain. */
function chevron(color: string, y: number): THREE.Group {
  const group = new THREE.Group();
  const shaft = slab(0.08, 0.045, 0.18, color, `shaft-${color}`);
  shaft.position.set(0, y, -0.02);
  const head = slab(0.18, 0.05, 0.1, color, `head-${color}`);
  head.position.set(0, y, 0.12);
  group.add(shaft, head);
  return group;
}

export function buildProp(kind: PropKind, seed: number): Rig {
  const root = new THREE.Group();
  const parts: Record<string, THREE.Object3D> = {};
  let hinge: THREE.Object3D | undefined;
  let spin: THREE.Object3D | undefined;
  if (kind === 'domino') {
    hinge = new THREE.Group();
    hinge.position.set(0, 0, 0.11);
    const body = slab(0.34, 0.62, 0.18, PAL.cream, `dom-${seed}`);
    body.position.set(0, 0.31, -0.09);
    hinge.add(body, chevron(PAL.navy, 0.7));
    paintPips(body);
    root.add(hinge);
  } else if (kind === 'carbon') {
    const a = slab(0.4, 0.05, 0.4, PAL.carbon, `carb-a-${seed}`);
    const b = slab(0.36, 0.045, 0.36, '#c5d4e2', `carb-b-${seed}`);
    sit(a, 0.03);
    b.position.y = 0.08;
    b.position.x = 0.02;
    root.add(a, b, chevron(PAL.navy, 0.16), nose(PAL.red, -0.18, 0.16, 0));
  } else if (kind === 'ramp') {
    const wedge = rampMesh(seed);
    root.add(wedge, chevron(PAL.red, 0.26));
  } else if (kind === 'marble') {
    const bead = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      lambert(PAL.navy, fiberOnly(PAL.navy), seed),
    );
    bead.castShadow = true;
    bead.receiveShadow = true;
    bead.position.y = 0.18;
    parts.bead = bead;
    root.add(bead, chevron(PAL.cream, 0.28));
  } else if (kind === 'fan') {
    const base = slab(0.36, 0.08, 0.36, PAL.kraft, `fan-base-${seed}`);
    sit(base, 0.04);
    spin = new THREE.Group();
    spin.position.y = 0.16;
    for (let i = 0; i < 3; i += 1) {
      const blade = slab(0.12, 0.02, 0.28, i === 0 ? PAL.brass : PAL.cream, `blade-${seed}-${i}`);
      blade.position.z = 0.12;
      const pivot = new THREE.Group();
      pivot.rotation.y = (i * Math.PI * 2) / 3;
      pivot.add(blade);
      spin.add(pivot);
    }
    root.add(base, spin, chevron(PAL.red, 0.22));
  } else if (kind === 'plane') {
    const body = slab(0.16, 0.03, 0.46, PAL.cream, `plane-${seed}`);
    body.position.y = 0.08;
    const wingL = slab(0.22, 0.02, 0.14, PAL.carbon, `wingL-${seed}`);
    const wingR = slab(0.22, 0.02, 0.14, PAL.carbon, `wingR-${seed}`);
    wingL.position.set(-0.16, 0.1, 0.02);
    wingR.position.set(0.16, 0.1, 0.02);
    wingL.rotation.z = 0.35;
    wingR.rotation.z = -0.35;
    root.add(body, wingL, wingR, chevron(PAL.red, 0.16));
  } else {
    const fulcrum = slab(0.16, 0.12, 0.16, PAL.kraftDeep, `ful-${seed}`);
    sit(fulcrum, 0.06);
    hinge = new THREE.Group();
    hinge.position.y = 0.14;
    const plank = slab(0.16, 0.045, 0.5, PAL.green, `plank-${seed}`);
    hinge.add(plank, chevron(PAL.red, 0.08));
    root.add(fulcrum, hinge);
  }
  root.rotation.z = ((seed % 5) - 2) * 0.012;
  return { root, hinge, spin, parts };
}

function paintPips(body: THREE.Mesh): void {
  const pip = fiberOnly(PAL.navy);
  for (const [x, y] of [
    [-0.08, 0.12],
    [0.08, 0.12],
    [0, 0],
    [-0.08, -0.12],
    [0.08, -0.12],
  ] as const) {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.028, 8), lambert(PAL.navy, pip, 3));
    dot.position.set(x, y, 0.092);
    body.add(dot);
  }
}

function rampMesh(seed: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-0.2, 0);
  shape.lineTo(0.2, 0);
  shape.lineTo(0.2, 0.22);
  shape.lineTo(-0.2, 0.02);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -0.18);
  const mat = lambert(PAL.manilla, fiberOnly(PAL.manilla), seed);
  const edge = lambert(edgeHex(PAL.manilla), fiberOnly(edgeHex(PAL.manilla)), seed + 3);
  const mesh = new THREE.Mesh(geo, [mat, edge]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildCrank(): Rig {
  const root = new THREE.Group();
  const base = slab(0.42, 0.08, 0.42, PAL.kraftDeep, 'crank-base');
  sit(base, 0.04);
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.08, -0.12);
  const arm = slab(0.12, 0.48, 0.12, PAL.red, 'crank-arm');
  arm.position.set(0, 0.24, 0.1);
  const grip = slab(0.22, 0.1, 0.18, PAL.cream, 'crank-grip');
  grip.position.set(0, 0.5, 0.1);
  hinge.add(arm, grip);
  root.add(base, hinge);
  return { root, hinge, parts: {} };
}

export function buildFixture(kind: FixtureKind): Rig {
  const root = new THREE.Group();
  const parts: Record<string, THREE.Object3D> = {};
  let hinge: THREE.Object3D | undefined;
  if (kind === 'inkwell') {
    const pot = slab(0.36, 0.28, 0.36, PAL.navy, 'ink-pot');
    sit(pot, 0.14);
    const mouth = slab(0.2, 0.04, 0.2, PAL.blot, 'ink-mouth');
    mouth.position.y = 0.3;
    const blot = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 20),
      new THREE.MeshLambertMaterial({
        color: PAL.blot,
        transparent: true,
        opacity: 0.9,
        map: inkBlot(),
      }),
    );
    blot.rotation.x = -Math.PI / 2;
    blot.position.y = 0.02;
    blot.scale.setScalar(0.04);
    blot.receiveShadow = true;
    parts.blot = blot;
    hinge = new THREE.Group();
    hinge.add(pot, mouth);
    root.add(hinge, blot);
  } else if (kind === 'stamp') {
    hinge = new THREE.Group();
    hinge.position.set(0, 0, 0.1);
    const handle = slab(0.16, 0.36, 0.16, PAL.kraft, 'stamp-h');
    handle.position.set(0, 0.26, -0.08);
    const die = slab(0.32, 0.1, 0.32, PAL.red, 'stamp-d');
    die.position.set(0, 0.05, -0.08);
    hinge.add(handle, die);
    root.add(hinge);
  } else if (kind === 'bell') {
    const foot = slab(0.3, 0.05, 0.3, PAL.kraftDeep, 'bell-foot');
    sit(foot, 0.025);
    const cup = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const panel = slab(0.12, 0.22, 0.02, PAL.bell, `bell-p-${i}`);
      panel.position.set(Math.sin((i / 6) * Math.PI * 2) * 0.1, 0.18, Math.cos((i / 6) * Math.PI * 2) * 0.1);
      panel.lookAt(0, 0.18, 0);
      cup.add(panel);
    }
    const clapper = slab(0.05, 0.1, 0.05, PAL.ink, 'clapper');
    clapper.position.y = 0.12;
    parts.cup = cup;
    root.add(foot, cup, clapper);
  } else if (kind === 'drawer') {
    const shell = slab(0.5, 0.28, 0.4, PAL.drawer, 'drawer-shell');
    shell.position.y = 0.16;
    const box = slab(0.42, 0.16, 0.28, PAL.manilla, 'drawer-box');
    box.position.set(0, 0.12, 0.04);
    const pull = slab(0.12, 0.04, 0.04, PAL.brass, 'drawer-pull');
    pull.position.set(0, 0.12, 0.2);
    box.add(pull);
    parts.box = box;
    root.add(shell, box);
  } else if (kind === 'tray') {
    const bed = slab(0.46, 0.05, 0.36, PAL.kraftDeep, 'tray-bed');
    sit(bed, 0.03);
    for (let i = 0; i < 3; i += 1) {
      const sheet = slab(0.36, 0.012, 0.26, i === 1 ? PAL.cream : PAL.stock, `sheet-${i}`);
      sheet.position.set(0, 0.07 + i * 0.016, 0);
      parts[`s${i}`] = sheet;
      root.add(sheet);
    }
    root.add(bed);
  } else if (kind === 'folder') {
    const card = slab(0.4, 0.05, 0.32, PAL.folder, 'folder');
    sit(card, 0.03);
    const tab = slab(0.14, 0.05, 0.08, '#a33b3b', 'tab');
    tab.position.set(-0.1, 0.08, -0.14);
    const flag = slab(0.22, 0.16, 0.02, '#a33b3b', 'void');
    flag.position.set(0.12, 0.2, 0);
    flag.scale.setScalar(0.01);
    parts.flag = flag;
    root.add(card, tab, flag);
  } else if (kind === 'cat') {
    const body = slab(0.28, 0.14, 0.4, PAL.cat, 'cat-body');
    body.position.set(0, 0.1, 0);
    const head = new THREE.Group();
    const skull = slab(0.2, 0.16, 0.18, PAL.cat, 'cat-head');
    skull.position.y = 0.08;
    const earL = slab(0.06, 0.08, 0.04, PAL.cat, 'earL');
    const earR = slab(0.06, 0.08, 0.04, PAL.cat, 'earR');
    earL.position.set(-0.06, 0.18, 0);
    earR.position.set(0.06, 0.18, 0);
    head.add(skull, earL, earR);
    head.position.set(0, 0.16, 0.16);
    const paw = slab(0.08, 0.05, 0.16, '#c9846a', 'paw');
    paw.position.set(0, 0.08, 0.28);
    parts.head = head;
    parts.paw = paw;
    const tail = slab(0.06, 0.06, 0.18, PAL.cat, 'tail');
    tail.position.set(0, 0.12, -0.26);
    tail.rotation.x = 0.6;
    root.add(body, head, paw, tail, nose('#5c3d28', 0, 0.22, 0.36));
  }
  return { root, hinge, parts };
}

function inkBlot(): THREE.CanvasTexture {
  return paperTexture('ink-blot', 256, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#1b2330';
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.55, size * 0.36, size * 0.28, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(size * 0.32, size * 0.42, size * 0.12, size * 0.1, 0.4, 0, Math.PI * 2);
    ctx.fill();
    cutBorder(ctx, size);
  });
}

export function buildBlock(kind: BlockKind): Rig {
  const root = new THREE.Group();
  if (kind === 'weight') {
    const a = slab(0.28, 0.06, 0.28, PAL.carbon, 'weight-a');
    const b = slab(0.2, 0.06, 0.2, '#bccbda', 'weight-b');
    sit(a, 0.03);
    b.position.y = 0.09;
    root.add(a, b);
  } else if (kind === 'books' || kind === 'ledgers') {
    for (let i = 0; i < 3; i += 1) {
      const book = slab(0.34, 0.06, 0.26, i === 2 ? PAL.green : PAL.drawer, `${kind}-${i}`);
      book.position.y = 0.04 + i * 0.065;
      book.rotation.y = (i - 1) * 0.04;
      root.add(book);
    }
  } else if (kind === 'inbox') {
    const bed = slab(0.4, 0.06, 0.3, PAL.kraftDeep, 'inbox');
    sit(bed, 0.03);
    const paper = slab(0.3, 0.02, 0.22, PAL.cream, 'inbox-paper');
    paper.position.y = 0.08;
    root.add(bed, paper);
  } else if (kind === 'stapler') {
    const base = slab(0.34, 0.06, 0.14, PAL.ink, 'stapler');
    sit(base, 0.03);
    const top = slab(0.3, 0.04, 0.1, '#4d5d70', 'stapler-top');
    top.position.set(0, 0.1, -0.02);
    root.add(base, top);
  } else {
    const pot = slab(0.18, 0.1, 0.18, PAL.red, 'fern-pot');
    sit(pot, 0.05);
    for (let i = 0; i < 4; i += 1) {
      const leaf = slab(0.1, 0.16, 0.02, PAL.leaf, `fern-${i}`);
      leaf.position.set(Math.sin(i) * 0.04, 0.18, Math.cos(i) * 0.04);
      leaf.rotation.z = (i - 1.5) * 0.3;
      leaf.rotation.x = -0.4;
      root.add(leaf);
    }
    root.add(pot);
  }
  return { root, parts: {} };
}

export function ghostify(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const ghosts = mats.map((mat) => {
      const next = mat.clone();
      const lamb = next as THREE.MeshLambertMaterial;
      lamb.transparent = true;
      lamb.opacity = 0.45;
      lamb.depthWrite = false;
      return next;
    });
    mesh.material = ghosts.length === 1 ? ghosts[0] : ghosts;
    mesh.castShadow = false;
  });
}

export function contactDisc(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 16),
    new THREE.MeshBasicMaterial({
      color: '#5a3214',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.008;
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  return mesh;
}
