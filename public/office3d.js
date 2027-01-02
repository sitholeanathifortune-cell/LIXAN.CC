'use strict';

/* LIXAN.CC — real 3D office, built with Three.js. Loads Blender-made GLTF models.
   Includes: department floors, cafe/eating zone, lounge booths, fun zone, meeting room,
   reception, photo walls (from SAV's office photos) and walking human agents. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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
  { id:'cafe',    name:'CAFE - EATING',   x:-16, z: 8, w: 9, d: 7.5, color: COLOR.yellow, photo:'cafe.jpg' },
  { id:'lounge',  name:'LOUNGE - BOOTHS', x: -6, z: 8, w: 9, d: 7.5, color: COLOR.violet, photo:'booths.jpg' },
  { id:'fun',     name:'FUN ZONE - GAMES',x:  4, z: 8, w: 9, d: 7.5, color: COLOR.magenta, photo:null },
  { id:'meeting', name:'MEETING ROOM',    x: 15, z: 8, w: 9, d: 7.5, color: COLOR.cyan,    photo:'office.jpg' },
];
const FLOOR0_EXTRA = [
  { id:'reception', name:'RECEPTION', x: 18, z: -3, w: 7, d: 6, color: COLOR.green, photo:null },
];

let scene, camera, renderer, controls, clock;
let root = null;          // THREE.Group holding the whole office
let agentMeshes = {};     // id -> { group, target, status, ... }
let deptBays = {};        // deptId -> { floor, x, z, deskPos }
let spots = {};           // floor -> zoneId -> [Vector3]
let models = {};          // name -> THREE.Group (template)
let photos = {};          // file -> THREE.Texture
let modelsReady = false;
let isReadyFlag = false;
let opts = {};
let currentData = null;
let raycaster = new THREE.Raycaster();
let pointer = new THREE.Vector2();
let autoRotateFlag = false;

function v(x,y,z){ return new THREE.Vector3(x,y,z); }

function makeMat(color, emissive, rough=0.5) {
  return new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0.15,
    emissive: emissive || 0x000000, emissiveIntensity: emissive ? 1.1 : 0,
  });
}

function box(w,h,d,mat, pos) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
  if (pos) m.position.copy(pos);
  return m;
}

function cloneModel(name, scale=1) {
  const t = models[name];
  if (!t) return null;
  const c = t.clone(true);
  c.scale.setScalar(scale);
  return c;
}

function strHash(s){ let h=0; s=String(s); for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))|0; return Math.abs(h); }

// ---------- text label sprite ----------
function makeLabel(text, colorNum, width=6, height=1.4, sub='') {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(6,6,6,0.88)'; ctx.fillRect(0,0,512,128);
  ctx.strokeStyle = cssHex(colorNum); ctx.lineWidth = 4; ctx.strokeRect(4,4,504,120);
  ctx.fillStyle = cssHex(colorNum); ctx.font = 'bold 40px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(text, 256, sub ? 52 : 66);
  if (sub) { ctx.fillStyle = '#c9d4dc'; ctx.font = '22px sans-serif'; ctx.fillText(sub, 256, 96); }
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
    : new THREE.MeshBasicMaterial({ color: 0x0e1116 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  g.add(plane);
  // neon frame
  const fm = makeMat(0x0a0a0a, frameColor, 0.4);
  const t = 0.12;
  g.add(box(w + t*2, t, 0.14, fm, v(0, h/2 + t/2, 0)));
  g.add(box(w + t*2, t, 0.14, fm, v(0, -h/2 - t/2, 0)));
  g.add(box(t, h, 0.14, fm, v(-w/2 - t/2, 0, 0)));
  g.add(box(t, h, 0.14, fm, v(w/2 + t/2, 0, 0)));
  g.position.copy(pos);
  return g;
}

// ---------- build building shell + facade photo ----------
function buildShell() {
  const g = new THREE.Group();
  const floorMat = makeMat(0x0d0d0d, null, 0.8);
  const wallMat = makeMat(0x1a1a1a, 0x00e5ff, 0.6);
  const roofMat = makeMat(0x0a0a0a, 0xa855ff, 0.5);

  for (let f = 0; f < FLOORS; f++) {
    const y = f * FLOOR_H;
    g.add(box(W, 0.25, D, floorMat, v(0, y, 0)));
    // ceiling neon strips in the shared palette
    for (let i = -3; i <= 3; i++) {
      const c = NEON[((i + 3) + 1) % NEON.length];
      g.add(box(W*0.9, 0.02, 0.06, makeMat(c, c, 0.3), v(0, y+FLOOR_H-0.05, i*3.5)));
    }
    // side columns per floor
    g.add(box(0.35, FLOOR_H, 0.35, wallMat, v(-W/2 + 0.4, y + FLOOR_H/2, -D/2 + 0.4)));
    g.add(box(0.35, FLOOR_H, 0.35, wallMat, v(W/2 - 0.4, y + FLOOR_H/2, -D/2 + 0.4)));
    g.add(box(0.35, FLOOR_H, 0.35, wallMat, v(-W/2 + 0.4, y + FLOOR_H/2, D/2 - 0.4)));
    g.add(box(0.35, FLOOR_H, 0.35, wallMat, v(W/2 - 0.4, y + FLOOR_H/2, D/2 - 0.4)));
  }
  // front wall (full height)
  g.add(box(W, FLOOR_H*FLOORS + 0.5, 0.3, wallMat, v(0, (FLOOR_H*FLOORS)/2, D/2)));
  // thin back wall so the rooms feel closed
  const backMat = makeMat(0x101010, 0x00e5ff, 0.7);
  g.add(box(W, FLOOR_H*FLOORS + 0.5, 0.25, backMat, v(0, (FLOOR_H*FLOORS)/2, -D/2)));

  // outer glass shell
  const shell = new THREE.Mesh(new THREE.BoxGeometry(W+1, FLOOR_H*FLOORS+1, D+1),
    new THREE.MeshStandardMaterial({ color:0xffffff, transparent:true, opacity:0.06, roughness:0.1, metalness:0.4, side:THREE.DoubleSide }));
  shell.position.y = (FLOOR_H*FLOORS)/2;
  g.add(shell);

  // roof
  g.add(box(W+2, 0.4, D+2, roofMat, v(0, FLOOR_H*FLOORS+0.2, 0)));

  // building photo on the front facade (exterior view from SAV's photo)
  if (photos['building.jpg']) {
    const bill = makePhotoPanel('building.jpg', 15, 7.2, COLOR.cyan, v(0, 7.6, D/2 + 0.25));
    g.add(bill);
  }
  const sign = makeLabel('LIXAN.CC', COLOR.cyan, 9, 2.2, 'AI COMPANY - OPEN');
  sign.position.set(0, 12.6, D/2 + 0.6);
  g.add(sign);

  // neon rim lights
  const rim = new THREE.PointLight(0xa855ff, 2.5, 60);
  rim.position.set(0, FLOOR_H*FLOORS+2, 0);
  g.add(rim);
  const rimA = new THREE.PointLight(0x00e5ff, 2.2, 55);
  rimA.position.set(-W*0.6, FLOOR_H*FLOORS*0.6, 0);
  g.add(rimA);
  const rimB = new THREE.PointLight(0xff4dd8, 2.2, 55);
  rimB.position.set(W*0.6, FLOOR_H*FLOORS*0.6, 0);
  g.add(rimB);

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
    const depColor = NEON[di % NEON.length];
    const tile = box(7.5, 0.05, 5.5, makeMat(0x1a1a1a, depColor, 0.7), v(bay.x, y+0.13, bay.z));
    g.add(tile);
    const desk = cloneModel('desk');
    if (desk) { desk.position.set(bay.x, y, bay.z+0.5); g.add(desk); }
    const chair = cloneModel('chair');
    if (chair) { chair.position.set(bay.x, y, bay.z-0.6); chair.rotation.y = Math.PI; g.add(chair); }
    const mon = cloneModel('monitor');
    if (mon) { mon.position.set(bay.x, y, bay.z+0.5); g.add(mon); }
    const sprite = makeLabel((dep.short||dep.name).toUpperCase(), depColor, 6, 1.5, dep.icon || '');
    sprite.position.set(bay.x, y + 2.7, bay.z);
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
    // floor tile
    g.add(box(z.w, 0.05, z.d, makeMat(0x151515, z.color, 0.7), v(cx, y + 0.13, cz)));
    // edge neon line
    g.add(box(z.w, 0.03, 0.06, makeMat(z.color, z.color, 0.3), v(cx, y + 0.16, cz - z.d/2 + 0.1)));
    // sign
    const sign = makeLabel(z.name, z.color, 6.2, 1.55);
    sign.position.set(cx, y + 3.15, cz);
    g.add(sign);
    // photo wall behind the room
    if (z.photo) {
      const p = makePhotoPanel(z.photo, 6.4, 3.4, z.color, v(cx, y + 2.1, D/2 - 0.45));
      g.add(p);
    }

    const list = [];
    if (z.id === 'cafe') {
      // eating spots: 2 round tables with chairs, coffee/snack machines, water cooler, counter
      [-2.4, 2.4].forEach((ox, i) => {
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.06, 20), makeMat(0x2a2a2a, null, 0.5));
        top.position.set(cx + ox, y + 0.9, cz + 0.4);
        g.add(top);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.82, 10), makeMat(0x111111, null, 0.6));
        leg.position.set(cx + ox, y + 0.45, cz + 0.4);
        g.add(leg);
        // plate + cup on table
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 14), makeMat(i ? 0xffe14d : 0x00e5ff, i ? 0xffe14d : 0x00e5ff, 0.4)).translateX(cx + ox + 0.25).translateY(y + 0.95).translateZ(cz + 0.3));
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
      // food counter
      g.add(box(3.2, 0.95, 0.8, makeMat(0x1c1c1c, 0xffe14d, 0.5), v(cx + 0.4, y + 0.5, cz - 2.9)));
      g.add(box(3.4, 0.08, 0.95, makeMat(0xf0f0f0, 0xffe14d, 0.3), v(cx + 0.4, y + 1.0, cz - 2.9)));
    }

    if (z.id === 'lounge') {
      // quiet booths like SAV's photo: grey pods, blue seats, plants, low tables
      [-2.6, 2.6].forEach((ox) => {
        g.add(box(3.1, 1.7, 0.22, makeMat(0x3a3f45, null, 0.8), v(cx + ox, y + 0.95, cz - 1.6)));
        g.add(box(0.22, 1.7, 2.2, makeMat(0x3a3f45, null, 0.8), v(cx + ox - 1.5, y + 0.95, cz - 0.55)));
        g.add(box(0.22, 1.7, 2.2, makeMat(0x3a3f45, null, 0.8), v(cx + ox + 1.5, y + 0.95, cz - 0.55)));
        const sf = cloneModel('sofa', 0.8);
        if (sf) { sf.position.set(cx + ox, y, cz - 1.1); g.add(sf); }
        g.add(box(0.7, 0.05, 0.5, makeMat(0x222222, 0xa855ff, 0.5), v(cx + ox, y + 0.65, cz + 0.25)));
        list.push(v(cx + ox, y, cz + 0.7));
      });
      const p1 = cloneModel('plant'); if (p1) { p1.position.set(cx - 4.0, y, cz + 1.6); g.add(p1); }
      const p2 = cloneModel('plant'); if (p2) { p2.position.set(cx + 4.0, y, cz + 1.6); g.add(p2); }
      list.push(v(cx - 2.6, y, cz + 1.6), v(cx + 2.6, y, cz + 1.6));
    }

    if (z.id === 'fun') {
      const ac = cloneModel('arcade');
      if (ac) { ac.position.set(cx - 3.0, y, cz - 2.2); g.add(ac); }
      const fb = cloneModel('foosball');
      if (fb) { fb.position.set(cx, y, cz - 1.2); g.add(fb); }
      const pp = cloneModel('pingpong', 0.7);
      if (pp) { pp.position.set(cx + 2.4, y, cz + 1.4); g.add(pp); }
      // neon dance floor strips
      for (let i = 0; i < 4; i++) {
        const c = NEON[i % NEON.length];
        g.add(box(1.3, 0.04, 1.3, makeMat(0x111111, c, 0.4), v(cx - 2.4 + i * 1.6, y + 0.16, cz + 2.9)));
      }
      list.push(v(cx - 3.0, y, cz - 1.5), v(cx, y, cz - 0.5), v(cx + 2.4, y, cz + 0.6), v(cx - 1.8, y, cz + 2.4), v(cx + 0.6, y, cz + 2.4));
    }

    if (z.id === 'meeting') {
      // long meeting table + chairs on both sides
      g.add(box(6.2, 0.12, 1.7, makeMat(0x2b2b2b, 0x00e5ff, 0.5), v(cx, y + 0.9, cz + 1.2)));
      g.add(box(0.5, 0.85, 1.2, makeMat(0x141414, null, 0.6), v(cx - 2.4, y + 0.45, cz + 1.2)));
      g.add(box(0.5, 0.85, 1.2, makeMat(0x141414, null, 0.6), v(cx + 2.4, y + 0.45, cz + 1.2)));
      // screen on table wall
      g.add(box(2.6, 1.4, 0.08, makeMat(0x061018, 0x00e5ff, 0.3), v(cx, y + 2.3, cz - 1.4)));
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
      g.add(box(3.6, 1.05, 0.9, makeMat(0x151515, 0x5cff9d, 0.5), v(cx, y + 0.55, cz - 1.2)));
      g.add(box(3.8, 0.08, 1.05, makeMat(0xeeeeee, 0x5cff9d, 0.3), v(cx, y + 1.1, cz - 1.2)));
      const mon = cloneModel('monitor'); if (mon) { mon.position.set(cx, y, cz - 1.2); g.add(mon); }
      const pl = cloneModel('plant'); if (pl) { pl.position.set(cx + 3.0, y, cz + 1.6); g.add(pl); }
      const sf = cloneModel('sofa', 0.8); if (sf) { sf.position.set(cx - 2.4, y, cz + 1.8); g.add(sf); }
      list.push(v(cx - 1.0, y, cz + 0.6), v(cx + 1.0, y, cz + 0.6), v(cx, y, cz + 2.6));
    }

    spots[floor][z.id] = list;
  });

  // big photo wall on floor 0 - open office photo near the work desks
  if (floor === 0 && photos['office.jpg']) {
    const wallPhoto = makePhotoPanel('office.jpg', 8, 4.2, COLOR.violet, v(-38/2 + 0.01, 2.2, 3));
    wallPhoto.rotation.y = Math.PI/2;
    g.add(wallPhoto);
  }
  return g;
}

// ---------- human agent ----------
function agentColor(c) {
  return COLOR[c] || COLOR.cyan;
}

function makeAgentSprite(initials, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(6,6,6,0.88)';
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

function makePerson(colorNum) {
  const g = new THREE.Group();
  const skin = makeMat(0xf0c9a0, null, 0.7);
  const cloth = makeMat(colorNum, null, 0.5);
  const pants = makeMat(0x1b1d24, null, 0.75);

  // legs with pivot at hip
  const legGeo = new THREE.CapsuleGeometry(0.105, 0.5, 4, 8);
  const legL = new THREE.Group(); legL.position.set(-0.13, 0.84, 0);
  const legR = new THREE.Group(); legR.position.set(0.13, 0.84, 0);
  const lm = new THREE.Mesh(legGeo, pants); lm.position.y = -0.4;
  const rm = new THREE.Mesh(legGeo, pants); rm.position.y = -0.4;
  // shoes
  const shoeGeo = new THREE.BoxGeometry(0.2, 0.09, 0.32);
  const shoeMat = makeMat(0x0a0a0a, null, 0.6);
  const s1 = new THREE.Mesh(shoeGeo, shoeMat); s1.position.set(0, -0.74, 0.06); lm.add(s1);
  const s2 = new THREE.Mesh(shoeGeo, shoeMat); s2.position.set(0, -0.74, 0.06); rm.add(s2);
  legL.add(lm); legR.add(rm);
  g.add(legL, legR);

  // torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.46, 4, 10), cloth);
  torso.position.y = 1.24;
  g.add(torso);

  // arms with pivot at shoulder
  const armGeo = new THREE.CapsuleGeometry(0.07, 0.42, 4, 8);
  const armL = new THREE.Group(); armL.position.set(-0.29, 1.5, 0);
  const armR = new THREE.Group(); armR.position.set(0.29, 1.5, 0);
  const am = new THREE.Mesh(armGeo, cloth); am.position.y = -0.26;
  const am2 = new THREE.Mesh(armGeo, cloth); am2.position.y = -0.26;
  // hands
  const handGeo = new THREE.SphereGeometry(0.075, 8, 6);
  const h1 = new THREE.Mesh(handGeo, skin); h1.position.y = -0.5; am.add(h1);
  const h2 = new THREE.Mesh(handGeo, skin); h2.position.y = -0.5; am2.add(h2);
  armL.add(am); armR.add(am2);
  g.add(armL, armR);

  // neck + head + hair
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 8), skin);
  neck.position.y = 1.66; g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), skin);
  head.position.y = 1.86; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 8, 0, Math.PI*2, 0, Math.PI*0.55), makeMat(0x14100c, null, 0.9));
  hair.position.y = 1.87; hair.rotation.x = -0.15; g.add(hair);

  g.userData = { legL, legR, armL, armR, torso };
  return g;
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
    const person = makePerson(col);
    group.add(person);

    // sprite name tag
    const sp = makeAgentSprite(ag.initials || ag.init || 'AG', col);
    sp.position.y = 2.35;
    group.add(sp);
    // status light
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), makeMat(0x8da2c9, null, 0.3));
    light.position.set(0.42, 1.45, 0);
    group.add(light);
    group.userData = { agentId: ag.id, lightMesh: light, status: ag.status };

    const floorY = bay.floor * FLOOR_H;
    group.position.set(bay.x + ((strHash(ag.id) % 11) - 5) * 0.12, floorY, bay.z - 0.55);
    g.add(group);

    agentMeshes[ag.id] = {
      group, person, floorY,
      legs: person.userData.legL, legsR: person.userData.legR,
      arms: person.userData.armL, armsR: person.userData.armR,
      target: group.position.clone(),
      path: [], phase: strHash(ag.id) % 7,
      status: ag.status, lastStatus: null, bay,
      breakTarget: null, breakAt: 0, wanderAt: 0,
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
      // assigned place from a task (cafe, meeting, fun, lounge, reception...)
      const arr = floorSpots[a.place];
      const idx = a.spotIndex != null ? (a.spotIndex % arr.length) : (strHash(a.id) % arr.length);
      target = arr[idx];
    } else if (a.status === 'working' || a.status === 'waiting' || a.status === 'done') {
      // at own desk
      target = v(bay.x + 0.1, y, bay.z - 0.4);
    } else {
      // idle: walk around the shared places on this floor, then wait a bit, then move again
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
  // load office photos as textures (fallback: dark panel)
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

  const departments = (data.departments || []).map((d) => ({...d, short: d.short || d.name, icon: d.icon || ''}));
  layoutDepartments(departments);
  root.add(buildDepartmentBays(departments));
  for (let f = 0; f < FLOORS; f++) root.add(buildLifeZones(f));

  const agents = (data.agents || []).map((a) => ({...a, department: a.department || a.dept, initials: a.initials || a.init}));
  root.add(buildAgents(agents));

  // ambient + lights
  scene.add(new THREE.AmbientLight(0x8090ff, 0.55));
  const sun = new THREE.DirectionalLight(0xffffff, 0.95);
  sun.position.set(20, 30, 10);
  scene.add(sun);
  for (let f=0; f<FLOORS; f++) {
    const pl = new THREE.PointLight(0xfff4e0, 1.9, 46);
    pl.position.set(0, f*FLOOR_H + 2.6, 2);
    scene.add(pl);
  }
}

function init(el, options) {
  opts = options || {};
  if (!el) return;
  el.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.style.width = '100%'; wrap.style.height = '100%'; wrap.style.position = 'relative';
  el.appendChild(wrap);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.Fog(0x000000, 45, 95);

  const initW = el.clientWidth || 900;
  const initH = el.clientHeight || 600;
  camera = new THREE.PerspectiveCamera(55, initW/initH, 0.1, 220);
  camera.position.set(30, 22, 30);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(initW, initH);
  renderer.shadowMap.enabled = false;
  wrap.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 4, 0);
  controls.maxPolarAngle = Math.PI*0.49;
  controls.minDistance = 8;
  controls.maxDistance = 85;

  clock = new THREE.Clock();

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#00e5ff;font:600 16px sans-serif;background:rgba(6,6,6,.7);text-align:center;padding:16px;';
  overlay.textContent = 'Loading 3D office...';
  wrap.appendChild(overlay);

  loadModels().then(() => {
    if (currentData) buildScene(currentData);
    else if (opts.initialState) { currentData = opts.initialState; buildScene(currentData); }
    overlay.remove();
    isReadyFlag = true;
    document.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => { if (window.Lixan3D) window.Lixan3D.focus(btn.getAttribute('data-cam')); });
    });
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

    // follow waypoints at a human walking speed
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
    // face the walking direction smoothly
    if (m.wantRot !== undefined) {
      let d = m.wantRot - g.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      g.rotation.y += d * Math.min(1, dt * 8);
    }
    // stay on the floor level
    g.position.y = m.floorY;

    // walk / stand / type animation
    const typing = (m.status === 'working') && !moving;
    m.phase += dt * (moving ? 9.5 : typing ? 6 : 1.4);
    const swing = moving ? 0.62 : 0.04;
    const s = Math.sin(m.phase) * swing;
    if (m.legs) { m.legs.rotation.x = s; m.legsR.rotation.x = -s; }
    if (m.arms) {
      if (typing) {
        m.arms.rotation.x = -0.95 + Math.sin(m.phase * 2.2) * 0.14;
        m.armsR.rotation.x = -0.95 - Math.sin(m.phase * 2.2) * 0.14;
      } else {
        m.arms.rotation.x = -s * 0.8;
        m.armsR.rotation.x = s * 0.8;
      }
    }
    if (m.person) {
      m.person.position.y = moving ? Math.abs(Math.sin(m.phase)) * 0.045 : 0;
      m.person.rotation.z = moving ? Math.sin(m.phase) * 0.03 : Math.sin(time * 1.2 + m.phase) * 0.012;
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
    camera.position.set(38, 26, 40);
    controls.target.set(0, 5, 0);
  } else if (cam === 'zones') {
    camera.position.set(0, 20, 38);
    controls.target.set(0, 1.5, 6);
  } else {
    const f = parseInt(cam, 10);
    if (isNaN(f)) return;
    const y = f * FLOOR_H;
    camera.position.set(26, y + 13, 32);
    controls.target.set(0, y + 1.5, 4);
  }
  controls.update();
}

function isReady() { return isReadyFlag; }
function autoRotate(on) { autoRotateFlag = !!on; }

window.Lixan3D = { init, setState, focus, isReady, autoRotate };
