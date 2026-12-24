import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { Feed } from './feed.js';
import { createEarth, toLatLon, toVector, R } from './earth.js';
import { createTeam } from './sleigh.js';
import { createSpeedometer } from './speedometer.js';

const W = 1920, H = 1080, FOV = 35;
const FLY_HEIGHT = .3, GROUND_HEIGHT = .1; // for a full-size sleigh
// Follow shot: a smaller sleigh and a closer camera make the ground pass faster on screen.
const SLEIGH_SIZE = .16, FOLLOW_RANGE = 4.4, FOLLOW_PITCH = .3, GLOBE_SLEIGH_SIZE = 3;
const $ = selector => document.querySelector(selector);
const stage = $('#stage'), params = new URLSearchParams(location.search);
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { v = clamp01(v); return v * v * (3 - 2 * v); };

/* ---------- clock and configuration ---------- */
const skew = Number(params.get('skip') ?? 0) * 1000; // testing: jump ahead by N seconds
let clockOffset = 0, status = {};
const clock = () => Date.now() + clockOffset;
async function syncClock() {
  const sent = Date.now();
  status = await (await fetch('/api/status')).json();
  clockOffset = status.now - (sent + Date.now()) / 2 + skew;
}
while (true) {
  try { await syncClock(); break; } catch { await new Promise(r => setTimeout(r, 2000)); }
}

document.title = $('#title').textContent = status.title;
$('#credit').textContent = status.credit;
const updateBadge = () => { $('#demo-badge').hidden = !(status.source === 'demo' && status.showDemoBadge); };
updateBadge();

const fit = () => stage.style.setProperty('--scale', Math.min(innerWidth / W, innerHeight / H));
addEventListener('resize', fit);
fit();

/* ---------- scene ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('#globe'), antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x020b18);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, W / H, .5, 2000);
camera.setViewOffset(W, H, 0, 90, W, H); // lift the picture clear of the data band

const earth = await createEarth(renderer);
scene.add(earth.group);

{ // stars
  const positions = [], colors = [];
  for (let i = 0; i < 2600; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(1200), b = .25 + Math.random() ** 4 * .75;
    positions.push(...v); colors.push(b * .9, b * .96, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Points(geometry, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true })));
}

const team = createTeam(), santa = new THREE.Group();
santa.add(team.group);
scene.add(santa, new THREE.HemisphereLight(0xdcefff, 0x4a5f78, 2.2));
const key = new THREE.DirectionalLight(0xfff1dc, 3);
scene.add(key, key.target);

const shadow = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, 'rgba(0,6,16,.6)'); fill.addColorStop(1, 'rgba(0,6,16,0)');
  g.fillStyle = fill; g.fillRect(0, 0, 128, 128);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 13).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  mesh.renderOrder = 3;
  santa.add(mesh);
  return mesh;
})();

const flakes = (() => { // snowfall around the camera, swept back past it as Santa flies
  // The flakes fill a box in front of the camera, about a third of it in shot.
  const n = 520, box = [6.6, 4.4], near = -2, far = -11;
  const positions = new Float32Array(n * 3), fades = new Float32Array(n), drift = [];
  const wrap = (v, low, high) => { const span = high - low; return low + ((v - low) % span + span) % span; };
  for (let i = 0; i < n; i++) {
    positions.set([(Math.random() * 2 - 1) * box[0], (Math.random() * 2 - 1) * box[1], far + Math.random() * (near - far)], i * 3);
    drift.push(Math.random() * 6.28);
  }
  // Each flake is a soft dot drawn out along its own motion, like a camera shutter would catch it.
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const place = new THREE.InstancedBufferAttribute(positions, 3), fade = new THREE.InstancedBufferAttribute(fades, 1);
  geometry.setAttribute('place', place);
  geometry.setAttribute('fade', fade);
  geometry.instanceCount = n;
  const uniforms = { streak: { value: new THREE.Vector3() }, opacity: { value: 0 }, radius: { value: .011 } };
  const points = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 place; attribute float fade; uniform vec3 streak; uniform float radius;
      varying vec2 vAt; varying float vLength, vFade;
      void main() {
        vec3 tail = place - streak;
        tail.z = min(tail.z, -.6);
        vec2 path = tail.xy * (place.z / tail.z) - place.xy; // as seen, at the flake's own distance
        float len = min(length(path), 1.2);
        vec2 along = len > 1e-5 ? normalize(path) : vec2(0.0, 1.0), across = vec2(-along.y, along.x);
        vAt = vec2(position.x * radius, position.y > 0.0 ? len + radius : -radius);
        vLength = len; vFade = fade / (1.0 + len * 5.0);
        gl_Position = projectionMatrix * vec4(place.xy + across * vAt.x + along * vAt.y, place.z, 1.0);
      }`,
    fragmentShader: `
      uniform float opacity, radius; varying vec2 vAt; varying float vLength, vFade;
      void main() {
        float d = length(vAt - vec2(0.0, clamp(vAt.y, 0.0, vLength))) / radius;
        gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(1.0, .2, d) * vFade * opacity);
        #include <colorspace_fragment>
      }` }));
  points.frustumCulled = false; points.renderOrder = 10;
  camera.add(points);
  scene.add(camera);
  const wind = new THREE.Vector3(), turn = new THREE.Quaternion();
  let speed = 0;
  return (dt, heading, mph, zoom) => {
    // Stronger than life, so the speed reads on screen; gentle snowfall when he is slow or parked.
    speed += (5.5 * Math.min(1.4, mph / 12_000) ** .7 - speed) * (1 - Math.exp(-dt / .8));
    wind.copy(heading).applyQuaternion(turn.copy(camera.quaternion).invert()).multiplyScalar(-speed);
    uniforms.streak.value.copy(wind).multiplyScalar(1 / 55);
    wind.multiplyScalar(dt);
    uniforms.opacity.value = .9 * (1 - smooth(zoom * 5)); // clear for the globe shot
    points.visible = uniforms.opacity.value > .005;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      drift[i] += dt;
      positions[k] = wrap(positions[k] + wind.x + Math.sin(drift[i]) * dt * .12, -box[0], box[0]);
      positions[k + 1] = wrap(positions[k + 1] + wind.y - dt * (.35 + (i % 5) * .07), -box[1], box[1]);
      const z = positions[k + 2] = wrap(positions[k + 2] + wind.z, far, near);
      fades[i] = clamp01((near - z) / 1.2) * clamp01((z - far) / 2); // no popping in or out
    }
    place.needsUpdate = fade.needsUpdate = true;
  };
})();

/* ---------- flight ---------- */
let feed = new Feed(clock), shownSource = status.source;
await feed.refresh();
setInterval(() => feed.refresh(), 2000);

setInterval(() => syncClock().catch(() => {}), 300_000);

// Follow the source chosen on /admin. The new feed is loaded first, then cut to.
let switching = false;
setInterval(async () => {
  if (switching) return;
  switching = true;
  try {
    const latest = await (await fetch('/api/status', { signal: AbortSignal.timeout(5000) })).json();
    if (latest.source !== shownSource) {
      const next = new Feed(clock);
      await next.refresh();
      if (next.route.at(clock()).status !== undefined) {
        feed = next;
        shownSource = status.source = latest.source;
        known.clear();
        updateBadge();
      }
    }
  } catch { /* server unreachable: keep showing what we have */ } finally { switching = false; }
}, 2000);

const F = 1 / 0.99330562; // geocentric to geodetic, to line up with the imagery
const surface = ([x, y, z]) => new THREE.Vector3(x, z * F, -y).normalize();
function groundAt(t) {
  const p = feed.route.position.at(t);
  return p ? surface(p) : new THREE.Vector3(0, 1, 0);
}

/* ---------- trail ---------- */
// The whole route is laid out once as closely spaced points. Everything well behind Santa is
// a fixed line; the last stretch is redrawn every frame so it runs smoothly out of the sleigh.
const SPACING = .0007, FIXED_STEP = 60, HEAD_POINTS = 170, FIXED_SKIP = 4, TRAIL_LIFT = .04;
const trailMaterial = new LineMaterial({ color: 0xffd76a, linewidth: 5, transparent: true, depthWrite: false }); // transparent so it draws over the map tiles
trailMaterial.resolution.set(W, H);
const newLine = points => {
  const line = new Line2(new LineGeometry().setPositions(points), trailMaterial);
  line.renderOrder = 4;
  line.frustumCulled = false;
  scene.add(line);
  return line;
};
const headLine = newLine(new Array((HEAD_POINTS + FIXED_STEP + 4) * 3).fill(0));
let path = null, pathBuilt = -Infinity, fixedLine = null, fixedEnd = -1;

function updatePath() {
  const { route } = feed, samples = route.position.samples, count = samples.length;
  if (path && path.route === route && path.count === count) return;
  // Usually only new samples at the end; otherwise earlier ones arrived, so start over.
  const extend = path?.route === route && samples[0]?.t === path.first && samples[path.count - 1]?.t === path.last;
  // Earlier samples arrive in batches after a reload: take them in every few seconds, not one by one.
  if (!extend && path?.route === route && performance.now() - pathBuilt < 4000) return;
  pathBuilt = performance.now();
  if (!extend) { path = { route, points: [], count: 1 }; fixedEnd = -1; }
  const { points } = path, from = route.liftoff ?? 0;
  for (let i = path.count; i < count; i++) {
    const a = samples[i - 1], b = samples[i];
    if (a.t < from) continue;
    if (!points.length) points.push({ t: a.t, v: surface(a.v) });
    const steps = Math.max(1, Math.ceil(surface(a.v).angleTo(surface(b.v)) / SPACING));
    for (let k = 1; k <= steps; k++) {
      const t = a.t + (b.t - a.t) * k / steps, v = surface(route.position.at(t));
      if (points.at(-1).v.angleTo(v) > SPACING * .7) points.push({ t, v });
    }
  }
  Object.assign(path, { count, first: samples[0]?.t, last: samples[count - 1]?.t });
}

function updateTrail(now, here, flying, size) {
  updatePath();
  const { points } = path;
  let passed = 0, high = points.length; // how many points Santa has flown over
  while (passed < high) { const mid = (passed + high) >> 1; if (points[mid].t <= now) passed = mid + 1; else high = mid; }
  const visible = flying && passed > 1;
  headLine.visible = visible;
  if (fixedLine) fixedLine.visible = visible;
  if (!visible) return;

  const end = Math.max(0, Math.floor((passed - HEAD_POINTS) / FIXED_STEP) * FIXED_STEP);
  if (end !== fixedEnd) {
    fixedEnd = end;
    if (fixedLine) { scene.remove(fixedLine); fixedLine.geometry.dispose(); fixedLine = null; }
    if (end > 0) {
      fixedLine = newLine(points.slice(0, end + 1).filter((_, i) => i % FIXED_SKIP === 0).flatMap(p => p.v.clone().multiplyScalar(R + TRAIL_LIFT).toArray()));
    }
  }

  // Walk back from Santa. The line starts at the back of the sleigh and settles onto the map.
  const rear = 5.6 * size * (1 - smooth(mix ?? 0)), settle = 9 * Math.min(size, 1), height = team.group.position.y;
  // In a sharp turn the sleigh has swung away from its path, so bend the line across to meet it.
  const tail = here.clone().addScaledVector(heading, -rear / R).normalize(), bend = new THREE.Vector3();
  const line = [];
  let previous = here, gap = 0, along = 0;
  for (let i = passed - 1; i >= end; i--) {
    const p = points[i].v, away = p.angleTo(here) * R;
    if (!line.length) {
      if (away >= rear) {
        const start = previous.clone().lerp(p, away > gap ? (rear - gap) / (away - gap) : 1).normalize();
        bend.subVectors(tail, start);
        line.push(tail.clone().multiplyScalar(R + Math.max(height, TRAIL_LIFT)));
        previous = start;
      } else { previous = p; gap = away; continue; }
    }
    along += previous.angleTo(p) * R;
    const pull = i === end ? 0 : Math.exp(-along / settle);
    line.push(p.clone().addScaledVector(bend, pull).normalize().multiplyScalar(R + TRAIL_LIFT + Math.max(0, height - TRAIL_LIFT) * pull));
    previous = p;
  }
  headLine.visible = line.length > 1;
  const start = headLine.geometry.attributes.instanceStart, { array } = start.data;
  for (let i = 1; i < line.length; i++) {
    line[i - 1].toArray(array, (i - 1) * 6);
    line[i].toArray(array, (i - 1) * 6 + 3);
  }
  start.data.needsUpdate = true;
  headLine.geometry.instanceCount = Math.max(0, line.length - 1);
}

function turnTowards(current, target, up, amount) {
  current.addScaledVector(up, -current.dot(up));
  if (current.lengthSq() < 1e-8) return current.copy(target);
  current.normalize();
  const angle = Math.atan2(new THREE.Vector3().crossVectors(current, target).dot(up), current.dot(target));
  return current.applyAxisAngle(up, angle * amount).normalize();
}

/* ---------- camera ---------- */
let view = ['follow', 'globe'].includes(params.get('view')) ? params.get('view') : 'auto';
let mix = null, autoStart = performance.now();
addEventListener('keydown', e => {
  if (e.repeat || e.metaKey || e.ctrlKey) return;
  if (e.key === '1') view = 'follow';
  if (e.key === '2') view = 'globe';
  if (e.key === '3') { view = 'auto'; autoStart = performance.now(); }
  if (e.key === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
});
let idle;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.add('idle'), 1500);
}
addEventListener('mousemove', wake);
wake();

// Automatic: pull out to the globe each time Santa reaches a city, then back in as he heads for the next.
// Taken from the route itself, so every screen moves together.
function wantsGlobe(phase, now) {
  if (view !== 'auto') return view === 'globe';
  if (phase === 'waiting') return false;
  const { followSeconds: a, globeSeconds: b } = status;
  if (phase === 'flying') {
    const leg = feed.route.leg(now);
    return Boolean(leg) && now - leg.start < Math.min(b * 1000, (leg.end - leg.start) / 2); // shorter on quick hops
  }
  return ((performance.now() - autoStart) / 1000) % (a + b) > a;
}

const lookMatrix = new THREE.Matrix4();
const pose = (position, target, up) => ({
  position, quaternion: new THREE.Quaternion().setFromRotationMatrix(lookMatrix.lookAt(position, target, up)),
});
function followPose(up, heading, time, height) {
  const swing = -.75 + Math.sin(time / 23) * .35, pitch = FOLLOW_PITCH + Math.sin(time / 31) * .03, range = FOLLOW_RANGE;
  const forward = heading.clone().applyAxisAngle(up, swing);
  const target = up.clone().multiplyScalar(R + height + .6 * SLEIGH_SIZE);
  const position = target.clone().addScaledVector(up, Math.sin(pitch) * range).addScaledVector(forward, -Math.cos(pitch) * range);
  return pose(position, target, up);
}
let globeDirection;
function globePose(up, amount) {
  const { lat, lon } = toLatLon(up);
  const wanted = toVector(Math.min(38, Math.max(-28, lat * .75)), lon + 8, 1);
  globeDirection = globeDirection ? globeDirection.lerp(wanted, amount).normalize() : wanted;
  return pose(globeDirection.clone().multiplyScalar(462), new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
}

/* ---------- labels ---------- */
const labelLayer = $('#labels'), labels = new Map();
function placeLabel(id, text, type, world, visible) {
  let el = labels.get(id);
  if (!visible) { if (el) el.style.opacity = 0; return; }
  if (!el) {
    el = document.createElement('div');
    el.className = type;
    el.style.opacity = 0;
    labelLayer.append(el);
    labels.set(id, el);
  }
  if (el.textContent !== text) { el.textContent = text; el.size = [el.offsetWidth, el.offsetHeight]; }
  const p = world.clone().project(camera);
  const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H, [w, h] = el.size;
  return { el, x: type === 'country' ? x - w / 2 : x, y: y - h / 2, w, h };
}
const overlaps = (a, b) => a.x < b.x + b.w + 14 && b.x < a.x + a.w + 14 && a.y < b.y + b.h + 8 && b.y < a.y + a.h + 8;
function facing(world) { // on the visible side of the globe, and in the low follow shot not right on the horizon
  const edge = .05 + .17 * smooth((mix ?? 0) * 3);
  return world.clone().normalize().dot(camera.position.clone().sub(world).normalize()) > edge;
}
function santaBox() {
  const xs = [], ys = [], size = team.group.scale.x;
  for (const [x, y, z] of [[-.6, 0, -6], [.6, 2.6, -6], [-.6, 0, 6], [.6, 2, 6]]) {
    const p = santa.localToWorld(new THREE.Vector3(x * size, y * size + team.group.position.y, z * size)).project(camera);
    xs.push((p.x + 1) / 2 * W); ys.push((1 - p.y) / 2 * H);
  }
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
const CITY_LABELS = 14, CITY_REACH = 13;
let nearCities = [];
function findCities(focus) { // checked once a second; names left behind are dropped
  nearCities = earth.cities.filter(c => c.position.distanceTo(focus) < CITY_REACH + 6);
  const keep = new Set(nearCities.map(c => c.id));
  for (const [id, el] of labels) if (el.className === 'city' && !keep.has(id)) { el.remove(); labels.delete(id); }
}
function updateLabels(stops, close) {
  const taken = [santaBox(), { x: 0, y: 800, w: W, h: 280 }, { x: 0, y: 0, w: 560, h: 215 }, { x: 1590, y: 0, w: 330, h: 290 },
    { x: 1484, y: 503, w: 436, h: 299 }];
  const settle = box => {
    if (!box) return;
    const ok = box.x > 30 && box.x + box.w < W - 30 && box.y > 30 && !taken.some(t => overlaps(t, box));
    box.el.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`;
    box.el.style.opacity = ok ? 1 : 0;
    if (ok) taken.push(box);
    return ok;
  };
  for (const [id, stop] of Object.entries(stops)) {
    settle(placeLabel(id, stop?.name ?? '', `stop ${id}`, stop?.position, Boolean(stop) && facing(stop.position)));
  }
  let shown = 0;
  for (const c of earth.countries) {
    const visible = close && shown < 14 && c.position.distanceTo(camera.position) < 62 && facing(c.position);
    const box = placeLabel(c.name, c.name, 'country', c.position, visible);
    if (settle(box)) shown++;
  }
  // Bigger cities win a crowded spot, but a name already on screen keeps its place.
  const onScreen = c => labels.get(c.id)?.style.opacity === '1' ? 0 : 1;
  const order = nearCities.map(c => [onScreen(c), c]).sort((a, b) => a[0] - b[0] || a[1].rank - b[1].rank);
  let named = 0;
  for (const [, c] of order) {
    const atStop = Object.values(stops).some(s => s && (s.name === c.name || s.position.distanceTo(c.position) < .25));
    const visible = close && !atStop && named < CITY_LABELS && c.position.distanceTo(camera.position) < CITY_REACH && facing(c.position);
    if (settle(placeLabel(c.id, c.name, 'city', c.position, visible))) named++;
  }
}

/* ---------- data band ---------- */
const setText = (selector, text) => { const el = $(selector); if (el.textContent !== text) el.textContent = text; };
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
function duration(seconds) {
  const s = Math.max(0, Math.ceil(seconds)), h = Math.floor(s / 3600), pad = v => String(v).padStart(2, '0');
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
function setPlace(id, name = '') {
  const cut = name.indexOf(',');
  const place = cut < 0 ? name : name.slice(0, cut), region = cut < 0 ? '' : name.slice(cut + 1).trim();
  const el = $(`${id} .place`);
  if (el.dataset.name === name) return;
  el.dataset.name = name;
  setText(`${id} .place`, place);
  setText(`${id} .region`, region);
  for (const node of [el, $(`${id} .region`)]) { // long names shrink to fit rather than wrap
    node.style.fontSize = '';
    const size = parseFloat(getComputedStyle(node).fontSize), room = node.clientWidth;
    if (node.scrollWidth > room) node.style.fontSize = `${Math.floor(size * room / node.scrollWidth)}px`;
  }
}
const phaseOf = s => ({ flying: 'flying', stopped: 'home' })[s] ?? 'waiting';
function updateBand(info, phase, now) {
  if (stage.dataset.phase !== phase) stage.dataset.phase = phase;
  if (phase === 'waiting') {
    setText('#countdown .number', info.liftoff ? duration((info.liftoff - now) / 1000) : '');
    setText('#report .message', info.preparations ?? 'Santa and his team are getting ready for the big night');
    return;
  }
  if (info.gifts !== undefined) setText('#gifts .number', number.format(info.gifts));
  if (phase !== 'flying') return;
  setPlace('#last', info.previous);
  setPlace('#next', info.next);
  setText('#arrival .number', info.remaining === undefined ? '' : duration(info.remaining));
  $('#arrival').style.visibility = info.remaining === undefined ? 'hidden' : '';
}

// Where a stop is on the map: Santa's position when he reaches it.
const known = new Map();
function findStops(info, now) {
  const has = t => { const s = feed.route.position.samples; return s.length && t >= s[0].t && t <= s.at(-1).t; };
  if (info.next && !known.has(info.next) && info.remaining !== undefined && has(now + info.remaining * 1000)) {
    const at = groundAt(now + info.remaining * 1000).multiplyScalar(R + .025), name = info.next.split(',')[0];
    // Share the map's own dot where there is one, so a stop isn't marked twice.
    known.set(info.next, earth.cities.find(c => c.name === name && c.position.distanceTo(at) < .6)?.position ?? at);
  }
  const stop = name => name && known.has(name) ? { name: name.split(',')[0], position: known.get(name) } : null;
  return { next: stop(info.next), last: stop(info.previous) };
}
let legStart = { next: null, total: 0 };
function legProgress(info) {
  if (info.remaining === undefined) return 0;
  if (legStart.next !== info.next || info.remaining > legStart.total) {
    legStart = { next: info.next, total: 0 };
    const now = clock(), entry = feed.route.properties.next.entryAt(now);
    // Intervals open at the previous stop; fall back to what we have seen ourselves.
    const elapsed = entry && Number.isFinite(entry.start) ? (now - entry.start) / 1000 : 0;
    legStart.total = info.remaining + (elapsed < 7200 ? elapsed : 0);
  }
  return legStart.total ? clamp01(1 - info.remaining / legStart.total) : 0;
}

/* ---------- speed ---------- */
const speedometer = createSpeedometer($('#speedometer'));
function speedAt(t) { // mph, from the distance covered in one second of the route
  const a = feed.route.position.at(t - 500), b = feed.route.position.at(t + 500);
  return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 2.23694 : 0;
}

/* ---------- main loop ---------- */
// If the feed drops out or is between trips, hold the last good values on screen.
let lastInfo;
function currentInfo(now) {
  const info = feed.route.at(now);
  if (info.status !== undefined || !lastInfo) lastInfo = info;
  return lastInfo;
}
const heading = new THREE.Vector3(0, 0, 1), cameraHeading = heading.clone();
let started = false, lastFrame = performance.now(), lastTiles = -Infinity, lastText = -Infinity;
let lastUp = null, run = 0;

function frame(ms) {
  const dt = Math.min(.1, (ms - lastFrame) / 1000), time = ms / 1000, now = clock();
  lastFrame = ms;
  const info = currentInfo(now), phase = phaseOf(info.status), flying = phase === 'flying';
  const up = groundAt(now);

  // After a jump (new trip, tab asleep) snap everything instead of swooping.
  if (lastUp && lastUp.angleTo(up) > .15) { started = false; globeDirection = null; }
  lastUp = up;

  const course = groundAt(now + 700).sub(groundAt(now - 700));
  course.addScaledVector(up, -course.dot(up));
  // Parked at a stop or the North Pole: the team slows, lands and stands still.
  const moving = flying && course.length() > 2e-5 ? 1 : 0;
  run = started ? run + (moving - run) * (1 - Math.exp(-dt / .8)) : moving;
  if (Math.abs(moving - run) < .002) run = moving;
  const height = GROUND_HEIGHT + (FLY_HEIGHT - GROUND_HEIGHT) * smooth(run);
  if (course.length() > 2e-6) {
    course.normalize();
    turnTowards(heading, course, up, started ? 1 - Math.exp(-dt / .9) : 1);
    turnTowards(cameraHeading, course, up, started ? 1 - Math.exp(-dt / 3.5) : 1);
  } else {
    turnTowards(heading, heading.clone(), up, 0);
    turnTowards(cameraHeading, cameraHeading.clone(), up, 0);
  }

  const goal = wantsGlobe(phase, now) ? 1 : 0;
  mix = mix === null || !started ? goal : clamp01(mix + Math.sign(goal - mix) * Math.min(dt / 5, Math.abs(goal - mix)));
  const m = smooth(mix);

  const near = followPose(up, cameraHeading, time, height * SLEIGH_SIZE), far = globePose(up, started ? 1 - Math.exp(-dt / 4) : 1);
  const nearLength = near.position.length(), farLength = far.position.length();
  const direction = near.position.clone().normalize().lerp(far.position.clone().normalize(), m).normalize();
  camera.position.copy(direction).multiplyScalar(nearLength * (farLength / nearLength) ** m);
  camera.quaternion.slerpQuaternions(near.quaternion, far.quaternion, m);
  // Keep Santa in frame through the zoom: ease his place in the picture from one shot to the other.
  const inView = shot => up.clone().multiplyScalar(R).sub(shot.position)
    .applyQuaternion(shot.quaternion.clone().invert()).normalize();
  const framed = inView(near).lerp(inView(far), m).normalize().applyQuaternion(camera.quaternion);
  const toSanta = up.clone().multiplyScalar(R).sub(camera.position).normalize();
  camera.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(framed, toSanta));
  camera.updateMatrixWorld();

  const scale = SLEIGH_SIZE + m * (GLOBE_SLEIGH_SIZE - SLEIGH_SIZE);
  santa.position.copy(up).multiplyScalar(R);
  santa.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3().crossVectors(up, heading), up, heading));
  team.group.position.y = height * scale + Math.sin(time * 1.1) * .08 * run * scale;
  team.group.scale.setScalar(scale);
  shadow.scale.setScalar(scale);
  shadow.position.y = .05 * scale;
  shadow.material.opacity = 1 - m;
  santa.updateMatrixWorld();
  team.animate(time, dt, run);
  key.target.position.copy(santa.position);
  key.position.copy(santa.position).addScaledVector(up, 10)
    .add(new THREE.Vector3(6, 3, 5).applyQuaternion(camera.quaternion));
  key.target.updateMatrixWorld();

  const lookGround = up.clone().addScaledVector(cameraHeading, .03).normalize().multiplyScalar(R);
  earth.update(camera, lookGround, 1 - smooth(m * 3));
  if (ms - lastTiles > 1000) { lastTiles = ms; earth.updateTiles(lookGround); findCities(lookGround); }
  updateTrail(now, up, flying, scale);

  const stops = findStops(info, now);
  updateLabels(flying ? stops : { next: null, last: null }, m < .15);
  if (ms - lastText > 100) { lastText = ms; updateBand(info, phase, now); }
  if (flying) $('.leg').style.setProperty('--progress', legProgress(info).toFixed(4));

  const mph = flying ? speedAt(now) : 0;
  if (!started) speedometer.snap(mph);
  speedometer.update(mph, dt, ms);

  flakes(dt, heading, mph, m);
  renderer.render(scene, camera);
  started = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
