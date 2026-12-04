// The 3D world's renderer. Same interface as the flat one in ../view/renderer.ts:
// `resize` and `draw(frame)`. The scene goes to a WebGL canvas through three; the
// HUD from the flat world is drawn, unchanged, on a clear 2D canvas above it.
//
// Nothing here touches WebGL or the DOM until makeRenderer3d is called, so the
// file can be imported in Node.

import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  FogExp2,
  HalfFloatType,
  HemisphereLight,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  Scene,
  SpotLight,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { drawCountdown, drawHud } from '../view/draw-hud';
import { sparkTint } from '../view/effects';
import { layoutHud } from '../view/hud';
import type { HudLayout } from '../view/hud';
import { ROAD, roadCurvature } from '../view/logic';
import { TOKENS, alpha } from '../view/palette';
import type { Viewport } from '../view/projection';
import type { Frame, Renderer } from '../view/renderer';
import { clamp } from '../view/ride';
import { canvasSize } from '../view/viewport';
import { makeActors } from './actors';
import { cameraPose, makePose } from './camera';
import type { CameraInput } from './camera';
import { visibleChunks } from './chunks';
import { buildMansion } from './models';
import { LOOKS3, TINTS3, nextLook } from './palette3d';
import { Burst, FX, makeAmbient } from './particles';
import { settingsOf, startQuality, stepQuality } from './quality';
import type { Quality } from './quality';
import { makeRoad } from './road';
import { makeScenery } from './scenery';
import { makeSky } from './sky';
import { blobTexture, dotTexture, haloTexture, lapLineTexture, moonTexture, roadLineTexture, roadTexture } from './textures';
import { makeTrack } from './track';
import type { Track } from './track';

const FOG_DENSITY = 0.0088;
const SHADOW_BOX = 70; // half the width of the square the moon's shadows cover, metres
const SHADOW_REACH = 260;
/** Where the key light comes from: high on the moon's side, a little behind the karts so their backs are lit. */
const LIGHT = (() => {
  const x = -0.55;
  const y = 0.78;
  const z = -0.18;
  const n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
})();

function tryRenderer(canvas: HTMLCanvasElement): WebGLRenderer | null {
  try {
    return new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
}

/**
 * Build the 3D world on `world` and the HUD on `hud`. Returns null when WebGL
 * cannot start. `onLost` is called if the WebGL context is lost later.
 */
export function makeRenderer3d(world: HTMLCanvasElement, hud: HTMLCanvasElement, onLost: () => void): Renderer | null {
  if (typeof document === 'undefined') return null;
  const made = tryRenderer(world);
  if (!made) return null;
  const gl: WebGLRenderer = made;
  const hudCtx = hud.getContext('2d');
  if (!hudCtx) {
    gl.dispose();
    return null;
  }
  world.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    onLost();
  });

  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.25;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFShadowMap; // soft edges: three filters this one
  const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const fogColour = new Color(TINTS3.fog);
  scene.background = fogColour;
  const fog = new FogExp2(fogColour, FOG_DENSITY);
  scene.fog = fog;
  const camera = new PerspectiveCamera(58, 16 / 9, 0.3, 4000);
  scene.add(camera);

  // --- textures and the parts of the scene
  const dot = dotTexture();
  const halo = haloTexture();
  const blob = blobTexture(5);
  const road = makeRoad(ROAD.halfWidth, roadTexture(ROAD.lanes, anisotropy), roadLineTexture(ROAD.lanes, anisotropy), lapLineTexture(anisotropy));
  const sky = makeSky({ moon: moonTexture(), halo, blob: blobTexture(11), dot }, buildMansion());
  const scenery = makeScenery(dot, halo);
  const actors = makeActors(ROAD.halfWidth * 2);
  const ambient = makeAmbient(dot, blob);
  const sparks = new Burst(260, 0.2, dot, true, 9, 1.5);
  const flame = new Burst(180, 0.85, dot, true, -1.5, 2.5);
  const dust = new Burst(120, 1.5, dot, false, -0.6, 1.2);
  scene.add(sky.group, road.group, scenery.group, actors.group, ambient.group, sparks.points, flame.points, dust.points);
  camera.add(ambient.streaks);

  // --- light: the moon, the sky, and the player's two lanterns
  const moonLight = new DirectionalLight(TINTS3.moonLight, 2.1);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.left = -SHADOW_BOX;
  moonLight.shadow.camera.right = SHADOW_BOX;
  moonLight.shadow.camera.top = SHADOW_BOX;
  moonLight.shadow.camera.bottom = -SHADOW_BOX;
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = SHADOW_REACH * 2;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.06;
  moonLight.shadow.radius = 3;
  scene.add(moonLight, moonLight.target);
  const skyLight = new HemisphereLight(TINTS3.skyLight, TINTS3.groundLight, 1.5);
  scene.add(skyLight);
  const headlight = new SpotLight(TINTS3.lantern, 900, 70, 0.52, 0.7, 1.7);
  const headTarget = new Object3D();
  headlight.target = headTarget;
  const lantern = new PointLight(TINTS3.lantern, 26, 16, 1.8);
  scene.add(headlight, headTarget, lantern);

  // --- bloom
  const size = new Vector2(1280, 720);
  const target = new WebGLRenderTarget(1280, 720, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(gl, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(size, 0.62, 0.55, 0.95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // --- state
  let track: Track = makeTrack(Number.NaN, roadCurvature);
  let haveTrack = false;
  let quality: Quality = startQuality();
  let settings = settingsOf(0, 1);
  let cssWidth = 1280;
  let cssHeight = 720;
  let deviceRatio = 1;
  let lastTime = Number.NaN;
  let lastHit = 0;
  let lastLanterns = 0;
  let fov = 58;
  let wasSoft = false;
  const range = { first: 0, count: 0 };
  const pose = makePose();
  const input: CameraInput = { mode: 'orbit', distance: 0, lateral: 0, time: 0, lean: 0, slide: 0, boost: 0, hit: 0, countdown: 0, close: false, reduced: false };

  // --- keys of the world's own: C changes the chase view, V steps through the looks.
  // Both act only when pressed, so nothing changes by itself.
  let close = false;
  let look = 0;
  function applyLook(): void {
    const l = LOOKS3[look] ?? LOOKS3[0];
    if (!l) return;
    fogColour.set(l.fog); // the far edge of the picture
    fog.color.set(l.fog);
    moonLight.color.set(l.moonLight);
    skyLight.color.set(l.skyLight);
    skyLight.groundColor.set(l.groundLight);
    gl.toneMappingExposure = l.exposure;
    sky.tint(l.sky, l.moon);
  }
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const from = event.target;
    if (from instanceof HTMLInputElement || from instanceof HTMLTextAreaElement || from instanceof HTMLSelectElement) return;
    if (event.code === 'KeyC') close = !close;
    else if (event.code === 'KeyV') {
      look = nextLook(look);
      applyLook();
    }
  });

  // --- HUD canvas
  let view: Viewport = { width: 1280, height: 720 };
  let ratio = 1;
  let layout: HudLayout = layoutHud(view, ROAD.lives);
  let vignette: CanvasGradient | null = null;
  let flash: CanvasGradient | null = null;

  function edge(tint: string, strength: number, inner: number): CanvasGradient {
    const g = (hudCtx as CanvasRenderingContext2D).createRadialGradient(
      view.width / 2,
      view.height * 0.55,
      Math.max(view.width, view.height) * inner,
      view.width / 2,
      view.height * 0.55,
      Math.hypot(view.width, view.height) * 0.62,
    );
    g.addColorStop(0, alpha(tint, 0));
    g.addColorStop(1, alpha(tint, strength));
    return g;
  }

  function applySize(): void {
    gl.setPixelRatio(settings.pixelRatio);
    gl.setSize(cssWidth, cssHeight, false);
    composer.setPixelRatio(settings.pixelRatio);
    composer.setSize(cssWidth, cssHeight);
    camera.aspect = cssWidth / cssHeight;
    camera.updateProjectionMatrix();
  }

  function applyQuality(): void {
    const next = settingsOf(quality.level, deviceRatio);
    const resized = next.pixelRatio !== settings.pixelRatio;
    if (next.shadowSize !== moonLight.shadow.mapSize.x) {
      moonLight.shadow.mapSize.set(next.shadowSize, next.shadowSize);
      moonLight.shadow.map?.dispose();
      moonLight.shadow.map = null;
    }
    settings = next;
    if (resized) applySize();
  }

  function resize(width: number, height: number, pixelRatio: number): void {
    cssWidth = Math.max(1, Math.floor(width));
    cssHeight = Math.max(1, Math.floor(height));
    deviceRatio = pixelRatio;
    settings = settingsOf(quality.level, deviceRatio);
    applySize();

    const box = canvasSize(width, height, pixelRatio);
    if (hud.width !== box.width) hud.width = box.width;
    if (hud.height !== box.height) hud.height = box.height;
    ratio = box.ratio;
    view = { width: box.width / ratio, height: box.height / ratio };
    layout = layoutHud(view, ROAD.lives);
    vignette = edge(TOKENS.ink, 0.5, 0.34);
    flash = edge(TOKENS.blood, 0.6, 0.18);
  }

  function emit(f: Frame, dt: number): void {
    const s = f.snapshot;
    const p = actors.player;
    const moving = f.screen === 'racing' && s.countdown <= 0;
    if (!moving || f.reduced || dt <= 0) {
      lastHit = f.hit;
      lastLanterns = s.lanterns;
      return;
    }
    const speed = s.speed;
    // Drift sparks fly from the rear wheels, to the outside of the turn.
    const slide = clamp(f.slide, -1, 1);
    if (Math.abs(slide) > 0.15) {
      const tint = FX[sparkTint(s.boostTier)];
      const away = slide > 0 ? -1 : 1;
      for (let wheel = -1; wheel <= 1; wheel += 2) {
        for (let k = 0; k < 2; k += 1) {
          const out = away * (1.5 + Math.random() * 4);
          const up = 0.8 + Math.random() * 2.6;
          const back = -speed * 0.2 - Math.random() * 2;
          sparks.spawn(
            p.position.x + p.right.x * wheel * 0.66 - p.forward.x * 0.8,
            p.position.y + 0.12,
            p.position.z + p.right.z * wheel * 0.66 - p.forward.z * 0.8,
            p.right.x * out + p.forward.x * back,
            up,
            p.right.z * out + p.forward.z * back,
            0.25 + Math.random() * 0.3,
            tint,
            Math.abs(slide),
          );
        }
      }
    }
    // The soul boost: a flame and a trail behind the kart.
    if (f.boost > 0.05) {
      for (let k = 0; k < 3; k += 1) {
        const side = (Math.random() - 0.5) * 0.5;
        flame.spawn(
          p.position.x + p.right.x * side - p.forward.x * 1.3,
          p.position.y + 0.45 + Math.random() * 0.25,
          p.position.z + p.right.z * side - p.forward.z * 1.3,
          -p.forward.x * (3 + Math.random() * 5) + (Math.random() - 0.5),
          Math.random() * 0.8,
          -p.forward.z * (3 + Math.random() * 5) + (Math.random() - 0.5),
          0.3 + Math.random() * 0.35,
          Math.random() < 0.6 ? FX.spectral : FX.flame,
          0.55 * f.boost,
        );
      }
    }
    // Off the road, or braking hard: dust.
    if ((s.offroad || (f.brake && speed > 10)) && speed > 3) {
      const wheel = Math.random() < 0.5 ? -1 : 1;
      dust.spawn(
        p.position.x + p.right.x * wheel * 0.66 - p.forward.x * 0.9,
        p.position.y + 0.2,
        p.position.z + p.right.z * wheel * 0.66 - p.forward.z * 0.9,
        (Math.random() - 0.5) * 2,
        0.6 + Math.random(),
        (Math.random() - 0.5) * 2,
        0.7 + Math.random() * 0.5,
        FX.dust,
        s.offroad ? 0.3 : 0.16,
      );
    }
    // A hit: a burst of embers.
    if (f.hit > lastHit + 0.5) {
      for (let k = 0; k < 44; k += 1) {
        const a = Math.random() * 6.283;
        const v = 2 + Math.random() * 7;
        sparks.spawn(
          p.position.x,
          p.position.y + 0.7,
          p.position.z,
          Math.cos(a) * v + p.forward.x * speed * 0.3,
          1 + Math.random() * 5,
          Math.sin(a) * v + p.forward.z * speed * 0.3,
          0.4 + Math.random() * 0.5,
          Math.random() < 0.5 ? FX.ember : FX.blood,
          1,
        );
      }
    }
    // A lantern picked up: a ring of spectral motes.
    if (s.lanterns > lastLanterns) {
      for (let k = 0; k < 26; k += 1) {
        const a = (k / 26) * 6.283;
        flame.spawn(
          p.position.x + Math.cos(a) * 0.6,
          p.position.y + 1,
          p.position.z + Math.sin(a) * 0.6,
          Math.cos(a) * 3 + p.forward.x * speed * 0.8,
          1.5 + Math.random(),
          Math.sin(a) * 3 + p.forward.z * speed * 0.8,
          0.5,
          FX.spectral,
          0.6,
        );
      }
    }
    lastHit = f.hit;
    lastLanterns = s.lanterns;
  }

  function drawHudLayer(f: Frame): void {
    const c = hudCtx as CanvasRenderingContext2D;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, hud.width, hud.height);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (vignette) {
      c.fillStyle = vignette;
      c.fillRect(0, 0, view.width, view.height);
    }
    if (flash && f.hit > 0.01) {
      c.globalAlpha = clamp(f.hit, 0, 1);
      c.fillStyle = flash;
      c.fillRect(0, 0, view.width, view.height);
      c.globalAlpha = 1;
    }
    if (f.screen !== 'title') {
      drawHud(c, view, layout, f.snapshot, f.reduced ? 0 : f.time * 7);
      if (f.screen === 'racing') drawCountdown(c, view, f.snapshot, f.goAge, f.reduced);
    }
  }

  function draw(f: Frame): void {
    const s = f.snapshot;
    const dt = Number.isFinite(lastTime) ? clamp(f.time - lastTime, 0, 0.1) : 0;
    const rawDt = Number.isFinite(lastTime) ? f.time - lastTime : 0;
    lastTime = f.time;

    // Quality: measure, and step down if this machine cannot hold the pace.
    const before = quality.level;
    quality = stepQuality(quality, rawDt);
    if (quality.level !== before) applyQuality();

    // A new race has a new seed, and so a new road.
    if (!haveTrack || track.seed !== s.seed) {
      track = makeTrack(s.seed, roadCurvature);
      haveTrack = true;
      road.reset();
      actors.reset();
      visibleChunks(s.distance, range);
      road.update(track, s.distance);
      scenery.rebuild(track, range, s.lapLength, ROAD.halfWidth);
    } else if (road.update(track, s.distance)) {
      visibleChunks(s.distance, range);
      scenery.rebuild(track, range, s.lapLength, ROAD.halfWidth);
    }
    road.placeLapLine(track, s.distance, s.lapLength, s.laps);
    sky.placeMansion(track, s.distance, s.lapLength);

    // Camera.
    input.mode = f.screen === 'title' || f.screen === 'finished' ? 'orbit' : 'chase';
    input.distance = s.distance;
    input.lateral = s.x;
    input.time = f.time;
    input.lean = f.lean;
    input.slide = f.slide;
    input.boost = f.boost;
    input.hit = f.hit;
    input.countdown = f.screen === 'racing' ? s.countdown : 0;
    input.close = close;
    input.reduced = f.reduced;
    cameraPose(track, input, pose);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.up.set(pose.up.x, pose.up.y, pose.up.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    if (pose.fov !== fov) {
      fov = pose.fov;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    actors.update(track, f, dt);
    emit(f, dt);
    sparks.update(dt);
    flame.update(dt);
    dust.update(dt);
    ambient.update(track, s.distance, pose.position.x, pose.position.y, pose.position.z, f.time, f.boost, f.reduced);
    sky.update(pose.position.x, pose.position.y, pose.position.z, f.time, f.reduced);

    // The moon's shadow box follows the kart, in whole texels so shadow edges do not swim.
    const p = actors.player;
    const texel = (SHADOW_BOX * 2) / moonLight.shadow.mapSize.x;
    const cx = Math.round((p.position.x + p.forward.x * 36) / texel) * texel;
    const cz = Math.round((p.position.z + p.forward.z * 36) / texel) * texel;
    const cy = Math.round(p.position.y);
    moonLight.target.position.set(cx, cy, cz);
    moonLight.position.set(cx + LIGHT.x * SHADOW_REACH, cy + LIGHT.y * SHADOW_REACH, cz + LIGHT.z * SHADOW_REACH);

    // The player's lanterns: a beam down the road and a warm glow round the kart.
    headlight.position.set(p.position.x + p.forward.x * 0.9, p.position.y + 1.1, p.position.z + p.forward.z * 0.9);
    headTarget.position.set(p.position.x + p.forward.x * 22, p.position.y + p.forward.y * 22 - 0.6, p.position.z + p.forward.z * 22);
    lantern.position.set(p.position.x - p.forward.x * 2.2, p.position.y + 2.3, p.position.z - p.forward.z * 2.2);
    const dim = s.gameOver ? 0.3 : 1;
    headlight.intensity = 900 * dim;
    lantern.intensity = 26 * dim;

    // Behind the title the scene sits a little out of focus, so the words come first.
    const soft = f.screen === 'title';
    if (soft !== wasSoft) {
      wasSoft = soft;
      world.style.filter = soft ? 'blur(2px)' : '';
      world.style.transform = soft ? 'scale(1.02)' : ''; // hides the blur's clear edge
    }

    if (settings.bloom) composer.render(dt);
    else gl.render(scene, camera);

    drawHudLayer(f);
  }

  return { resize, draw };
}
