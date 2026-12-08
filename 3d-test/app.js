// BioForce – Testseite: Muskel-Heatmap auf einem drehbaren 3D-Modell
// Modell: human-muscle-rig (CC BY 4.0), siehe model/NOTICE.md
import * as THREE from 'three';
import { GLTFLoader } from './lib/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from './lib/jsm/controls/OrbitControls.js';

// ── App-Muskelgruppe (wie in der Statistik) → Muskelgruppen des Modells ──
const APP_TO_MODEL = {
  brust: ['chest'],
  schultern: ['shoulders'],
  bizeps: ['biceps'],
  trizeps: ['triceps'],
  unterarme: ['forearm_flexors', 'forearm_extensors'],
  latissimus: ['lats', 'serratus'],
  ruecken: ['traps', 'upper_back'],
  ruecken_unten: ['lower_back'],
  bauch: ['abs', 'obliques'],
  quadrizeps: ['quads'],
  hamstrings: ['hamstrings'],
  gesaess: ['glutes'],
  waden: ['calves'],
  abduktoren: ['adductors', 'hip_abductors'],
};
const MUSCLE_GRAY = [140, 144, 153];   // nicht trainierte Muskeln

// ── Daten aus der App lesen (nur lesen, nichts wird gespeichert) ──
const stageMsg = document.getElementById('stageMsg');
let saved = null;
try { saved = JSON.parse(localStorage.getItem('bioforce_v1') || 'null'); } catch (e) { saved = null; }
const hasData = !!(saved && saved.SPLITS && Object.keys(saved.SPLITS).length);
window.SPLITS = hasData ? saved.SPLITS : {
  demo: { name: 'Demo-Plan', days: [
    { tags: [], main: [
      { muscle: 'Brust, Schultern, Trizeps', sets: 4 }, { muscle: 'Quadrizeps, Gesäß', sets: 4 },
      { muscle: 'Latissimus, Bizeps', sets: 3 }, { muscle: 'Bauch', sets: 2 }, { muscle: 'Waden', sets: 1 } ] } ] }
};
window.trainingLog = hasData ? (saved.trainingLog || []) : [];
window.heatmapActiveSplit = hasData && saved.activeSplit && SPLITS[saved.activeSplit] ? saved.activeSplit : Object.keys(SPLITS)[0];
if (!hasData) document.getElementById('dataNote').textContent = 'Keine App-Daten gefunden – Demo-Plan wird angezeigt';

const planSel = document.getElementById('planSel');
planSel.innerHTML = Object.keys(SPLITS).map(k => {
  const o = document.createElement('option');
  o.value = k; o.textContent = SPLITS[k].name || k;
  if (k === heatmapActiveSplit) o.selected = true;
  return o.outerHTML;
}).join('');

// ── Szene ──
const stage = document.getElementById('stage');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
} catch (e) {
  stageMsg.innerHTML = '3D wird auf diesem Gerät nicht unterstützt.';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 20);
const TARGET = new THREE.Vector3(0, 0.95, 0);
camera.position.set(0, 1.05, 2.9);

scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2e36, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(1.5, 2.5, 2.5); scene.add(key);
const rim = new THREE.DirectionalLight(0xc8f03a, 0.35); rim.position.set(-2, 1.5, -2.5); scene.add(rim);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(TARGET);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.8;
controls.minDistance = 1.43;          // laut Modell-Doku geprüfter Bereich
controls.maxDistance = 3.81;
controls.minPolarAngle = THREE.MathUtils.degToRad(30);   // max. 60° von oben
controls.maxPolarAngle = THREE.MathUtils.degToRad(105);  // max. 15° von unten
controls.autoRotate = true;
controls.autoRotateSpeed = 1.2;
controls.update();

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ── Palette (Farbe je Muskel) ──
let meta, palette, paletteData, cellToStruct = {}, structById = {}, cellColors = [];

function buildPalette() {
  const { width, height } = meta.palette;
  paletteData = new Uint8Array(width * height * 4);
  palette = new THREE.DataTexture(paletteData, width, height, THREE.RGBAFormat);
  palette.colorSpace = THREE.SRGBColorSpace;
  palette.flipY = false;
  palette.minFilter = palette.magFilter = THREE.LinearFilter;
  palette.generateMipmaps = false;
}

function defaultColor(cell) {
  for (const l of meta.layers) {
    if (cell >= l.cells[0] && cell <= l.cells[1]) return l.id === 'muscles' || l.id === 'shell' ? MUSCLE_GRAY : l.defaultColor;
  }
  return MUSCLE_GRAY;
}

function paint(cell, rgb) {
  const { cellPixels, rows, width, shadeMin } = meta.palette;
  for (let row = 0; row < rows; row++) {
    const f = shadeMin + (1 - shadeMin) * (row / (rows - 1));
    for (let p = 0; p < cellPixels; p++) {
      const i = (row * width + cell * cellPixels + p) * 4;
      paletteData[i] = Math.round(rgb[0] * f);
      paletteData[i + 1] = Math.round(rgb[1] * f);
      paletteData[i + 2] = Math.round(rgb[2] * f);
      paletteData[i + 3] = 255;
    }
  }
}

// Verhältnis 0..1 je Modell-Struktur aus der Heatmap der App
let structRatio = {}, structAppKey = {}, appRatios = {};
function computeHeat() {
  const vol = m3dGetPlanVolume();
  const mx = Math.max(...Object.values(vol), 0) || 1;
  appRatios = {};
  structRatio = {}; structAppKey = {};
  const groups = {};
  meta.groups.forEach(g => { groups[g.id] = g; });
  Object.keys(APP_TO_MODEL).forEach(appKey => {
    const r = (vol[appKey] || 0) / mx;
    appRatios[appKey] = r;
    APP_TO_MODEL[appKey].forEach(gid => {
      (groups[gid] ? groups[gid].structures : []).forEach(sid => {
        if (structRatio[sid] === undefined || r > structRatio[sid]) { structRatio[sid] = r; structAppKey[sid] = appKey; }
      });
    });
  });
}

function repaint() {
  computeHeat();
  for (let c = 0; c < meta.palette.cells; c++) paint(c, defaultColor(c));
  const colorOf = r => (r > 0 ? m3dHeatRgb(r) : null);
  Object.keys(structRatio).forEach(sid => {
    const s = structById[sid]; const rgb = colorOf(structRatio[sid]);
    if (!s || !rgb) return;
    paint(s.cell, rgb);
    // Muskeln unter einer Faszie (unterer Rücken): Faszie mitfärben, damit man es sieht
    (s.surface || []).forEach(fid => { if (structById[fid]) paint(structById[fid].cell, rgb); });
  });
  // Flächen, unter denen tiefe Muskeln liegen
  meta.patches.forEach(p => {
    let r = 0;
    [p.covering, ...p.deep].forEach(id => { if (structRatio[id] > r) r = structRatio[id]; });
    if (r > 0) paint(p.cell, m3dHeatRgb(r));
  });
  palette.needsUpdate = true;
  renderList();
}

// ── Liste unter dem Modell ──
const listEl = document.getElementById('list');
let selectedApp = null;
function renderList() {
  const entries = Object.keys(M3D_MUSCLES).map(k => ({ k, label: M3D_MUSCLES[k], r: appRatios[k] || 0 }))
    .sort((a, b) => b.r - a.r);
  listEl.innerHTML = entries.map(e => {
    const pct = Math.round(e.r * 100);
    const col = e.r > 0 ? m3dHeatHex(e.r) : '#3a3f4a';
    return '<button class="item' + (selectedApp === e.k ? ' sel' : '') + '" data-k="' + e.k + '">'
      + '<div class="item-top"><span class="item-name">' + e.label + '</span><span class="item-pct">' + pct + '%</span></div>'
      + '<div class="bar"><b style="width:' + pct + '%;background:' + col + '"></b></div></button>';
  }).join('');
}
listEl.addEventListener('click', ev => {
  const b = ev.target.closest('.item'); if (!b) return;
  flashGroup(b.dataset.k);
});

// Gruppe kurz aufleuchten lassen (Antippen in der Liste)
let flashTimer = null;
function flashGroup(appKey) {
  selectedApp = appKey;
  repaint();
  Object.keys(structAppKey).forEach(sid => {
    if (structAppKey[sid] !== appKey || !structById[sid]) return;
    paint(structById[sid].cell, [200, 240, 58]);
    (structById[sid].surface || []).forEach(fid => structById[fid] && paint(structById[fid].cell, [200, 240, 58]));
  });
  palette.needsUpdate = true;
  showInfo(M3D_MUSCLES[appKey], Math.round((appRatios[appKey] || 0) * 100) + ' % Belastung im Plan');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { selectedApp = null; repaint(); }, 2200);
}

// ── Info-Karte ──
const info = document.getElementById('info');
let infoTimer = null;
function showInfo(name, sub) {
  document.getElementById('infoName').textContent = name;
  document.getElementById('infoSub').textContent = sub;
  info.classList.remove('show'); void info.offsetWidth; info.classList.add('show');
  clearTimeout(infoTimer);
  infoTimer = setTimeout(() => info.classList.remove('show'), 3500);
}

// ── Modell laden ──
let body = null;
Promise.all([
  fetch('model/rig-mini.json').then(r => { if (!r.ok) throw new Error('Metadaten'); return r.json(); }),
  new GLTFLoader().loadAsync('model/human-muscle-rig.lite.glb'),
]).then(([m, gltf]) => {
  meta = m;
  meta.structures.forEach(s => { structById[s.id] = s; cellToStruct[s.cell] = s; });
  meta.patches.forEach(p => { if (!cellToStruct[p.cell]) cellToStruct[p.cell] = structById[p.covering]; });
  buildPalette();

  body = gltf.scene;
  const bones = {};
  body.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) {
      o.frustumCulled = false;
      const mat = new THREE.MeshStandardMaterial({ map: palette, roughness: 0.62, metalness: 0.0, side: THREE.DoubleSide });
      o.material = mat;
    }
  });
  // natürliche Haltung (Arme hängend)
  Object.entries(meta.stand.rotations).forEach(([name, q]) => { if (bones[name]) bones[name].quaternion.fromArray(q); });
  scene.add(body);
  repaint();
  stageMsg.remove();
  document.getElementById('credit').innerHTML = '3D-Modell: <a href="https://github.com/robin38n/human-muscle-rig" target="_blank" rel="noopener">human-muscle-rig</a> © 2026 Robin Neubauer, '
    + '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Basierend auf BodyParts3D, © The Database Center for Life Science, CC BY 4.0. Darstellung mit three.js (MIT).';
}).catch(err => {
  console.error(err);
  stageMsg.innerHTML = 'Das 3D-Modell konnte nicht geladen werden.';
});

planSel.addEventListener('change', () => { window.heatmapActiveSplit = planSel.value; if (meta) repaint(); });

// ── Antippen: welcher Muskel? ──
const raycaster = new THREE.Raycaster();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => {
  downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
  stopAutoRotate();
});
renderer.domElement.addEventListener('pointerup', e => {
  if (!downAt || !body) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  const quick = performance.now() - downAt.t < 350;
  downAt = null;
  if (moved > 8 || !quick) return;   // war ein Wischen, kein Tippen
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(body, true)[0];
  if (!hit || !hit.uv) return;
  const cell = Math.floor(hit.uv.x * meta.palette.cells);
  const s = cellToStruct[cell];
  if (!s) { showInfo('Knochen / Gewebe', 'Kein Muskel'); return; }
  const appKey = structAppKey[s.id];
  const pct = appKey ? Math.round((appRatios[appKey] || 0) * 100) : 0;
  showInfo(s.de || s.id, appKey ? M3D_MUSCLES[appKey] + ' · ' + pct + ' % Belastung im Plan' : 'Nicht in der Heatmap erfasst');
});

// ── Ansichten ──
let tween = null;
function goView(view) {
  stopAutoRotate();
  const dist = camera.position.distanceTo(controls.target);
  const az = { front: 0, side: Math.PI / 2, back: Math.PI }[view];
  const from = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
  let delta = az - from;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  tween = { from, delta, start: performance.now(), dur: 650, dist, y: camera.position.y };
}
document.querySelectorAll('.views button').forEach(b => b.addEventListener('click', () => goView(b.dataset.view)));

const hint = document.getElementById('hint');
function stopAutoRotate() {
  controls.autoRotate = false;
  hint.style.opacity = '0';
}

// ── Darstellungsschleife ──
renderer.setAnimationLoop(now => {
  if (tween) {
    const t = Math.min(1, (now - tween.start) / tween.dur);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const a = tween.from + tween.delta * e;
    const flat = Math.sqrt(Math.max(0, tween.dist * tween.dist - Math.pow(tween.y - controls.target.y, 2)));
    camera.position.set(controls.target.x + Math.sin(a) * flat, tween.y, controls.target.z + Math.cos(a) * flat);
    if (t >= 1) tween = null;
  }
  controls.update();
  renderer.render(scene, camera);
});
