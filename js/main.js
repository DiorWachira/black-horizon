// CURSE OF THE BLACK HORIZON — boot, state machine, fixed-timestep physics,
// weather director, camera rig, input, the three voyage modes, and the debug
// API (window.__bh) that drives the e2e tests.
import * as THREE from 'three';
import { packWaves, heightAt, makeVortex } from './core/waves.js';
import { WEATHER, byId, blendWeather, cycleAt, hexToRgb, sunVector, CYCLE } from './core/weather.js';
import { AMMO, canBoard, elevationFor, GRAVITY } from './core/ballistics.js';
import { sanitizeSave, defaultSave, buyUpgrade, plunderValue, shipStats } from './core/economy.js';
import { MODES, GHOST_CAPTAINS, gauntletWave, arenaRadius, makeBounty, SHIP_CLASSES } from './core/modes.js';
import { makeRng } from './core/rng.js';
import { wrapAngle, trueWindAngle } from './core/sailing.js';
import { bearing } from './core/ai.js';
import { makeSkyUniforms, createSkyDome, applyWeather, createRain, createLightning, createFogBank } from './shaders/atmosphereShader.js';
import { createOcean } from './shaders/oceanShader.js';
import { buildArchipelago, TORTUGA } from './world/archipelago.js';
import { PlayerBrigantine } from './entities/playerBrigantine.js';
import { EnemyShip, Kraken } from './entities/enemiesAndMonsters.js';
import { Combat } from './combat/ballisticsAndFX.js';
import { NavalAudio } from './audio/navalAudio.js';
import { Hud } from './ui/hud.js';
import { Guide, HelpDrawer, guideSeen } from './ui/guide.js';
import { Shipyard, BrassCompass, Spyglass } from './ui/shipyardAndMap.js';
import { ProfileManager, rankFor } from './data/profileManager.js';
import { CaptainsLog } from './ui/captainsLog.js';
import { SailingScore } from './audio/sailingScore.js';
import { CinematicCam } from './camera/cinematicCam.js';
import { createHorizonLife } from './world/archipelago.js';
import { loadOptionalAssets } from './assets/assetHooks.js';
import { SeaChart, WAYPOINT_REACHED } from './ui/seaChart.js';

const params = new URLSearchParams(location.search);
const LOWFX = params.has('lowfx');
const SEED = Number(params.get('seed')) || 7;
const SAVE_KEY = 'bh.save';
const STEP = 1 / 60;
const $ = (id) => document.getElementById(id);

function setLoading(text) { const el = $('loading-line'); if (el) el.textContent = text; }
function fault(msg) {
  document.body.classList.remove('is-loading');
  $('loading').hidden = true;
  $('fault').hidden = false;
  if (msg) $('fault-msg').textContent = msg;
}

// ---------------------------------------------------------------- Save

// Saves belong to the active captain in the Captain's Logbook (js/data/profileManager.js).
let PROFILES = null;
function safeStorage(kind) {
  try { const s = window[kind]; const k = '__bh_probe'; s.setItem(k, '1'); s.removeItem(k); return s; } catch {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  }
}
function writeSave(s) {
  if (PROFILES?.active) PROFILES.saveActive(s);
}

// ---------------------------------------------------------------- Renderer

function hasWebGL2() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

class Game {
  constructor() {
    this.profiles = PROFILES;
    const captain = PROFILES.sessionCaptain() || PROFILES.active;
    this.captain = captain;
    this.save = captain ? captain.save : defaultSave();
    this.quality = LOWFX ? 'low' : this.save.settings.quality;
    this.low = this.quality === 'low';
    this.rng = makeRng(SEED * 7919 + 3);
    this.canvas = $('scene');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('capture') });
    this.renderer.setPixelRatio(LOWFX ? 0.6 : Math.min(devicePixelRatio, this.low ? 1 : 1.75));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !LOWFX;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 12000);
    this.scene.add(this.camera);

    // Sky, sea and weather.
    this.sky = makeSkyUniforms();
    this.dome = createSkyDome(this.sky);
    this.scene.add(this.dome);
    this.ocean = createOcean(this.sky, LOWFX ? { segments: 110, size: 440, rings: 40 } : this.low ? { segments: 200, size: 600, rings: 70 } : { segments: 320, size: 640, rings: 110 });
    this.scene.add(this.ocean.object);
    this.rain = createRain(LOWFX ? 1200 : this.low ? 2400 : 4200);
    this.scene.add(this.rain.object);
    this.lightning = createLightning(this.rng);
    this.scene.add(this.lightning.object);
    this.scene.fog = new THREE.FogExp2('#88a', 0.001);

    // Environment for metal and wet wood: the same sky, prefiltered.
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envScene = new THREE.Scene();
    this.envScene.add(createSkyDome(this.sky));
    this.envRT = null;
    this.envTimer = 0;

    // Lights.
    this.sun = new THREE.DirectionalLight('#fff', 3);
    this.sun.castShadow = !LOWFX;
    this.sun.shadow.mapSize.set(this.low ? 1024 : 2048, this.low ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 10; sc.far = 520;
    this.sun.shadow.bias = -0.0006;
    // Soft shadows: PCF with a wider filter radius. (r187 deprecates PCFSoftShadowMap,
    // which would log a warning; PCFShadowMap with radius gives the same soft edge.)
    this.sun.shadow.radius = 3;
    this.sun.shadow.blurSamples = 12;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight('#9ab', '#123', 0.8);
    this.scene.add(this.hemi);

    // World.
    setLoading('Charting the archipelago…');
    this.world = buildArchipelago(this.scene, SEED, { lowfx: LOWFX });
    this.ocean.setIslands(this.world.reefs);
    this.colliders = this.world.colliders;

    // Maelstrom & storm walls.
    this.vortex = makeVortex();
    this.arenaWall = createFogBank({ radius: 500, height: 70, color: new THREE.Color(0.1, 0.55, 0.38), opacity: 0.75 });
    this.arenaWall.object.visible = false;
    this.scene.add(this.arenaWall.object);
    this.vortexWall = createFogBank({ radius: 200, height: 40, color: new THREE.Color(0.08, 0.4, 0.3), opacity: 0.5 });
    this.vortexWall.object.visible = false;
    this.scene.add(this.vortexWall.object);

    // Ships, combat, monsters.
    setLoading('Laying the keel…');
    this.player = new PlayerBrigantine(this.scene, this.save);
    if (this.captain) this.player.name = this.captain.ship;
    this.enemies = [];
    this.combat = new Combat(this.scene, this.sky, { lowfx: LOWFX || this.low, rng: this.rng });
    this.kraken = new Kraken(this.scene);

    // Post-processing: render to a multisampled HDR target, then a lens pass.
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: LOWFX ? 0 : 4 });
    this.post = this.makePost();
    this.resize();

    // UI.
    this.hud = new Hud();
    this.compass = new BrassCompass();
    this.spyglass = new Spyglass();
    this.audio = new NavalAudio();
    this.audio.volume = this.save.settings.volume;
    this.audio.musicVolume = this.save.settings.music;
    this.shipyard = new Shipyard({
      getSave: () => this.save,
      buy: (k) => { this.save.gold = this.player.gold; const r = buyUpgrade(this.save, k); if (r.ok) { this.player.gold = this.save.gold; this.player.applyStats(this.save.upgrades); writeSave(this.save); this.audio.coins(); } return r; },
      setLook: (k, id) => { this.save.look[k] = id; this.player.applyLook(this.save.look); writeSave(this.save); },
      repair: () => { this.player.repairAll(); return true; },
      atPort: () => this.docked,
      onOpen: () => { this.prevPhase = this.phase; this.phase = 'yard'; this.yardOrbit = 0; },
      onClose: () => { this.phase = this.prevPhase === 'title' ? 'title' : 'play'; this.docked = false; this.refreshTitle(); },
      click: () => this.audio.click(),
    });

    // State.
    this.phase = 'title';
    this.mode = 'voyage';
    this.selectedMode = 'voyage';
    this.t = 0;        // simulation time
    this.wt = 0;       // wave time
    this.real = 0;
    this.acc = 0;
    this.keys = new Set();
    this.edges = new Set();
    this.mouse = { yaw: 0, pitch: 0.18, fireClick: false, spy: false, lastMove: 0, dragging: false };
    this.camYaw = Math.PI;
    this.camPitch = 0.2;
    this.ammo = 'round';
    this.weather = blendWeather(byId('sunset'), byId('sunset'), 0);
    this.weatherOverride = null;
    this.curseMix = 0;
    this.stormBoost = 0;
    this.windBase = 0.9;
    this.windAngle = 0.9;
    this.waves = packWaves(this.windAngle, 1, 0.5);
    this.kills = 0;
    this.objective = null;
    this.bounty = null;
    this.playerFiredAt = -99;
    this.docked = false;
    this.boarding = null;
    this.hurt = 0;
    this.endShown = false;
    this.nextStrike = 5;
    this.wakes = [];
    this.bannerQueue = [];
    this.lastBossFrac = 1;
    this.cam = new CinematicCam();
    this.score = new SailingScore(this.audio);
    this.score.onLine = (title, text, chorus) => this.showShanty(title, text, chorus);
    this.score.onStop = (callout) => this.shantyStopped(callout);
    this.cruiseT = 0;
    this.autosaveT = 0;
    this.horizon = createHorizonLife(this.scene, this.rng);
    this.waypoints = [];
    this.beacons = this.makeBeacons();
    this.chart = new SeaChart({
      world: () => this.world,
      player: () => this.player,
      objective: () => this.objectiveTarget(),
      enemies: () => this.enemies.filter((e) => e.alive && Math.hypot(e.x - this.player.x, e.z - this.player.z) < 900),
      waypoints: () => this.waypoints,
      setWaypoints: (list) => { this.waypoints = list; },
      harbor: () => this.world.harbor,
      nearestRelic: () => this.nearestRelic(),
      onOpen: () => { this.releaseLock(); this.chartPrev = this.phase; if (this.phase === 'play') this.phase = 'chartopen'; },
      onClose: () => { if (this.phase === 'chartopen') this.phase = 'play'; },
      click: () => this.audio.click(),
    });
    $('btn-chart').addEventListener('click', () => this.chart.toggle());
    $('btn-hud').addEventListener('click', () => this.toggleMinimalHud());
    $('set-minhud').addEventListener('change', (e) => this.setMinimalHud(e.target.checked));
    this.log = new CaptainsLog({
      pm: PROFILES,
      onSelect: (p, isNew) => this.useProfile(p, isNew),
      beforeExport: () => this.saveProgress(),
      click: () => this.audio.click(),
    });
    $('btn-captain').addEventListener('click', () => { this.saveProgress(); this.log.open(); });
    $('hud-captain').addEventListener('click', () => { this.saveProgress(); this.releaseLock(); if (this.phase === 'play') this.pause(true); $('pause').close(); this.log.open(); });
    $('btn-cam').addEventListener('click', () => this.cycleCam());
    $('btn-shanty').addEventListener('click', () => this.toggleShanties());
    $('btn-shanty-next').addEventListener('click', () => this.nextShanty());
    window.addEventListener('pagehide', () => this.saveProgress());
    this.refreshCaptain();
    this.updateShantyButton();
    document.body.classList.toggle('hud-min', !!this.save.settings.minimalHud);
    $('btn-hud').setAttribute('aria-pressed', String(!!this.save.settings.minimalHud));
    $('set-minhud').checked = !!this.save.settings.minimalHud;

    this.bindInput();
    this.setupGuide();
    this.bindTitle();
    this.bindPause();
    this.refreshTitle();
    this.titleSetup();
    window.addEventListener('resize', () => this.resize());
  }

  makePost() {
    const uniforms = {
      tScene: { value: this.rt.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uSpy: { value: 0 },
      uHurt: { value: 0 }, uCurse: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene; uniform vec2 uRes; uniform float uSpy; uniform float uHurt; uniform float uCurse; uniform float uTime; uniform float uFlash;
        varying vec2 vUv;
        void main() {
          vec2 uv = vUv;
          vec2 c = uv - 0.5;
          vec2 ca = c * vec2(uRes.x / uRes.y, 1.0);
          float r = length(ca);
          // Chromatic aberration toward the rim of the spyglass lens.
          // (Only in the spyglass: a constant offset would fringe one-pixel rigging lines.)
          float ab = uSpy * smoothstep(0.12, 0.36, r) * 0.009;
          vec2 dir = (r > 1e-4 ? c / max(length(c), 1e-4) : vec2(0.0)) * ab;
          vec3 col;
          col.r = texture2D(tScene, uv + dir).r;
          col.g = texture2D(tScene, uv).g;
          col.b = texture2D(tScene, uv - dir).b;
          // A soft natural vignette.
          col *= mix(0.8, 1.0, smoothstep(0.95, 0.3, r));
          // Hull damage burns the edges of the view toward powder-flame.
          col = mix(col, col * vec3(1.35, 0.55, 0.42), uHurt * smoothstep(0.25, 0.85, r));
          // The curse lifts the shadows toward ghostlight green.
          col += vec3(0.0, 0.035, 0.022) * uCurse * smoothstep(0.15, 0.95, r);
          float g = fract(sin(dot(uv * uRes + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
          col += (g - 0.5) * 0.01;
          gl_FragColor = vec4(max(col, 0.0), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    return { scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), uniforms, lensFragment: mat.fragmentShader };
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.rt.setSize(Math.floor(w * pr), Math.floor(h * pr));
    this.post.uniforms.uRes.value.set(w * pr, h * pr);
    if (this.composer) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); }
  }

  // ------------------------------------------------------------ Input

  bindInput() {
    const gameKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyF', 'KeyL', 'KeyR', 'KeyT', 'Space', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyC', 'KeyM', 'KeyN', 'KeyG', 'KeyH', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
    window.addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, select, textarea')) return;
      if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) {
        e.preventDefault();
        if (this.guide.active) return;
        this.help.toggle();
        return;
      }
      if (e.code === 'Escape') {
        if (this.phase === 'play' && !this.anyDialogOpen() && !this.guide.active) { e.preventDefault(); this.pause(true); }
        return;
      }
      if (this.phase !== 'play' || this.anyDialogOpen()) return;
      if (gameKeys.has(e.code)) {
        e.preventDefault();
        if (!e.repeat) this.edges.add(e.code);
        this.keys.add(e.code);
      }
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.spy = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.phase !== 'play') return;
      this.audio.init();
      if (e.button === 2) { this.mouse.spy = true; e.preventDefault(); }
      if (e.button === 0) {
        this.mouse.downX = e.clientX; this.mouse.downY = e.clientY; this.mouse.dragging = true; this.mouse.moved = 0;
        if (document.pointerLockElement === this.canvas) this.edges.add('Fire');
        else if (!params.has('nolock') && this.canvas.requestPointerLock) {
          try { const p = this.canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* not allowed: drag-look instead */ }
        }
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.mouse.spy = false;
      if (e.button === 0 && this.mouse.dragging) {
        this.mouse.dragging = false;
        if (this.phase === 'play' && document.pointerLockElement !== this.canvas && this.mouse.moved < 6 && e.target === this.canvas) this.edges.add('Fire');
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (this.phase !== 'play') return;
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && !this.mouse.dragging) return;
      this.mouse.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      const k = this.spyglass.blend > 0.5 ? 0.0006 : 0.0025;
      this.camYaw -= e.movementX * k;
      this.camPitch = Math.max(-0.12, Math.min(0.75, this.camPitch + e.movementY * k * 0.8));
      this.mouse.lastMove = this.real;
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.canvas && this.phase === 'play' && !this.anyDialogOpen() && !this.guide.active && !this.ignoreUnlock) this.pause(true);
      this.ignoreUnlock = false;
    });
    // HUD shot buttons.
    for (const b of document.querySelectorAll('#ammo [data-ammo]')) {
      b.addEventListener('click', () => {
        if (b.dataset.ammo === 'keg') this.edges.add('Space');
        else this.setAmmo(b.dataset.ammo);
      });
    }
    $('btn-help').addEventListener('click', () => this.help.open());
    $('btn-pause').addEventListener('click', () => this.pause(true));
    // Touch controls.
    if (matchMedia('(pointer: coarse)').matches) {
      $('touch').hidden = false;
      const map = { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', port: 'KeyQ', starboard: 'KeyE', keg: 'Space', board: 'KeyF' };
      for (const b of document.querySelectorAll('[data-touch]')) {
        const code = map[b.dataset.touch];
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.audio.init(); this.keys.add(code); this.edges.add(code); });
        const up = () => this.keys.delete(code);
        b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
      }
    }
  }

  anyDialogOpen() {
    return ['pause', 'yard', 'end', 'help', 'logbook', 'chart'].some((id) => $(id).open);
  }

  releaseLock() {
    if (document.pointerLockElement) { this.ignoreUnlock = true; document.exitPointerLock?.(); }
  }

  setAmmo(id) {
    this.ammo = id;
    this.hud.setAmmo(id);
    this.audio.click();
  }

  // ------------------------------------------------------------ Title & dialogs

  bindTitle() {
    const lanterns = [...document.querySelectorAll('.lantern')];
    const pick = (b) => {
      this.selectedMode = b.dataset.mode;
      lanterns.forEach((l) => { l.setAttribute('aria-checked', String(l === b)); l.tabIndex = l === b ? 0 : -1; });
    };
    lanterns.forEach((b, i) => {
      b.tabIndex = i === 0 ? 0 : -1;
      b.addEventListener('click', () => { pick(b); this.audio.init(); this.audio.click(); });
      b.addEventListener('dblclick', () => this.startMode(b.dataset.mode));
      b.addEventListener('keydown', (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (d) { e.preventDefault(); const n = lanterns[(i + d + lanterns.length) % lanterns.length]; pick(n); n.focus(); }
      });
    });
    $('btn-sail').addEventListener('click', () => this.startMode(this.selectedMode));
    $('btn-title-yard').addEventListener('click', () => { this.audio.init(); this.docked = false; this.shipyard.open(); });
    $('btn-title-help').addEventListener('click', () => this.help.open());
  }

  refreshTitle() {
    this.save.gold = this.player.gold;
    $('log-gold').textContent = this.save.gold.toLocaleString();
    $('log-relics').textContent = String(this.save.relics);
    $('log-bosses').textContent = `${this.save.bossesBeaten} of 5`;
    $('log-gauntlet').textContent = this.save.bestGauntlet ? `Wave ${this.save.bestGauntlet}` : '—';
  }

  bindPause() {
    const d = $('pause');
    d.addEventListener('cancel', (e) => { e.preventDefault(); this.pause(false); });
    d.querySelector('[data-pause="resume"]').addEventListener('click', () => this.pause(false));
    d.querySelector('[data-pause="yard"]').addEventListener('click', () => { d.close(); this.shipyard.open(); });
    d.querySelector('[data-pause="weather"]').addEventListener('click', () => { this.cycleWeather(); this.updatePauseWeather(); });
    d.querySelector('[data-pause="help"]').addEventListener('click', () => { d.close(); this.phase = 'play'; this.help.open(); });
    d.querySelector('[data-pause="quit"]').addEventListener('click', () => { d.close(); this.toTitle(); });
    const vol = $('set-volume'), mus = $('set-music'), q = $('set-quality');
    vol.value = this.save.settings.volume; mus.value = this.save.settings.music; q.value = this.save.settings.quality;
    vol.addEventListener('input', () => { this.save.settings.volume = Number(vol.value); this.audio.setVolume(Number(vol.value)); writeSave(this.save); });
    mus.addEventListener('input', () => { this.save.settings.music = Number(mus.value); this.audio.setMusicVolume(Number(mus.value)); writeSave(this.save); });
    q.addEventListener('change', () => { this.save.settings.quality = q.value; writeSave(this.save); this.hud.toast('Quality changes apply the next time you load the game.'); });
    const end = $('end');
    end.addEventListener('cancel', (e) => e.preventDefault());
    end.querySelector('[data-end="again"]').addEventListener('click', () => { end.close(); this.endShown = false; this.startMode(this.mode); });
    end.querySelector('[data-end="title"]').addEventListener('click', () => { end.close(); this.endShown = false; this.toTitle(); });
  }

  updatePauseWeather() {
    const w = this.weather;
    const a = byId(w.from), b = byId(w.to);
    $('pause-weather').textContent = w.u < 0.5 ? a.name : b.name;
  }

  pause(on) {
    const d = $('pause');
    if (on) {
      if (this.phase !== 'play') return;
      this.releaseLock();
      this.phase = 'paused';
      this.keys.clear();
      this.updatePauseWeather();
      d.querySelector('[data-pause="weather"]').hidden = this.mode !== 'voyage';
      if (!d.open) d.showModal();
    } else {
      if (d.open) d.close();
      if (this.phase === 'paused') this.phase = 'play';
    }
  }

  toTitle() {
    this.releaseLock();
    this.phase = 'title';
    this.clearEncounters();
    this.hud.show(false);
    this.hud.clearLog();
    $('title').hidden = false;
    $('spyglass').hidden = true;
    this.save.gold = this.player.gold;
    writeSave(this.save);
    this.refreshTitle();
    this.titleSetup();
    this.audio.setMood('shanty');
  }

  titleSetup() {
    // A brigantine running on a broad reach off Tortuga at sunset.
    this.mode = 'title';
    this.weatherOverride = { id: 'sunset' };
    const h = this.world.harbor;
    const q = this.openWater(h.x + Math.sin(h.heading) * 420, h.z + Math.cos(h.heading) * 420, 0, 200, 260);
    this.player.x = q.x; this.player.z = q.z;
    this.player.heading = this.windAngle + 0.9;
    this.player.sail.speed = 6;
    this.player.trimIndex = 2; this.player.sail.trim = 1;
    this.player.alive = true; this.player.sinkDepth = 0; this.player.sinkT = 0;
    this.player.repairAll();
    this.vortex.strength = 0; this.vortex.depth = 0;
    this.arenaWall.object.visible = false; this.vortexWall.object.visible = false;
  }

  // ------------------------------------------------------------ Guide

  setupGuide() {
    const onTitle = () => this.phase === 'title' || (this.phase === 'yard' && this.prevPhase === 'title');
    const ensureVoyage = async () => {
      if (this.phase === 'title') { this.startMode('voyage', { fromGuide: true }); await new Promise((r) => setTimeout(r, 60)); }
    };
    const steps = [
      { screen: 'title', target: '.lanterns', title: 'Light a lantern to choose a voyage', body: 'Amber is the open sea and its bounties. Emerald is five ghost captains in a row. Flame is the whirlpool gauntlet. Each keeps its own record in the ship\'s log.' },
      { screen: 'title', target: '#btn-title-yard', title: 'The shipwright', body: 'Spend plunder on armour, guns, rigging and swivels, and change the hull stain, canvas, emblem, figurehead and flag. The hull updates as you choose.' },
      { screen: 'game', before: ensureVoyage, target: '#windrose', title: 'Read the wind', body: 'The arrow shows where the wind comes from. Amber arcs are good points of sail; the dark red wedge is <b>in irons</b>, where the ship stalls. It is narrow (about 18° either side of the wind); to sail upwind, zig-zag about 30° off it.' },
      { screen: 'game', target: '#trim', title: 'Set your canvas', body: '<kbd>W</kbd> and <kbd>S</kbd> step between furled, half sail and full billow. Half sail turns tightest. Full billow is fastest. <kbd>A</kbd> and <kbd>D</kbd> put the helm over.' },
      { screen: 'game', target: '#helm .guns', title: 'Gunports open when guns are loaded', body: '<kbd>Q</kbd> fires the port broadside and <kbd>E</kbd> the starboard, rippling bow to stern. Each lid slams shut while its crew reloads, and a fuse line shows how long.' },
      { screen: 'game', target: '#ammo', title: 'Choose your shot', body: '<kbd>1</kbd> Roundshot holes hulls. <kbd>2</kbd> Chainshot shreds sails. <kbd>3</kbd> Grapeshot breaks crews. <kbd>4</kbd> or <kbd>Space</kbd> drops a powder keg astern for anyone chasing you.' },
      { screen: 'game', target: null, title: 'Aim with the sea', body: 'The amber ribbon on the water is where the shot will land, and it swings as the hull rolls. Look up to raise the guns. Left-click fires the side you are facing. Hold right-click for the spyglass.' },
      { screen: 'game', target: '#compass', title: 'The cursed compass', body: 'The green needle points at whatever matters most: your bounty, a sunken relic, the Kraken\'s deep or, when you are hurt, Port Tortuga.' },
      { screen: 'game', target: '#btn-chart', title: 'The sea chart and waypoints', body: 'Press <kbd>G</kbd> for the chart of the archipelago. Click the sea to drop up to five waypoints; the compass and an amber light column at sea lead you to each in turn. <kbd>H</kbd> hides the HUD except the compasses.' },
      { screen: 'game', target: '#objective', title: 'The bounty board', body: 'Your current job and its reward. Sink or board the named ship, raise relics, and three relics wake a ghost galleon from the fog.' },
      { screen: 'game', target: '#lamp', title: 'Lanterns and stealth', body: 'At night <kbd>L</kbd> douses your lanterns, so lookouts see you at a third of the range. Keep out of Royal Navy searchlights.' },
      { screen: 'game', target: '#hull', title: 'Hull, crew and boarding', body: 'Each plank is a tenth of your hull. Grapeshot an enemy until its crew breaks, come within a ship\'s length and press <kbd>F</kbd> to board for double gold and quick repairs. Dock at Tortuga with <kbd>F</kbd> to refit.' },
      { screen: 'game', target: '#btn-help', title: 'Reopen this guide', body: 'Press <kbd>?</kbd> or this key at any time for the captain\'s book: every control, the words of the sea, and this tour again.' },
    ];
    this.guide = new Guide({
      steps,
      canVisit: (s) => s.screen !== 'title' || onTitle(),
      onStart: () => { this.releaseLock(); this.tourWasPhase = this.phase; if (this.phase === 'play') this.phase = 'tour'; },
      onEnd: () => { if (this.phase === 'tour') this.phase = 'play'; },
    });
    this.help = new HelpDrawer({
      onOpen: () => { this.releaseLock(); this.helpPrev = this.phase; if (this.phase === 'play') this.phase = 'helpopen'; },
      onClose: () => { if (this.phase === 'helpopen') this.phase = 'play'; },
      onTour: () => this.guide.start(),
      onTourScreen: () => this.guide.start((s) => (onTitle() ? s.screen === 'title' : s.screen === 'game')),
    });
    // The tour pauses the sim but keeps rendering.
    const origGo = this.guide.go.bind(this.guide);
    this.guide.go = async (i) => { await origGo(i); if (this.phase === 'play') this.phase = 'tour'; };
  }

  // ------------------------------------------------------------ Modes

  clearEncounters() {
    for (const e of this.enemies) e.dispose();
    this.enemies.length = 0;
    this.kraken.dismiss();
    this.combat.clear();
    this.boarding = null;
    this.player.clearGrapples();
    this.bossShip = null;
    this.cam.endTrack();
    if (this.score?.playing) this.score.stop(false);
    this.vortex.strength = 0; this.vortex.depth = 0;
    this.arenaWall.object.visible = false;
    this.vortexWall.object.visible = false;
    this.curseMix = 0;
    this.stormBoost = 0;
  }

  startMode(mode, { fromGuide = false } = {}) {
    this.audio.init();
    this.audio.setVolume(this.save.settings.volume);
    this.audio.setMusicVolume(this.save.settings.music);
    this.clearEncounters();
    this.mode = mode;
    this.selectedMode = mode;
    this.phase = 'play';
    this.endShown = false;
    $('title').hidden = true;
    this.hud.show(true);
    this.hud.clearLog();
    this.player.alive = true; this.player.sinkDepth = 0; this.player.sinkT = 0; this.player.removed = false;
    this.player.applyStats(this.save.upgrades);
    this.player.repairAll();
    this.player.gold = this.save.gold;
    this.player.trimIndex = 1; this.player.sail.trim = 0.5;
    this.player.vx = this.player.vz = 0;
    this.kills = 0;
    this.modeT = 0;
    this.weatherOverride = null;
    this.manualWeather = null;
    this.camYaw = Math.PI; this.camPitch = 0.2;
    this.waypoints = [];
    const st = { kills: 0, gold: 0 };
    this.runStats = st;
    if (mode === 'voyage') this.startVoyage();
    else if (mode === 'armada') this.startArmada();
    else this.startGauntlet();
    this.player.root.position.set(this.player.x, 0, this.player.z);
    this.camYaw = this.player.heading + Math.PI - 0.55;
    if (!fromGuide && !guideSeen() && this.guide && !this.guide.active) this.guide.showInvite();
    else this.guide.hideInvite();
  }

  /** A point of open water at least `margin` from land, searched in rings around (x, z). */
  openWater(x, z, minR, maxR, margin = 160) {
    for (let k = 0; k < 80; k++) {
      const a = this.rng() * Math.PI * 2, r = minR + this.rng() * (maxR - minR);
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (this.colliders.every((c) => Math.hypot(c.x - px, c.z - pz) > c.radius + margin)) return { x: px, z: pz, a };
    }
    return { x: x + minR, z, a: 0 };
  }

  // --- Voyage
  startVoyage() {
    const h = this.world.harbor;
    this.player.x = h.x + Math.sin(h.heading) * 30; this.player.z = h.z + Math.cos(h.heading) * 30;
    this.player.heading = h.heading;
    this.player.sail.speed = 3;
    this.voyage = { spawnT: 2, ghostAt: 3, krakenDone: false, krakenSpot: null, relicCount: this.save.relics };
    // Night and storm start where the day cycle says; begin at noon for a fair start.
    this.cycleOffset = -this.t;
    this.newBounty();
    this.hud.banner('Port Tortuga', 'The trade winds are fair', '', 3);
    this.audio.bell();
  }

  newBounty() {
    const relicsLeft = this.world.relics.filter((r) => !r.taken).length;
    const krakenReady = this.save.relics >= 2 && !this.voyage.krakenDone;
    const b = makeBounty(this.rng, { relicsLeft, krakenReady });
    this.bounty = b;
    if (b.kind === 'sink' || b.kind === 'board') {
      const p = this.openWater(this.player.x, this.player.z, 650, 1000);
      const e = this.spawnEnemy(b.cls, p.x, p.z, { name: b.shipName, bounty: b, heading: this.rng() * 6.28 });
      e.patrol = [this.openWater(p.x, p.z, 300, 500), this.openWater(p.x, p.z, 300, 500)];
      b.ship = e;
    } else if (b.kind === 'relic') {
      b.relic = this.nearestRelic();
    } else if (b.kind === 'kraken') {
      const p = this.openWater(this.player.x, this.player.z, 700, 1100, 420);
      b.spot = p;
      this.voyage.krakenSpot = p;
    }
    this.hud.toast(`New bounty: ${b.title}`, 'gold');
  }

  nearestRelic() {
    let best = null, bd = Infinity;
    for (const r of this.world.relics) {
      if (r.taken) continue;
      const d = Math.hypot(r.x - this.player.x, r.z - this.player.z);
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }

  completeBounty(extra = '') {
    const b = this.bounty;
    if (!b) return;
    this.earn(b.reward);
    this.hud.banner('Bounty paid', `${b.reward.toLocaleString()} gold`, '', 3);
    this.hud.toast(`${b.title}: done. ${extra}`, 'gold');
    this.audio.coins();
    this.bounty = null;
    this.saveProgress();
    setTimeout(() => { if (this.mode === 'voyage' && this.phase !== 'title') this.newBounty(); }, 2500);
  }

  saveProgress() {
    this.save.gold = this.player.gold;
    writeSave(this.save);
  }

  voyageTick(dt) {
    const v = this.voyage;
    const p = this.player;
    // Keep the sea lively: a handful of ships within sailing distance.
    v.spawnT -= dt;
    if (v.spawnT <= 0) {
      v.spawnT = 6;
      for (const e of this.enemies) {
        if (!e.bounty && !e.boss && Math.hypot(e.x - p.x, e.z - p.z) > 2300 && !e.aggro) e.removed = true;
      }
      const ambient = this.enemies.filter((e) => !e.bounty && !e.boss && e.alive).length;
      const night = this.weather.night > 0.5;
      if (ambient < 4) {
        const roll = this.rng();
        const kind = roll < 0.3 ? 'merchant' : roll < 0.55 ? 'sloop' : roll < 0.8 || !night ? 'frigate' : 'raider';
        const q = this.openWater(p.x, p.z, 750, 1300);
        const e = this.spawnEnemy(kind, q.x, q.z, { heading: this.rng() * 6.28, emerge: kind === 'raider' });
        e.patrol = [this.openWater(q.x, q.z, 400, 800), this.openWater(q.x, q.z, 400, 800), this.openWater(p.x, p.z, 300, 600)];
      }
    }
    // Relics.
    for (const r of this.world.relics) {
      if (r.taken) continue;
      if (Math.hypot(r.x - p.x, r.z - p.z) < 20) {
        r.taken = true;
        r.group.visible = false;
        this.save.relics++;
        this.earn(160);
        this.combat.splash(r.x, r.z, 1.2);
        this.hud.banner('A cursed relic is raised', `Relic ${this.save.relics} of 7`, 'curse', 3);
        this.hud.toast('The compass needle shivers. Something stirs in the deep.', 'curse');
        this.audio.coins();
        if (this.bounty?.kind === 'relic') this.completeBounty();
        if (this.save.relics % 3 === 0) this.spawnGhost();
        this.saveProgress();
      }
    }
    // Kraken.
    const b = this.bounty;
    if (b?.kind === 'kraken' && !this.kraken.active && Math.hypot(b.spot.x - p.x, b.spot.z - p.z) < 140) {
      this.kraken.rise(p);
      this.audio.krakenRoar();
      this.audio.setMood('battle');
      this.combat.addShake(0.6);
      this.hud.banner('From the black water', 'The Kraken rises', 'danger', 3.6);
      this.hud.toast('Blast the glowing weak spots on each tentacle.', 'danger');
    }
    if (b?.kind === 'kraken' && this.kraken.state === 'defeated' && !v.krakenDone) {
      v.krakenDone = true;
      this.completeBounty('The beast sinks into the abyss.');
    }
    // Bounty ship lost (sunk by someone else or far away) — post a new one.
    if (b && (b.kind === 'sink' || b.kind === 'board') && b.ship && b.ship.removed && !b.done) {
      b.done = true;
      this.bounty = null;
      setTimeout(() => { if (this.mode === 'voyage') this.newBounty(); }, 2000);
    }
    // Docking.
    const hb = this.world.harbor;
    this.inHarbor = Math.hypot(hb.x - p.x, hb.z - p.z) < hb.radius + 25;
  }

  spawnGhost() {
    const p = this.player;
    const q = this.openWater(p.x, p.z, 280, 380, 120);
    const g = this.spawnEnemy('ghost', q.x, q.z, { heading: bearing(q.x, q.z, p.x, p.z), aggro: true });
    g.name = 'A Cursed Ghost Galleon';
    this.hud.banner('Out of the emerald fog', 'A ghost galleon rises', 'curse', 3.6);
    this.audio.setMood('curse');
    return g;
  }

  // --- Armada
  startArmada() {
    const c = this.openWater(1500, 1500, 0, 900, 700);
    this.arena = { x: c.x, z: c.z, radius: GHOST_CAPTAINS[0].arena, boss: 0, t: 0, between: 3, cleared: 0 };
    this.player.x = c.x; this.player.z = c.z - 150;
    this.player.heading = this.windAngle + 1.1;
    this.player.sail.speed = 5;
    this.arenaWall.object.visible = true;
    this.arenaWall.object.position.set(c.x, 0, c.z);
    this.arenaWall.setRadius(this.arena.radius);
    this.hud.banner('The Cursed Armada', 'Five captains wait in the fog', 'curse', 3.5);
    this.audio.setMood('curse');
  }

  armadaTick(dt) {
    const a = this.arena;
    const p = this.player;
    a.t += dt;
    if (!this.bossShip) {
      a.between -= dt;
      if (a.between <= 0 && a.boss < GHOST_CAPTAINS.length) {
        const cap = GHOST_CAPTAINS[a.boss];
        a.radius = cap.arena;
        a.t = 0;
        const q = { x: a.x + Math.sin(p.heading) * 240, z: a.z + Math.cos(p.heading) * 240 };
        const boss = this.spawnEnemy('ghost', q.x, q.z, {
          name: cap.ship, hull: cap.hull, aggro: true, heading: bearing(q.x, q.z, p.x, p.z), caliber: 1 + a.boss * 0.12,
          boss: { ...cap, speedMult: 1 + a.boss * 0.05 }, accuracy: 0.8 + a.boss * 0.04,
        });
        boss.captain = cap.name;
        this.bossShip = boss;
        for (let k = 0; k < cap.escorts; k++) {
          const eq = this.openWater(a.x, a.z, 150, 260, 60);
          this.spawnEnemy('raider', eq.x, eq.z, { aggro: true, emerge: true, heading: this.rng() * 6.28 });
        }
        if (cap.maelstrom) {
          this.vortex.x = a.x; this.vortex.z = a.z; this.vortex.radius = 180;
          this.vortexWall.object.visible = true;
          this.vortexWall.object.position.set(a.x, -6, a.z);
          this.vortexWall.setRadius(150);
        }
        this.hud.banner(`Ghost captain ${a.boss + 1} of 5`, cap.name, 'curse', 3.8);
        this.audio.setMood('battle');
      }
    } else if (!this.bossShip.alive) {
      // Boss down.
      const cap = GHOST_CAPTAINS[a.boss];
      const gold = 400 + a.boss * 200;
      this.earn(gold);
      p.hull = Math.min(p.hullMax, p.hull + p.hullMax * 0.4);
      p.kegs = p.stats.kegs;
      this.hud.banner('Laid to rest', `${cap.name}`, 'curse', 3.5);
      this.hud.toast(`${gold} gold of cursed doubloons. Hull patched.`, 'gold');
      this.audio.coins();
      a.boss++;
      this.save.bossesBeaten = Math.max(this.save.bossesBeaten, a.boss);
      this.saveProgress();
      this.bossShip = null;
      a.between = 6;
      this.audio.setMood('curse');
      if (a.boss >= GHOST_CAPTAINS.length) this.finish('victory');
    }
    // The storm ring tightens; outside it the sea tears at the hull.
    const r = this.bossShip ? arenaRadius(a.radius, a.t) : a.radius;
    this.arenaWall.setRadius(r);
    const d = Math.hypot(p.x - a.x, p.z - a.z);
    if (d > r - 10) {
      p.hull = Math.max(0, p.hull - dt * 5);
      const k = (d - (r - 10)) * 0.04;
      p.x -= ((p.x - a.x) / d) * k; p.z -= ((p.z - a.z) / d) * k;
      if (!this.ringWarned) { this.ringWarned = true; this.hud.toast('The storm wall is tearing at the hull. Turn back inside the ring.', 'danger'); }
    } else this.ringWarned = false;
    const last = GHOST_CAPTAINS[Math.min(a.boss, 4)];
    this.curseMix = 0.75;
    this.stormBoost = 0.15 + a.boss * 0.12;
    if (last.maelstrom && this.bossShip) { this.vortex.strength = Math.min(0.7, this.vortex.strength + dt * 0.05); this.vortex.depth = 14 * this.vortex.strength; }
    // Keep the enemies inside the ring too.
    for (const e of this.enemies) {
      const de = Math.hypot(e.x - a.x, e.z - a.z);
      if (de > r - 20) { e.x -= ((e.x - a.x) / de) * 0.6; e.z -= ((e.z - a.z) / de) * 0.6; }
    }
  }

  // --- Gauntlet
  startGauntlet() {
    const c = this.openWater(-1500, 1500, 0, 900, 700);
    this.gauntlet = { x: c.x, z: c.z, wave: 0, between: 3, active: false };
    this.vortex.x = c.x; this.vortex.z = c.z; this.vortex.radius = 230; this.vortex.strength = 0.4; this.vortex.depth = 9;
    this.vortexWall.object.visible = true;
    this.vortexWall.object.position.set(c.x, -6, c.z);
    this.vortexWall.setRadius(170);
    const a = 0.3;
    this.player.x = c.x + Math.sin(a) * 400; this.player.z = c.z + Math.cos(a) * 400;
    this.player.heading = a + Math.PI / 2;
    this.player.sail.speed = 6;
    this.hud.banner('The Maelstrom Gauntlet', 'Hold the rim', 'danger', 3.5);
    this.audio.setMood('battle');
  }

  gauntletTick(dt) {
    const g = this.gauntlet;
    const p = this.player;
    const alive = this.enemies.filter((e) => e.alive).length;
    if (g.active && alive === 0) {
      g.active = false;
      g.between = 5;
      const w = gauntletWave(g.wave);
      this.earn(w.bonus);
      p.hull = Math.min(p.hullMax, p.hull + p.hullMax * 0.2);
      p.kegs = Math.min(p.stats.kegs, p.kegs + 2);
      this.hud.banner(`Wave ${g.wave} survived`, `${w.bonus} gold`, '', 2.6);
      this.save.bestGauntlet = Math.max(this.save.bestGauntlet, g.wave);
      this.saveProgress();
    }
    if (!g.active) {
      g.between -= dt;
      if (g.between <= 0) {
        g.wave++;
        g.active = true;
        const w = gauntletWave(g.wave);
        const spawn = (kind, n) => {
          for (let i = 0; i < n; i++) {
            const a = this.rng() * Math.PI * 2, r = 650 + this.rng() * 150;
            this.spawnEnemy(kind, g.x + Math.sin(a) * r, g.z + Math.cos(a) * r, { aggro: true, emerge: kind === 'raider', heading: a + Math.PI });
          }
        };
        spawn('raider', w.raiders);
        spawn('frigate', w.frigates);
        spawn('ghost', w.ghosts);
        this.stormBoost = w.storm;
        this.hud.banner('The whirlpool widens', `Wave ${g.wave}`, 'danger', 2.6);
      }
    }
    const w = gauntletWave(Math.max(1, g.wave));
    this.vortex.strength += (w.vortex - this.vortex.strength) * Math.min(1, dt * 0.2);
    this.vortex.depth = 18 * this.vortex.strength;
    this.stormBoost = w.storm;
    this.curseMix = 0.35;
    // The eye drags the unwary down.
    const d = Math.hypot(p.x - g.x, p.z - g.z);
    if (d < 90) {
      p.hull = Math.max(0, p.hull - dt * 18);
      if (!this.eyeWarned) { this.eyeWarned = true; this.hud.toast('The eye of the maelstrom is dragging you under. Full sail, away from the centre!', 'danger'); }
    } else this.eyeWarned = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const de = Math.hypot(e.x - g.x, e.z - g.z);
      if (de < 80) e.hull = Math.max(0, e.hull - dt * 12);
    }
  }

  spawnEnemy(kind, x, z, o = {}) {
    const e = new EnemyShip(this.scene, kind, { x, z, ...o });
    this.enemies.push(e);
    return e;
  }

  finish(kind) {
    if (this.endShown) return;
    this.endShown = true;
    this.releaseLock();
    this.saveProgress();
    const d = $('end');
    const st = this.runStats;
    let kicker, title, body;
    if (kind === 'victory') {
      kicker = 'The curse is broken'; title = 'The Black Horizon clears';
      body = 'All five ghost captains are laid to rest. The fog lifts off the armada\'s graves.';
    } else if (this.mode === 'gauntlet') {
      kicker = 'Dragged into the deep'; title = `You held the rim for ${Math.max(0, this.gauntlet.wave - 1)} ${this.gauntlet.wave - 1 === 1 ? 'wave' : 'waves'}`;
      body = 'The whirlpool takes every ship in the end. Refit and try for one more wave.';
    } else if (this.mode === 'armada') {
      kicker = 'Sunk in the storm ring'; title = `${this.arena.boss} of 5 captains beaten`;
      body = 'Your brigantine goes down with her colours flying. The shipwright can make her tougher.';
    } else {
      kicker = 'Sunk'; title = 'Davy Jones takes his due';
      body = 'You wash up at Port Tortuga. A quarter of the gold in the hold went down with the ship.';
      this.player.gold = Math.floor(this.player.gold * 0.75);
      this.saveProgress();
    }
    d.dataset.tone = kind === 'victory' ? 'win' : 'sunk';
    $('end-kicker').textContent = kicker;
    $('end-title').textContent = title;
    $('end-body').textContent = body;
    const dl = $('end-stats');
    dl.textContent = '';
    for (const [k, v] of [['Ships sunk or taken', st.kills], ['Gold this voyage', st.gold.toLocaleString()], ['Gold in the hold', this.player.gold.toLocaleString()]]) {
      const div = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = String(v);
      div.append(dt, dd); dl.appendChild(div);
    }
    this.phase = 'end';
    setTimeout(() => d.showModal(), kind === 'victory' ? 600 : 1600);
  }

  // ------------------------------------------------------------ Captains

  /** Switch to a captain from the logbook: their gold, refits, livery and settings. */
  useProfile(profile, isNew = false) {
    if (this.captain && this.captain.id !== profile.id) this.saveProgress();
    this.captain = profile;
    this.save = profile.save;
    const p = this.player;
    p.gold = this.save.gold;
    p.name = profile.ship;
    p.applyStats(this.save.upgrades);
    p.repairAll();
    p.applyLook(this.save.look);
    this.audio.volume = this.save.settings.volume;
    this.audio.musicVolume = this.save.settings.music;
    $('set-volume').value = this.save.settings.volume;
    $('set-music').value = this.save.settings.music;
    $('set-quality').value = this.save.settings.quality;
    this.refreshCaptain();
    this.refreshTitle();
    this.updateShantyButton();
    this.setMinimalHud(!!this.save.settings.minimalHud);
    if (this.phase !== 'title') this.toTitle();
    this.hud.toast(isNew ? `Captain ${profile.captain} signs the log. Fair winds.` : `Welcome back, Captain ${profile.captain}.`, 'gold');
    if (!guideSeen()) this.guide.showInvite();
  }

  refreshCaptain() {
    const c = this.captain;
    const r = rankFor(this.save);
    const name = c ? `Captain ${c.captain}` : 'Sign the log';
    const rank = c ? `${r.name} · ${c.ship}` : 'No captain yet';
    $('title-captain').textContent = name; $('title-rank').textContent = rank;
    $('hud-captain-name').textContent = name; $('hud-rank').textContent = r.name;
    this.lastRank = this.lastRank ?? r.name;
    if (r.name !== this.lastRank) {
      this.lastRank = r.name;
      if (this.phase === 'play') this.hud.banner('The taverns whisper your name', `Captain ${c?.captain ?? ''}, ${r.name}`, '', 3.5);
    }
  }

  /** Gold won at sea counts toward plunder, notoriety and rank. */
  earn(gold) {
    this.player.gold += gold;
    this.runStats.gold += gold;
    this.save.stats.plundered += gold;
    this.refreshCaptain();
  }

  // ------------------------------------------------------------ Waypoints & HUD

  /** Amber light columns that mark waypoints at sea, visible from kilometres away. */
  makeBeacons() {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
    geo.translate(0, 0.5, 0);
    const ringGeo = new THREE.RingGeometry(0.8, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const list = [];
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0.5 }, uColor: { value: new THREE.Color('#f2a33a') } },
        vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float uOpacity; uniform vec3 uColor; varying float vY; void main(){ float a = (1.0 - vY) * (0.35 + 0.65 * smoothstep(0.0, 0.05, vY)); gl_FragColor = vec4(uColor * 2.0, a * uOpacity); }',
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      });
      const col = new THREE.Mesh(geo, mat);
      col.frustumCulled = false;
      col.renderOrder = 9;
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#f2a33a', transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
      ring.renderOrder = 9;
      col.visible = ring.visible = false;
      col.name = 'waypointBeacon';
      this.scene.add(col, ring);
      list.push({ col, ring });
    }
    return list;
  }

  /** Place the beacons, and retire waypoint 1 when the ship reaches it. */
  updateWaypoints() {
    const p = this.player;
    const atSea = this.mode !== 'title' && this.phase !== 'title';
    if (atSea && this.waypoints.length && p.alive) {
      const w = this.waypoints[0];
      if (Math.hypot(w.x - p.x, w.z - p.z) < WAYPOINT_REACHED) {
        this.waypoints.shift();
        this.audio.bell();
        this.hud.toast(this.waypoints.length ? `Waypoint reached. ${this.waypoints.length} to go.` : 'Final waypoint reached.', 'gold');
      }
    }
    const cam = this.camera.position;
    this.beacons.forEach((b, i) => {
      const w = atSea ? this.waypoints[i] : null;
      b.col.visible = b.ring.visible = !!w;
      if (!w) return;
      const d = Math.hypot(w.x - cam.x, w.z - cam.z);
      // Wider with distance, so a far waypoint still reads as a column of light.
      const r = Math.max(1.5, d / 260);
      const y = this.waterAt(w.x, w.z);
      b.col.position.set(w.x, y - 2, w.z);
      b.col.scale.set(r, 160 + d * 0.04, r);
      b.col.material.uniforms.uOpacity.value = (i === 0 ? 0.55 : 0.25) * Math.min(1, d / 60);
      b.ring.position.set(w.x, y + 0.4, w.z);
      b.ring.scale.setScalar(WAYPOINT_REACHED * (0.85 + 0.15 * Math.sin(this.real * 2)));
      b.ring.material.opacity = (i === 0 ? 0.55 : 0.25) * Math.min(1, d / 40);
    });
  }

  setMinimalHud(on) {
    this.save.settings.minimalHud = !!on;
    document.body.classList.toggle('hud-min', !!on);
    $('btn-hud').setAttribute('aria-pressed', String(!!on));
    $('btn-hud').title = on ? 'Show the full HUD (H)' : 'Hide HUD (H)';
    $('set-minhud').checked = !!on;
    writeSave(this.save);
  }

  toggleMinimalHud() {
    this.setMinimalHud(!this.save.settings.minimalHud);
    this.hud.toast(this.save.settings.minimalHud ? 'HUD hidden: compasses only. Press H to bring it back.' : 'Full HUD restored.');
  }

  // ------------------------------------------------------------ Camera modes

  cycleCam() {
    const name = this.cam.cycle();
    const tag = $('cammode');
    tag.textContent = `${name} (C)`;
    tag.hidden = false;
    clearTimeout(this.camTagT);
    this.camTagT = setTimeout(() => { tag.hidden = true; }, 2200);
    document.body.classList.toggle('cine', this.cam.mode !== 0);
    this.audio.click();
  }

  // ------------------------------------------------------------ Shanties

  shantiesOn() { return this.save.settings.shanties !== false; }

  toggleShanties() {
    this.save.settings.shanties = !this.shantiesOn();
    if (!this.shantiesOn() && this.score.playing) this.score.stop(false);
    this.cruiseT = this.shantiesOn() ? 4 : 0;
    this.updateShantyButton();
    this.hud.toast(this.shantiesOn() ? 'Sailing score on.' : 'Sailing score off. The sea and the guns still sound.');
    writeSave(this.save);
  }

  nextShanty() {
    if (!this.shantiesOn()) { this.toggleShanties(); }
    this.audio.init();
    const song = this.score.next();
    if (!this.score.playing && this.phase === 'play' && !this.hostileNear()) this.score.start(this.score.songIndex);
    this.hud.toast(`Next track: ${song.title}.`);
  }

  updateShantyButton() {
    const on = this.shantiesOn();
    $('btn-shanty').setAttribute('aria-pressed', String(on));
    $('shanty-toggle-label').textContent = on ? 'Score on' : 'Score off';
  }

  showShanty(title, text, chorus) {
    const box = $('shanty');
    box.dataset.quiet = 'false';
    $('shanty-title').textContent = title;
    const line = $('shanty-line');
    line.dataset.tone = '';
    line.textContent = text;
  }

  shantyStopped(callout) {
    const box = $('shanty');
    if (callout) {
      box.dataset.quiet = 'false';
      $('shanty-title').textContent = 'The bosun';
      const line = $('shanty-line');
      line.dataset.tone = 'callout';
      line.textContent = 'Man the guns, Captain!';
      clearTimeout(this.calloutT);
      this.calloutT = setTimeout(() => { if (!this.score.playing) box.dataset.quiet = 'true'; }, 2600);
    } else box.dataset.quiet = 'true';
  }

  hostileNear() {
    const p = this.player;
    if (this.kraken.active || this.boarding) return true;
    if (this.t - this.playerFiredAt < 12) return true;
    return this.enemies.some((e) => e.alive && e.aggro && !e.surrendered && Math.hypot(e.x - p.x, e.z - p.z) < 480);
  }

  /** Out of combat with canvas set, the crew strikes up after a few seconds; combat cuts them off. */
  updateShanties(dt) {
    const box = $('shanty');
    const play = this.phase === 'play';
    box.hidden = !(play || this.phase === 'tour' || this.phase === 'paused');
    if (!play) {
      if (this.score.playing && (this.phase === 'title' || this.phase === 'end' || this.phase === 'yard')) this.score.stop(false);
      return;
    }
    const hostile = this.hostileNear();
    if (hostile) {
      if (this.score.playing) this.score.stop(true);
      this.cruiseT = 0;
    } else if (this.shantiesOn() && this.player.alive && this.player.sail.trim >= 0.5) {
      this.cruiseT += dt;
      if (this.cruiseT > 5 && !this.score.playing && this.audio.enabled) this.score.start();
    } else {
      this.cruiseT = 0;
      if (this.score.playing) this.score.stop(false);
    }
    this.audio.duck(this.score.playing);
  }

  // ------------------------------------------------------------ Weather

  cycleWeather() {
    // Voyage only: step to the next state with a short blend.
    const order = ['noon', 'sunset', 'midnight', 'hurricane', 'cursed'];
    const cur = this.manualWeather?.to || (this.weather.u < 0.5 ? this.weather.from : this.weather.to);
    const next = order[(order.indexOf(cur) + 1) % order.length];
    this.manualWeather = { from: cur, to: next, t: 0 };
    this.hud.toast(`The weather turns: ${byId(next).name}.`);
  }

  updateWeather(dt) {
    let a, b, u;
    if (this.weatherOverride) { a = b = byId(this.weatherOverride.id); u = 0; }
    else if (this.manualWeather) {
      const m = this.manualWeather;
      m.t += dt;
      a = byId(m.from); b = byId(m.to); u = Math.min(1, m.t / 6);
    } else if (this.mode === 'voyage') {
      const c = cycleAt(this.t + (this.cycleOffset ?? 0));
      a = byId(c.a); b = byId(c.b); u = c.u;
    } else if (this.mode === 'armada') { a = byId('cursed'); b = byId('hurricane'); u = Math.min(0.6, this.stormBoost * 0.6); }
    else { a = byId('hurricane'); b = byId('cursed'); u = 0.35; }
    const w = blendWeather(a, b, u, this.weather);
    // Ghost galleons drag the emerald fog with them.
    let nearGhost = 0;
    for (const e of this.enemies) if (e.ghostly && e.alive) nearGhost = Math.max(nearGhost, 1 - Math.min(1, Math.hypot(e.x - this.player.x, e.z - this.player.z) / 600));
    const curse = Math.max(this.curseMix, nearGhost * 0.7, this.kraken.active ? 0.3 : 0);
    if (curse > 0.01) mixToward(w, byId('cursed'), curse * (this.mode === 'gauntlet' ? 0.6 : 1));
    if (this.stormBoost > 0) mixToward(w, byId('hurricane'), Math.min(0.85, this.stormBoost) * (this.mode === 'armada' ? 0.7 : 1));
    if (this.kraken.active) mixToward(w, byId('midnight'), 0.35);
    return w;
  }

  applyWeather(w, dt) {
    applyWeather(this.sky, w);
    this.sky.uWind.value.set(Math.sin(this.windAngle), Math.cos(this.windAngle));
    this.ocean.uniforms.uDeep.value.setRGB(...w.deep, THREE.SRGBColorSpace);
    this.ocean.uniforms.uShallow.value.setRGB(...w.shallow, THREE.SRGBColorSpace);
    this.ocean.uniforms.uBio.value = w.bio;
    this.ocean.uniforms.uStorm.value = Math.min(1, w.rain * 0.6 + (w.waveAmp - 0.6) / 1.5);
    this.ocean.uniforms.uWaveAmp.value = w.waveAmp;
    this.windSpeed = w.windSpeed;
    packWaves(this.windAngle, w.waveAmp, w.choppy, this.waves);
    // Light.
    const s = sunVector(Math.max(w.sunElev, 2), w.sunAz);
    const p = this.player;
    this.sun.position.set(p.x + s.x * 220, s.y * 220, p.z + s.z * 220);
    this.sun.target.position.set(p.x, 0, p.z);
    this.sun.color.setRGB(...w.sunColor, THREE.SRGBColorSpace);
    this.sun.intensity = w.sunPower * (1 - w.cloud * 0.55) * 1.1 + this.lightning.state.flash * 2.5;
    this.hemi.color.setRGB(...w.zenith, THREE.SRGBColorSpace).lerp(WHITE, 0.25);
    this.hemi.groundColor.setRGB(...w.deep, THREE.SRGBColorSpace);
    this.hemi.intensity = 0.55 * w.ambient + 0.35 + this.lightning.state.flash * 1.5;
    this.scene.fog.color.setRGB(...w.fog, THREE.SRGBColorSpace);
    this.scene.fog.density = w.fogDensity;
    this.renderer.toneMappingExposure = w.exposure;
    this.scene.environmentIntensity = 0.35 + 0.5 * w.ambient;
    // Lightning.
    const L = this.lightning;
    if (w.lightning > 0.2 && this.phase !== 'title') {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0) {
        const a = this.rng() * 6.28, r = 300 + this.rng() * 1200;
        L.strike(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, w.curse > 0.5);
        this.audio.thunder(r / 343, Math.min(1, 0.4 + w.lightning * 0.6));
        this.nextStrike = 2 + this.rng() * 9 / w.lightning;
      }
    }
    L.update(dt);
    this.sky.uFlash.value = L.state.flash * (0.6 + 0.4 * w.lightning);
    this.sky.uFlashColor.value.copy(L.state.color);
  }

  updateEnv(dt) {
    if (this.envLocked) return; // an HDR environment from assetHooks.js is in charge
    this.envTimer -= dt;
    if (this.envTimer > 0 && this.envRT) return;
    this.envTimer = 2.5;
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 10000);
    this.scene.environment = this.envRT.texture;
    old?.dispose();
  }

  // ------------------------------------------------------------ Simulation

  /** One fixed physics step. */
  step(dt) {
    this.t += dt;
    this.wt += dt;
    const now = this.t;
    const p = this.player;
    const k = this.keys, ed = this.edges;
    const playing = this.phase === 'play';
    // Wind veers slowly.
    this.windAngle = this.windBase + Math.sin(this.t * 0.011) * 0.5 + Math.sin(this.t * 0.037) * 0.15;

    // --- Helm.
    if (playing && p.alive) {
      if (ed.has('KeyW')) p.trimUp();
      if (ed.has('KeyS')) p.trimDown();
      const r = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      p.sail.rudder += (r - p.sail.rudder) * Math.min(1, dt * 3);
      if (ed.has('Digit1')) this.setAmmo('round');
      if (ed.has('Digit2')) this.setAmmo('chain');
      if (ed.has('Digit3')) this.setAmmo('grape');
      if (ed.has('KeyL')) { p.setLanterns(!p.lanternsOn); this.hud.toast(p.lanternsOn ? 'Lanterns lit.' : 'Lanterns doused. Run dark.', p.lanternsOn ? '' : 'navy'); }
      if (ed.has('KeyT') && this.mode === 'voyage') this.cycleWeather();
      const elev = this.gunElevation();
      if (ed.has('KeyQ')) this.playerBroadside('port', elev);
      if (ed.has('KeyE')) this.playerBroadside('starboard', elev);
      if (ed.has('Fire')) this.playerBroadside(this.aimSide, elev);
      if (ed.has('Space') || ed.has('Digit4')) {
        const kg = p.dropKeg();
        if (kg) { this.combat.dropKeg(kg); this.hud.toast(`Powder keg over the stern. ${p.kegs} left.`); this.audio.splash(kg.x, kg.z, 0.4); }
        else this.hud.toast('The keg rack is empty. Restock at Port Tortuga.', 'danger');
      }
      if (ed.has('KeyR')) this.fireMortar();
      if (ed.has('KeyC')) this.cycleCam();
      if (ed.has('KeyG')) { this.keys.clear(); this.chart.open(); }
      if (ed.has('KeyH')) this.toggleMinimalHud();
      if (ed.has('KeyM')) this.toggleShanties();
      if (ed.has('KeyN')) this.nextShanty();
      if (ed.has('KeyF')) this.interact();
    } else if (this.phase === 'title') {
      // Autopilot: hold a broad reach and steer clear of land.
      const want = this.windAngle + 0.75;
      p.sail.rudder = Math.max(-1, Math.min(1, -wrapAngle(want - p.heading) * 2));
    }
    ed.clear();

    // --- Ships.
    const world = { waves: this.waves, t: this.wt, vortex: this.vortex, windAngle: this.windAngle, windSpeed: this.windSpeed || 8, colliders: this.colliders, rain: this.weather.rain };
    p.physicsStep(dt, world, (v, s) => { this.combat.bowSpray(v, s); if (s > 0.5) this.audio.splash(v.x, v.z, s); });
    p.tick(dt);
    if (this.kraken.active && this.kraken.grips > 0) {
      p.sail.speed = Math.min(p.sail.speed, 2.2);
      p.hull = Math.max(0, p.hull - dt * 1.1 * this.kraken.grips * (1 - p.armor));
    }
    p.releaseShots(now, (v, g, side, index) => this.emitShot(v, g, side, index));
    const ctx = { player: p, night: this.weather.night, fog: Math.min(1, this.weather.fogDensity * 400), t: this.t, colliders: this.colliders, playerFiredAt: this.playerFiredAt, now };
    for (const e of this.enemies) {
      const shot = playing || this.phase === 'end' ? e.think(dt, ctx) : null;
      if (shot) {
        e.nextShot = shot;
        e.queueBroadside(shot.side, now, 0.06);
      }
      if (e.volleyLeft > 0 && e.loadedCount(e.nextShot?.side || 'port') > 3 && e.fireT < 2.6) {
        e.volleyLeft--;
        e.queueBroadside(e.nextShot.side === 'port' ? 'starboard' : 'port', now, 0.05);
      }
      e.physicsStep(dt, world);
      e.reloadStep(dt);
      e.releaseShots(now, (v, g, side) => this.emitShot(v, g, side));
    }
    // Ship-to-ship contact (rams).
    const all = [p, ...this.enemies];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        if (!a.alive || !b.alive) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const min = (a.beam + b.beam) * 0.55 + Math.min(a.length, b.length) * 0.18;
        if (d < min && d > 1e-3) {
          const push = (min - d) / 2;
          a.x -= (dx / d) * push; a.z -= (dz / d) * push;
          b.x += (dx / d) * push; b.z += (dz / d) * push;
          const rel = Math.hypot((a.velX ?? 0) - (b.velX ?? 0), (a.velZ ?? 0) - (b.velZ ?? 0));
          if (rel > 4) {
            const dmg = rel * (b.ramming > 0 || a.ramming > 0 ? 2.2 : 0.6) * dt * 8;
            a.hull = Math.max(0, a.hull - dmg); b.hull = Math.max(0, b.hull - dmg);
            if (a === p || b === p) { this.combat.addShake(0.25); this.combat.splinterBurst((a.x + b.x) / 2, a.y + 3, (a.z + b.z) / 2, 4); }
            if (b.ramming > 0) b.ramming = 0;
          }
        }
      }
    }

    // --- Monster.
    if (this.kraken.active) {
      this.kraken.update(dt, this.t, p, this.waves, this.wt, {
        splash: (x, z, s) => { this.combat.splash(x, z, s); this.audio.splash(x, z, s); },
        slam: (tn, pt) => {
          p.hull = Math.max(0, p.hull - 9 * (1 - p.armor));
          p.rollV += (this.rng() - 0.5) * 0.3;
          this.combat.addShake(0.75, 0, 0);
          this.combat.splinterBurst(pt.x, pt.y, pt.z, 14);
          this.combat.splash(pt.x, pt.z, 1.2, pt.y - 2);
          this.audio.woodHit(pt.x, pt.z, 1.6);
          this.hurt = 1;
        },
        grip: (on) => { if (on) this.hud.toast('A tentacle grips the hull! Shoot its weak spot to break free.', 'danger'); },
      });
    }

    // --- Combat & FX.
    this.combat.update(dt, {
      ships: all, player: p, kraken: this.kraken, waves: this.waves, wt: this.wt, vortex: this.vortex,
      windX: Math.sin(this.windAngle) * (this.windSpeed || 8), windZ: Math.cos(this.windAngle) * (this.windSpeed || 8), t: this.t,
      onShipHit: (s, res, ball) => this.onShipHit(s, res, ball),
      onKrakenHit: (tn, weak, died) => {
        this.audio.woodHit(tn.root.x, tn.root.z, 0.7);
        if (weak) this.hud.toast(died ? 'A tentacle thrashes and sinks!' : 'A weak spot bursts with light!', 'curse');
        if (died) { this.audio.krakenRoar(); this.combat.addShake(0.4); }
      },
      onKeg: (x, z) => this.audio.kegBlast(x, z),
      onSplash: (x, z, b) => {
        if (b.ammo !== 'grape' || this.rng() < 0.2) this.audio.splash(x, z, b.ammo === 'grape' ? 0.3 : 0.8);
        if (b.shell) this.shellBlast(x, this.waterAt(x, z), z, b.owner);
      },
    });
    for (const s of all) {
      for (const f of s.fires) {
        _tmp.set(f.x, f.y, f.z);
        s.model.body.localToWorld(_tmp);
        this.combat.deckFire(_tmp.x, _tmp.y, _tmp.z);
      }
    }

    // --- Boarding.
    if (this.boarding) {
      const B = this.boarding;
      B.t += dt;
      const e = B.ship;
      // Hulls drawn together by the grapples.
      const dx = e.x - p.x, dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 14) { e.x -= (dx / d) * dt * 4; e.z -= (dz / d) * dt * 4; }
      e.sail.speed *= 1 - dt; p.sail.speed *= 1 - dt * 0.8;
      if (B.t > 2.4 || !e.alive) this.finishBoarding();
    }

    // --- Modes.
    if (playing) {
      this.modeT += dt;
      if (this.mode === 'voyage') this.voyageTick(dt);
      else if (this.mode === 'armada') this.armadaTick(dt);
      else if (this.mode === 'gauntlet') this.gauntletTick(dt);
      if (!p.alive && !this.endShown) this.finish('sunk');
    }

    // Retire wrecks.
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.removed || (e.surrendered && e.surrenderT !== undefined && (e.surrenderT += dt) > 10)) {
        e.dispose();
        this.enemies.splice(i, 1);
      }
    }
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
  }

  gunElevation() {
    // Looking up (a lower camera) raises the guns; the default view lands about 85 m out.
    return Math.max(-0.02, Math.min(0.24, 0.04 + (0.2 - this.camPitch) * 0.55));
  }

  /** Which broadside faces where the camera is looking. */
  get aimSide() {
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    const h = this.player.heading;
    const portX = Math.cos(h), portZ = -Math.sin(h);
    return fx * portX + fz * portZ > 0 ? 'port' : 'starboard';
  }

  playerBroadside(side, elev) {
    const p = this.player;
    this.pendingElevation = elev;
    const loaded = p.loadedCount(side);
    if (p.fireBroadside(side, this.t)) {
      this.playerFiredAt = this.t;
      // A full (or nearly full) broadside earns the slow-motion tracking shot.
      this.trackBall = loaded >= 7 ? Math.floor(loaded / 2) : -1;
      this.audio.setMood(this.mode === 'voyage' ? 'battle' : this.audio.mood);
      this.lastCombat = this.real;
    } else if (p.loadedCount(side) === 0) {
      this.hud.toast(`${side === 'port' ? 'Port' : 'Starboard'} guns are still reloading.`);
    }
  }

  emitShot(v, g, side, index) {
    const p = this.player;
    if (v === p) {
      this.combat.fireGun(p, g, side, this.pendingElevation ?? this.gunElevation(), this.ammo, { isPlayer: true });
      if (index === this.trackBall) { this.trackBall = -1; this.cam.onBroadside([this.combat.balls[this.combat.balls.length - 1]]); }
      const sx = side === 'port' ? Math.cos(p.heading) : -Math.cos(p.heading);
      const sz = side === 'port' ? -Math.sin(p.heading) : Math.sin(p.heading);
      this.combat.addShake(0.12, -sx, -sz);
      this.audio.cannon(p.x + sx * 5, p.z + sz * 5);
    } else {
      const shot = v.nextShot || { elevation: 0.08, ammo: 'round' };
      this.combat.fireGun(v, g, side, shot.elevation, shot.ammo, { ghost: v.faction === 'cursed' });
      this.audio.cannon(v.x, v.z, { ghost: v.faction === 'cursed' });
    }
  }

  fireMortar() {
    const p = this.player;
    if (!p.stats.mortar) { this.hud.toast('No bow mortar fitted. The shipwright can add one.'); return; }
    if (p.mortarT > 0) { this.hud.toast(`The mortar crew needs ${Math.ceil(p.mortarT)} more seconds.`); return; }
    p.mortarT = 10;
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    const bx = p.x + Math.sin(p.heading) * 12, bz = p.z + Math.cos(p.heading) * 12, by = p.y + 5;
    const el = 0.62 + Math.max(0, 0.2 - this.camPitch) * 0.4;
    const sp = 74;
    this.combat.balls.push({ x: bx, y: by, z: bz, vx: fx * sp * Math.cos(el) + (p.velX ?? 0), vy: sp * Math.sin(el), vz: fz * sp * Math.cos(el) + (p.velZ ?? 0), age: 0, ammo: 'round', owner: p, mult: 2.4, shell: true, isPlayer: true, startX: bx, startZ: bz, spin: 0 });
    this.combat.muzzleFlash(_tmp.set(bx, by, bz), fx, fz, false, p);
    this.audio.cannon(bx, bz, { big: true });
    this.combat.addShake(0.3);
  }

  shellBlast(x, y, z, owner) {
    this.combat.explosion(x, y + 1, z, 1.4);
    this.audio.kegBlast(x, z);
    for (const s of this.enemies) {
      if (!s.alive) continue;
      const d = Math.hypot(s.x - x, s.z - z) - s.length * 0.3;
      if (d < 12) { s.hull = Math.max(0, s.hull - 30 * (1 - d / 12)); s.aggro = true; s.igniteAt({ x: 0, y: 0, z: 0 }); this.checkSunk(s, owner); }
    }
  }

  /** Swivel guns: rail-mounted, they fire on their own at anything close. */
  swivels(dt) {
    const p = this.player;
    if (!p.stats.swivels || !p.alive || p.swivelT > 0) return;
    let best = null, bd = 42;
    for (const e of this.enemies) {
      if (!e.alive || e.surrendered) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) return;
    p.swivelT = 1.4;
    const from = _tmp.set(p.x, p.y + p.model.shape.freeboard + 1, p.z);
    const dx = best.x - from.x, dz = best.z - from.z, d = Math.hypot(dx, dz);
    const el = elevationFor(AMMO.grape.speed, d, from.y - best.y - 2);
    for (let i = 0; i < 3; i++) {
      const jx = (this.rng() - 0.5) * 0.08, jz = (this.rng() - 0.5) * 0.08;
      this.combat.balls.push({ x: from.x, y: from.y, z: from.z, vx: (dx / d + jx) * AMMO.grape.speed * Math.cos(el), vy: AMMO.grape.speed * Math.sin(el), vz: (dz / d + jz) * AMMO.grape.speed * Math.cos(el), age: 0, ammo: 'grape', owner: p, mult: 0.6, isPlayer: true, startX: from.x, startZ: from.z, spin: 0 });
    }
    this.combat.fire.spawn(from.x + (dx / d) * 1.5, from.y, from.z + (dz / d) * 1.5, 0, 0, 0, 0.07, 1.4, 6, 3, 1, 0.6, 0.2, 1, 0, 1);
    this.audio.cannon(from.x, from.z);
  }

  onShipHit(s, res, ball) {
    const p = this.player;
    if (s === p) {
      this.hurt = Math.min(1, this.hurt + (res.hull > 6 ? 0.6 : 0.25));
      this.combat.addShake(Math.min(0.5, res.hull * 0.03 + 0.1), (ball.vx ?? 0) / 70, (ball.vz ?? 0) / 70);
      this.audio.woodHit(ball.x, ball.z, Math.min(1.5, res.hull / 10 + 0.4));
      if (res.crit) this.hud.toast('A shot holed us below the waterline!', 'danger');
      if (res.fire) this.hud.toast('Fire on deck!', 'danger');
      return;
    }
    if (ball.isPlayer) s.aggro = true;
    this.audio.woodHit(ball.x, ball.z, Math.min(1.4, res.hull / 10 + 0.3));
    if (ball.shell) this.shellBlast(ball.x, ball.y, ball.z, ball.owner);
    if (res.crit && ball.isPlayer) this.hud.toast('Magazine hit!', 'gold');
    this.checkSunk(s, ball.owner);
  }

  checkSunk(s, owner) {
    if (s.hull > 0 || s.counted) return;
    s.counted = true;
    if (owner !== this.player && !this.kegKill) return;
    const gold = plunderValue(s.kind, false, this.rng);
    this.earn(gold);
    this.runStats.kills++;
    this.kills++;
    this.save.stats.sunk++;
    this.cam.onKill(s, Math.hypot(s.x - this.player.x, s.z - this.player.z));
    this.hud.toast(`${s.name} is going down. ${gold} gold of salvage.`, 'gold');
    this.audio.coins();
    if (s.bounty && this.bounty === s.bounty && s.bounty.kind === 'sink') this.completeBounty();
    if (s.boss) this.hud.banner('The ghost galleon breaks apart', s.captain || s.name, 'curse', 3);
    else if (s.kind === 'frigate') this.hud.banner('Sunk', s.name, '', 2.4);
  }

  interact() {
    const p = this.player;
    if (this.boarding) return;
    const t = this.boardTarget();
    if (t) {
      this.boarding = { ship: t, t: 0 };
      p.launchGrapples(t);
      this.hud.toast(`Grapples away! Boarding the ${t.name}.`, 'gold');
      this.audio.woodHit(t.x, t.z, 0.6);
      return;
    }
    if (this.mode === 'voyage' && this.inHarbor) {
      this.docked = true;
      p.sail.speed = 0;
      p.trimIndex = 0; p.sail.trim = 0;
      p.repairAll();
      this.audio.bell();
      this.saveProgress();
      this.hud.toast('Docked at Port Tortuga. Repaired and restocked.', 'gold');
      this.releaseLock();
      this.shipyard.open();
      return;
    }
  }

  boardTarget() {
    const p = this.player;
    let best = null, bd = 30;
    for (const e of this.enemies) {
      if (!e.alive || e.surrendered || e.boss) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z) - (e.beam + p.beam) * 0.5;
      if (d < bd && canBoard(e)) { bd = d; best = e; }
    }
    return best;
  }

  finishBoarding() {
    const B = this.boarding;
    this.boarding = null;
    setTimeout(() => this.player.clearGrapples(), 1400);
    const e = B.ship;
    if (!e.alive) { this.player.clearGrapples(); return; }
    const p = this.player;
    const gold = plunderValue(e.kind, true, this.rng);
    this.earn(gold);
    this.runStats.kills++;
    this.save.stats.boarded++;
    p.hull = Math.min(p.hullMax, p.hull + p.hullMax * 0.35);
    p.crew = Math.min(p.crewMax, p.crew + 6);
    p.kegs = Math.min(p.stats.kegs, p.kegs + 1);
    e.surrender();
    e.surrenderT = 0;
    e.counted = true;
    this.hud.banner('Prize taken', `${gold.toLocaleString()} gold, double share`, '', 3);
    this.hud.toast(`The ${e.name} strikes her colours. Her carpenters patch our hull.`, 'gold');
    this.audio.coins();
    if (e.bounty && this.bounty === e.bounty) this.completeBounty();
  }

  waterAt(x, z) { return heightAt(this.waves, x, z, this.wt, this.vortex); }

  // ------------------------------------------------------------ Per-frame (render rate)

  frame(dt) {
    const p = this.player;
    const w = this.updateWeather(dt);
    this.applyWeather(w, dt);
    this.updateEnv(dt);
    this.sky.uTime.value = this.real;
    this.ocean.setWaves(this.waves, this.wt);
    this.ocean.setVortex(this.vortex);
    this.ocean.follow(this.camera.position.x, this.camera.position.z);
    this.dome.position.copy(this.camera.position);

    // Animate ships.
    const world = { windAngle: this.windAngle, windSpeed: this.windSpeed || 8 };
    p.animate(dt, this.real, world);
    p.lightLevel(w.night);
    for (const e of this.enemies) { e.animate(dt, this.real, world); e.animateExtras(this.real); }
    this.world.update(this.real, (x, z) => this.waterAt(x, z), w.night);
    this.arenaWall.update(this.real);
    this.vortexWall.update(this.real);
    this.rain.update(this.real, this.camera.position, Math.sin(this.windAngle) * (this.windSpeed || 8), Math.cos(this.windAngle) * (this.windSpeed || 8), w.rain, this.lightning.state.flash);

    // Wakes for the water shader: the player plus the nearest ships.
    this.wakes.length = 0;
    const bio = w.bio > 0.4;
    const pushWake = (v) => this.wakes.push({ x: v.x, z: v.z, heading: v.heading, speed: Math.max(0, v.speed), length: v.length, beam: v.beam, bio });
    if (p.alive) pushWake(p);
    const near = this.enemies.filter((e) => e.alive).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (let i = 0; i < Math.min(9, near.length); i++) pushWake(near[i]);
    this.ocean.setWakes(this.wakes);
    // Lantern pools on the water.
    const glow = this.ocean.uniforms.uKegGlow.value;
    for (let i = 0; i < 4; i++) glow[i].set(0, 0, 1, 0);
    if (p.lanternsOn && w.night > 0.2) {
      _tmp.set(0, p.model.shape.sheer(0) + 1, p.model.shape.zAt(0)); p.model.body.localToWorld(_tmp);
      glow[0].set(_tmp.x, _tmp.z, 9, 0.35 * w.night);
    }
    this.combat.kegs.slice(0, 3).forEach((k, i) => glow[i + 1].set(k.x, k.z, 3, 0.25 * w.night + 0.05));

    // Grappling hooks fly and the ropes draw taut while boarding.
    if (p.grapples) p.updateGrapples(dt);

    // Distance detail: near ships in full, mid-distance ships simplified, far ships not drawn.
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - this.camera.position.x, e.z - this.camera.position.z);
      e.lod = d > 1500 ? 2 : d > 420 ? 1 : 0;
      if (e.fog) e.fog.object.visible = e.lod < 2;
    }
    this.updateWaypoints(dt);
    this.horizon.update(dt, this.camera, this.scene.fog.color, w, this.phase === "title" ? null : p.root.position);
    this.updateShanties(dt);

    // Spyglass, camera, aim ribbon.
    const spyOn = this.phase === 'play' && this.mouse.spy;
    const spy = this.spyglass.update(dt, spyOn);
    this.updateCamera(dt, spy);
    const playing = this.phase === 'play' || this.phase === 'tour' || this.phase === 'helpopen' || this.phase === 'paused';
    const side = this.aimSide;
    const aim = this.combat.updateAim(p, side, this.gunElevation(), this.ammo, (x, z) => this.waterAt(x, z), p.loadedCount(side) > 0, playing && p.alive && spy < 0.5);

    // HUD snapshot.
    if (this.phase !== 'title' && this.mode !== 'title') {
      const comp = this.compassTarget();
      const snap = {
        player: p, t: this.real, windAngle: this.windAngle, windSpeed: this.windSpeed || 8, gold: p.gold, relics: this.save.relics,
        aimSide: side, objective: this.objectiveInfo(comp), compassLabel: comp?.label, compassDist: comp ? Math.hypot(comp.x - p.x, comp.z - p.z) : null,
        boss: this.bossShip ? { name: this.bossShip.captain || this.bossShip.name, ship: this.bossShip.name, frac: this.bossShip.hullFrac } : null,
        prompt: this.promptText(), target: this.targetInfo(), spyglass: spy > 0.5,
      };
      this.hud.update(snap, dt);
      if (spy > 0.5) this.spyglass.show(this.spyTarget());
      const rel = comp ? wrapAngle(bearing(p.x, p.z, comp.x, comp.z) - p.heading) : null;
      this.compass.update(dt, this.real, rel, p.heading, Math.max(w.curse, this.kraken.active ? 0.6 : 0), p.pitch, p.roll);
      this.audio.setListener(p.x, p.z, p.heading);
      this.audio.setEnv({ storm: Math.min(1, (w.waveAmp - 0.5) / 1.5), rain: w.rain, speed: p.speed, curse: w.curse });
      if (this.mode === 'voyage' && this.audio.mood === 'battle' && this.real - (this.lastCombat ?? -99) > 25 && !this.kraken.active && !this.enemies.some((e) => e.aggro && e.alive)) this.audio.setMood(w.night > 0.6 ? 'curse' : 'shanty');
      if (this.enemies.some((e) => e.aggro && e.alive && Math.hypot(e.x - p.x, e.z - p.z) < 400)) { this.lastCombat = this.real; if (this.audio.mood === 'shanty') this.audio.setMood('battle'); }
    }

    // Post uniforms.
    const pu = this.post.uniforms;
    pu.uSpy.value = spy;
    pu.uHurt.value = Math.max(this.hurt * 0.8, p.hull / p.hullMax < 0.25 ? 0.35 + Math.sin(this.real * 4) * 0.1 : 0);
    pu.uCurse.value = w.curse;
    pu.uTime.value = this.real;
  }

  /** The current objective's position, for the chart's quick waypoint. */
  objectiveTarget() {
    const saved = this.waypoints;
    this.waypoints = [];
    const t = this.compassTarget();
    this.waypoints = saved;
    return t;
  }

  compassTarget() {
    const p = this.player;
    // Your own waypoints come first: the compass leads to waypoint 1.
    if (this.waypoints.length && this.mode !== 'title') {
      const w = this.waypoints[0];
      return { x: w.x, z: w.z, label: w.label ? `Waypoint 1 · ${w.label}` : 'Waypoint 1' };
    }
    if (this.mode === 'voyage') {
      if (p.hull / p.hullMax < 0.35) { const h = this.world.harbor; return { x: h.x, z: h.z, label: 'Port Tortuga' }; }
      const b = this.bounty;
      if (b?.ship && !b.ship.removed) return { x: b.ship.x, z: b.ship.z, label: b.ship.name };
      if (b?.kind === 'relic' && b.relic && !b.relic.taken) return { x: b.relic.x, z: b.relic.z, label: 'Sunken relic' };
      if (b?.kind === 'kraken' && b.spot) return { x: b.spot.x, z: b.spot.z, label: "The Kraken's deep" };
      const r = this.nearestRelic();
      if (r) return { x: r.x, z: r.z, label: 'Sunken relic' };
      const h = this.world.harbor; return { x: h.x, z: h.z, label: 'Port Tortuga' };
    }
    if (this.bossShip) return { x: this.bossShip.x, z: this.bossShip.z, label: this.bossShip.name };
    let best = null, bd = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) return { x: best.x, z: best.z, label: best.name };
    if (this.mode === 'gauntlet') return { x: this.gauntlet.x, z: this.gauntlet.z, label: 'The eye' };
    return this.arena ? { x: this.arena.x, z: this.arena.z, label: 'Arena centre' } : null;
  }

  objectiveInfo(comp) {
    const p = this.player;
    const dist = comp ? Math.hypot(comp.x - p.x, comp.z - p.z) : null;
    if (this.mode === 'voyage') {
      const b = this.bounty;
      if (!b) return { kind: 'bounty', label: 'Bounty board', title: 'Waiting for word from the taverns…', detail: '', reward: 0, dist: null };
      return { kind: b.kind, label: b.kind === 'relic' ? 'Cursed relic' : b.kind === 'kraken' ? 'Sea monster' : 'Bounty', title: b.title, detail: b.detail, reward: b.reward, dist };
    }
    if (this.mode === 'armada') {
      const a = this.arena;
      const cap = GHOST_CAPTAINS[Math.min(a.boss, 4)];
      return { kind: 'boss', label: `Ghost captain ${Math.min(a.boss + 1, 5)} of 5`, title: this.bossShip ? cap.name : 'Fog gathers…', detail: this.bossShip ? 'Stay inside the storm ring. Chainshot slows her; roundshot finishes her.' : 'The next captain is coming.', reward: 0, dist };
    }
    const g = this.gauntlet;
    const left = this.enemies.filter((e) => e.alive).length;
    return { kind: 'wave', label: `Wave ${g.wave}`, title: g.active ? `${left} raider${left === 1 ? '' : 's'} left` : 'The next wave gathers…', detail: 'Keep circling the rim. The eye drags ships down.', reward: 0, dist: null };
  }

  promptText() {
    if (this.phase !== 'play') return null;
    if (this.boarding) return 'Boarding…';
    if (this.boardTarget()) return 'Press <kbd>F</kbd> to grapple and board';
    if (this.mode === 'voyage' && this.inHarbor) return 'Press <kbd>F</kbd> to dock at Port Tortuga';
    return null;
  }

  info(e) {
    const p = this.player;
    return {
      id: e.id, name: e.name, cls: e.def.name, faction: e.faction, dist: Math.hypot(e.x - p.x, e.z - p.z),
      hull: e.hullFrac, sails: e.sailFrac, crew: e.morale, loot: e.loot, boardable: canBoard(e) && !e.boss && !e.surrendered,
    };
  }

  targetInfo() {
    const p = this.player;
    let best = null, bd = 300;
    for (const e of this.enemies) {
      if (!e.alive || e.surrendered || e.phase > 0.5) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bd && (e.aggro || d < 160)) { bd = d; best = e; }
    }
    return best ? this.info(best) : null;
  }

  spyTarget() {
    const cam = this.camera;
    const fwd = _tmp2.set(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null, bd = 0.12;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      _tmp.set(e.x - cam.position.x, e.y + 8 - cam.position.y, e.z - cam.position.z);
      const d = _tmp.length();
      const ang = Math.acos(Math.max(-1, Math.min(1, _tmp.dot(fwd) / d)));
      if (ang < bd) { bd = ang; best = e; }
    }
    return best ? this.info(best) : null;
  }

  updateCamera(dt, spy) {
    const p = this.player;
    const cam = this.camera;
    if (this.phase === 'title' || (this.phase === 'yard' && this.prevPhase === 'title') || this.phase === 'yard') {
      // Slow cinematic orbit.
      this.yardOrbit = (this.yardOrbit ?? 0) + dt * (this.phase === 'yard' ? 0.18 : 0.06);
      const yaw = p.heading + 2.2 + this.yardOrbit;
      const dist = this.phase === 'yard' ? 44 : 70;
      const height = this.phase === 'yard' ? 12 : 16;
      _tmp.set(p.x + Math.sin(yaw) * dist, p.y + height, p.z + Math.cos(yaw) * dist);
      const sea = this.waterAt(_tmp.x, _tmp.z);
      _tmp.y = Math.max(_tmp.y, sea + 3);
      cam.position.lerp(_tmp, Math.min(1, dt * 2.5));
      // Shift the ship to the left third while the shipwright panel is open.
      const look = _tmp2.set(p.x, p.y + 9, p.z);
      if (this.phase === 'yard') { const side = yaw + Math.PI / 2; look.x -= Math.sin(side) * 11; look.z -= Math.cos(side) * 11; }
      else {
        // Title: aim left of the ship so she sails in the right third, clear of the lettering.
        const dx = p.x - cam.position.x, dz = p.z - cam.position.z, dl = Math.hypot(dx, dz) || 1;
        const narrow = innerWidth < 820;
        look.x -= (-dz / dl) * (narrow ? 0 : 22); look.z -= (dx / dl) * (narrow ? 0 : 22);
        look.y = p.y + (narrow ? 14 : 5);
      }
      cam.lookAt(look);
      cam.fov += (50 - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      return;
    }
    // Low bow and cinematic battle cams (and slow-motion tracking) take over here.
    const camOn = this.phase === 'play' || this.phase === 'tour' || this.phase === 'paused' || this.phase === 'helpopen' || this.phase === 'end';
    if (camOn && spy < 0.05 && this.cam.update({ player: p, enemies: this.enemies, waterAt: (x, z) => this.waterAt(x, z), dt, t: this.real })) {
      this.cam.apply(cam);
      this.combat.shakeOffset(this.real, _tmp3);
      cam.position.add(_tmp3.multiplyScalar(0.6));
      return;
    }
    this.cam.pos.copy(cam.position);
    this.cam.look.copy(p.root.position);
    // Ease the view back behind the ship when the mouse is idle.
    if (this.real - this.mouse.lastMove > 4 && !this.mouse.dragging && spy < 0.1) {
      const behind = p.heading + Math.PI;
      this.camYaw += wrapAngle(behind - this.camYaw) * Math.min(1, dt * 0.4);
    }
    if (this.keys.has('ArrowLeft')) { this.camYaw += dt * 1.6; this.mouse.lastMove = this.real; }
    if (this.keys.has('ArrowRight')) { this.camYaw -= dt * 1.6; this.mouse.lastMove = this.real; }
    if (this.keys.has('ArrowUp')) this.camPitch = Math.max(-0.12, this.camPitch - dt * 0.5);
    if (this.keys.has('ArrowDown')) this.camPitch = Math.min(0.75, this.camPitch + dt * 0.5);
    const dist = 62 - spy * 54;
    const yaw = this.camYaw;
    const pitch = this.camPitch;
    const target = _tmp2.set(p.x, p.y + 9 + spy * 3, p.z);
    _tmp.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist + 4, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    const sea = this.waterAt(_tmp.x, _tmp.z);
    _tmp.y = Math.max(_tmp.y, sea + 2.5);
    cam.position.lerp(_tmp, Math.min(1, dt * 6));
    // Shake: trauma-squared, along the blast direction.
    this.combat.shakeOffset(this.real, _tmp3);
    cam.position.add(_tmp3);
    // Spyglass: look out along the camera's yaw from the quarterdeck.
    if (spy > 0.01) {
      const ahead = _tmp.set(target.x - Math.sin(yaw) * 400, target.y + 4 - Math.sin(pitch) * 300, target.z - Math.cos(yaw) * 400);
      cam.lookAt(_tmp2.lerp(ahead, spy));
    } else cam.lookAt(target);
    const fov = 55 - spy * 42;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  /**
   * Post-processing: RenderPass → UnrealBloom (sun glitter, lanterns, muzzle
   * flashes; only HDR values above the threshold bloom) → our lens pass
   * (spyglass aberration, hurt and curse grading, grain) in linear light →
   * OutputPass (ACES Filmic + sRGB) → SMAA. Falls back to the built-in lens
   * pass if the three.js addons can't be loaded.
   */
  async initComposer() {
    if (LOWFX || params.has('nopost')) return false;
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }, { SMAAPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
        import('three/addons/postprocessing/ShaderPass.js'),
        import('three/addons/postprocessing/OutputPass.js'),
        import('three/addons/postprocessing/SMAAPass.js'),
      ]);
      const r = this.renderer;
      const pr = r.getPixelRatio();
      const target = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType });
      const composer = new EffectComposer(r, target);
      composer.setPixelRatio(pr);
      composer.setSize(innerWidth, innerHeight);
      composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), this.low ? 0.22 : 0.3, 0.5, 3.6);
      composer.addPass(this.bloom);
      const u = this.post.uniforms;
      const lens = new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, uRes: u.uRes, uSpy: u.uSpy, uHurt: u.uHurt, uCurse: u.uCurse, uTime: u.uTime, uFlash: u.uFlash },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: this.post.lensFragment.replaceAll('tScene', 'tDiffuse').replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', ''),
      });
      composer.addPass(new ShaderPass(lens));
      composer.addPass(new OutputPass());
      if (!this.low) composer.addPass(new SMAAPass());
      this.composer = composer;
      return true;
    } catch (err) {
      console.warn('Post-processing addons unavailable; using the built-in lens pass.', err?.message || err);
      return false;
    }
  }

  render() {
    const r = this.renderer;
    if (this.composer) {
      r.setRenderTarget(null);
      this.composer.render();
    } else {
      r.setRenderTarget(this.rt);
      r.clear();
      r.render(this.scene, this.camera);
      r.setRenderTarget(null);
      r.clear();
      r.render(this.post.scene, this.post.camera);
    }
    if (this.phase !== 'title' && !$('hud').hidden && !(this.phase === 'yard')) {
      this.compass.render(r, $('compass-glass'), this.scene.environment);
    }
  }

  /** Main loop: fixed 60 Hz physics, render each frame. */
  loop(nowMs) {
    const now = nowMs / 1000;
    let dt = Math.min(0.1, Math.max(0, now - (this.last ?? now)));
    this.last = now;
    this.tick(dt);
    this.render();
  }

  tick(dt) {
    this.real += dt;
    const running = this.phase === 'play' || this.phase === 'title' || this.phase === 'end' || this.phase === 'yard';
    if (running) {
      if (this.combat.hitStop > 0) {
        // Hit-stop: the world holds its breath for a few frames.
        this.combat.hitStop -= dt;
      } else {
        this.acc += dt * this.cam.timeScale;
        if (this.phase === 'play') { this.save.stats.playtime += dt; this.autosaveT += dt; if (this.autosaveT > 15) { this.autosaveT = 0; this.saveProgress(); } }
        let n = 0;
        while (this.acc >= STEP && n < 6) {
          this.step(STEP);
          if (this.phase === 'play') this.swivels(STEP);
          this.acc -= STEP;
          n++;
        }
        if (n === 6) this.acc = 0;
      }
    }
    this.frame(dt);
  }
}

const _tmp = new THREE.Vector3();
const _tmp2 = new THREE.Vector3();
const _tmp3 = new THREE.Vector3();
const WHITE = new THREE.Color(1, 1, 1);

/** Lerp an already-blended weather object toward a named state. */
function mixToward(w, s, k) {
  const e = Math.max(0, Math.min(1, k));
  for (const key of ['atmos', 'turbidity', 'rayleigh', 'sunElev', 'sunPower', 'fogDensity', 'cloud', 'waveAmp', 'choppy', 'windSpeed', 'rain', 'lightning', 'curse', 'night', 'bio', 'stars', 'exposure', 'ambient']) {
    w[key] += (s[key] - w[key]) * e;
  }
  let d = ((s.sunAz - w.sunAz + 540) % 360) - 180;
  w.sunAz = (w.sunAz + d * e + 360) % 360;
  for (const key of ['sunColor', 'zenith', 'horizon', 'fog', 'deep', 'shallow']) {
    const c = hexToRgb(s[key]);
    for (let i = 0; i < 3; i++) w[key][i] += (c[i] - w[key][i]) * e;
  }
}

// ---------------------------------------------------------------- Boot

async function boot() {
  if (!hasWebGL2()) { fault(); return; }
  PROFILES = new ProfileManager(safeStorage('localStorage'), safeStorage('sessionStorage'));
  let game;
  try {
    game = new Game();
  } catch (err) {
    console.error(err);
    fault(`The ship could not be launched: ${err.message}`);
    return;
  }
  // Warm up: compile shaders before the first frame is shown.
  // Upgrade to the full post-processing pipeline as soon as the addons arrive.
  game.initComposer();
  // Your own .glb ship / .hdr environment, if configured in js/assets/assetHooks.js.
  loadOptionalAssets(game);
  setLoading('Tarring the hull…');
  try { game.renderer.compile(game.scene, game.camera); } catch { /* compile lazily */ }
  game.tick(1 / 60);
  game.render();
  document.body.classList.remove('is-loading');
  $('title').hidden = false;
  setTimeout(() => { $('loading').hidden = true; }, 450);
  // The Captain's Logbook opens on launch unless this tab already chose a captain.
  if (!PROFILES.sessionCaptain()) game.log.open();
  else if (!guideSeen()) game.guide.showInvite();
  let raf = (t) => { game.loop(t); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  if (params.get('mode') && MODES[params.get('mode')]) game.startMode(params.get('mode'), { fromGuide: true });

  // ---------------------------------------------------------- Debug API
  window.__bh = {
    _game: game,
    THREE,
    state: () => {
      const p = game.player;
      return {
        phase: game.phase, mode: game.mode, t: game.t,
        player: { x: p.x, z: p.z, y: p.y, heading: p.heading, speed: p.speed, hull: p.hull, hullMax: p.hullMax, trim: p.sail.trim, trimIndex: p.trimIndex, lanterns: p.lanternsOn, kegs: p.kegs, roll: p.roll, pitch: p.pitch, alive: p.alive, gold: p.gold, loadedPort: p.loadedCount('port'), loadedStarboard: p.loadedCount('starboard'), crew: p.crew },
        enemies: game.enemies.map((e) => ({ id: e.id, kind: e.kind, name: e.name, x: e.x, z: e.z, hull: e.hull, hullMax: e.hullMax, alive: e.alive, aggro: e.aggro, sails: e.sails, crew: e.crew, surrendered: e.surrendered, boss: !!e.boss })),
        kraken: { active: game.kraken.active, state: game.kraken.state, alive: game.kraken.aliveCount },
        combat: { ...game.combat.stats, balls: game.combat.balls.length, kegs: game.combat.kegs.length, smoke: game.combat.smoke.n, fire: game.combat.fire.n },
        weather: { from: game.weather.from, to: game.weather.to, u: game.weather.u, night: game.weather.night, curse: game.weather.curse, waveAmp: game.weather.waveAmp },
        bounty: game.bounty ? { kind: game.bounty.kind, title: game.bounty.title } : null,
        relics: game.save.relics, ammo: game.ammo, aimSide: game.aimSide, gunElevation: game.gunElevation(),
        arena: game.arena ? { boss: game.arena.boss } : null,
        gauntlet: game.gauntlet ? { wave: game.gauntlet.wave, active: game.gauntlet.active } : null,
        dialogs: ['pause', 'yard', 'end', 'help', 'logbook'].filter((id) => document.getElementById(id).open),
        cam: { mode: game.cam.mode, name: game.cam.name, timeScale: game.cam.timeScale, tracking: game.cam.tracking },
        shanty: { on: game.shantiesOn(), playing: game.score.playing, song: game.score.song.title },
        captain: game.captain ? { id: game.captain.id, name: game.captain.captain, ship: game.captain.ship, rank: rankFor(game.save).name, stats: { ...game.save.stats } } : null,
        lods: game.enemies.map((e) => e.lod ?? 0),
        crew: game.player.model.crew.length,
        waypoints: game.waypoints.map((w) => ({ x: w.x, z: w.z, label: w.label || null })),
        compass: game.compassTarget()?.label ?? null,
        minimalHud: !!game.save.settings.minimalHud,
        guide: game.guide.active,
      };
    },
    /** Run the simulation forward without rendering (fast, deterministic). */
    advance: (seconds) => {
      const n = Math.round(seconds / STEP);
      for (let i = 0; i < n; i++) {
        if (game.phase === 'play' || game.phase === 'title' || game.phase === 'end') { game.step(STEP); if (game.phase === 'play') game.swivels(STEP); }
        game.real += STEP;
        if (i % 6 === 0) game.frame(STEP * 6);
      }
      return window.__bh.state();
    },
    press: (code) => { game.edges.add(code); },
    hold: (code, on = true) => { if (on) game.keys.add(code); else game.keys.delete(code); },
    start: (mode) => { game.startMode(mode, { fromGuide: true }); return window.__bh.state(); },
    weather: (id) => { game.manualWeather = { from: id, to: id, t: 99 }; game.weatherOverride = null; },
    spawn: (kind, dist = 120, angle = Math.PI / 2, o = {}) => {
      const p = game.player;
      const a = p.heading + angle;
      const e = game.spawnEnemy(kind, p.x + Math.sin(a) * dist, p.z + Math.cos(a) * dist, { heading: p.heading, ...o });
      return e.id;
    },
    kraken: () => { game.kraken.rise(game.player); return true; },
    teleport: (x, z, h) => { const p = game.player; p.x = x; p.z = z; if (h !== undefined) p.heading = h; },
    look: (yaw, pitch) => { game.camYaw = yaw; if (pitch !== undefined) game.camPitch = pitch; game.mouse.lastMove = game.real + 999; },
    enemy: (id) => game.enemies.find((e) => e.id === id),
    give: (gold) => { game.player.gold += gold; game.save.gold = game.player.gold; },
    render: () => { game.frame(1 / 60); game.render(); },
    calm: () => { game.enemies.forEach((e) => { e.aggro = false; }); },
  };
}

window.addEventListener('error', (e) => {
  if (document.body.classList.contains('is-loading')) fault(`Something went wrong while loading: ${e.message}`);
});
window.addEventListener('unhandledrejection', (e) => {
  if (document.body.classList.contains('is-loading')) fault(`Something went wrong while loading: ${e.reason?.message || e.reason}`);
});

boot();
