// The planet: NASA base map, sharper imagery around Santa, borders and atmosphere.
import * as THREE from 'three';
import { feature, mesh as topoMesh } from 'topojson-client';
import { geoArea, geoCentroid } from 'd3-geo';

export const R = 100;
const RAD = Math.PI / 180;

export function toVector(lat, lon, radius = R) {
  const c = Math.cos(lat * RAD) * radius;
  return new THREE.Vector3(c * Math.cos(lon * RAD), Math.sin(lat * RAD) * radius, -c * Math.sin(lon * RAD));
}
export function toLatLon(v) {
  return { lat: Math.asin(v.y / v.length()) / RAD, lon: Math.atan2(-v.z, v.x) / RAD };
}

const shared = { focus: { value: new THREE.Vector3(0, R, 0) }, detail: { value: 1 }, camera: { value: new THREE.Vector3() } };

const vertexShader = `
  varying vec2 vUv; varying vec3 vPos;
  void main() { vUv = uv; vPos = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const fragmentShader = `
  uniform sampler2D map; uniform vec3 focus, camera; uniform float detail, isTile;
  varying vec2 vUv; varying vec3 vPos;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return noise(p) * .5 + noise(p * 2.1) * .27 + noise(p * 4.3) * .15 + noise(p * 9.1) * .08; }
  void main() {
    vec3 n = normalize(vPos), view = normalize(camera - vPos);
    vec3 c = texture2D(map, vUv).rgb;
    c = c * 1.35 + vec3(.004, .012, .028);
    // Arctic sea ice, which the source imagery leaves as open ocean.
    float ice = smoothstep(.972, .988, n.y + (fbm(vPos * .35) - .5) * .035);
    float crack = smoothstep(.02, .06, abs(fbm(vPos * .5 + 9.0) - .5));
    c = mix(c, mix(vec3(.30, .46, .60), vec3(.74, .83, .90), crack) * (.85 + .25 * fbm(vPos * 1.6)), ice);
    // Soft key light that travels with the camera, so Santa is never in darkness.
    vec3 sun = normalize(normalize(camera) + vec3(0.0, .35, 0.0) + normalize(cross(vec3(0.0, 1.0, 0.01), camera)) * -.5);
    c *= .28 + .85 * max(dot(n, sun), 0.0);
    float rim = pow(1.0 - max(dot(n, view), 0.0), 3.5);
    c = mix(c, vec3(.16, .42, .72), rim * .75);
    float alpha = isTile > .5 ? (1.0 - smoothstep(19.0, 30.0, distance(vPos, focus))) * detail : 1.0;
    gl_FragColor = vec4(c, alpha);
    #include <colorspace_fragment>
  }`;

function earthMaterial(map, isTile) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: isTile, depthWrite: !isTile,
    uniforms: { map: { value: map }, isTile: { value: isTile ? 1 : 0 }, ...shared },
    polygonOffset: true, polygonOffsetFactor: isTile ? 1 : 2, polygonOffsetUnits: isTile ? 1 : 2,
  });
}

function prepare(texture, anisotropy) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

const TILE = 4.5; // degrees
const MAX_TILES = 140;

export async function createEarth(renderer) {
  const group = new THREE.Group(), loader = new THREE.TextureLoader();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const base = prepare(await loader.loadAsync('/img/earth.jpg'), anisotropy);
  group.add(new THREE.Mesh(new THREE.SphereGeometry(R, 256, 128), earthMaterial(base, false)));

  const air = new THREE.Mesh(new THREE.SphereGeometry(R * 1.035, 128, 64), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { camera: shared.camera },
    vertexShader: 'varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 camera; varying vec3 vPos;
      void main() {
        vec3 d = normalize(vPos - camera);
        float h = length(camera - d * dot(camera, d)) - ${R.toFixed(1)};
        float a = exp(-max(h, 0.0) * 1.15) * smoothstep(3.5, 0.0, h);
        gl_FragColor = vec4(mix(vec3(.10, .38, .85), vec3(.55, .85, 1.0), a * a) * a * .85, 1.0);
      }`,
  }));
  group.add(air);

  // Borders and country names
  const world = await (await fetch('/vendor/world-atlas/countries-50m.json')).json();
  const points = [];
  for (const line of topoMesh(world, world.objects.countries).coordinates) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (Math.abs(a[0] - b[0]) > 180 || (a[1] < -89 && b[1] < -89)) continue;
      points.push(toVector(a[1], a[0], R + .02), toVector(b[1], b[0], R + .02));
    }
  }
  const borders = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0xd8f2ff, transparent: true, opacity: .38, depthWrite: false }));
  borders.renderOrder = 2;
  group.add(borders);

  const countries = feature(world, world.objects.countries).features.map(f => {
    const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const largest = parts.map(coordinates => ({ type: 'Polygon', coordinates }))
      .map(g => ({ g, area: geoArea(g) })).sort((a, b) => b.area - a.area)[0];
    const [lon, lat] = geoCentroid(largest.g);
    return { name: f.properties.name, area: largest.area, position: toVector(lat, lon, R + .05) };
  }).filter(c => c.area > 2e-5).sort((a, b) => b.area - a.area);

  // Detail tiles near Santa
  const tiles = new Map();
  function updateTiles(focus) {
    const { lat, lon } = toLatLon(focus), wanted = [];
    for (let row = 0; row < 40; row++) {
      const tileLat = 90 - (row + .5) * TILE;
      if (Math.abs(tileLat - lat) > 22) continue;
      for (let col = 0; col < 80; col++) {
        const distance = toVector(tileLat, -180 + (col + .5) * TILE).distanceTo(focus);
        if (distance < 34) wanted.push({ key: `${row}/${col}`, row, col, distance });
      }
    }
    wanted.sort((a, b) => a.distance - b.distance).splice(MAX_TILES);
    const keep = new Set(wanted.map(w => w.key));
    for (const [key, tile] of tiles) {
      if (keep.has(key)) continue;
      tiles.delete(key);
      if (!tile.mesh) continue;
      group.remove(tile.mesh);
      tile.mesh.geometry.dispose();
      tile.mesh.material.uniforms.map.value.dispose();
      tile.mesh.material.dispose();
    }
    for (const { key, row, col } of wanted) {
      if (tiles.has(key)) continue;
      const tile = {};
      tiles.set(key, tile);
      loader.loadAsync(`/tiles/${key}`).then(texture => {
        if (tiles.get(key) !== tile) return texture.dispose();
        prepare(texture, anisotropy);
        const step = TILE * RAD;
        const geometry = new THREE.SphereGeometry(R + .004, 8, 8, col * step, step, row * step, step);
        tile.mesh = new THREE.Mesh(geometry, earthMaterial(texture, true));
        tile.mesh.renderOrder = 1;
        group.add(tile.mesh);
      }).catch(() => { setTimeout(() => tiles.get(key) === tile && tiles.delete(key), 30_000); }); // base map shows meanwhile
    }
  }

  return {
    group, countries,
    update(camera, focus, detail) {
      shared.camera.value.copy(camera.position);
      shared.focus.value.copy(focus);
      shared.detail.value = detail;
    },
    updateTiles,
  };
}
