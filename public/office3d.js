'use strict';

/* LIXAN.CC — realistic 3D office, built with Three.js. Loads Blender-made GLTF models.
   Includes: formal-dressed human agents, department floors, cafe/eating zone, lounge booths,
   fun zone, meeting room, reception, photo walls (SAV's office photos), glass windows,
   warm ceiling lights, shadows, and a task desk driven by the page. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const MODEL_NAMES = ['desk','chair','coffee_machine','snack_machine','arcade','sofa','plant','water_cooler','foosball','pingpong','monitor'];
const MODEL_BASE = './models/'; // relative to the page that loads this module
const PHOTO_BASE = './photos/';

const COLOR = {
  cyan: 0x00e5ff, magenta: 0xff4dd8, yellow: 0xffe14d,
  green: 0x5cff9d, orange: 0xff9f43, violet: 0xa855ff, blue: 0x3d7bff, navy: 0x000000,
};
const NEON = [0x00e5ff, 0xa855ff, 0xff4dd8, 0xffe14d, 0x5cff9d, 0x3d7bff, 0xff9f43];
function cssHex(n) { return '#' + n.toString(16).padStart(6, '0'); }

const FLOOR_H = 4.0;
const FLOORS = 3;
const W = 44, D = 26;

// shared places on each floor (back band of every floor: z around 8)
const ZONE_DEFS = [
  { id:'cafe',    name:'CAFE - EATING',   x:-16, z: 8, w: 9, d: 7.5, color: COLOR.yellow,  tile: 0xcdbb9d, photo:'cafe.jpg' },
  { id:'lounge',  name:'LOUNGE - BOOTHS', x: -6, z: 8, w: 9, d: 7.5, color: COLOR.violet,  tile: 0x6f7681, photo:'booths.jpg' },
  { id:'fun',     name:'FUN ZONE - GAMES',x:  4, z: 8, w: 9, d: 7.5, color: COLOR.magenta, tile: 0x4b5560, photo:null },
  { id:'meeting', name:'MEETING ROOM',    x: 15, z: 8, w: 9, d: 7.5, color: COLOR.cyan,    tile: 0xbfae93, photo:'office.jpg' },
];
const FLOOR0_EXTRA = [
  { id:'reception', name:'RECEPTION', x: 18, z: -3, w: 7, d: 6, color: COLOR.green, tile: 0xd8d2c6, photo:null },
];

let scene, camera, renderer, controls, clock;
let root = null;          // THREE.Group holding the whole office
let agentMeshes = {};     // id -> { group, target, status, ... }
let deptBays = {};        // deptId -> { floor, x, z, deskPos }
let spots = {};           // floor -> zoneId -> [Vector3]
let models = {};          // name -> THREE.Group (template)
let photos = {};          // file -> THREE.Texture
let textures = {};        // helper textures (floor, ceiling, carpet, wall)
let modelsReady = false;
let isReadyFlag = false;
let opts = {};
let currentData = null;
let raycaster = new THREE.Raycaster();
let pointer = new THREE.Vector2();
let autoRotateFlag = false;

function v(x,y,z){ return new THREE.Vector3(x,y,z); }

function makeMat(color, emissive, rough=0.6, emInt=0.9, metal=0.1) {
  return new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: metal,
    emissive: emissive || 0x000000, emissiveIntensity: emissive ? emInt : 0,
  });
}

function box(w,h,d,mat, pos) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
  if (pos) m.position.copy(pos);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function cloneModel(name, scale=1) {
  const t = models[name];
  if (!t) return null;
  const c = t.clone(true);
  c.scale.setScalar(scale);
  c.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return c;
}

function strHash(s){ let h=0; s=String(s); for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))|0; return Math.abs(h); }

// ---------- realistic helper textures (drawn on canvas, no files needed) ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function makeTextures() {
  // light oak plank floor
  textures.floor = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c7b294'; ctx.fillRect(0,0,w,h);
    const rows = 8;
    for (let r = 0; r < rows; r++) {
      const y = r * (h / rows);
      const shade = 188 + ((r * 37) % 16);
      ctx.fillStyle = `rgb(${shade},${shade - 20},${shade - 46})`;
      ctx.fillRect(0, y + 1, w, h / rows - 2);
      ctx.strokeStyle = 'rgba(90,70,50,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      const off = (r * 173) % w;
      ctx.beginPath(); ctx.moveTo(off, y); ctx.lineTo(off, y + h / rows); ctx.stroke();
      // grain lines
      ctx.strokeStyle = 'rgba(120,95,65,0.12)';
      for (let g = 0; g < 6; g++) {
        const gy = y + 4 + g * (h / rows / 7);
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.bezierCurveTo(w * .3, gy + 2, w * .6, gy - 2, w, gy); ctx.stroke();
      }
    }
  });
  textures.floor.repeat.set(5, 3);

  // white ceiling panels
  textures.ceiling = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#eceef0'; ctx.fillRect(0,0,w,h);
    ctx.strokeStyle = '#c9ccd0'; ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * w / 4, 0); ctx.lineTo(i * w / 4, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * h / 4); ctx.lineTo(w, i * h / 4); ctx.stroke();
    }
  });
  textures.ceiling.repeat.set(8, 5);

  // light painted wall
  textures.wall = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e4e0d8'; ctx.fillRect(0,0,w,h);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random()*0.05})`;
      ctx.fillRect(Math.random()*w, Math.random()*h, 2, 2);
    }
  });
  textures.wall.repeat.set(4, 2);

  // ceiling air grille
  textures.grille = canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d9dcdf'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#9aa0a6'; ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.lineWidth = 2;
    for (let i = 14; i < w - 8; i += 10) {
      ctx.beginPath(); ctx.moveTo(i, 10); ctx.lineTo(i, h - 10); ctx.stroke();
    }
  });

  // whiteboard with meeting notes and a small chart
  textures.board = canvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f7f8f8'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c9ced3'; ctx.lineWidth = 3; ctx.strokeRect(6, 6, w - 12, h - 12);
    const cols = ['#2f6fd0', '#c0392b', '#2e7d32', '#444444'];
    const lines = [
      [30, 46, 170], [30, 82, 230], [30, 118, 190], [30, 156, 140],
      [310, 46, 160], [310, 82, 120], [310, 156, 150],
    ];
    lines.forEach((s, i) => {
      ctx.strokeStyle = cols[i % cols.length]; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[0] + s[2], s[1] + (i % 2 ? -4 : 4)); ctx.stroke();
    });
    ctx.strokeStyle = '#2f6fd0'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(330, 218); ctx.lineTo(372, 192); ctx.lineTo(410, 204); ctx.lineTo(452, 170); ctx.lineTo(484, 180); ctx.stroke();
  });

  // bookshelves with rows of books
  textures.books = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#3c2f24'; ctx.fillRect(0, 0, w, h);
    const cs = ['#8b2e2e', '#2e5a8b', '#2e7d4f', '#b08a2e', '#5a3d7a', '#8b5a2e', '#3a3d44', '#a14a7a'];
    for (let row = 0; row < 4; row++) {
      const y = row * 64 + 8;
      let x = 6;
      while (x < w - 12) {
        const bw = 10 + ((x * 7 + row * 13) % 13);
        const top = 6 - (bw % 4);
        ctx.fillStyle = cs[(x + row * 5) % cs.length];
        ctx.fillRect(x, y + top, bw, 44 - top);
        x += bw + 2;
      }
      ctx.fillStyle = '#2a2019'; ctx.fillRect(0, y + 48, w, 8);
    }
  });

  // patterned lounge rug
  textures.rug = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#3f4650'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6d7784'; ctx.lineWidth = 5;
    for (let i = 0; i < 5; i++) ctx.strokeRect(14 + i * 18, 14 + i * 18, w - 28 - i * 36, h - 28 - i * 36);
  });

  // wall clock face
  textures.clock = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(128, 128, 122, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#222222'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(128, 128, 118, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      ctx.strokeStyle = '#333333'; ctx.lineWidth = i % 3 === 0 ? 7 : 3;
      ctx.beginPath(); ctx.moveTo(128 + Math.sin(a) * 94, 128 - Math.cos(a) * 94); ctx.lineTo(128 + Math.sin(a) * 108, 128 - Math.cos(a) * 108); ctx.stroke();
    }
    ctx.strokeStyle = '#111111'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128, 62); ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(176, 150); ctx.stroke();
    ctx.fillStyle = '#111111'; ctx.beginPath(); ctx.arc(128, 128, 9, 0, Math.PI * 2); ctx.fill();
  });
}

// ---------- text label sprite ----------
function makeLabel(text, colorNum, width=6, height=1.4, sub='') {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(10,10,12,0.86)'; ctx.fillRect(0,0,512,128);
  ctx.strokeStyle = cssHex(colorNum); ctx.lineWidth = 4; ctx.strokeRect(4,4,504,120);
  ctx.fillStyle = cssHex(colorNum); ctx.font = 'bold 40px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(text, 256, sub ? 52 : 66);
  if (sub) { ctx.fillStyle = '#d5dde3'; ctx.font = '22px sans-serif'; ctx.fillText(sub, 256, 96); }
  const tex = new THREE.CanvasTexture(canvas);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent:true }));
  sp.scale.set(width, height, 1);
  return sp;
}

// ---------- photo wall panel ----------
function makePhotoPanel(file, w, h, frameColor, pos) {
  const g = new THREE.Group();
  const tex = file ? (photos[file] || null) : null;
  const mat = tex
    ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    : new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  g.add(plane);
  const fm = makeMat(0x12100e, null, 0.5, 0, 0.3);
  const t = 0.12;
  g.add(box(w + t*2, t, 0.14, fm, v(0, h/2 + t/2, 0)));
  g.add(box(w + t*2, t, 0.14, fm, v(0, -h/2 - t/2, 0)));
  g.add(box(t, h, 0.14, fm, v(-w/2 - t/2, 0, 0)));
  g.add(box(t, h, 0.14, fm, v(w/2 + t/2, 0, 0)));
  g.position.copy(pos);
  return g;
}

// ceiling light panel (warm white)
function lightPanel(x, y, z) {
  return box(2.6, 0.06, 1.3, makeMat(0xfff6e6, 0xffedcc, 0.4, 1.6), v(x, y, z));
}

// ---------- build building shell ----------
function buildShell() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ map: textures.floor, roughness: 0.55, metalness: 0.05 });
  const wallMat = new THREE.MeshStandardMaterial({ map: textures.wall, roughness: 0.85, metalness: 0.02 });
  const ceilMat = new THREE.MeshStandardMaterial({ map: textures.ceiling, roughness: 0.9, metalness: 0.0 });
  const frameMat = makeMat(0x2a2d31, null, 0.4, 0, 0.7);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe3ee, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide });
  const trimMat = makeMat(0x33363b, null, 0.5, 0, 0.4);

  // outside ground (paving) + road
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 120), makeMat(0x6d7178, null, 0.95, 0, 0.0));
  ground.rotation.x = -Math.PI/2; ground.position.y = -0.16; ground.receiveShadow = true;
  g.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(160, 10), makeMat(0x33363a, null, 0.95, 0, 0));
  road.rotation.x = -Math.PI/2; road.position.set(0, -0.14, 22); road.receiveShadow = true;
  g.add(road);
  // grass strips
  [-1, 1].forEach((s) => {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(160, 3), makeMat(0x4c8a4a, null, 1, 0, 0));
    grass.rotation.x = -Math.PI/2; grass.position.set(0, -0.13, 15 + s * 1.5); grass.receiveShadow = true;
    g.add(grass);
    const grass2 = grass.clone(); grass2.position.set(0, -0.13, 28 + s * 1.5); g.add(grass2);
  });

  for (let f = 0; f < FLOORS; f++) {
    const y = f * FLOOR_H;
    // wooden floor slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 0.25, D), woodMat);
    slab.position.set(0, y, 0); slab.receiveShadow = true; slab.castShadow = true;
    g.add(slab);
    // ceiling with grid
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
    ceil.rotation.x = Math.PI/2; ceil.position.set(0, y + FLOOR_H - 0.06, 0); ceil.receiveShadow = true;
    g.add(ceil);
    // warm ceiling light panels
    for (let ix = -3; ix <= 3; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        if ((ix + iz) % 2 === 0) g.add(lightPanel(ix * 6, y + FLOOR_H - 0.14, iz * 4.6));
      }
    }
    // baseboard strip on back wall
    g.add(box(W, 0.12, 0.06, trimMat, v(0, y + 0.15, -D/2 + 0.16)));
  }

  // back wall (solid, light) full height
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, FLOOR_H*FLOORS + 0.6, 0.3), wallMat);
  back.position.set(0, (FLOOR_H*FLOORS)/2, -D/2); back.receiveShadow = true; back.castShadow = true;
  g.add(back);
  // left solid wall lower half + glass above? keep left solid full height for contrast
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.3, FLOOR_H*FLOORS + 0.6, D), wallMat);
  left.position.set(-W/2, (FLOOR_H*FLOORS)/2, 0); left.receiveShadow = true; left.castShadow = true;
  g.add(left);

  // glass curtain wall on front and right with metal mullions
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(W, FLOOR_H*FLOORS + 0.5), glassMat);
  frontGlass.position.set(0, (FLOOR_H*FLOORS)/2, D/2);
  g.add(frontGlass);
  const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(D, FLOOR_H*FLOORS + 0.5), glassMat);
  rightGlass.rotation.y = -Math.PI/2; rightGlass.position.set(W/2, (FLOOR_H*FLOORS)/2, 0);
  g.add(rightGlass);

  // mullions: vertical posts every 4m and horizontal bars each floor
  for (let x = -W/2; x <= W/2 + 0.01; x += 4) {
    g.add(box(0.16, FLOOR_H*FLOORS + 0.5, 0.22, frameMat, v(x, (FLOOR_H*FLOORS)/2, D/2)));
  }
  for (let z = -D/2; z <= D/2 + 0.01; z += 4.3) {
    g.add(box(0.22, FLOOR_H*FLOORS + 0.5, 0.16, frameMat, v(W/2, (FLOOR_H*FLOORS)/2, z)));
  }
  for (let f = 0; f <= FLOORS; f++) {
    const yy = Math.min(f * FLOOR_H, FLOOR_H*FLOORS + 0.2);
    g.add(box(W + 0.2, 0.2, 0.24, frameMat, v(0, yy, D/2)));
    g.add(box(0.24, 0.2, D + 0.2, frameMat, v(W/2, yy, 0)));
  }

  // roof slab + parapet
  const roofMat = makeMat(0x8f9296, null, 0.9, 0, 0.05);
  g.add(box(W+1.2, 0.35, D+1.2, roofMat, v(0, FLOOR_H*FLOORS+0.35, 0)));
  g.add(box(W+1.2, 0.6, 0.3, roofMat, v(0, FLOOR_H*FLOORS+0.8, D/2+0.45)));
  g.add(box(W+1.2, 0.6, 0.3, roofMat, v(0, FLOOR_H*FLOORS+0.8, -D/2-0.45)));
  g.add(box(0.3, 0.6, D+1.2, roofMat, v(-W/2-0.45, FLOOR_H*FLOORS+0.8, 0)));

  // building photo on a stand next to the building (from SAV's photo)
  if (photos['building.jpg']) {
    const bill = makePhotoPanel('building.jpg', 13, 6.2, COLOR.cyan, v(34, 3.6, 6));
    bill.rotation.y = -Math.PI/2.4;
    g.add(bill);
    const post1 = box(0.2, 3.6, 0.2, trimMat, v(39, 1.0, 4.2));
    g.add(post1);
  }
  // company sign over the entrance (front, right of centre)
  const sign = makeLabel('LIXAN.CC', COLOR.cyan, 9, 2.2, 'AI COMPANY');
  sign.position.set(10, FLOOR_H*FLOORS + 1.9, D/2 + 0.4);
  g.add(sign);

  // front entrance door + welcome mat + a couple of outdoor plants
  const doorFrameMat = makeMat(0x2a2d31, null, 0.4, 0, 0.7);
  const doorMat = makeMat(0x6b4a2b, null, 0.5, 0, 0.1);
  g.add(box(1.9, 2.75, 0.18, doorFrameMat, v(0, 1.37, D/2 - 0.02)));
  g.add(box(1.5, 2.35, 0.12, doorMat, v(0, 1.18, D/2 - 0.05)));
  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), makeMat(0xc9a227, 0xc9a227, 0.3, 0.4));
  handle.position.set(0.55, 1.2, D/2 + 0.05); g.add(handle);
  g.add(box(2.6, 0.04, 1.3, makeMat(0x3a3f47, null, 0.9), v(0, 0.02, D/2 + 0.8)));
  const op1 = cloneModel('plant'); if (op1) { op1.position.set(-6, 0, D/2 + 1.2); g.add(op1); }
  const op2 = cloneModel('plant'); if (op2) { op2.position.set(6, 0, D/2 + 1.2); g.add(op2); }

  // lights: sky fill + warm sun with shadows + warm ceiling lights per floor
  g.add(new THREE.HemisphereLight(0xdfe9ff, 0x6b6558, 0.55));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
  sun.position.set(24, 34, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 110;
  sun.shadow.bias = -0.0008;
  g.add(sun);
  for (let f = 0; f < FLOORS; f++) {
    [-12, 12].forEach((lx) => {
      const pl = new THREE.PointLight(0xfff0d8, 16, 30, 2);
      pl.position.set(lx, f * FLOOR_H + 3.3, 3);
      g.add(pl);
    });
  }
  return g;
}

// ---------- realistic exterior surroundings ----------
function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x4d86c6) },
      mid: { value: new THREE.Color(0xa9c9e6) },
      bot: { value: new THREE.Color(0xe8eef4) },
    },
    vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vPos; uniform vec3 top; uniform vec3 mid; uniform vec3 bot; void main(){ float h = normalize(vPos).y; vec3 c = mix(mid, top, pow(clamp(h, 0.0, 1.0), 0.55)); c = mix(c, bot, pow(clamp(-h, 0.0, 1.0), 0.8) * 0.85); gl_FragColor = vec4(c, 1.0); }',
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(165, 32, 16), mat);
  mesh.frustumCulled = false;
  return mesh;
}

function buildClouds() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, opacity: 0.85, fog: false });
  const defs = [[-60, 74, -90, 16], [40, 80, -110, 20], [90, 76, 20, 18], [-95, 82, 40, 22], [10, 90, -130, 24]];
  defs.forEach((d) => {
    const c = new THREE.Group();
    const s = d[3];
    [[0, 0, 0, s], [-s * 0.55, -s * 0.1, 0, s * 0.62], [s * 0.55, -s * 0.05, 0, s * 0.66], [s * 0.15, s * 0.16, 0, s * 0.5]].forEach((p) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(p[3] * 0.45, 12, 8), mat);
      m.position.set(p[0], p[1], p[2]); m.scale.set(1.2, 0.55, 0.9); c.add(m);
    });
    c.position.set(d[0], d[1], d[2]);
    g.add(c);
  });
  return g;
}

function buildCity() {
  const g = new THREE.Group();
  const winTex = canvasTex(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 20; r++) {
      for (let c = 0; c < 5; c++) {
        const lit = ((r * 7 + c * 13) % 11) < 4;
        ctx.fillStyle = lit ? '#ffe7ae' : '#39424e';
        ctx.fillRect(8 + c * 24, 6 + r * 12, 14, 7);
      }
    }
  });
  winTex.repeat.set(2, 2);
  const colors = [0x8a94a1, 0x6f7a87, 0x9aa3ae, 0x5f6a76, 0xa6aeb8, 0x7d8894];
  const defs = [
    [-58, 64, 13, 13, 26], [-42, 76, 15, 14, 34], [-26, 68, 12, 12, 20], [-9, 82, 16, 15, 40],
    [10, 72, 13, 13, 24], [27, 80, 15, 14, 36], [45, 70, 14, 14, 28], [62, 58, 13, 13, 22],
    [70, 36, 14, 16, 30], [74, 12, 14, 16, 42], [70, -12, 13, 15, 26], [66, -36, 15, 15, 34],
    [-64, 40, 14, 15, 24], [-68, 16, 14, 16, 38], [-64, -10, 13, 15, 22], [-70, -34, 15, 15, 30],
    [20, 96, 18, 16, 46], [-20, 96, 17, 16, 30], [50, 92, 16, 15, 38],
  ];
  defs.forEach((d, i) => {
    const m = new THREE.MeshStandardMaterial({ map: winTex, color: colors[i % colors.length], roughness: 0.75, metalness: 0.15 });
    const b = box(d[2], d[4], d[3], m, v(d[0], d[4] / 2 - 0.1, d[1]));
    b.castShadow = false; b.receiveShadow = false;
    g.add(b);
    const cap = box(d[2] + 0.4, 0.4, d[3] + 0.4, makeMat(0x717b86, null, 0.8), v(d[0], d[4], d[1]));
    cap.castShadow = false; cap.receiveShadow = false;
    g.add(cap);
  });
  return g;
}

function buildTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 8), makeMat(0x5b4330, null, 0.95));
  trunk.position.y = 1.2; trunk.castShadow = true; g.add(trunk);
  const leafMat = makeMat(0x3f7d3a, null, 0.95);
  [[0, 3.0, 0, 1.1], [0.6, 2.6, 0.2, 0.8], [-0.5, 2.7, -0.2, 0.75], [0, 3.6, 0.1, 0.7]].forEach((p) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(p[3], 10, 8), leafMat);
    b.position.set(p[0], p[1], p[2]); b.castShadow = true; g.add(b);
  });
  return g;
}

function buildCar(color) {
  const g = new THREE.Group();
  g.add(box(1.8, 0.52, 4.0, makeMat(color, null, 0.3, 0, 0.45), v(0, 0.52, 0)));
  g.add(box(1.62, 0.5, 2.1, makeMat(color, null, 0.25, 0, 0.35), v(0, 1.0, -0.15)));
  g.add(box(1.5, 0.36, 0.06, makeMat(0x1a222c, null, 0.15, 0, 0.2), v(0, 1.0, 0.92)));
  g.add(box(1.5, 0.34, 0.06, makeMat(0x1a222c, null, 0.15, 0, 0.2), v(0, 1.0, -1.2)));
  [-0.62, 0.62].forEach((z) => g.add(box(1.7, 0.02, 0.34, makeMat(0x111418, null, 0.5), v(0, 1.26, z))));
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
  const wheelMat = makeMat(0x111214, null, 0.85);
  [[-0.9, 1.3], [0.9, 1.3], [-0.9, -1.3], [0.9, -1.3]].forEach((p) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2; w.position.set(p[0], 0.32, p[1]); w.castShadow = true; g.add(w);
  });
  return g;
}

function buildStreetLamp() {
  const g = new THREE.Group();
  const metal = makeMat(0x2c3036, null, 0.45, 0, 0.7);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 10), metal);
  pole.position.y = 2.6; pole.castShadow = true; g.add(pole);
  g.add(box(0.14, 0.14, 1.5, metal, v(0, 5.15, 0.7)));
  g.add(box(0.5, 0.1, 0.7, makeMat(0xfff3d6, 0xffe6b0, 0.4, 1.2), v(0, 5.05, 1.35)));
  return g;
}

function buildSurrounds() {
  const g = new THREE.Group();
  const pave = makeMat(0xb9b5ad, null, 0.95, 0, 0);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(120, 4), pave);
  walk.rotation.x = -Math.PI / 2; walk.position.set(0, -0.11, 15); walk.receiveShadow = true; g.add(walk);
  const lineMat = makeMat(0xe8e4d2, null, 0.8);
  for (let x = -50; x <= 50; x += 6) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.22), lineMat);
    d.rotation.x = -Math.PI / 2; d.position.set(x, -0.125, 22); g.add(d);
  }
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 4.6), lineMat);
    p.rotation.x = -Math.PI / 2; p.position.set(-18 + i * 3.0, -0.125, 16.6); g.add(p);
  }
  [0x2b3a55, 0x8a1f1f, 0xdadada, 0x1f3a2e].forEach((c, i) => {
    const car = buildCar(c);
    car.position.set(-16.5 + i * 3.0, -0.1, 16.6);
    g.add(car);
  });
  [-36, -24, 12, 24, 36].forEach((x) => {
    const t = buildTree(); t.position.set(x, -0.1, 14.2); g.add(t);
  });
  [-28, -12, 12, 28].forEach((x) => {
    const l = buildStreetLamp(); l.position.set(x, -0.1, 16.3); g.add(l);
  });
  // entrance canopy + posts
  const canopyMat = makeMat(0x2f3338, null, 0.4, 0, 0.5);
  g.add(box(5.2, 0.18, 2.4, canopyMat, v(0, 3.0, D / 2 + 1.1)));
  [-2.3, 2.3].forEach((x) => g.add(box(0.16, 3.0, 0.16, makeMat(0x2a2d31, null, 0.4, 0, 0.7), v(x, 1.5, D / 2 + 2.0))));
  // entrance planters
  [-6, 6].forEach((x) => g.add(box(1.4, 0.5, 1.0, makeMat(0x8a8f96, null, 0.9), v(x, 0.28, D / 2 + 1.2))));
  g.add(buildCity());
  return g;
}

// ---------- interior details ----------
function buildInteriorDetails(floor) {
  const g = new THREE.Group();
  const y = floor * FLOOR_H;
  const metal = makeMat(0x2a2d31, null, 0.4, 0, 0.7);
  const steel = makeMat(0xa9b0b8, null, 0.35, 0, 0.8);

  // ceiling air grilles (opposite the light panels)
  const grilleMat = new THREE.MeshStandardMaterial({ map: textures.grille, roughness: 0.6, metalness: 0.4 });
  for (let ix = -3; ix <= 3; ix++) {
    for (let iz = -2; iz <= 2; iz++) {
      if ((ix + iz) % 2 !== 0) {
        const gr = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.6), grilleMat);
        gr.position.set(ix * 6, y + FLOOR_H - 0.12, iz * 4.6);
        g.add(gr);
      }
    }
  }

  // elevator on the left wall
  g.add(box(0.16, 2.6, 2.2, metal, v(-W / 2 + 0.12, y + 1.3, 9.4)));
  g.add(box(0.06, 2.25, 0.92, steel, v(-W / 2 + 0.22, y + 1.16, 9.88)));
  g.add(box(0.06, 2.25, 0.92, steel, v(-W / 2 + 0.22, y + 1.16, 8.92)));
  const floorSign = makeLabel('FLOOR ' + (floor + 1), COLOR.cyan, 2.4, 0.7);
  floorSign.position.set(-W / 2 + 0.6, y + 2.85, 9.4);
  g.add(floorSign);

  // fire extinguisher next to the elevator
  const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.55, 12), makeMat(0xc02222, null, 0.4));
  ext.position.set(-W / 2 + 0.35, y + 0.85, 7.5); ext.castShadow = true; g.add(ext);

  // wall clock on the back wall
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 28), new THREE.MeshStandardMaterial({ map: textures.clock, roughness: 0.4 }));
  clock.rotation.x = Math.PI / 2;
  clock.position.set(-3.5, y + 2.95, -D / 2 + 0.2);
  g.add(clock);

  // filing cabinets along the left wall
  const cabMat = makeMat(0x9aa1a8, null, 0.5, 0, 0.35);
  [-9.5, -5.5].forEach((z) => {
    g.add(box(0.7, 1.35, 2.2, cabMat, v(-W / 2 + 0.55, y + 0.68, z)));
    for (let k = 0; k < 3; k++) {
      g.add(box(0.04, 0.03, 1.9, makeMat(0x40454b, null, 0.4), v(-W / 2 + 0.92, y + 0.28 + k * 0.42, z)));
      g.add(box(0.05, 0.05, 0.5, makeMat(0x60666e, null, 0.3, 0, 0.6), v(-W / 2 + 0.94, y + 0.48 + k * 0.42, z)));
    }
  });

  // bookshelves on the back wall, left and right corners
  const bookMat = new THREE.MeshStandardMaterial({ map: textures.books, roughness: 0.85 });
  [-20.7, 20.7].forEach((x) => {
    g.add(box(2.6, 2.4, 0.42, makeMat(0x4a3627, null, 0.75), v(x, y + 1.2, -D / 2 + 0.42)));
    const front = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.1), bookMat);
    front.position.set(x, y + 1.25, -D / 2 + 0.645);
    g.add(front);
  });
  return g;
}

// ---------- departments layout ----------
function layoutDepartments(departments) {
  deptBays = {};
  const perFloor = Math.ceil(departments.length / FLOORS);
  const cols = 4;
  const cellW = 9, cellD = 7;
  const startX = -16, startZ = -8;
  departments.forEach((dep, i) => {
    const floor = Math.floor(i / perFloor);
    const idx = i % perFloor;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * cellW;
    const z = startZ + row * cellD;
    const bay = { floor, x, z, desk: v(x, floor*FLOOR_H + 1.0, z) };
    deptBays[dep.id] = bay;
  });
}

function buildDepartmentBays(departments) {
  const g = new THREE.Group();
  departments.forEach((dep, di) => {
    const bay = deptBays[dep.id];
    if (!bay) return;
    const y = bay.floor * FLOOR_H;
    const depColor = NEON[di % (NEON.length - 1)];
    // low-pile carpet tile per department with a thin colour edge (looks real, keeps the palette)
    const tile = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.04, 5.6), makeMat(0x8a8f96, depColor, 0.95, 0.12, 0.0));
    tile.position.set(bay.x, y + 0.13, bay.z); tile.receiveShadow = true; tile.castShadow = false;
    g.add(tile);
    g.add(box(7.6, 0.03, 0.07, makeMat(depColor, depColor, 0.5, 0.6), v(bay.x, y + 0.16, bay.z - 2.82)));
    const desk = cloneModel('desk');
    if (desk) { desk.position.set(bay.x, y, bay.z+0.5); g.add(desk); }
    const chair = cloneModel('chair');
    if (chair) { chair.position.set(bay.x, y, bay.z-0.6); chair.rotation.y = Math.PI; g.add(chair); }
    const mon = cloneModel('monitor');
    if (mon) { mon.position.set(bay.x, y, bay.z+0.5); g.add(mon); }
    // desk items: keyboard, mug, paper stack
    g.add(box(0.55, 0.03, 0.18, makeMat(0x1b1d20, null, 0.6), v(bay.x, y + 0.78, bay.z + 0.05)));
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.12, 12), makeMat(depColor, null, 0.4));
    mug.position.set(bay.x + 0.55, y + 0.83, bay.z + 0.75); mug.castShadow = true; g.add(mug);
    g.add(box(0.3, 0.03, 0.22, makeMat(0xf1efe9, null, 0.9), v(bay.x - 0.6, y + 0.81, bay.z + 0.75)));
    // whiteboard on the back wall
    const wbMat = new THREE.MeshStandardMaterial({ map: textures.board, roughness: 0.35 });
    const wb = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.5), wbMat);
    wb.position.set(bay.x, y + 2.35, -D/2 + 0.18);
    g.add(wb);
    const wfMat = makeMat(0x9aa0a6, null, 0.4, 0, 0.6);
    g.add(box(3.36, 0.06, 0.06, wfMat, v(bay.x, y + 3.13, -D/2 + 0.2)));
    g.add(box(3.36, 0.06, 0.06, wfMat, v(bay.x, y + 1.57, -D/2 + 0.2)));
    g.add(box(0.06, 1.5, 0.06, wfMat, v(bay.x - 1.63, y + 2.35, -D/2 + 0.2)));
    g.add(box(0.06, 1.5, 0.06, wfMat, v(bay.x + 1.63, y + 2.35, -D/2 + 0.2)));
    // trash bin next to the desk
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.36, 12), makeMat(0x5b6068, null, 0.7, 0, 0.2));
    bin.position.set(bay.x + 1.55, y + 0.31, bay.z + 0.85); bin.castShadow = true; g.add(bin);
    const sprite = makeLabel((dep.short||dep.name).toUpperCase(), depColor, 5.4, 1.35, dep.icon || '');
    sprite.position.set(bay.x, y + 2.9, bay.z);
    g.add(sprite);
  });
  return g;
}

// ---------- shared places on every floor: cafe, lounge, fun, meeting (+ reception on floor 0) ----------
function buildLifeZones(floor) {
  const g = new THREE.Group();
  const y = floor * FLOOR_H;
  const defs = ZONE_DEFS.concat(floor === 0 ? FLOOR0_EXTRA : []);
  spots[floor] = {};

  defs.forEach((z) => {
    const cx = z.x, cz = z.z;
    // realistic floor tile (carpet / wood colours) with one thin colour line
    const tile = new THREE.Mesh(new THREE.BoxGeometry(z.w, 0.04, z.d), makeMat(z.tile, null, 0.9, 0, 0.0));
    tile.position.set(cx, y + 0.13, cz); tile.receiveShadow = true;
    g.add(tile);
    g.add(box(z.w, 0.025, 0.06, makeMat(z.color, z.color, 0.5, 0.5), v(cx, y + 0.16, cz - z.d/2 + 0.1)));
    const sign = makeLabel(z.name, z.color, 5.8, 1.45);
    sign.position.set(cx, y + 3.3, cz);
    g.add(sign);
    if (z.photo) {
      const p = makePhotoPanel(z.photo, 6.4, 3.4, z.color, v(cx, y + 2.1, D/2 - 0.5));
      g.add(p);
    }

    const list = [];
    if (z.id === 'cafe') {
      [-2.4, 2.4].forEach((ox, i) => {
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.05, 24), makeMat(0xe8e2d6, null, 0.35, 0, 0.05));
        top.position.set(cx + ox, y + 0.9, cz + 0.4); top.castShadow = true; top.receiveShadow = true;
        g.add(top);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.16, 0.84, 12), makeMat(0x2a2a2a, null, 0.4, 0, 0.6));
        leg.position.set(cx + ox, y + 0.45, cz + 0.4); leg.castShadow = true;
        g.add(leg);
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 16), makeMat(0xf5f5f5, null, 0.3));
        plate.position.set(cx + ox + 0.25, y + 0.94, cz + 0.35); g.add(plate);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.1, 12), makeMat(i ? 0xffe14d : 0x00e5ff, null, 0.35));
        cup.position.set(cx + ox - 0.28, y + 0.98, cz + 0.5); g.add(cup);
        for (let k = 0; k < 3; k++) {
          const ch = cloneModel('chair', 0.85);
          if (ch) {
            const ang = (k / 3) * Math.PI * 2 + 0.5;
            ch.position.set(cx + ox + Math.cos(ang) * 1.35, y, cz + 0.4 + Math.sin(ang) * 1.35);
            ch.rotation.y = -ang + Math.PI/2;
            g.add(ch);
          }
        }
        list.push(v(cx + ox - 1.35, y, cz + 0.4), v(cx + ox + 1.35, y, cz + 0.4), v(cx + ox, y, cz + 0.4 - 1.35), v(cx + ox, y, cz + 0.4 + 1.35));
      });
      const cm = cloneModel('coffee_machine');
      if (cm) { cm.position.set(cx - 3.4, y, cz - 2.8); g.add(cm); }
      const sm = cloneModel('snack_machine');
      if (sm) { sm.position.set(cx - 1.6, y, cz - 3.0); g.add(sm); }
      const wc = cloneModel('water_cooler');
      if (wc) { wc.position.set(cx + 3.5, y, cz - 2.8); g.add(wc); }
      // food counter with wooden front + stone top
      g.add(box(3.2, 0.95, 0.8, makeMat(0x9a7b57, null, 0.7), v(cx + 0.4, y + 0.5, cz - 2.9)));
      g.add(box(3.4, 0.07, 0.95, makeMat(0xd9d4ca, null, 0.35), v(cx + 0.4, y + 1.0, cz - 2.9)));
      // microwave on the counter
      g.add(box(0.6, 0.36, 0.4, makeMat(0x2a2d31, null, 0.35, 0, 0.4), v(cx + 0.9, y + 1.22, cz - 2.9)));
      g.add(box(0.42, 0.26, 0.03, makeMat(0x161a1f, null, 0.15, 0, 0.2), v(cx + 0.82, y + 1.22, cz - 2.68)));
      // pendant lamps over the cafe tables
      const shadeMat = new THREE.MeshStandardMaterial({ color: 0xdedad2, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });
      [-2.4, 2.4].forEach((ox) => {
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.3, 6), makeMat(0x1a1a1a, null, 0.6, 0, 0.3));
        wire.position.set(cx + ox, y + 3.35, cz + 0.4); g.add(wire);
        const shade = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.4, 16, 1, true), shadeMat);
        shade.position.set(cx + ox, y + 2.55, cz + 0.4); g.add(shade);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), makeMat(0xfff2d0, 0xffe2a8, 0.3, 1.4));
        bulb.position.set(cx + ox, y + 2.42, cz + 0.4); g.add(bulb);
      });
    }

    if (z.id === 'lounge') {
      [-2.6, 2.6].forEach((ox) => {
        g.add(box(3.1, 1.75, 0.22, makeMat(0x4b5158, null, 0.9), v(cx + ox, y + 0.98, cz - 1.6)));
        g.add(box(0.22, 1.75, 2.2, makeMat(0x4b5158, null, 0.9), v(cx + ox - 1.5, y + 0.98, cz - 0.55)));
        g.add(box(0.22, 1.75, 2.2, makeMat(0x4b5158, null, 0.9), v(cx + ox + 1.5, y + 0.98, cz - 0.55)));
        const sf = cloneModel('sofa', 0.8);
        if (sf) { sf.position.set(cx + ox, y, cz - 1.1); g.add(sf); }
        g.add(box(0.7, 0.05, 0.5, makeMat(0x2a2a2a, null, 0.5), v(cx + ox, y + 0.65, cz + 0.25)));
        list.push(v(cx + ox, y, cz + 0.7));
      });
      const p1 = cloneModel('plant'); if (p1) { p1.position.set(cx - 4.0, y, cz + 1.6); g.add(p1); }
      const p2 = cloneModel('plant'); if (p2) { p2.position.set(cx + 4.0, y, cz + 1.6); g.add(p2); }
      list.push(v(cx - 2.6, y, cz + 1.6), v(cx + 2.6, y, cz + 1.6));
      // patterned rug
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 3.2), new THREE.MeshStandardMaterial({ map: textures.rug, roughness: 0.95 }));
      rug.rotation.x = -Math.PI / 2; rug.position.set(cx, y + 0.155, cz + 0.5); rug.receiveShadow = true; g.add(rug);
      // floor lamps
      [-3.9, 3.9].forEach((ox) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), makeMat(0x2a2a2a, null, 0.4, 0, 0.6));
        pole.position.set(cx + ox, y + 0.8, cz + 2.4); g.add(pole);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.05, 14), makeMat(0x2a2a2a, null, 0.4, 0, 0.6));
        base.position.set(cx + ox, y + 0.18, cz + 2.4); g.add(base);
        const lsMat = new THREE.MeshStandardMaterial({ color: 0xf2e6cc, emissive: 0xffdca0, emissiveIntensity: 0.6, roughness: 0.8, side: THREE.DoubleSide });
        const ls = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.36, 16, 1, true), lsMat);
        ls.position.set(cx + ox, y + 1.65, cz + 2.4); g.add(ls);
      });
    }

    if (z.id === 'fun') {
      const ac = cloneModel('arcade');
      if (ac) { ac.position.set(cx - 3.0, y, cz - 2.2); g.add(ac); }
      const fb = cloneModel('foosball');
      if (fb) { fb.position.set(cx, y, cz - 1.2); g.add(fb); }
      const pp = cloneModel('pingpong', 0.7);
      if (pp) { pp.position.set(cx + 2.4, y, cz + 1.4); g.add(pp); }
      // soft LED floor squares (subtle glow)
      for (let i = 0; i < 4; i++) {
        const c = NEON[i % NEON.length];
        g.add(box(1.3, 0.03, 1.3, makeMat(0x3b4048, c, 0.6, 0.5), v(cx - 2.4 + i * 1.6, y + 0.16, cz + 2.9)));
      }
      list.push(v(cx - 3.0, y, cz - 1.5), v(cx, y, cz - 0.5), v(cx + 2.4, y, cz + 0.6), v(cx - 1.8, y, cz + 2.4), v(cx + 0.6, y, cz + 2.4));
    }

    if (z.id === 'meeting') {
      // glass partition around the meeting room
      const glass = new THREE.MeshStandardMaterial({ color: 0xcfe9f0, transparent: true, opacity: 0.15, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide });
      const fr = makeMat(0x33363b, null, 0.4, 0, 0.6);
      [-4.5, 4.5].forEach((ox) => {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, FLOOR_H - 0.4), glass);
        pane.rotation.y = Math.PI/2; pane.position.set(cx + ox, y + (FLOOR_H - 0.4)/2 + 0.2, cz + 1.2); g.add(pane);
        g.add(box(0.1, FLOOR_H - 0.2, 0.1, fr, v(cx + ox, y + FLOOR_H/2, cz - 1.6)));
        g.add(box(0.1, FLOOR_H - 0.2, 0.1, fr, v(cx + ox, y + FLOOR_H/2, cz + 4.0)));
        g.add(box(0.1, 0.1, 5.6, fr, v(cx + ox, y + 0.25, cz + 1.2)));
        g.add(box(0.1, 0.1, 5.6, fr, v(cx + ox, y + FLOOR_H - 0.2, cz + 1.2)));
      });
      // wooden meeting table + chairs on both sides
      g.add(box(6.2, 0.09, 1.7, makeMat(0x8a6a45, null, 0.5), v(cx, y + 0.9, cz + 1.2)));
      g.add(box(0.45, 0.86, 1.2, makeMat(0x2a2c2f, null, 0.4, 0, 0.5), v(cx - 2.4, y + 0.45, cz + 1.2)));
      g.add(box(0.45, 0.86, 1.2, makeMat(0x2a2c2f, null, 0.4, 0, 0.5), v(cx + 2.4, y + 0.45, cz + 1.2)));
      // wall screen
      g.add(box(2.6, 1.4, 0.08, makeMat(0x101418, null, 0.3), v(cx, y + 2.3, cz - 1.4)));
      g.add(box(2.75, 1.55, 0.04, makeMat(0xe8e9eb, null, 0.4), v(cx, y + 2.3, cz - 1.44)));
      [-2.4, -0.8, 0.8, 2.4].forEach((ox) => {
        [cz + 0.05, cz + 2.35].forEach((oz) => {
          const ch = cloneModel('chair', 0.85);
          if (ch) { ch.position.set(cx + ox, y, oz); ch.rotation.y = oz < cz + 1.2 ? 0 : Math.PI; g.add(ch); }
        });
      });
      [-2.4, -0.8, 0.8, 2.4].forEach((ox) => {
        list.push(v(cx + ox, y, cz - 0.45), v(cx + ox, y, cz + 2.85));
      });
    }

    if (z.id === 'reception') {
      g.add(box(3.6, 1.05, 0.9, makeMat(0x8a6a45, null, 0.5), v(cx, y + 0.55, cz - 1.2)));
      g.add(box(3.8, 0.08, 1.05, makeMat(0xdcd7cd, null, 0.35), v(cx, y + 1.1, cz - 1.2)));
      const mon = cloneModel('monitor'); if (mon) { mon.position.set(cx, y, cz - 1.2); g.add(mon); }
      const pl = cloneModel('plant'); if (pl) { pl.position.set(cx + 3.0, y, cz + 1.6); g.add(pl); }
      const sf = cloneModel('sofa', 0.8); if (sf) { sf.position.set(cx - 2.4, y, cz + 1.8); g.add(sf); }
      // wall clock
      const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 20), makeMat(0xf5f5f5, null, 0.5));
      clockFace.rotation.x = Math.PI/2; clockFace.position.set(cx, y + 2.7, -D/2 + 0.3); g.add(clockFace);
      list.push(v(cx - 1.0, y, cz + 0.6), v(cx + 1.0, y, cz + 0.6), v(cx, y, cz + 2.6));
    }

    spots[floor][z.id] = list;
  });

  // big photo wall on floor 0 - open office photo near the work desks (on the left wall)
  if (floor === 0 && photos['office.jpg']) {
    const wallPhoto = makePhotoPanel('office.jpg', 8, 4.2, COLOR.violet, v(-W/2 + 0.22, 2.2, 3));
    wallPhoto.rotation.y = Math.PI/2;
    g.add(wallPhoto);
  }
  return g;
}

// ---------- formal-dressed human agent ----------
const SUITS = [0x1b2233, 0x24272c, 0x2e2620, 0x1e2a2b, 0x2a2333, 0x14171c, 0x3a3f47];
const SKINS = [0xf1cfb1, 0xe2b48a, 0xc98e63, 0x9a6440, 0x6f472b, 0xf7ddc6];
const HAIRS = [0x17120e, 0x2c1d13, 0x0e0e0e, 0x43301f, 0x1f1a16];
// agents with these ids wear the women's formal cut (blazer + blouse + bun/long hair)
const WOMEN = new Set(['ceo','ops','pa','accounts','marketing','cmo','design','content','editor','sound','support','helpdesk','cfo','legal','people','partners','social','security']);

function makePerson(colorNum, agentId) {
  const h = strHash(agentId || 'ag');
  const skinTone = SKINS[h % SKINS.length];
  const suitTone = SUITS[(h >> 3) % SUITS.length];
  const hairTone = HAIRS[(h >> 5) % HAIRS.length];
  const woman = WOMEN.has(agentId);
  const accent = colorNum;

  const skin = makeMat(skinTone, null, 0.75);
  const suit = makeMat(suitTone, null, 0.72);
  const suitDark = makeMat(new THREE.Color(suitTone).multiplyScalar(0.72).getHex(), null, 0.72);
  const shirt = makeMat(0xf6f6f4, null, 0.8);
  const trousers = makeMat(new THREE.Color(suitTone).multiplyScalar(0.85).getHex(), null, 0.8);
  const shoeMat = makeMat(0x0c0c0e, null, 0.25, 0, 0.25);
  const hairMat = makeMat(hairTone, null, 0.9);

  const g = new THREE.Group();

  // hips / waist
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.205, 0.2, 14), trousers);
  hips.position.y = 0.98; hips.castShadow = true; g.add(hips);
  // belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 14), makeMat(0x121212, null, 0.4));
  belt.position.y = 1.07; g.add(belt);

  // legs (pivot at hip joint) + formal shoes
  const legGeo = new THREE.CapsuleGeometry(0.1, 0.52, 4, 10);
  const legL = new THREE.Group(); legL.position.set(-0.125, 0.92, 0);
  const legR = new THREE.Group(); legR.position.set(0.125, 0.92, 0);
  const lm = new THREE.Mesh(legGeo, trousers); lm.position.y = -0.42; lm.castShadow = true;
  const rm = new THREE.Mesh(legGeo, trousers); rm.position.y = -0.42; rm.castShadow = true;
  const shoeGeo = new THREE.BoxGeometry(0.19, 0.085, 0.3);
  const s1 = new THREE.Mesh(shoeGeo, shoeMat); s1.position.set(0, -0.77, 0.06); s1.castShadow = true; lm.add(s1);
  const s2 = new THREE.Mesh(shoeGeo, shoeMat); s2.position.set(0, -0.77, 0.06); s2.castShadow = true; rm.add(s2);
  legL.add(lm); legR.add(rm);
  g.add(legL, legR);

  // torso: tailored jacket (tapered)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.245, 0.56, 14), suit);
  torso.position.y = 1.26; torso.castShadow = true; g.add(torso);
  // shoulders
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 8), suit);
  shoulders.scale.set(1.05, 0.5, 0.72); shoulders.position.y = 1.53; shoulders.castShadow = true; g.add(shoulders);

  // shirt front V + buttons + tie (men) or blouse collar (women)
  const shirtV = box(0.13, 0.30, 0.03, shirt, v(0, 1.39, 0.185));
  shirtV.rotation.x = -0.04; g.add(shirtV);
  if (!woman) {
    const tie = box(0.045, 0.25, 0.02, makeMat(accent, null, 0.5), v(0, 1.35, 0.205));
    g.add(tie);
    g.add(box(0.07, 0.055, 0.025, makeMat(accent, null, 0.5), v(0, 1.5, 0.2)));
    // jacket lapels
    const lapL = box(0.055, 0.3, 0.025, suitDark, v(-0.075, 1.4, 0.19)); lapL.rotation.z = -0.32; g.add(lapL);
    const lapR = box(0.055, 0.3, 0.025, suitDark, v(0.075, 1.4, 0.19)); lapR.rotation.z = 0.32; g.add(lapR);
  } else {
    // blouse bow / neck scarf in accent colour
    g.add(box(0.11, 0.045, 0.03, makeMat(accent, null, 0.5), v(0, 1.495, 0.2)));
    const lapL = box(0.055, 0.3, 0.025, suitDark, v(-0.078, 1.4, 0.19)); lapL.rotation.z = -0.32; g.add(lapL);
    const lapR = box(0.055, 0.3, 0.025, suitDark, v(0.078, 1.4, 0.19)); lapR.rotation.z = 0.32; g.add(lapR);
  }
  // jacket buttons
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), makeMat(0x111111, null, 0.3)).translateX(0).translateY(1.2).translateZ(0.235));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), makeMat(0x111111, null, 0.3)).translateX(0).translateY(1.1).translateZ(0.225));
  // company ID badge on lanyard
  g.add(box(0.02, 0.34, 0.01, makeMat(0x1e5fbf, null, 0.6), v(0.11, 1.36, 0.21)));
  const badge = box(0.1, 0.13, 0.015, shirt, v(0.11, 1.16, 0.225));
  g.add(badge);
  g.add(box(0.1, 0.03, 0.017, makeMat(accent, null, 0.4), v(0.11, 1.21, 0.227)));

  // arms: jacket upper arm + forearm with white cuff + hand
  const armGeo = new THREE.CapsuleGeometry(0.062, 0.2, 4, 8);
  const foreGeo = new THREE.CapsuleGeometry(0.055, 0.18, 4, 8);
  const handGeo = new THREE.SphereGeometry(0.065, 8, 6);
  function makeArm(side) {
    const upper = new THREE.Group(); upper.position.set(side * 0.3, 1.5, 0);
    const um = new THREE.Mesh(armGeo, suit); um.position.y = -0.12; um.castShadow = true; upper.add(um);
    const fore = new THREE.Group(); fore.position.y = -0.26;
    const fm = new THREE.Mesh(foreGeo, suit); fm.position.y = -0.1; fm.castShadow = true; fore.add(fm);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.035, 10), shirt); cuff.position.y = -0.21; fore.add(cuff);
    const hand = new THREE.Mesh(handGeo, skin); hand.position.y = -0.26; hand.scale.set(0.9, 1.1, 0.75); fore.add(hand);
    fore.rotation.x = -0.22;
    upper.add(fore);
    return { upper, fore };
  }
  const armL = makeArm(-1), armR = makeArm(1);
  g.add(armL.upper, armR.upper);

  // neck + shirt collar
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.13, 10), skin);
  neck.position.y = 1.68; g.add(neck);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.045, 12), shirt);
  collar.position.y = 1.62; g.add(collar);

  // head group: face, ears, nose, eyes, brows, mouth, hair
  const headG = new THREE.Group(); headG.position.y = 1.88;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.168, 18, 14), skin);
  head.scale.set(0.95, 1.1, 0.98); head.castShadow = true; headG.add(head);
  const earGeo = new THREE.SphereGeometry(0.035, 8, 6);
  [-1, 1].forEach((s) => { const e = new THREE.Mesh(earGeo, skin); e.position.set(s * 0.158, 0.0, 0); e.scale.set(0.6, 1, 0.8); headG.add(e); });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), skin);
  nose.position.set(0, -0.02, 0.165); nose.scale.set(0.9, 1.1, 1.1); headG.add(nose);
  const eyeW = makeMat(0xf7f7f7, null, 0.3), eyeD = makeMat(0x1a1208, null, 0.3);
  [-1, 1].forEach((s) => {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), eyeW); w.position.set(s * 0.062, 0.024, 0.148); w.scale.set(1, 0.72, 0.6); headG.add(w);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), eyeD); p.position.set(s * 0.062, 0.024, 0.162); headG.add(p);
    const brow = box(0.055, 0.01, 0.012, hairMat, v(s * 0.062, 0.075, 0.155)); brow.rotation.z = s * -0.12; headG.add(brow);
  });
  const mouth = box(0.06, 0.012, 0.012, makeMat(0x8a4a45, null, 0.6), v(0, -0.085, 0.155));
  headG.add(mouth);
  // hair
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.176, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  cap.position.y = 0.012; cap.rotation.x = -0.12; cap.castShadow = true; headG.add(cap);
  if (woman) {
    if (h % 2 === 0) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), hairMat);
      bun.position.set(0, 0.02, -0.19); bun.scale.set(1, 1, 0.8); headG.add(bun);
    } else {
      const longHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.24, 4, 10), hairMat);
      longHair.position.set(0, -0.16, -0.12); longHair.scale.set(1.5, 1, 0.7); longHair.castShadow = true; headG.add(longHair);
    }
  }
  g.add(headG);

  g.userData = { legL, legR, armL: armL.upper, armR: armR.upper, foreL: armL.fore, foreR: armR.fore, headG };
  return g;
}

function agentColor(c) {
  return COLOR[c] || COLOR.cyan;
}

function makeAgentSprite(initials, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(10,10,12,0.86)';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(4,10,120,44,12) : ctx.rect(4,10,120,44); ctx.fill();
  ctx.strokeStyle = '#' + color.toString(16).padStart(6,'0'); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(4,10,120,44,12) : ctx.rect(4,10,120,44); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 26px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(initials, 64, 33);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(1.5, 0.75, 1);
  return sp;
}

function buildAgents(agents) {
  Object.values(agentMeshes).forEach(({group}) => { if (group.parent) group.parent.remove(group); });
  agentMeshes = {};
  const g = new THREE.Group();
  agents.forEach((a) => {
    const ag = a.department ? a : { ...a, department: a.dept };
    const bay = deptBays[ag.department];
    if (!bay) return;
    const col = agentColor(ag.color);
    const group = new THREE.Group();
    const person = makePerson(col, ag.id);
    person.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    group.add(person);

    const sp = makeAgentSprite(ag.initials || ag.init || 'AG', col);
    sp.position.y = 2.5;
    group.add(sp);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), makeMat(0x8da2c9, null, 0.3));
    light.position.set(0.42, 1.5, 0);
    group.add(light);
    group.userData = { agentId: ag.id, lightMesh: light, status: ag.status };

    const floorY = bay.floor * FLOOR_H;
    group.position.set(bay.x + ((strHash(ag.id) % 11) - 5) * 0.12, floorY, bay.z - 0.55);
    g.add(group);

    agentMeshes[ag.id] = {
      group, person, floorY,
      legs: person.userData.legL, legsR: person.userData.legR,
      arms: person.userData.armL, armsR: person.userData.armR,
      foreL: person.userData.foreL, foreR: person.userData.foreR,
      headG: person.userData.headG,
      target: group.position.clone(),
      path: [], phase: strHash(ag.id) % 7,
      status: ag.status, lastStatus: null, bay,
      breakTarget: null, breakAt: 0,
    };
  });
  return g;
}

function statusColor(s) {
  if (s === 'working') return COLOR.cyan;
  if (s === 'waiting') return COLOR.orange;
  if (s === 'done') return COLOR.green;
  return 0x8da2c9;
}

// walk path: use the corridor lane (z = 4.6) when moving between desk area and the shared zones
function setPath(m, tx, tz) {
  const y = m.floorY;
  const p = m.group.position;
  const corridorZ = 4.6;
  const path = [];
  const cross = (p.z < corridorZ && tz > corridorZ) || (p.z > corridorZ && tz < corridorZ);
  if (cross) {
    path.push(v(p.x, y, corridorZ));
    path.push(v(tx, y, corridorZ));
  }
  path.push(v(tx, y, tz));
  m.path = path;
}

function updateAgentTargets(data) {
  const agents = (data.agents || []).map((a) => ({...a, department: a.department || a.dept, initials: a.initials || a.init}));
  agents.forEach((a) => {
    const m = agentMeshes[a.id];
    if (!m) return;
    const bay = m.bay;
    const y = m.floorY;
    m.status = a.status;
    const lm = m.group.userData.lightMesh;
    if (lm) {
      const c = statusColor(a.status);
      lm.material.color.setHex(c);
      lm.material.emissive.setHex(c);
      lm.material.emissiveIntensity = (a.status==='working'||a.status==='done') ? 1.2 : 0.2;
    }

    const floorSpots = spots[bay.floor] || {};
    let target = null;

    if (a.place && floorSpots[a.place] && floorSpots[a.place].length) {
      const arr = floorSpots[a.place];
      const idx = a.spotIndex != null ? (a.spotIndex % arr.length) : (strHash(a.id) % arr.length);
      target = arr[idx];
    } else if (a.status === 'working' || a.status === 'waiting' || a.status === 'done') {
      target = v(bay.x + 0.1, y, bay.z - 0.4);
    } else {
      const now = performance.now();
      if (m.lastStatus !== 'idle' || !m.breakTarget || (now - m.breakAt > 9000 + (strHash(a.id) % 5) * 800)) {
        const zones = ['cafe','lounge','fun','meeting'];
        const z = zones[Math.floor(Math.random() * zones.length)];
        const arr = floorSpots[z] || floorSpots.cafe || [];
        if (arr.length) {
          m.breakTarget = arr[Math.floor(Math.random() * arr.length)].clone();
          m.breakAt = now;
        }
      }
      target = m.breakTarget || v(bay.x + 0.1, y, bay.z - 0.4);
    }
    m.lastStatus = a.status;
    if (target && (!m.target || m.target.distanceTo(target) > 0.05)) {
      m.target.copy(target);
      setPath(m, target.x, target.z);
    }
  });
}

// ---------- scene init ----------
async function loadModels() {
  const loader = new GLTFLoader();
  await Promise.all(MODEL_NAMES.map((name) => new Promise((resolve) => {
    loader.load(MODEL_BASE + name + '.glb', (gltf) => {
      models[name] = gltf.scene;
      resolve();
    }, undefined, () => { models[name] = null; resolve(); });
  })));
  const texLoader = new THREE.TextureLoader();
  const photoFiles = ['building.jpg','office.jpg','cafe.jpg','booths.jpg'];
  await Promise.all(photoFiles.map((f) => new Promise((resolve) => {
    texLoader.load(PHOTO_BASE + f, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      photos[f] = t;
      resolve();
    }, undefined, () => { photos[f] = null; resolve(); });
  })));
  modelsReady = true;
}

function buildScene(data) {
  root = new THREE.Group();
  scene.add(root);

  root.add(buildShell());
  root.add(buildSurrounds());
  if (!scene.getObjectByName('officeSky')) { const sky = buildSky(); sky.name = 'officeSky'; scene.add(sky); }
  if (!scene.getObjectByName('officeClouds')) { const cl = buildClouds(); cl.name = 'officeClouds'; scene.add(cl); }

  const departments = (data.departments || []).map((d) => ({...d, short: d.short || d.name, icon: d.icon || ''}));
  layoutDepartments(departments);
  root.add(buildDepartmentBays(departments));
  for (let f = 0; f < FLOORS; f++) { root.add(buildLifeZones(f)); root.add(buildInteriorDetails(f)); }

  const agents = (data.agents || []).map((a) => ({...a, department: a.department || a.dept, initials: a.initials || a.init}));
  root.add(buildAgents(agents));
}

function init(el, options) {
  opts = options || {};
  if (!el) return;
  el.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.style.width = '100%'; wrap.style.height = '100%'; wrap.style.position = 'relative';
  el.appendChild(wrap);

  scene = new THREE.Scene();
  // soft daytime sky behind the building
  scene.background = new THREE.Color(0x8fb6d9);
  scene.fog = new THREE.Fog(0x9cc0df, 85, 190);

  const initW = el.clientWidth || 900;
  const initH = el.clientHeight || 600;
  camera = new THREE.PerspectiveCamera(50, initW/initH, 0.1, 260);
  camera.position.set(34, 24, 40);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(initW, initH);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  wrap.appendChild(renderer.domElement);
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  } catch (e) { /* env map is optional */ }

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 5, 0);
  controls.maxPolarAngle = Math.PI*0.49;
  controls.minDistance = 8;
  controls.maxDistance = 95;

  clock = new THREE.Clock();

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#00e5ff;font:600 16px sans-serif;background:rgba(6,6,6,.7);text-align:center;padding:16px;';
  overlay.textContent = 'Loading 3D office...';
  wrap.appendChild(overlay);

  loadModels().then(() => {
    makeTextures();
    if (currentData) buildScene(currentData);
    else if (opts.initialState) { currentData = opts.initialState; buildScene(currentData); }
    overlay.remove();
    isReadyFlag = true;
    document.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => { if (window.Lixan3D) window.Lixan3D.focus(btn.getAttribute('data-cam')); });
    });
    const autoRotEl = document.getElementById('autoRot');
    if (autoRotEl) {
      autoRotEl.checked = false;
      autoRotEl.addEventListener('change', () => { if (window.Lixan3D) window.Lixan3D.autoRotate(autoRotEl.checked); });
    }
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    animate();
    focus('building');
  }).catch((e) => {
    overlay.textContent = '3D failed to load: ' + (e && e.message);
  });

  if (currentData === null && opts.initialState) currentData = opts.initialState;
}

function onResize() {
  if (!renderer) return;
  const container = renderer.domElement.parentElement;
  if (!container || !container.clientWidth || !container.clientHeight) return;
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
}

function onPointerDown(ev) {
  if (!renderer) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const targets = Object.values(agentMeshes).map(m => m.group);
  const hits = raycaster.intersectObjects(targets, true);
  if (hits.length) {
    let obj = hits[0].object;
    while (obj && !obj.userData.agentId) obj = obj.parent;
    if (obj && obj.userData.agentId && opts.onAgentClick) {
      opts.onAgentClick(obj.userData.agentId);
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  if (renderer && renderer.domElement && renderer.domElement.parentElement) {
    const c = renderer.domElement.parentElement;
    if (c.clientWidth && c.clientHeight) {
      const sz = renderer.getSize(new THREE.Vector2());
      if (sz.x !== c.clientWidth || sz.y !== c.clientHeight) {
        camera.aspect = c.clientWidth / c.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(c.clientWidth, c.clientHeight);
      }
    }
  }
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  Object.values(agentMeshes).forEach((m) => {
    const g = m.group;
    let moving = false;

    if (m.path && m.path.length) {
      const wp = m.path[0];
      const dx = wp.x - g.position.x, dz = wp.z - g.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = (m.status === 'working') ? 3.0 : 1.9; // m/s
      if (dist < 0.14) {
        g.position.x = wp.x; g.position.z = wp.z;
        m.path.shift();
      } else {
        const k = Math.min(1, speed * dt / dist);
        g.position.x += dx * k;
        g.position.z += dz * k;
        m.wantRot = Math.atan2(dx, dz);
        moving = true;
      }
    }
    if (m.wantRot !== undefined) {
      let d = m.wantRot - g.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      g.rotation.y += d * Math.min(1, dt * 8);
    }
    g.position.y = m.floorY;

    // walk / stand / type animation
    const typing = (m.status === 'working') && !moving;
    m.phase += dt * (moving ? 9.5 : typing ? 6 : 1.4);
    const swing = moving ? 0.55 : 0.02;
    const s = Math.sin(m.phase) * swing;
    if (m.legs) { m.legs.rotation.x = s; m.legsR.rotation.x = -s; }
    if (m.arms) {
      if (typing) {
        m.arms.rotation.x = -0.7 + Math.sin(m.phase * 2.2) * 0.1;
        m.armsR.rotation.x = -0.7 - Math.sin(m.phase * 2.2) * 0.1;
        if (m.foreL) m.foreL.rotation.x = -0.85; if (m.foreR) m.foreR.rotation.x = -0.85;
      } else {
        m.arms.rotation.x = -s * 0.65;
        m.armsR.rotation.x = s * 0.65;
        if (m.foreL) m.foreL.rotation.x = -0.22 - Math.abs(s) * 0.3;
        if (m.foreR) m.foreR.rotation.x = -0.22 - Math.abs(s) * 0.3;
      }
    }
    if (m.headG) {
      m.headG.rotation.y = typing ? Math.sin(time * 0.8 + m.phase) * 0.12 : Math.sin(time * 0.4 + m.phase) * 0.22;
      m.headG.rotation.x = typing ? 0.12 : Math.sin(time * 1.1 + m.phase) * 0.03;
    }
    if (m.person) {
      m.person.position.y = moving ? Math.abs(Math.sin(m.phase)) * 0.04 : 0;
      m.person.rotation.z = moving ? Math.sin(m.phase) * 0.025 : Math.sin(time * 1.2 + m.phase) * 0.008;
    }
  });

  if (autoRotateFlag && root) root.rotation.y += dt * 0.15;
  controls.update();
  renderer.render(scene, camera);
}

function setState(data) {
  currentData = data;
  if (!isReadyFlag) return;
  if (!root) {
    if (modelsReady) buildScene(data);
    return;
  }
  const ids = (data.agents || []).map((a) => a.id).sort().join(',');
  const cur = Object.keys(agentMeshes).sort().join(',');
  if (ids !== cur) {
    Object.values(agentMeshes).forEach(({group}) => { if (group.parent) group.parent.remove(group); });
    agentMeshes = {};
    const ag = buildAgents((data.agents || []).map((a) => ({...a, department: a.department || a.dept, initials: a.initials || a.init})));
    root.add(ag);
  }
  updateAgentTargets(data);
}

function focus(cam) {
  if (!camera || !controls) return;
  if (cam === 'building') {
    camera.position.set(36, 24, 44);
    controls.target.set(0, 5, 0);
  } else if (cam === 'zones') {
    camera.position.set(0, 16, 37);
    controls.target.set(0, 1.6, 6);
  } else {
    const f = parseInt(cam, 10);
    if (isNaN(f)) return;
    const y = f * FLOOR_H;
    camera.position.set(24, y + 12, 32);
    controls.target.set(0, y + 1.5, 4);
  }
  controls.update();
}

function isReady() { return isReadyFlag; }
function autoRotate(on) { autoRotateFlag = !!on; }

window.Lixan3D = { init, setState, focus, isReady, autoRotate };
