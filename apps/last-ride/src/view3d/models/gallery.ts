// The gallery: a dev-only page that shows every model on a dark stage under a moon, so the
// shapes can be judged before they go in the race. It is not in the build inputs.
//
// Flags in the address:
//   ?only=<name>   show the models whose name starts with this (kart, kart-witch, scenery-pumpkin, arch, ...)
//   ?yaw=<degrees> stop the turntable at this angle (0 shows the +Z side, 180 the -Z side)
//   ?pose=boost | brake | drift | hit | rest   hold the karts in one pose
//   ?tilt=<degrees> how high the camera sits (default 16)

import {
  ACESFilmicToneMapping,
  Box3,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  SRGBColorSpace,
  Scene,
  Sphere,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  RACER_IDS,
  SCENERY_KINDS,
  SCENERY_VARIANTS,
  buildArch,
  buildKart,
  buildMansion,
  buildObstacle,
  buildScenery,
} from './index';
import type { KartModel, KartPose } from './index';
import { triangles } from './kit';
import { TOKENS, mix } from './palette';

interface Entry {
  name: string;
  /** A short label for crowded views. */
  short: string;
  row: number;
  object: Group;
  radius: number;
  kart: KartModel | null;
  light: { color: number; height: number } | null;
  triangles: number;
}

const params = new URLSearchParams(window.location.search);
const only = (params.get('only') ?? '').trim().toLowerCase();
const yawParam = params.get('yaw');
const fixedYaw = yawParam === null ? null : (Number(yawParam) * Math.PI) / 180;
const poseName = params.get('pose') ?? '';
const tilt = ((Number(params.get('tilt') ?? '16') || 16) * Math.PI) / 180;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function radiusOf(object: Group): number {
  const box = new Box3().setFromObject(object);
  return Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z), 0.5);
}

function entries(): Entry[] {
  const out: Entry[] = [];
  const wanted = (name: string): boolean => only === '' || name.startsWith(only);
  for (const id of [...RACER_IDS, 'plain']) {
    const name = `kart-${id}`;
    if (!wanted(name)) continue;
    const kart = buildKart(id);
    out.push({ name, short: id, row: 0, object: kart.root, radius: 1.5, kart, light: null, triangles: triangles(kart.root) });
  }
  for (const kind of ['pumpkin', 'headstone', 'ghost', 'lantern']) {
    const name = `obstacle-${kind}`;
    if (!wanted(name)) continue;
    const object = buildObstacle(kind);
    out.push({ name, short: kind, row: 1, object, radius: 1.4, kart: null, light: null, triangles: triangles(object) });
  }
  SCENERY_KINDS.forEach((kind, k) => {
    for (let variant = 0; variant < SCENERY_VARIANTS; variant += 1) {
      const name = `scenery-${kind}-${variant}`;
      if (!wanted(name)) continue;
      const model = buildScenery(kind, variant);
      const object = new Group();
      let count = 0;
      for (const part of model.parts) {
        const mesh = new Mesh(part.geometry, part.material);
        mesh.castShadow = part.castShadow;
        mesh.receiveShadow = part.castShadow;
        object.add(mesh);
        count += triangles(part.geometry);
      }
      out.push({
        name,
        short: variant === 0 ? `${kind} 0` : String(variant),
        row: 2 + Math.floor(k / 2),
        object,
        radius: Math.max(model.radius, 0.8),
        kart: null,
        light: model.light ? { color: model.light.color, height: model.light.height } : null,
        triangles: count,
      });
    }
  });
  if (wanted('arch')) {
    const object = buildArch(12);
    out.push({ name: 'arch', short: 'arch', row: 7, object, radius: radiusOf(object), kart: null, light: null, triangles: triangles(object) });
  }
  if (wanted('mansion')) {
    const object = buildMansion();
    out.push({ name: 'mansion', short: 'mansion', row: 8, object, radius: radiusOf(object), kart: null, light: null, triangles: triangles(object) });
  }
  return out;
}

function poseAt(time: number, index: number): KartPose {
  const rest: KartPose = { time, speed: 0, steer: 0, drift: 0, boost: 0, brake: false, hit: 0, reduced };
  switch (poseName) {
    case 'rest':
      return rest;
    case 'boost':
      return { ...rest, speed: 30, boost: 1 };
    case 'brake':
      return { ...rest, speed: 6, brake: true };
    case 'drift':
      return { ...rest, speed: 22, steer: 1, drift: 1, boost: 0.4 };
    case 'hit':
      return { ...rest, speed: 4, hit: 0.5 + 0.5 * Math.sin(time * 3) };
    default: {
      // A short loop: cruise, lean one way, boost, brake.
      const t = (time + index * 0.7) % 8;
      return {
        ...rest,
        speed: t < 6 ? 16 : 5,
        steer: Math.sin(time * 0.9 + index),
        drift: t > 2 && t < 4 ? Math.sign(Math.sin(time * 0.9 + index)) : 0,
        boost: t > 3.5 && t < 5.5 ? Math.min(1, (t - 3.5) * 2) : 0,
        brake: t >= 6,
      };
    }
  }
}

function start(): void {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const labels = document.getElementById('labels') as HTMLDivElement;
  const note = document.getElementById('note') as HTMLDivElement;
  const nav = document.getElementById('nav') as HTMLElement;

  const groups = ['', 'kart', 'obstacle', ...SCENERY_KINDS.map((kind) => `scenery-${kind}`), 'arch', 'mansion'];
  for (const group of groups) {
    const link = document.createElement('a');
    link.textContent = group === '' ? 'all' : group.replace('scenery-', '');
    link.href = group === '' ? '?' : `?only=${group}`;
    if (group === only) link.setAttribute('aria-current', 'page');
    nav.append(link);
  }

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  const night = new Color(mix(TOKENS.ink, TOKENS.ink3, 0.55));
  scene.background = night;

  const list = entries();
  if (list.length === 0) {
    note.textContent = `No model has a name that starts with "${only}". Pick a group above.`;
    return;
  }

  // Lay the models out in rows, widest rows at the back.
  const rows = new Map<number, Entry[]>();
  for (const entry of list) rows.set(entry.row, [...(rows.get(entry.row) ?? []), entry]);
  let z = 0;
  const turntables: Group[] = [];
  const bounds = new Box3();
  for (const row of [...rows.keys()].sort((a, b) => a - b)) {
    const items = rows.get(row) as Entry[];
    const depth = Math.max(...items.map((item) => item.radius));
    z -= depth;
    const gap = 0.6;
    const width = items.reduce((sum, item) => sum + item.radius * 2 + gap, -gap);
    let x = -width / 2;
    for (const item of items) {
      x += item.radius;
      const table = new Group();
      table.position.set(x, 0, z);
      table.add(item.object);
      scene.add(table);
      turntables.push(table);
      x += item.radius + gap;
      if (item.light && list.length <= 8) {
        const lamp = new PointLight(item.light.color, 6, 9, 2);
        lamp.position.set(0, item.light.height, 0.25);
        table.add(lamp);
      }
    }
    z -= depth + gap * 2;
  }
  scene.updateMatrixWorld(true);
  for (const table of turntables) bounds.union(new Box3().setFromObject(table));
  const sphere = bounds.getBoundingSphere(new Sphere());
  const size = bounds.getSize(new Vector3());
  scene.fog = new Fog(night, sphere.radius * 4, sphere.radius * 12);

  const ground = new Mesh(
    new CircleGeometry(sphere.radius * 5 + 20, 48),
    new MeshStandardMaterial({ color: mix(TOKENS.ink2, TOKENS.ink3, 0.8), roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(sphere.center.x, 0, sphere.center.z);
  ground.receiveShadow = true;
  scene.add(ground);

  // A low harvest moon from the back left, a cool sky and a warm bounce from the ground.
  const moon = new DirectionalLight(mix(TOKENS.bone, TOKENS.ember, 0.18), 2.6);
  moon.position.set(sphere.center.x - sphere.radius * 1.2, sphere.radius * 2 + 6, sphere.center.z + sphere.radius * 1.6);
  moon.target.position.copy(sphere.center);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const reach = sphere.radius * 1.3 + 2;
  moon.shadow.camera.left = -reach;
  moon.shadow.camera.right = reach;
  moon.shadow.camera.top = reach;
  moon.shadow.camera.bottom = -reach;
  moon.shadow.camera.near = 0.5;
  moon.shadow.camera.far = sphere.radius * 6 + 30;
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 5;
  scene.add(moon, moon.target);
  scene.add(new HemisphereLight(mix(TOKENS.ink3, TOKENS.spectral, 0.35), mix(TOKENS.ink3, TOKENS.emberDeep, 0.3), 2));
  const rim = new DirectionalLight(mix(TOKENS.spectral, TOKENS.bone, 0.5), 0.8);
  rim.position.set(sphere.center.x + sphere.radius, sphere.radius + 3, sphere.center.z - sphere.radius * 2);
  rim.target.position.copy(sphere.center);
  scene.add(rim, rim.target);

  const camera = new PerspectiveCamera(32, 1, 0.1, 2000);
  const fill = Math.max(size.x / 2 / (16 / 9), size.y / 2, 1.2);
  const distance = (fill / Math.tan((camera.fov * Math.PI) / 360)) * 1.25 + size.z * 0.5;
  const centre = new Vector3(sphere.center.x, Math.max(0.6, size.y * 0.45), sphere.center.z);
  camera.position.set(centre.x, centre.y + Math.sin(tilt) * distance, centre.z + Math.cos(tilt) * distance);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(centre);
  controls.enableDamping = true;
  controls.update();

  const tags = list.map((entry) => {
    const tag = document.createElement('span');
    // In a crowded view the full names would pile up, so each kind is named once and its variants are numbered.
    tag.textContent = list.length > 12 ? entry.short : `${entry.name} · ${entry.triangles}`;
    labels.append(tag);
    return tag;
  });
  labels.classList.toggle('big', list.length <= 9);
  note.textContent = `${list.length} models · drag to look round · ?only= ?yaw= ?pose= ?tilt=`;

  const spot = new Vector3();
  const resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let turn = fixedYaw ?? 0;
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const time = now / 1000;
    if (fixedYaw === null && !reduced) turn += dt * 0.5;
    list.forEach((entry, i) => {
      const table = turntables[i] as Group;
      table.rotation.y = turn;
      if (entry.kart) entry.kart.tick(poseAt(time, i), dt);
      // The label sits on the ground at the model's near edge, so it does not cover the model.
      const dx = camera.position.x - table.position.x;
      const dz = camera.position.z - table.position.z;
      const away = Math.hypot(dx, dz) || 1;
      spot.set(table.position.x + (dx / away) * entry.radius, 0, table.position.z + (dz / away) * entry.radius).project(camera);
      const tag = tags[i] as HTMLSpanElement;
      tag.style.left = `${((spot.x + 1) / 2) * window.innerWidth}px`;
      tag.style.top = `${Math.min(window.innerHeight - 64, ((1 - spot.y) / 2) * window.innerHeight + 4)}px`;
      tag.style.display = spot.z < 1 ? 'block' : 'none';
    });
    controls.update();
    renderer.render(scene, camera);
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

start();
