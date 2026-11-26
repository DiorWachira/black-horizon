// ---------------------------------------------------------------------------
// Optional assets: plug in your own ship model and HDR environment here.
//
// The game ships with zero external assets: the galleon is built in code
// (js/entities/shipwright.js) and the environment is the procedural sky
// prefiltered with PMREM (js/main.js → updateEnv). Set either URL below to
// a file you host next to index.html and the game will use it instead.
// Both are loaded with the three.js addons from the same CDN as three itself.
// ---------------------------------------------------------------------------

/**
 * 1. YOUR SHIP MODEL (.glb / .gltf)
 *
 * Put the file in the repo, e.g. `assets/my-galleon.glb`, and set `url`.
 * Orientation the game expects: bow toward +Z, up +Y, waterline at y = 0.
 * Use `rotationY` (radians) if your model's bow points elsewhere, `scale`
 * ('fit' sizes it to the galleon's 38 m length) and `waterline` (metres to
 * lower the model so its waterline meets the sea).
 *
 * The procedural hull, rig and crew are hidden; gameplay (guns, hit zones,
 * buoyancy on four hull points, sails' physics) keeps running on the
 * invisible procedural ship underneath, so everything still works.
 */
export const SHIP_GLB = {
  url: null, // e.g. 'assets/my-galleon.glb'
  scale: 'fit', // 'fit' or a number
  rotationY: 0,
  waterline: 0,
  envMapIntensity: 1.0,
};

/**
 * 2. YOUR HDR ENVIRONMENT (.hdr, equirectangular)
 *
 * Put the file in the repo, e.g. `assets/sky_4k.hdr`, and set `url`. It
 * replaces the procedural sky as the image-based lighting for the ship,
 * islands and every PBR material (scene.environment). The visible sky dome,
 * weather and the sea's reflections still come from the procedural
 * atmosphere so the day cycle and storms keep working; set `background` to
 * true to show the HDR as the backdrop as well.
 */
export const HDRI = {
  url: null, // e.g. 'assets/sky_4k.hdr'
  intensity: 1.0,
  background: false,
};

/**
 * 3. YOUR OWN MUSIC (.mp3 / .ogg / .wav)
 *
 * The game's sailing score is original music synthesised in code
 * (js/audio/sailingScore.js). If you hold a licence to other music, put the
 * files in `assets/` and list them here; they play in order, in place of the
 * synthesised themes, whenever the score would play. Only add music you have
 * the right to use, especially if you publish the game.
 */
export const MUSIC = {
  tracks: [
    // { title: 'My licensed track', url: 'assets/music/track-01.mp3' },
  ],
};

/** Load whichever optional assets are configured. Never throws; logs a note on failure. */
export async function loadOptionalAssets(game) {
  const tasks = [];
  if (MUSIC.tracks.length) game.score.setExternalTracks(MUSIC.tracks);
  if (HDRI.url) tasks.push(loadHdri(game).catch((e) => console.warn(`HDRI not loaded (${HDRI.url}):`, e?.message || e)));
  if (SHIP_GLB.url) tasks.push(loadShip(game).catch((e) => console.warn(`Ship model not loaded (${SHIP_GLB.url}):`, e?.message || e)));
  await Promise.all(tasks);
}

async function loadHdri(game) {
  const THREE = await import('three');
  let Loader;
  try { ({ HDRLoader: Loader } = await import('three/addons/loaders/HDRLoader.js')); } catch { ({ RGBELoader: Loader } = await import('three/addons/loaders/RGBELoader.js')); }
  const tex = await new Loader().loadAsync(HDRI.url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const rt = game.pmrem.fromEquirectangular(tex);
  game.envLocked = true; // stop the procedural sky from overwriting it
  game.scene.environment = rt.texture;
  game.scene.environmentIntensity = HDRI.intensity;
  if (HDRI.background) { game.scene.background = tex; game.dome.visible = false; } else tex.dispose();
}

async function loadShip(game) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(SHIP_GLB.url);
  const model = gltf.scene;
  model.rotation.y = SHIP_GLB.rotationY;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const s = SHIP_GLB.scale === 'fit' ? game.player.length / Math.max(0.001, size.z) : Number(SHIP_GLB.scale) || 1;
  model.scale.multiplyScalar(s);
  model.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(model);
  const c = b2.getCenter(new THREE.Vector3());
  model.position.x -= c.x;
  model.position.z -= c.z;
  model.position.y -= SHIP_GLB.waterline;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if ('envMapIntensity' in m) m.envMapIntensity = SHIP_GLB.envMapIntensity;
  });
  game.player.setCustomVisual(model);
}
