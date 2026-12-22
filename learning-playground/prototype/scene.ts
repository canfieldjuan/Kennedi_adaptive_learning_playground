import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Matrix, Quaternion, Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/loaders/glTF/glTFFileLoader';
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import pond from './pond.glb?url';
import { facing, type Game, type Snake, type Point } from './game';
import { model, pool, decals, paints, stripes } from './light';

class Batch {
  mesh: Mesh;
  count = 0;
  private data = new Float32Array(0);
  private tint = new Float32Array(0);
  private scale = new Vector3();
  private quat = new Quaternion();
  private pos = new Vector3();
  private mat = new Matrix();
  constructor(mesh: Mesh, material: ShaderMaterial) {
    this.mesh = mesh;
    mesh.parent = null;
    mesh.hasVertexAlpha = false;
    mesh.material = material;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.isPickable = false;
  }
  put(
    x: number,
    y: number,
    z: number,
    r: number,
    skin: number,
    yaw = 0,
    pitch = 0,
    roll = 0,
    height = r,
    length = r,
  ) {
    if (this.count === this.tint.length) {
      const n = Math.max(32, this.count * 2);
      const data = new Float32Array(n * 16),
        tint = new Float32Array(n);
      data.set(this.data);
      tint.set(this.tint);
      this.data = data;
      this.tint = tint;
      this.mesh.thinInstanceSetBuffer('matrix', data, 16, false);
      this.mesh.thinInstanceSetBuffer('paint', tint, 1, false);
    }
    this.scale.set(r, height, length);
    this.pos.set(x, y, z);
    Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, this.quat);
    Matrix.ComposeToRef(this.scale, this.quat, this.pos, this.mat);
    this.mat.copyToArray(this.data, this.count * 16);
    this.tint[this.count++] = skin;
  }
  send() {
    this.mesh.setEnabled(this.count > 0);
    if (this.count) {
      this.mesh.thinInstanceCount = this.count;
      this.mesh.thinInstanceBufferUpdated('matrix');
      this.mesh.thinInstanceBufferUpdated('paint');
    }
    this.count = 0;
  }
}

const up = 0.79;
const eye = new Vector3(0, up, -Math.sqrt(1 - up * up));
const fract = (n: number) => n - Math.floor(n);
const rand = (i: number) => fract(Math.sin(347.2 * i + 99.1) * 12936.13);

export async function createView(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false });
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  const camera = new FreeCamera('Follow', eye.scale(50), scene);
  camera.setTarget(Vector3.Zero());
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  const water = CreateGround('Pool', { width: 160, height: 160 }, scene);
  const surface = new ShaderMaterial('Pool', scene, pool, {
    attributes: ['position'],
    uniforms: ['worldViewProjection', 'time', 'showdown', 'focus', 'extent'],
  });
  water.material = surface;
  const paint = new ShaderMaterial('Scales', scene, model, {
    attributes: ['position', 'normal', 'color', 'paint', 'world0', 'world1', 'world2', 'world3'],
    uniforms: ['viewProjection', 'eye'],
    samplers: ['palette'],
  });
  const atlas = new Uint8Array(
    paints.flatMap((row) =>
      row.flatMap((hex) => {
        const rgb = Number.parseInt(hex.slice(1), 16);
        return [rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255];
      }),
    ),
  );
  paint.setTexture(
    'palette',
    RawTexture.CreateRGBATexture(atlas, 10, paints.length, scene, false, false, 1),
  );
  paint.setVector3('eye', eye);
  // glTF geometry uses Blender's +Z nose directly, without the loader's root reflection.
  paint.backFaceCulling = false;
  paint.transparencyMode = 0;
  const fx = new ShaderMaterial('Fx', scene, decals, {
    attributes: ['position', 'paint', 'world0', 'world1', 'world2', 'world3'],
    uniforms: ['viewProjection'],
    needAlphaBlending: true,
  });
  fx.disableDepthWrite = true;
  const loaded = await ImportMeshAsync(pond, scene, { pluginExtension: '.glb' });
  const get = (name: string) =>
    new Batch(loaded.meshes.find((m) => m.name === name) as Mesh, paint);
  const head = get('Head'),
    dragon = get('Dragon'),
    scale = get('Scale'),
    bead = get('Bead');
  const pearl = get('Pearl'),
    plant = get('Plant'),
    lotus = get('Lotus');
  const shadows = new Batch(CreateGround('Decal', { width: 2, height: 2 }, scene), fx);
  const batches = [head, dragon, scale, bead, pearl, plant, lotus, shadows];
  let aspect = 1;
  function resize() {
    aspect = canvas.clientWidth / canvas.clientHeight;
    const ratio = Math.min(
      devicePixelRatio,
      1.6,
      Math.sqrt(2000000 / (canvas.clientWidth * canvas.clientHeight)),
    );
    engine.setHardwareScalingLevel(1 / ratio);
    engine.resize();
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const focus = new Vector2(),
    extent = new Vector2();
  let time = 0;
  function foliage(x: number, z: number, r: number, i: number) {
    shadows.put(x, 0.025, z, r * 1.8, 0);
    shadows.put(x, 0.025, z, r * 1.54, 4);
    pearl.put(x, 0.052, z, r, 7, i, 0, 0, 0.1 * r, r * 0.89);
    if (i % 3) lotus.put(x, 0.135, z, 0.81 * r, i % 2 ? 1 : 2, i);
    else plant.put(x, 0.1, z, 0.93 * r, 8, i);
    pearl.put(x + 0.88 * r, 0.05, z - 0.66 * r, 0.47 * r, 8, i, 0, 0, 0.09 * r, 0.43 * r);
  }
  function part(
    x: number,
    z: number,
    r: number,
    skin: number,
    yaw: number,
    index: number,
    hero: boolean,
    dragonHead = false,
    pitch = 0,
    roll = 0,
    elevation = 0,
  ) {
    const mesh = index === 0 ? (dragonHead ? dragon : head) : hero ? scale : bead;
    const marked = index > 0 && skin < stripes.length && index % (2 + (skin % 3)) === 0;
    const tint = marked ? paints.length - stripes.length + skin : skin;
    mesh.put(x, r * 0.93 + elevation, z, r, tint, yaw, pitch, roll);
    shadows.put(x + r * 0.15, 0.02, z - 0.17 * r, r * 1.48, 0);
  }
  function pick(skin: number, wide: number, high: number) {
    const u = Math.min(high / 4.59, wide / 3.98);
    const lift = Math.sin(time * 1.8) * 0.075;
    // A lifted head and a loop of articulated scales, tapering to the tail.
    for (let i = 0; i < 28; i++) {
      const t = 1 - (1 - i / 27) ** 1.42;
      const a = 1.85 - t * 4.96;
      const x = -0.48 + 2.23 * Math.sin(a);
      const z = -0.5 + 1.35 * Math.cos(a) + 0.26 * t + Math.sin(time * 1.75 + t * 8) * 0.085;
      const s = (0.58 - 0.19 * t) * (1 - 0.68 * t ** 7);
      part(
        u * x,
        u * z,
        u * s,
        skin,
        a + Math.PI / 2,
        i + 1,
        true,
        false,
        -0.05,
        0.05 * Math.sin(i),
        u * (1.09 * Math.exp(-i * 0.38)),
      );
    }
    part(
      u * 1.13,
      u * (-1.22 + lift),
      u * 1.09,
      skin,
      3.45 + 0.11 * Math.sin(time * 1.06),
      0,
      true,
      false,
      -0.52,
      0.105 + 0.047 * Math.cos(time),
      u * 0.55,
    );
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1,
        row = Math.floor(i / 2);
      const z = (high / up) * (0.98 - row * 0.34 + 0.08 * rand(i));
      const x = side * wide * (0.73 + 0.25 * rand(i + 13));
      const r = Math.min(wide, high) * (0.094 + rand(i + 1) * 0.13);
      foliage(x, z, r, i);
      for (let j = 0; j < 4; j++) {
        const q = rand(i * 56 + j * 35);
        const px = side * (wide - r * 0.52 * q),
          pz = z + q * r * 2.6;
        pearl.put(px, 0.11, pz, r * (0.38 + q * 0.38), 9, q, 0, 0, 0.41 * r, 0.59 * r);
        plant.put(px - side * r * 0.19, 0.25, pz, r * (0.41 + q * 0.49), j % 2 ? 7 : 8, q * 6);
      }
    }
    for (let i = 0; i < 66; i++) {
      const x = (rand(i + 48) - 0.5) * wide * 1.97,
        z = (rand(50 + i * 7) - 0.5) * high * 2.5;
      if (Math.abs(z) < 1.63 * u && Math.abs(x) < 2.36 * u) continue;
      const r = u * (0.018 + 0.074 * rand(i * 19));
      pearl.put(
        x,
        0.12 + r + 0.07 * Math.sin(time * 2 + i),
        z,
        r,
        i % 3 === 1 ? 10 : i % 6,
        time + i,
      );
      shadows.put(x, 0.025, z, r * 4, 1);
    }
  }
  const headScale = 1.24;
  const headLift = 0.29;
  const levelLayer = document.getElementById('levels')!;
  const tags: HTMLSpanElement[] = [];
  const identity = Matrix.Identity();
  const anchor = new Vector3(),
    screen = new Vector3();
  const viewport = new Viewport(0, 0, 1, 1);
  // Project in CSS pixels, independent of the GPU resolution and zoom.
  function levels(g: Game) {
    const width = (viewport.width = canvas.clientWidth);
    const height = (viewport.height = canvas.clientHeight);
    const scale = height / (camera.orthoTop! - camera.orthoBottom!);
    const obstacles = Array.from(
      document.querySelectorAll<HTMLElement>('.score, #timer, #tools'),
    ).map((el) => el.getBoundingClientRect());
    const used: { x: number; y: number }[] = [];
    const em = Math.min(23, Math.max(14, Math.min(width, height) * 0.0235));
    const half = em * 2.12;
    for (const s of [g.player, ...g.rivals]) {
      if (s.stopped) continue;
      anchor.set(s.head.x, s.size * (headScale * 0.93 + headLift), s.head.z);
      Vector3.ProjectToRef(anchor, identity, scene.getTransformMatrix(), viewport, screen);
      if (screen.x < 0 || screen.y < 0 || screen.x > width || screen.y > height) continue;
      const x = Math.max(half, Math.min(width - half, screen.x));
      const dy = s.size * scale * 1.58 + em;
      let y = screen.y - dy;
      const overlaps = (cy: number) =>
        used.some((t) => Math.abs(t.x - x) < half * 2 && Math.abs(t.y - cy) < em * 1.65) ||
        obstacles.some(
          (r) => x + half > r.left && x - half < r.right && cy + em > r.top && cy - em < r.bottom,
        );
      // Prefer directly overhead. Stack nearby labels or use the free side
      // when the top of the screen or the round controls cover that spot.
      if (overlaps(y)) y -= em * 1.7;
      if (y < em || overlaps(y)) y = screen.y + dy;
      if (overlaps(y)) y += em * 1.7;
      y = Math.min(height - em, y);
      let tag = tags[used.length];
      if (!tag) {
        tag = document.createElement('span');
        levelLayer.append(tag);
        tags.push(tag);
      }
      const role = s === g.player ? 'player' : s.relationTo(g.player);
      if (tag.className !== role) tag.className = role;
      const label = 'Lv. ' + s.score;
      if (tag.textContent !== label) tag.textContent = label;
      tag.hidden = false;
      tag.style.transform =
        'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-50%)';
      used.push({ x, y });
    }
    for (let i = used.length; i < tags.length; i++) tags[i].hidden = true;
    if (levelLayer.hidden) levelLayer.hidden = false;
  }
  function moving(s: Snake, hero: boolean, threat = false) {
    s.body.forEach((p, i) => {
      if (Math.abs(p.x - focus.x) > extent.x + 2 || Math.abs(p.z - focus.y) > extent.y + 2) return;
      if (s.stopped) {
        // Retain the exact trail. Gold light and gaps distinguish edible
        // pieces from a moving, dangerous body.
        const r = s.spacing * 0.43;
        pearl.put(p.x, r * 1.32, p.z, r, s.skin, time);
        shadows.put(p.x, 0.015, p.z, r * 3.4, 1);
        return;
      }
      const r = s.size * (i === 0 ? headScale : 0.79 - 0.36 * (i / s.body.length) ** 5);
      const yaw = i ? facing(p, s.body[i - 1]) : s.angle;
      part(
        p.x,
        p.z,
        r,
        s.skin,
        yaw,
        i,
        hero,
        false,
        i === 0 ? -0.42 : 0,
        0,
        i === 0 ? s.size * headLift : 0,
      );
    });
    if (threat || s.grace > 0) shadows.put(s.head.x, 0.03, s.head.z, s.size * 2.25, threat ? 2 : 3);
  }
  function arena(g: Game) {
    const p = g.player.head;
    for (let i = Math.floor((p.x - extent.x) / 4) - 1; i <= (p.x + extent.x) / 4 + 1; i++) {
      for (let j = Math.floor((p.z - extent.y) / 4) - 1; j <= (p.z + extent.y) / 4 + 1; j++) {
        const k = i * 127 + j;
        if (rand(k) < 0.57) continue;
        foliage(i * 4 + rand(k + 1) * 3, j * 4 + rand(k + 2) * 3, 0.26 + rand(k + 3) * 0.4, k);
      }
    }
    for (const f of g.food) {
      if (Math.abs(f.x - p.x) > extent.x + 0.3 || Math.abs(f.z - p.z) > extent.y + 0.3) continue;
      const r = 0.115 * g.zoom;
      pearl.put(f.x, r * 1.3, f.z, r, f.skin % 2 ? f.skin : 10, time);
      shadows.put(f.x, 0.015, f.z, r * 3.4, 1);
    }
    for (const spark of g.sparks)
      for (let i = 0; i < 7; i++)
        pearl.put(
          spark.x + Math.cos(i * 2.4) * (0.42 - spark.life) * 2,
          0.6 + spark.life,
          spark.z + Math.sin(i * 2.4) * (0.42 - spark.life) * 2,
          0.32 * spark.life,
          10,
        );
    for (const s of g.rivals) moving(s, false, s.relationTo(g.player) === 'danger');
    moving(g.player, true);
  }
  function clash(g: Game, wide: number, high: number, reduced: boolean) {
    const u = Math.min(wide / 6.9, high / 4);
    const phase = reduced ? (g.finale < 0.65 ? 0 : 3) : g.finale;
    const run = Math.min(1, Math.max(0, (phase - 1.05) / 0.82));
    const hit = Math.min(1, Math.max(0, (phase - 1.87) / 0.74));
    for (const side of [-1, 1]) {
      const win = side < 0 === g.won;
      const x = side * (3.15 - run * 2.21 - hit * (win ? 0.94 : 0.67)) * u;
      const size = (side < 0 ? 0.94 : 1.16) * u * (win ? 1 + 0.27 * hit : 1 - hit);
      if (size < 0.01) continue;
      for (let i = 0; i < 13; i++) {
        const angle = -side * (Math.PI * 0.5 + 0.36 * (1 - run));
        part(
          x + side * i * 0.6 * u,
          Math.sin(i * 0.56 + time * 3) * size * 0.31 - 0.61 * u,
          size * (i ? 0.63 : 1),
          side < 0 ? g.player.skin : 6,
          angle,
          i,
          true,
          side > 0,
          -0.17,
          -side * 0.79,
        );
      }
    }
    if (hit > 0 && hit < 1)
      for (let i = 0; i < 32; i++)
        pearl.put(
          Math.sin(i * 2.4) * hit * 4 * u,
          u * 1.6,
          Math.cos(i * 2.4) * hit * 4 * u,
          0.15 * u * (1 - hit),
          10,
          i,
        );
  }
  function draw(g: Game, skin: number, dt: number, reduced: boolean) {
    if (!g.paused && !reduced) time += dt;
    const hunting = g.phase === 'hunt';
    const center: Point = hunting ? g.player.head : { x: 0, z: 0 };
    const h = hunting ? Math.max(6.75, 4.75 / aspect) * g.zoom : 5.6;
    const w = h * aspect;
    camera.orthoLeft = -w;
    camera.orthoRight = w;
    camera.orthoBottom = -h;
    camera.orthoTop = h;
    camera.position.set(center.x, eye.y * 50, center.z + eye.z * 50);
    water.position.set(center.x, 0, center.z);
    focus.set(center.x, center.z);
    extent.set(w, h / up);
    surface
      .setFloat('showdown', g.phase === 'clash' ? 1 : 0)
      .setFloat('time', time * 0.38)
      .setVector2('focus', focus)
      .setVector2('extent', extent);
    if (hunting) arena(g);
    else if (g.phase === 'clash') clash(g, w, h, reduced);
    else pick(skin, w, h);
    for (const batch of batches) batch.send();
    scene.render();
    if (hunting) levels(g);
  }
  return { engine, draw, metrics: new SceneInstrumentation(scene) };
}
