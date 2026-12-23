// Low-poly sleigh, Santa and nine reindeer, built from simple shapes.
// Faces +Z, Y up. The team is roughly 12 units long, centred on the origin.
import * as THREE from 'three';

const mat = (color, options) => new THREE.MeshStandardMaterial({ color, roughness: .7, flatShading: true, ...options });
const M = {
  red: mat(0xc4192d, { roughness: .4 }), darkRed: mat(0x8d1322), gold: mat(0xf2b632, { metalness: .5, roughness: .3 }),
  white: mat(0xffffff), skin: mat(0xf2bb93), sack: mat(0x7a4b26), black: mat(0x1c1a1c), green: mat(0x1f7a46), blue: mat(0x2c6fae),
  coat: mat(0x9a6238), belly: mat(0xd9b88c), hoof: mat(0x2d2019), antler: mat(0xe2c79a),
  nose: new THREE.MeshBasicMaterial({ color: 0xff2a1f }),
};

function add(parent, geometry, material, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0], scale = [1, 1, 1]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ball = (r, detail = 2) => new THREE.IcosahedronGeometry(r, detail);
const rod = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 8);
const tube = (points, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 24, r, 6);

function reindeer(red) {
  const g = new THREE.Group(), legs = [];
  add(g, new THREE.CapsuleGeometry(.17, .52, 4, 10), M.coat, [0, .62, 0], [Math.PI / 2, 0, 0]);
  add(g, ball(.17), M.belly, [0, .57, .27], [0, 0, 0], [.95, 1, 1]);
  add(g, rod(.085, .13, .46), M.coat, [0, .86, .42], [.55, 0, 0]);
  add(g, ball(.13), M.coat, [0, 1.08, .58], [0, 0, 0], [.9, .95, 1.1]);
  add(g, rod(.06, .1, .22), M.belly, [0, 1.03, .73], [1.75, 0, 0]);
  add(g, ball(red ? .075 : .04), red ? M.nose : M.black, [0, 1.03, .86]);
  add(g, ball(.08), M.white, [0, .74, -.42]);
  add(g, new THREE.TorusGeometry(.19, .025, 6, 16), M.red, [0, .64, .2]);
  for (const s of [-1, 1]) {
    add(g, new THREE.ConeGeometry(.045, .17, 6), M.coat, [s * .15, 1.15, .52], [0, 0, -s * 1.2]);
    add(g, tube([[s * .06, 1.17, .54], [s * .2, 1.36, .48], [s * .23, 1.6, .56]], .021), M.antler);
    add(g, tube([[s * .17, 1.33, .49], [s * .2, 1.42, .6], [s * .15, 1.5, .68]], .017), M.antler);
    add(g, tube([[s * .215, 1.44, .5], [s * .32, 1.52, .46], [s * .35, 1.62, .48]], .015), M.antler);
    for (const front of [1, -1]) {
      const hip = new THREE.Group();
      hip.position.set(s * .1, .54, front * .27);
      add(hip, rod(.052, .036, .32), M.coat, [0, -.14, 0]);
      const knee = new THREE.Group();
      knee.position.y = -.29;
      add(knee, rod(.034, .026, .28), M.coat, [0, -.13, 0]);
      add(knee, rod(.036, .042, .07), M.hoof, [0, -.29, 0]);
      hip.add(knee); g.add(hip);
      legs.push({ hip, knee, front, side: s });
    }
  }
  return { group: g, legs };
}

function sleigh() {
  const g = new THREE.Group();
  const side = new THREE.Shape();
  side.moveTo(-1.0, .42);
  side.lineTo(.62, .42);
  side.bezierCurveTo(1.05, .45, 1.15, .75, 1.02, 1.05);
  side.bezierCurveTo(.85, .82, .6, .78, .35, .8);
  side.bezierCurveTo(-.1, .82, -.45, .95, -.7, 1.35);
  side.bezierCurveTo(-.85, 1.55, -1.12, 1.6, -1.22, 1.45);
  side.bezierCurveTo(-1.05, 1.2, -1.2, .8, -1.0, .42);
  const panel = new THREE.ExtrudeGeometry(side, { depth: .07, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1 });
  for (const s of [-1, 1]) {
    add(g, panel, M.red, [s * .47 + .035, 0, 0], [0, -Math.PI / 2, 0]);
    add(g, tube([[s * .5, .8, .35], [s * .5, .86, -.25], [s * .5, 1.35, -.72], [s * .5, 1.5, -1.2]], .035), M.gold);
    add(g, tube([[s * .42, .1, -1.35], [s * .42, .08, 0], [s * .42, .1, 1.05], [s * .42, .3, 1.5], [s * .42, .66, 1.5], [s * .42, .72, 1.28]], .04), M.gold);
    for (const z of [-.7, 0, .65]) add(g, rod(.025, .025, .34), M.gold, [s * .42, .27, z]);
  }
  add(g, box(.92, .08, 1.75), M.darkRed, [0, .45, -.15]);
  add(g, box(.92, .55, .07), M.red, [0, .72, .98], [.25, 0, 0]);
  add(g, box(.92, 1, .07), M.red, [0, .95, -1.08], [-.12, 0, 0]);
  add(g, box(.84, .3, .42), M.darkRed, [0, .64, .02]);

  add(g, ball(.5), M.sack, [0, 1.12, -.62], [0, .4, 0], [.92, 1.05, .8]);
  add(g, box(.3, .3, .3), M.green, [-.2, 1.68, -.6], [.2, .5, .1]);
  add(g, box(.32, .06, .06), M.gold, [-.2, 1.84, -.6], [.2, .5, .1]);
  add(g, box(.26, .34, .26), M.blue, [.17, 1.66, -.55], [-.1, .2, -.2]);
  add(g, box(.28, .28, .28), M.white, [.02, 1.6, -.85], [.3, .9, 0]);

  // Logo shield on both sides
  const logo = new THREE.TextureLoader().load('/img/logo.png');
  logo.colorSpace = THREE.SRGBColorSpace;
  logo.anisotropy = 8;
  const shield = new THREE.MeshBasicMaterial({ map: logo, alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const s of [-1, 1]) {
    add(g, new THREE.PlaneGeometry(.535, .58), shield, [s * .532, .765, -.78], [0, s * Math.PI / 2, 0]);
  }

  // Santa
  add(g, ball(.33), M.red, [0, 1.02, .08], [0, 0, 0], [1, 1.1, .92]);
  add(g, rod(.335, .335, .07), M.black, [0, .93, .08]);
  add(g, box(.11, .1, .03), M.gold, [0, .93, .41]);
  add(g, rod(.17, .2, .09), M.white, [0, 1.35, .08]);
  add(g, ball(.17), M.skin, [0, 1.49, .1]);
  add(g, ball(.17), M.white, [0, 1.39, .19], [0, 0, 0], [1, 1, .7]);
  add(g, ball(.035), M.skin, [0, 1.5, .275]);
  add(g, rod(.185, .185, .07), M.white, [0, 1.6, .08]);
  add(g, new THREE.ConeGeometry(.165, .36, 10), M.red, [0, 1.78, .03], [-.35, 0, 0]);
  add(g, ball(.065), M.white, [0, 1.95, -.05]);
  for (const s of [-1, 1]) {
    add(g, new THREE.CapsuleGeometry(.085, .3, 3, 8), M.red, [s * .29, 1.13, .28], [1.15, 0, 0]);
    add(g, rod(.095, .095, .06), M.white, [s * .28, 1.05, .45], [1.15, 0, 0]);
    add(g, ball(.085), M.black, [s * .28, 1.03, .52]);
  }
  return g;
}

export function createTeam() {
  const group = new THREE.Group(), deer = [];
  const cart = sleigh();
  cart.scale.setScalar(1.25);
  cart.position.z = -4.4;
  group.add(cart);

  const place = (x, z, red) => {
    const d = reindeer(red);
    d.group.position.set(x, 0, z);
    d.phase = Math.random() * .8 + z * .9;
    group.add(d.group);
    deer.push(d);
  };
  const rows = [-1.5, .15, 1.8, 3.45];
  for (const z of rows) { place(-.42, z); place(.42, z); }
  place(0, 5.0, true);

  for (const s of [-1, 1]) {
    add(group, tube([[s * .3, 1.35, -3.75], [s * .16, .95, -2.4], [s * .1, .82, 0], [s * .08, .82, 3.4], [s * .1, .8, 5.1]], .018), M.gold);
  }

  const glow = new THREE.PointLight(0xff3322, 3, 3);
  glow.position.set(0, 1.05, 6);
  group.add(glow);

  // run: 0 standing still, 1 full gallop
  let stride = 0;
  function animate(time, dt, run) {
    stride += dt * 6.5 * run;
    for (const { group: g, legs, phase } of deer) {
      const w = stride - phase;
      g.position.y = Math.sin(w) * .07 * run;
      g.rotation.x = Math.cos(w) * .05 * run;
      for (const { hip, knee, front, side } of legs) {
        const p = w + (front > 0 ? 0 : Math.PI * .9) + side * .25;
        hip.rotation.x = (-Math.sin(p) * .75 - front * .15) * run;
        knee.rotation.x = (Math.max(0, Math.cos(p)) * 1.1 + .15) * run;
      }
    }
    cart.position.y = Math.sin(time * 1.7) * .05 * run - .05;
    cart.rotation.x = Math.sin(time * 1.3) * .02 * run;
  }
  return { group, animate };
}
