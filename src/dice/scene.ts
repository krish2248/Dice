// 3D dice with real physics — but the RESULT is always decided by the fair RNG.
//
// How: before anything is drawn we run the whole physics simulation silently (cannon-es),
// recording every die's position/rotation per frame. When the dice have settled we look at
// which face of each die ended up on top (for a d4: which vertex points up). We then print
// the number the RNG chose on THAT face (swapping it with wherever that number was), and
// play the recorded motion back. The tumble is real physics; the number is the fair one.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { noise, tone, prefersReducedMotion } from '../kit/kit';

export type Table = 'felt' | 'stone' | 'wood' | 'neon';
export type Material = 'resin' | 'metal' | 'glow';
export const PHYSICAL_SIDES = [4, 6, 8, 10, 12, 20];

interface Shape {
  verts: THREE.Vector3[];
  faces: number[][]; // polygon faces (indices into verts), CCW from outside
}

// ---------------------------------------------------------------- shapes
function fromThree(geo: THREE.BufferGeometry): Shape {
  const g = geo.toNonIndexed();
  const pos = g.getAttribute('position');
  const verts: THREE.Vector3[] = [];
  const idx = (v: THREE.Vector3) => {
    let i = verts.findIndex((u) => u.distanceToSquared(v) < 1e-6);
    if (i < 0) i = verts.push(v.clone()) - 1;
    return i;
  };
  const tris: number[][] = [];
  for (let i = 0; i < pos.count; i += 3) {
    tris.push([0, 1, 2].map((k) => idx(new THREE.Vector3(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)))));
  }
  // merge coplanar triangles into polygon faces
  const normal = (t: number[]) => new THREE.Vector3().subVectors(verts[t[1]], verts[t[0]]).cross(new THREE.Vector3().subVectors(verts[t[2]], verts[t[0]])).normalize();
  const groups: { n: THREE.Vector3; tris: number[][] }[] = [];
  for (const t of tris) {
    const n = normal(t);
    const g2 = groups.find((x) => x.n.dot(n) > 0.999);
    if (g2) g2.tris.push(t);
    else groups.push({ n, tris: [t] });
  }
  const faces = groups.map(({ n, tris: ts }) => {
    const ids = [...new Set(ts.flat())];
    const c = ids.reduce((a, i) => a.add(verts[i]), new THREE.Vector3()).multiplyScalar(1 / ids.length);
    const u = new THREE.Vector3().subVectors(verts[ids[0]], c).normalize();
    const w = new THREE.Vector3().crossVectors(n, u);
    return ids.sort((a, b) => {
      const pa = new THREE.Vector3().subVectors(verts[a], c);
      const pb = new THREE.Vector3().subVectors(verts[b], c);
      return Math.atan2(pa.dot(w), pa.dot(u)) - Math.atan2(pb.dot(w), pb.dot(u));
    });
  });
  return { verts, faces };
}

function d10(): Shape {
  // pentagonal trapezohedron: two apexes + a zig-zag ring of 10 vertices
  const verts: THREE.Vector3[] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0)];
  const h = 0.10557280900008409; // ring height that makes every kite face exactly planar
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI * 2) / 10;
    verts.push(new THREE.Vector3(Math.cos(a), i % 2 ? -h : h, Math.sin(a)));
  }
  const r = (i: number) => 2 + (i % 10);
  const faces: number[][] = [];
  for (let i = 0; i < 10; i += 2) faces.push([0, r(i + 2), r(i + 1), r(i)]);
  for (let i = 1; i < 10; i += 2) faces.push([1, r(i), r(i + 1), r(i + 2)]);
  return { verts, faces };
}

/** Make every face wind counter-clockwise seen from outside (required by cannon-es). */
function orient(sh: Shape): Shape {
  const centre = sh.verts.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / sh.verts.length);
  sh.faces = sh.faces.map((f) => {
    const c = f.reduce((a, i) => a.add(sh.verts[i]), new THREE.Vector3()).multiplyScalar(1 / f.length);
    const n = new THREE.Vector3().subVectors(sh.verts[f[1]], sh.verts[f[0]]).cross(new THREE.Vector3().subVectors(sh.verts[f[2]], sh.verts[f[0]]));
    return n.dot(c.sub(centre)) < 0 ? [...f].reverse() : f;
  });
  return sh;
}

const SHAPES: Record<number, () => Shape> = {
  4: () => orient(fromThree(new THREE.TetrahedronGeometry(1.25))),
  6: () => orient(fromThree(new THREE.BoxGeometry(1.45, 1.45, 1.45))),
  8: () => orient(fromThree(new THREE.OctahedronGeometry(1.2))),
  10: () => orient(d10()),
  12: () => orient(fromThree(new THREE.DodecahedronGeometry(1.15))),
  20: () => orient(fromThree(new THREE.IcosahedronGeometry(1.2))),
};

// ---------------------------------------------------------------- labels
function labelTexture(text: string, color: string, size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.font = `800 ${size * (text.length > 2 ? 0.42 : 0.6)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, size / 2, size / 2 + size * 0.04);
  if (text === '6' || text === '9') g.fillRect(size * 0.3, size * 0.84, size * 0.4, size * 0.06); // underline 6/9
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- the scene
interface Frame {
  p: Float32Array; // xyz per die
  q: Float32Array; // xyzw per die
}

export interface DieSpec {
  sides: number; // physical: 4,6,8,10,12,20 (d% = two d10: tens + units)
  value: number; // the fair result to show (for tens die: 0..90 step 10)
  tens?: boolean;
}

export class DiceScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private table!: THREE.Mesh;
  private meshes: THREE.Object3D[] = [];
  private raf = 0;
  table_: Table = 'felt';
  material: Material = 'resin';
  color = '#c0392b';

  static supported(): boolean {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.append(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.set(0, 17, 9);
    this.camera.lookAt(0, 0, 0.6);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x222233, 0.9);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-6, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
    this.scene.add(sun);
    this.table = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial());
    this.table.rotation.x = -Math.PI / 2;
    this.table.receiveShadow = true;
    this.scene.add(this.table);
    this.setTable('felt');
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the tray in view on narrow screens
    this.camera.position.set(0, w / h < 1 ? 20 : 13.5, w / h < 1 ? 9 : 7);
    this.camera.lookAt(0, 0, 0.6);
    this.camera.updateProjectionMatrix();
    this.render();
  }

  setTable(t: Table): void {
    this.table_ = t;
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    const palettes: Record<Table, [string, string]> = { felt: ['#0f5132', '#0b3d26'], stone: ['#5b5f66', '#3e4248'], wood: ['#7a4a24', '#5c3519'], neon: ['#07040f', '#120a28'] };
    const [a, b] = palettes[t];
    g.fillStyle = a;
    g.fillRect(0, 0, 512, 512);
    const rnd = (n: number) => Math.random() * n;
    if (t === 'wood') for (let y = 0; y < 512; y += 64) {
      g.fillStyle = y % 128 ? a : b;
      g.fillRect(0, y, 512, 62);
      g.strokeStyle = 'rgba(0,0,0,.25)';
      for (let k = 0; k < 6; k++) {
        g.beginPath();
        g.moveTo(0, y + rnd(60));
        g.bezierCurveTo(170, y + rnd(60), 340, y + rnd(60), 512, y + rnd(60));
        g.stroke();
      }
    } else if (t === 'neon') {
      g.strokeStyle = '#ff3fd1';
      g.lineWidth = 2;
      for (let k = 0; k <= 512; k += 64) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k, 512);
        g.moveTo(0, k);
        g.lineTo(512, k);
        g.stroke();
      }
    } else for (let k = 0; k < 9000; k++) {
      g.fillStyle = Math.random() < 0.5 ? b : 'rgba(255,255,255,0.04)';
      g.fillRect(rnd(512), rnd(512), t === 'stone' ? 3 : 1.5, t === 'stone' ? 3 : 1.5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = this.table.material as THREE.MeshStandardMaterial;
    m.map = tex;
    m.roughness = t === 'stone' ? 0.85 : t === 'neon' ? 0.4 : 0.95;
    m.emissive = new THREE.Color(t === 'neon' ? '#2a0a3a' : '#000000');
    m.needsUpdate = true;
    this.scene.background = new THREE.Color(b);
    this.render();
  }

  private dieMaterial(): THREE.Material {
    const col = new THREE.Color(this.color);
    if (this.material === 'metal') return new THREE.MeshStandardMaterial({ color: col, metalness: 0.9, roughness: 0.28 });
    if (this.material === 'glow') return new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, roughness: 0.3 });
    return new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12, transmission: 0.0 });
  }

  private buildMesh(shape: Shape, labels: string[], sides: number): THREE.Object3D {
    const geo = new THREE.BufferGeometry();
    const pos: number[] = [];
    for (const f of shape.faces) for (let k = 1; k < f.length - 1; k++) for (const i of [f[0], f[k], f[k + 1]]) pos.push(shape.verts[i].x, shape.verts[i].y, shape.verts[i].z);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const group = new THREE.Group();
    const body = new THREE.Mesh(geo, this.dieMaterial());
    body.castShadow = true;
    group.add(body);
    const ink = this.material === 'metal' ? '#111111' : '#ffffff';
    const addLabel = (text: string, at: THREE.Vector3, normal: THREE.Vector3, size: number, up?: THREE.Vector3) => {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: labelTexture(text, ink), transparent: true, depthWrite: false }));
      plane.position.copy(at).addScaledVector(normal, 0.012);
      plane.lookAt(at.clone().add(normal));
      if (up) {
        // rotate in-plane so the glyph points towards `up`
        const m = new THREE.Matrix4().lookAt(at.clone().add(normal), at, up);
        plane.quaternion.setFromRotationMatrix(m);
      }
      group.add(plane);
    };
    if (sides === 4) {
      // d4: each vertex has a value; every face shows its three vertex values near the corners
      shape.faces.forEach((f) => {
        const c = f.reduce((a, i) => a.add(shape.verts[i]), new THREE.Vector3()).multiplyScalar(1 / f.length);
        const n = new THREE.Vector3().subVectors(shape.verts[f[1]], shape.verts[f[0]]).cross(new THREE.Vector3().subVectors(shape.verts[f[2]], shape.verts[f[0]])).normalize();
        for (const vi of f) {
          const at = c.clone().lerp(shape.verts[vi], 0.52);
          addLabel(labels[vi], at, n, 0.42, new THREE.Vector3().subVectors(shape.verts[vi], c));
        }
      });
    } else
      shape.faces.forEach((f, fi) => {
        const c = f.reduce((a, i) => a.add(shape.verts[i]), new THREE.Vector3()).multiplyScalar(1 / f.length);
        const n = new THREE.Vector3().subVectors(shape.verts[f[1]], shape.verts[f[0]]).cross(new THREE.Vector3().subVectors(shape.verts[f[2]], shape.verts[f[0]])).normalize();
        const size = sides === 20 ? 0.62 : sides === 6 ? 0.95 : sides === 12 ? 0.72 : 0.7;
        addLabel(labels[fi], sides === 10 ? c.clone().lerp(shape.verts[f[0]], 0.18) : c, n, size, sides === 10 ? new THREE.Vector3().subVectors(shape.verts[f[0]], c) : undefined);
      });
    return group;
  }

  /** Simulate silently, fix up labels so the fair values land on top, then animate. */
  async roll(specs: DieSpec[], seed: number, onImpact?: (strength: number) => void): Promise<void> {
    this.meshes.forEach((m) => this.scene.remove(m));
    this.meshes = [];
    const rand = mulberry(seed);
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -40, 0), allowSleep: true });
    world.defaultContactMaterial.friction = this.table_ === 'felt' ? 0.5 : 0.3;
    world.defaultContactMaterial.restitution = this.table_ === 'wood' ? 0.42 : this.table_ === 'stone' ? 0.48 : 0.32;
    const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(ground);
    const wall = (x: number, z: number, rot: number) => {
      const b = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
      b.position.set(x, 0, z);
      b.quaternion.setFromEuler(0, rot, 0);
      world.addBody(b);
    };
    wall(-8, 0, Math.PI / 2);
    wall(8, 0, -Math.PI / 2);
    wall(0, -5.5, 0);
    wall(0, 6, Math.PI);

    const shapes = specs.map((s) => SHAPES[s.sides]());
    const bodies = shapes.map((sh, i) => {
      const cs = new CANNON.ConvexPolyhedron({ vertices: sh.verts.map((v) => new CANNON.Vec3(v.x, v.y, v.z)), faces: sh.faces });
      const b = new CANNON.Body({ mass: 1, shape: cs, sleepSpeedLimit: 0.2, sleepTimeLimit: 0.3, linearDamping: 0.1, angularDamping: 0.12 });
      b.position.set(-6 + rand() * 2, 3 + i * 0.9, 3.5 - rand() * 7);
      b.quaternion.setFromEuler(rand() * 6.3, rand() * 6.3, rand() * 6.3);
      b.velocity.set(14 + rand() * 6, -2, (rand() - 0.5) * 8);
      b.angularVelocity.set((rand() - 0.5) * 30, (rand() - 0.5) * 30, (rand() - 0.5) * 30);
      world.addBody(b);
      return b;
    });
    const impacts: { frame: number; s: number }[] = [];
    let frameNo = 0;
    bodies.forEach((b) =>
      b.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
        const s = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (s > 2) impacts.push({ frame: frameNo, s });
      }),
    );
    const frames: Frame[] = [];
    for (frameNo = 0; frameNo < 60 * 6; frameNo++) {
      world.step(1 / 60);
      const f: Frame = { p: new Float32Array(bodies.length * 3), q: new Float32Array(bodies.length * 4) };
      bodies.forEach((b, i) => {
        f.p.set([b.position.x, b.position.y, b.position.z], i * 3);
        f.q.set([b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], i * 4);
      });
      frames.push(f);
      if (frameNo > 30 && bodies.every((b) => b.sleepState === CANNON.Body.SLEEPING)) break;
    }
    // Which face (or d4 vertex) ended on top? Put the fair value there.
    const up = new THREE.Vector3(0, 1, 0);
    this.meshes = specs.map((spec, i) => {
      const sh = shapes[i];
      const q = new THREE.Quaternion(bodies[i].quaternion.x, bodies[i].quaternion.y, bodies[i].quaternion.z, bodies[i].quaternion.w);
      const n = spec.sides;
      const names = (k: number) => (spec.tens ? String((k % 10) * 10).padStart(2, '0') : n === 10 ? String(k === 10 ? 0 : k) : String(k));
      let labels: string[];
      if (n === 4) {
        const top = sh.verts.map((v, vi) => ({ vi, h: v.clone().applyQuaternion(q).y })).sort((a, b) => b.h - a.h)[0].vi;
        labels = sh.verts.map((_, vi) => String(vi + 1));
        swap(labels, top, labels.indexOf(String(spec.value)));
      } else {
        const topFace = sh.faces
          .map((f, fi) => {
            const nrm = new THREE.Vector3().subVectors(sh.verts[f[1]], sh.verts[f[0]]).cross(new THREE.Vector3().subVectors(sh.verts[f[2]], sh.verts[f[0]])).normalize();
            return { fi, d: nrm.applyQuaternion(q).dot(up) };
          })
          .sort((a, b) => b.d - a.d)[0].fi;
        labels = sh.faces.map((_, fi) => names(fi + 1));
        const want = spec.tens ? String(spec.value).padStart(2, '0') : n === 10 ? String(spec.value % 10) : String(spec.value);
        swap(labels, topFace, labels.indexOf(want));
      }
      const mesh = this.buildMesh(sh, labels, n);
      this.scene.add(mesh);
      return mesh;
    });
    // playback
    cancelAnimationFrame(this.raf);
    const speed = prefersReducedMotion() ? frames.length : 1;
    let k = 0;
    await new Promise<void>((resolve) => {
      const step = () => {
        const f = frames[Math.min(k, frames.length - 1)];
        this.meshes.forEach((m, i) => {
          m.position.set(f.p[i * 3], f.p[i * 3 + 1], f.p[i * 3 + 2]);
          m.quaternion.set(f.q[i * 4], f.q[i * 4 + 1], f.q[i * 4 + 2], f.q[i * 4 + 3]);
        });
        for (const im of impacts) if (im.frame === k) onImpact?.(im.s);
        this.render();
        k += speed;
        if (k < frames.length) this.raf = requestAnimationFrame(step);
        else {
          const last = frames[frames.length - 1];
          this.meshes.forEach((m, i) => {
            m.position.set(last.p[i * 3], last.p[i * 3 + 1], last.p[i * 3 + 2]);
            m.quaternion.set(last.q[i * 4], last.q[i * 4 + 1], last.q[i * 4 + 2], last.q[i * 4 + 3]);
          });
          this.render();
          resolve();
        }
      };
      step();
    });
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function swap<T>(arr: T[], a: number, b: number): void {
  if (a < 0 || b < 0) return;
  [arr[a], arr[b]] = [arr[b], arr[a]];
}

function mulberry(seed: number): () => number {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Surface-specific impact sound: felt is a soft thud, wood a knock, stone a sharp clack. */
export function impactSound(table: Table, strength: number): void {
  const g = Math.min(0.5, strength / 40);
  if (table === 'felt') noise({ dur: 0.05, gain: g * 0.6, freq: 500, q: 1 });
  else if (table === 'wood') {
    noise({ dur: 0.05, gain: g, freq: 1100, q: 3 });
    tone({ freq: 220 + Math.random() * 60, dur: 0.06, type: 'triangle', gain: g * 0.5 });
  } else if (table === 'stone') noise({ dur: 0.04, gain: g, freq: 3200, q: 4 });
  else tone({ freq: 600 + Math.random() * 400, dur: 0.05, type: 'square', gain: g * 0.25 });
}
