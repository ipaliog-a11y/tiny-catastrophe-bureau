import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { Dir } from '../sim/dirs.ts';
import type { Cue, Level, Placement, PropKind } from '../sim/types.ts';
import {
  PAL,
  buildBlock,
  buildCrank,
  buildFixture,
  buildProp,
  contactDisc,
  edgeHex,
  ghostify,
  lambert,
  slab,
  type Rig,
} from './paper.ts';
import { spring01 } from './spring.ts';
import { cutBorder, fiberOnly, hashSeed, paperTexture } from './textures.ts';

export const CELL = 0.86;
export const SURFACE = 0.5;

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uBlur: { value: 4.5 },
    uFocus: { value: 0.46 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uBlur;
    uniform float uFocus;
    varying vec2 vUv;
    void main() {
      float d = abs(vUv.y - uFocus);
      float coc = smoothstep(0.18, 0.58, d) * uBlur;
      vec4 col = vec4(0.0);
      float wsum = 0.0;
      for (int i = -5; i <= 5; i++) {
        float fi = float(i);
        float w = 1.0 - abs(fi) / 6.0;
        vec2 off = vec2(fi * coc * 0.32 / uRes.x, fi * coc / uRes.y);
        col += texture2D(tDiffuse, vUv + off) * w;
        wsum += w;
      }
      col /= wsum;
      float luma = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
      col.rgb += vec3(0.22, 0.09, 0.03) * 0.07 * (1.0 - smoothstep(0.0, 0.32, luma));
      gl_FragColor = col;
    }
  `,
};

interface Actor {
  id: string;
  bucket: 'prop' | 'fixture' | 'block' | 'crank';
  kind: string;
  x: number;
  y: number;
  dir: Dir;
  rig: Rig;
}

export function cellWorld(x: number, y: number, cols: number, rows: number): { x: number; z: number } {
  return {
    x: (x - (cols - 1) / 2) * CELL,
    z: (y - (rows - 1) / 2) * CELL,
  };
}

/** Local +Z is south, toward the clerk, when yaw is 0. */
export function dirToYaw(dir: Dir): number {
  return [Math.PI, -Math.PI / 2, 0, Math.PI / 2][dir];
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly world = new THREE.Group();
  private readonly canvas: HTMLCanvasElement;
  private readonly composer: EffectComposer;
  private readonly grade: ShaderPass;
  private readonly clock = new THREE.Clock();
  private actors = new Map<string, Actor>();
  private cues: Cue[] = [];
  private selectedId: string | null = null;
  private cursor: THREE.Mesh | null = null;
  private ghost: THREE.Group | null = null;
  private ghostKind: PropKind | null = null;
  private tutorialMark: THREE.Mesh | null = null;
  private readonly key: THREE.DirectionalLight;
  private reduced = false;
  private cols = 8;
  private rows = 5;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setClearColor(0xe7d7bc, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(28, 1, 0.05, 80);
    this.scene.add(this.camera);
    this.scene.add(this.world);

    const hemi = new THREE.HemisphereLight(0xfff0da, 0xb07848, 0.48);
    this.scene.add(hemi);
    this.key = new THREE.DirectionalLight(0xffdcb2, 2.7);
    this.key.position.set(-5.2, 8.4, 4.4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 0.5;
    this.key.shadow.camera.far = 28;
    this.key.shadow.camera.left = -7;
    this.key.shadow.camera.right = 7;
    this.key.shadow.camera.top = 7;
    this.key.shadow.camera.bottom = -7;
    this.key.shadow.bias = -0.00035;
    this.key.shadow.normalBias = 0.03;
    this.scene.add(this.key);
    const fill = new THREE.DirectionalLight(0xf2dcc2, 0.72);
    fill.position.set(3.2, 5.5, 6.5);
    this.scene.add(fill);
    const lamp = new THREE.PointLight(0xffb070, 0.55, 7, 1);
    lamp.position.set(3.4, 1.7, -1.2);
    this.scene.add(lamp);

    this.addRoomDressing();
    this.addForegroundScraps();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    const blur = this.grade.uniforms.uBlur;
    if (blur) blur.value = reduced ? 0 : 4.5;
    const map = reduced || window.innerWidth < 800 ? 1024 : 2048;
    this.key.shadow.mapSize.set(map, map);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
  }

  setLevel(level: Level): void {
    this.cols = level.cols;
    this.rows = level.rows;
    this.cues = [];
    this.clearWorld();
    this.buildDesk(level);
    this.addActor('crank', 'crank', 'crank', level.crank.x, level.crank.y, level.crank.dir, buildCrank());
    for (const fixture of level.fixtures) {
      this.addActor(fixture.id, 'fixture', fixture.kind, fixture.x, fixture.y, fixture.dir, buildFixture(fixture.kind));
    }
    for (const block of level.blocks) {
      const id = `block-${block.x}-${block.y}`;
      this.addActor(id, 'block', block.kind, block.x, block.y, 0, buildBlock(block.kind));
    }
    this.cursor = new THREE.Mesh(
      new THREE.RingGeometry(CELL * 0.28, CELL * 0.42, 4),
      new THREE.MeshBasicMaterial({ color: '#f6ead2', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.cursor.rotation.x = -Math.PI / 2;
    this.cursor.rotation.z = Math.PI / 4;
    this.cursor.position.y = SURFACE + 0.02;
    this.world.add(this.cursor);
    this.tutorialMark = new THREE.Mesh(
      new THREE.RingGeometry(CELL * 0.28, CELL * 0.4, 4),
      new THREE.MeshBasicMaterial({ color: '#b55245', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.tutorialMark.rotation.x = -Math.PI / 2;
    this.tutorialMark.rotation.z = Math.PI / 4;
    this.tutorialMark.position.y = SURFACE + 0.025;
    this.world.add(this.tutorialMark);
  }

  setProps(placements: readonly Placement[], selectedId: string | null): void {
    this.selectedId = selectedId;
    for (const [id, actor] of this.actors) {
      if (actor.bucket !== 'prop') continue;
      this.world.remove(actor.rig.root);
      this.actors.delete(id);
    }
    for (const placement of placements) {
      const rig = buildProp(placement.kind, hashSeed(placement.id));
      this.addActor(placement.id, 'prop', placement.kind, placement.x, placement.y, placement.dir, rig);
    }
  }

  setCues(cues: readonly Cue[]): void {
    this.cues = [...cues];
  }

  setCursor(cell: { x: number; y: number } | null, tone: 'open' | 'own' | 'stop' | 'none'): void {
    if (!this.cursor) return;
    if (!cell || tone === 'none') {
      (this.cursor.material as THREE.MeshBasicMaterial).opacity = 0;
      return;
    }
    const at = cellWorld(cell.x, cell.y, this.cols, this.rows);
    this.cursor.position.x = at.x;
    this.cursor.position.z = at.z;
    const mat = this.cursor.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.9;
    mat.color.set(tone === 'stop' ? '#c47a6a' : tone === 'own' ? '#e0bc68' : '#f4ead4');
  }

  setTutorialCell(cell: { x: number; y: number } | null): void {
    if (!this.tutorialMark) return;
    const mat = this.tutorialMark.material as THREE.MeshBasicMaterial;
    if (!cell) {
      mat.opacity = 0;
      return;
    }
    const at = cellWorld(cell.x, cell.y, this.cols, this.rows);
    this.tutorialMark.position.x = at.x;
    this.tutorialMark.position.z = at.z;
    mat.opacity = 0.95;
  }

  setGhost(kind: PropKind | null, cell: { x: number; y: number } | null, dir: Dir): void {
    if (!kind || !cell) {
      if (this.ghost) this.ghost.visible = false;
      return;
    }
    if (!this.ghost || this.ghostKind !== kind) {
      if (this.ghost) this.world.remove(this.ghost);
      const rig = buildProp(kind, 99);
      ghostify(rig.root);
      this.ghost = rig.root;
      this.ghostKind = kind;
      this.world.add(this.ghost);
    }
    const at = cellWorld(cell.x, cell.y, this.cols, this.rows);
    this.ghost.visible = true;
    this.ghost.position.set(at.x, SURFACE, at.z);
    this.ghost.rotation.y = dirToYaw(dir);
  }

  apply(ticks: number): void {
    const reduced = this.reduced;
    for (const actor of this.actors.values()) {
      const at = cellWorld(actor.x, actor.y, this.cols, this.rows);
      actor.rig.root.position.set(at.x, SURFACE, at.z);
      actor.rig.root.rotation.y = dirToYaw(actor.dir);
      actor.rig.root.rotation.x = 0;
      actor.rig.root.rotation.z = ((hashSeed(actor.id) % 5) - 2) * 0.01;
      actor.rig.root.scale.setScalar(1);
      if (actor.rig.hinge) {
        actor.rig.hinge.rotation.x = 0;
        actor.rig.hinge.rotation.z = 0;
      }
      if (actor.rig.spin) actor.rig.spin.rotation.y = 0;
      if (actor.bucket === 'fixture') this.restFixture(actor);

      if (actor.bucket === 'crank') {
        const started = this.cues.some((cue) => cue.kind === 'crank');
        const age = started ? Math.max(0, ticks) : -1;
        if (actor.rig.hinge && age >= 0) {
          actor.rig.hinge.rotation.x = spring01(age * 0.85, reduced) * 0.9;
        }
      } else if (actor.bucket === 'prop') {
        this.poseProp(actor, ticks, reduced);
      } else if (actor.bucket === 'fixture') {
        this.poseFixture(actor, ticks, reduced);
      }
      if (actor.id === this.selectedId) actor.rig.root.position.y += 0.07;
    }
  }

  pick(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SURFACE);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    const x = Math.round(hit.x / CELL + (this.cols - 1) / 2);
    const y = Math.round(hit.z / CELL + (this.rows - 1) / 2);
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return null;
    return { x, y };
  }

  project(x: number, y: number): { x: number; y: number } | null {
    const at = cellWorld(x, y, this.cols, this.rows);
    const v = new THREE.Vector3(at.x, SURFACE + 0.2, at.z).project(this.camera);
    if (v.z > 1) return null;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  resize(width: number, height: number): void {
    if (width < 2 || height < 2) return;
    const ratio = Math.min(window.devicePixelRatio || 1, width < 800 ? 1.5 : 1.75);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    const res = this.grade.uniforms.uRes;
    if (res) res.value.set(width * ratio, height * ratio);
  }

  render(): void {
    const t = this.clock.getElapsedTime();
    this.frameCamera(t);
    if (this.tutorialMark && !this.reduced) {
      const s = 1 + Math.sin(t * 3) * 0.04;
      this.tutorialMark.scale.set(s, s, s);
    }
    this.composer.render();
  }

  private frameCamera(t: number): void {
    const aspect = this.camera.aspect || 1;
    const pitch = (46 * Math.PI) / 180;
    const halfW = (this.cols * CELL) / 2 + 1.35;
    const halfD = (this.rows * CELL) / 2 + 1.55;
    const vFov = (28 * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const dist = Math.max(halfW / Math.tan(hFov / 2), halfD / Math.tan(vFov / 2)) * 1.16;
    const bob = this.reduced ? 0 : Math.sin(t * 0.55) * 0.03;
    const sway = this.reduced ? 0 : Math.sin(t * 0.22) * 0.05;
    this.camera.fov = 28;
    this.camera.position.set(-0.42 + sway, Math.sin(pitch) * dist + bob, Math.cos(pitch) * dist);
    this.camera.lookAt(0.05, 0.15, -0.05);
    this.camera.updateProjectionMatrix();
  }

  private poseProp(actor: Actor, ticks: number, reduced: boolean): void {
    const fall = this.cues.find((cue) => cue.kind === 'fall' && cue.id === actor.id);
    if (fall && actor.rig.hinge && ticks >= fall.t) {
      actor.rig.hinge.rotation.x = Math.min(spring01((ticks - fall.t) * 0.7, reduced), reduced ? 1 : 1.08) * 1.15;
    }
    const split = this.cues.find((cue) => cue.kind === 'split' && cue.id === actor.id);
    if (split && ticks >= split.t) {
      const s = 1 + Math.min(spring01(ticks - split.t, reduced), 1.2) * 0.06;
      actor.rig.root.scale.setScalar(s);
    } else actor.rig.root.scale.setScalar(1);
    const flip = this.cues.find((cue) => cue.kind === 'flip' && cue.id === actor.id);
    if (flip && flip.kind === 'flip' && actor.rig.hinge && ticks >= flip.t) {
      const amp = flip.ok ? -0.7 : 0.28;
      actor.rig.hinge.rotation.x = spring01((ticks - flip.t) * 0.8, reduced) * amp;
    }
    const blow = this.cues.find((cue) => cue.kind === 'blow' && cue.id === actor.id);
    if (blow && actor.rig.spin && ticks >= blow.t) {
      const age = ticks - blow.t;
      actor.rig.spin.rotation.y = reduced ? 0.7 : age * 8 * Math.exp(-Math.max(0, age - 4) * 0.35);
    }
    if (actor.kind === 'marble' || actor.kind === 'plane') this.poseMover(actor, ticks, reduced);
  }

  private poseMover(actor: Actor, ticks: number, reduced: boolean): void {
    const marks = this.cues.filter(
      (cue) =>
        (cue.kind === 'roll' || cue.kind === 'fly' || cue.kind === 'off') && cue.id === actor.id,
    );
    if (marks.length === 0 || marks[0].t > ticks) return;
    let prev = marks[0];
    let next: Cue | null = null;
    for (const mark of marks) {
      if (mark.t <= ticks) prev = mark;
      else {
        next = mark;
        break;
      }
    }
    const a = markPos(prev, this.cols, this.rows);
    let x = a.x;
    let z = a.z;
    let y = SURFACE + (actor.kind === 'plane' ? 0.12 : 0);
    if (next && next.t > prev.t) {
      const u = Math.min(1, (ticks - prev.t) / (next.t - prev.t));
      const eased = u * u * (3 - 2 * u);
      const b = markPos(next, this.cols, this.rows);
      x = a.x + (b.x - a.x) * eased;
      z = a.z + (b.z - a.z) * eased;
      if (!reduced) y += Math.sin(eased * Math.PI) * (actor.kind === 'plane' ? 0.28 : 0.1);
    }
    const off = marks.find((mark) => mark.kind === 'off' && mark.t <= ticks);
    if (off) {
      const age = ticks - off.t;
      y -= spring01(age, reduced) * 1.4;
    }
    actor.rig.root.position.set(x, y, z);
    const facing = prev.kind === 'off' ? actor.dir : 'dir' in prev ? prev.dir : actor.dir;
    actor.rig.root.rotation.y = dirToYaw(facing);
    if (actor.kind === 'marble' && actor.rig.parts.bead) {
      actor.rig.parts.bead.rotation.x = ticks * (reduced ? 0 : 2.2);
    }
  }

  private restFixture(actor: Actor): void {
    if (actor.kind === 'drawer' && actor.rig.parts.box) actor.rig.parts.box.position.z = 0.04;
    if (actor.kind === 'tray') {
      for (let i = 0; i < 3; i += 1) {
        const sheet = actor.rig.parts[`s${i}`];
        if (!sheet) continue;
        sheet.position.set(0, 0.07 + i * 0.016, 0);
        sheet.rotation.y = 0;
      }
    }
    if (actor.kind === 'folder' && actor.rig.parts.flag) actor.rig.parts.flag.scale.setScalar(0.01);
    if (actor.kind === 'cat') {
      if (actor.rig.parts.head) actor.rig.parts.head.rotation.x = -0.55;
      if (actor.rig.parts.paw) {
        actor.rig.parts.paw.position.z = 0.28;
        actor.rig.parts.paw.rotation.x = 0;
      }
    }
    if (actor.kind === 'inkwell' && actor.rig.parts.blot) actor.rig.parts.blot.scale.setScalar(0.04);
    if (actor.kind === 'bell' && actor.rig.parts.cup) actor.rig.parts.cup.rotation.z = 0;
  }

  private poseFixture(actor: Actor, ticks: number, reduced: boolean): void {
    const hit = this.cues.find((cue) => cue.kind === 'hit' && cue.id === actor.id);
    if (!hit || ticks < hit.t) return;
    const age = ticks - hit.t;
    const k = spring01(age * 0.65, reduced);
    if (actor.kind === 'inkwell') {
      if (actor.rig.hinge) actor.rig.hinge.rotation.z = k * 0.7;
      const blot = actor.rig.parts.blot;
      if (blot) blot.scale.setScalar(0.05 + k * 1.35);
    } else if (actor.kind === 'stamp' && actor.rig.hinge) {
      actor.rig.hinge.rotation.x = Math.min(k, reduced ? 1 : 1.05) * 1.2;
    } else if (actor.kind === 'bell' && actor.rig.parts.cup) {
      const ring = reduced ? 0 : Math.sin(age * 26) * Math.exp(-age * 0.55) * 0.22;
      actor.rig.parts.cup.rotation.z = ring;
    } else if (actor.kind === 'drawer' && actor.rig.parts.box) {
      actor.rig.parts.box.position.z = 0.04 + k * 0.32;
    } else if (actor.kind === 'tray') {
      const sheets = [actor.rig.parts.s0, actor.rig.parts.s1, actor.rig.parts.s2];
      sheets.forEach((sheet, i) => {
        if (!sheet) return;
        const spill = k * (0.18 + i * 0.06);
        sheet.position.x = (i - 1) * spill;
        sheet.position.z = spill * (i === 1 ? -0.4 : 0.5);
        sheet.rotation.y = (i - 1) * k * 0.4;
      });
    } else if (actor.kind === 'folder') {
      actor.rig.root.position.y = SURFACE + k * 0.12;
      const flag = actor.rig.parts.flag;
      if (flag) flag.scale.setScalar(Math.max(0.01, k));
    } else if (actor.kind === 'cat') {
      const head = actor.rig.parts.head;
      const paw = actor.rig.parts.paw;
      if (head) head.rotation.x = -0.4 + k * 0.5;
      if (paw) {
        paw.position.z = 0.28 + k * 0.16;
        paw.rotation.x = -k * 0.6;
      }
    }
  }

  private addActor(id: string, bucket: Actor['bucket'], kind: string, x: number, y: number, dir: Dir, rig: Rig): void {
    const actor: Actor = { id, bucket, kind, x, y, dir, rig };
    rig.root.add(contactDisc());
    this.actors.set(id, actor);
    this.world.add(rig.root);
  }

  private clearWorld(): void {
    for (const actor of this.actors.values()) this.world.remove(actor.rig.root);
    this.actors.clear();
    if (this.cursor) this.world.remove(this.cursor);
    if (this.tutorialMark) this.world.remove(this.tutorialMark);
    if (this.ghost) this.world.remove(this.ghost);
    this.ghost = null;
    this.ghostKind = null;
    const desk = this.world.getObjectByName('desk');
    if (desk) this.world.remove(desk);
  }

  private buildDesk(level: Level): void {
    const desk = new THREE.Group();
    desk.name = 'desk';
    const w = level.cols * CELL + 2.4;
    const d = level.rows * CELL + 2.2;
    const base = slab(w, 0.34, d, PAL.kraft, 'desk-base');
    base.position.y = 0.17;
    const top = slab(w - 0.2, 0.06, d - 0.15, '#d8c097', 'desk-top');
    top.position.y = SURFACE - 0.04;
    const blotter = new THREE.Mesh(new THREE.PlaneGeometry(level.cols * CELL, level.rows * CELL), blotterMaterial(level));
    blotter.rotation.x = -Math.PI / 2;
    blotter.position.y = SURFACE + 0.012;
    blotter.receiveShadow = true;
    const name = signCard('CLERK ON DUTY', 1.6, 0.36, PAL.cream, PAL.navy);
    name.rotation.x = -Math.PI / 2;
    name.position.set(0, SURFACE + 0.03, d * 0.5 - 0.42);
    desk.add(base, top, blotter, name);
    this.world.add(desk);
  }

  private addRoomDressing(): void {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      lambert('#e6dcc4', fiberOnly('#e6dcc4'), 11),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wall = slab(18, 3.3, 0.12, '#eadcc4', 'wall');
    wall.position.set(0, 1.65, -4.6);
    this.scene.add(wall);

    const window = signCard('', 1.8, 1.15, '#f3e2c0', '#f3e2c0');
    paintWindow(window);
    window.position.set(-1.6, 2.05, -4.5);
    this.scene.add(window);

    const clock = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 24),
      lambert(PAL.cream, clockTexture(), 5),
    );
    clock.position.set(1.7, 2.25, -4.5);
    this.scene.add(clock);

    const plaque = signCard('MINOR DISASTERS', 2.4, 0.38, PAL.navy, PAL.cream);
    plaque.position.set(0.1, 2.85, -4.48);
    this.scene.add(plaque);

    const cabinet = slab(0.9, 0.7, 0.46, PAL.drawer, 'cabinet');
    cabinet.position.set(-3.85, SURFACE + 0.35, -2.55);
    this.scene.add(cabinet);
    for (let i = 0; i < 3; i += 1) {
      const file = slab(0.07, 0.32, 0.22, i === 1 ? '#a33b3b' : PAL.folder, `file-${i}`);
      file.position.set(-3.85 + (i - 1) * 0.14, SURFACE + 0.55, -2.4);
      this.scene.add(file);
    }

    const shade = slab(0.62, 0.22, 0.62, PAL.manilla, 'shade');
    shade.position.set(3.85, SURFACE + 1.15, -2.45);
    const stem = slab(0.08, 0.9, 0.08, PAL.kraftDeep, 'stem');
    stem.position.set(3.85, SURFACE + 0.5, -2.45);
    this.scene.add(shade, stem);
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.08),
      new THREE.MeshLambertMaterial({ color: '#ffc45a', emissive: '#ffc45a', emissiveIntensity: 0.35 }),
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.set(3.85, SURFACE + 1.02, -2.45);
    this.scene.add(glow);

    const pot = slab(0.36, 0.22, 0.36, PAL.red, 'plant-pot');
    pot.position.set(3.55, SURFACE + 0.12, 2.35);
    this.scene.add(pot);
    for (let i = 0; i < 5; i += 1) {
      const leaf = slab(0.18, 0.42, 0.03, PAL.leaf, `leaf-${i}`);
      leaf.position.set(3.55 + Math.sin(i * 1.3) * 0.08, SURFACE + 0.42, 2.35 + Math.cos(i) * 0.05);
      leaf.rotation.z = (i - 2) * 0.18;
      leaf.rotation.y = i * 0.5;
      this.scene.add(leaf);
    }
  }

  private addForegroundScraps(): void {
    const left = slab(0.9, 0.02, 0.55, PAL.cream, 'scrap-l');
    left.position.set(-0.7, -0.42, -1.15);
    left.rotation.x = -0.4;
    left.rotation.z = 0.2;
    const right = slab(0.7, 0.02, 0.4, PAL.manilla, 'scrap-r');
    right.position.set(0.75, -0.48, -1.05);
    right.rotation.z = -0.25;
    left.castShadow = false;
    right.castShadow = false;
    this.camera.add(left, right);
  }
}

function markPos(cue: Cue, cols: number, rows: number): { x: number; z: number } {
  if (cue.kind === 'roll' || cue.kind === 'fly' || cue.kind === 'off') {
    return cellWorld(cue.x, cue.y, cols, rows);
  }
  return { x: 0, z: 0 };
}

function blotterMaterial(level: Level): THREE.MeshLambertMaterial {
  const size = 1024;
  const map = paperTexture(`blotter-${level.id}-${level.cols}x${level.rows}`, size, (ctx, s) => {
    ctx.fillStyle = '#e4e1cb';
    ctx.fillRect(0, 0, s, s);
    const cw = s / level.cols;
    const ch = s / level.rows;
    for (let y = 0; y < level.rows; y += 1) {
      for (let x = 0; x < level.cols; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? 'rgba(255,250,240,0.28)' : 'rgba(90,70,40,0.04)';
        ctx.fillRect(x * cw + 2, y * ch + 2, cw - 4, ch - 4);
        ctx.strokeStyle = 'rgba(90, 60, 30, 0.18)';
        ctx.strokeRect(x * cw + 6, y * ch + 6, cw - 12, ch - 12);
      }
    }
    ctx.fillStyle = '#6b4e32';
    ctx.font = `600 ${Math.floor(s / 28)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('WINDOW', s / 2, s * 0.055);
    ctx.fillText('CLERK', s / 2, s * 0.985);
    cutBorder(ctx, s);
  });
  return lambert('#e4e1cb', map, 8);
}

function signCard(text: string, w: number, h: number, paper: string, ink: string): THREE.Mesh {
  const map = paperTexture(`sign-${text}-${paper}`, 512, (ctx, s) => {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = ink;
    ctx.font = `700 ${Math.floor(s / 10)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (text) ctx.fillText(text, s / 2, s / 2);
    cutBorder(ctx, s);
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), [
    lambert(edgeHex(paper), undefined, 1),
    lambert(edgeHex(paper), undefined, 1),
    lambert(edgeHex(paper), undefined, 1),
    lambert(edgeHex(paper), undefined, 1),
    lambert('#ffffff', map, 2),
    lambert(paper, fiberOnly(paper), 2),
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function paintWindow(mesh: THREE.Mesh): void {
  const map = paperTexture('window-panes', 512, (ctx, s) => {
    ctx.fillStyle = '#f6e7c8';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#f8d48a';
    const panes = 2;
    const gap = s * 0.08;
    const pw = (s - gap * 3) / panes;
    for (let y = 0; y < panes; y += 1) {
      for (let x = 0; x < panes; x += 1) {
        ctx.fillRect(gap + x * (pw + gap), gap + y * (pw + gap), pw, pw);
      }
    }
    ctx.strokeStyle = '#6b4e32';
    ctx.lineWidth = 16;
    ctx.strokeRect(20, 20, s - 40, s - 40);
  });
  const mats = mesh.material as THREE.MeshLambertMaterial[];
  mats[4].map = map;
  mats[4].color.set('#ffffff');
  mats[4].emissive = new THREE.Color('#ffc45a');
  mats[4].emissiveIntensity = 0.28;
}

function clockTexture(): THREE.CanvasTexture {
  return paperTexture('clock-1012', 256, (ctx, s) => {
    ctx.fillStyle = '#f7f1e4';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#6b4e32';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#314863';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(s / 2, s / 2);
    ctx.lineTo(s * 0.5, s * 0.28);
    ctx.moveTo(s / 2, s / 2);
    ctx.lineTo(s * 0.68, s * 0.58);
    ctx.stroke();
    cutBorder(ctx, s);
  });
}
