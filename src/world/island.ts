import * as THREE from 'three';
import { Batch, box, cap, cyl, dome, ico, rbox, sph, type V3 } from './geo';
import { G, NOISE, SHARED, SKY, patch } from './glsl';
import { BANYAN, FLOOR, FLOOR_R, HOUSE, KOLAM, LAND, PATHS, POND, RX, RZ, SHED, groundY, hyp, inField, inHouse, inNursery, pathDist, pondDist, rim } from './map';
import { rng } from '../engine/kolam';

/** Top-down painting of the ground: grass washes, worn paths, swept courtyard. */
export function paintGround(size: number) {
  const c = document.createElement('canvas');
  c.width = size; c.height = Math.round((size * RZ) / RX);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const k = c.width / (RX * 2);
  const X = (x: number) => (x + RX) * k, Z = (z: number) => (z + RZ) * k;
  const R = rng(3);
  g.fillStyle = '#6fa644'; g.fillRect(0, 0, c.width, c.height);
  const dab = (n: number, cols: string[], r0: number, r1: number, a: number) => {
    for (let i = 0; i < n; i++) {
      g.globalAlpha = a * (0.4 + R() * 0.6);
      g.fillStyle = cols[Math.floor(R() * cols.length)];
      g.beginPath();
      g.ellipse(R() * c.width, R() * c.height, (r0 + R() * (r1 - r0)) * k, (r0 + R() * (r1 - r0)) * k * 0.7, R() * 3, 0, 7);
      g.fill();
    }
  };
  dab(260, ['#5d9a3c', '#86b84e', '#a3c35a', '#4d8a3c', '#93bb4b'], 0.8, 3.4, 0.22);
  dab(1800, ['#558f38', '#8fbf52', '#b4cb62', '#4a8438'], 0.1, 0.5, 0.25);
  g.globalAlpha = 1; g.lineCap = 'round'; g.lineJoin = 'round';
  const stroke = (w: number, col: string, a: number, off = 0) => {
    g.strokeStyle = col; g.globalAlpha = a;
    for (const p of PATHS) {
      g.lineWidth = (p.w + w) * k; g.beginPath();
      p.pts.forEach(([x, z], i) => {
        if (!i) g.moveTo(X(x + off), Z(z)); else { const [px, pz] = p.pts[i - 1]; g.quadraticCurveTo(X(px + (x - px) * 0.5 + 0.18), Z(pz + (z - pz) * 0.5), X(x + off), Z(z)); }
      });
      g.stroke();
    }
  };
  stroke(0.9, '#8d8a4a', 0.25); stroke(0.45, '#a98a54', 0.55); stroke(0, '#c9a06a', 0.95); stroke(-0.45, '#dcb883', 0.6);
  // swept yard, floor of the threshing circle, bare ground by the shed and banyan
  const blob = (x: number, z: number, rx: number, rz: number, col: string, edge: string) => {
    for (let i = 0; i < 5; i++) { g.globalAlpha = 0.3; g.fillStyle = edge; g.beginPath(); g.ellipse(X(x), Z(z), (rx + 0.55 - i * 0.12) * k, (rz + 0.55 - i * 0.12) * k, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.fillStyle = col; g.beginPath(); g.ellipse(X(x), Z(z), rx * k, rz * k, 0, 0, 7); g.fill();
  };
  blob(KOLAM[0], KOLAM[1] - 0.6, 4.1, 3.9, '#8a5f42', '#b08a56');
  blob(KOLAM[0], KOLAM[1], 3.15, 3.15, '#6d4632', '#7d543b');
  blob(HOUSE[0], HOUSE[1] + 1, 4.9, 4.4, '#a67a52', '#a98a54');
  blob(FLOOR[0], FLOOR[1], FLOOR_R, FLOOR_R, '#c69a66', '#b08a56');
  blob(SHED[0], SHED[1] + 0.6, 3.3, 2.1, '#a88257', '#a98a54');
  blob(BANYAN[0], BANYAN[1], 3, 2.8, '#8f7a48', '#8d8a4a');
  blob(POND.x, POND.z, POND.rx + 0.15, POND.rz + 0.15, '#7d8a55', '#8d8a4a');
  for (let i = 0; i < 2600; i++) {
    const x = (R() * 2 - 1) * RX, z = (R() * 2 - 1) * RZ;
    if (pathDist(x, z) > 0.1 && hyp(x, z, KOLAM) > 4 && hyp(x, z, FLOOR) > 3) continue;
    if (hyp(x, z, KOLAM) < 3.2) continue;
    g.globalAlpha = 0.5; g.fillStyle = R() < 0.5 ? '#b58b58' : '#ead0a2';
    g.beginPath(); g.ellipse(X(x), Z(z), (0.03 + R() * 0.07) * k, (0.03 + R() * 0.05) * k, 0, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { tex: t, canvas: c };
}

const edgePoint = (a: number, r: number): [number, number] => {
  const cx = Math.cos(a), cz = Math.sin(a);
  let lo = 0, hi = 40;
  for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (rim(cx * m, cz * m) < r) lo = m; else hi = m; }
  return [cx * lo, cz * lo];
};

export function buildGround(tex: THREE.Texture) {
  const SEG = 260, RINGS = 100;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const E = Array.from({ length: SEG + 1 }, (_, i) => edgePoint((i / SEG) * Math.PI * 2, 1));
  for (let r = 0; r <= RINGS; r++) for (let s = 0; s <= SEG; s++) {
    const t = Math.min(1, r / (RINGS - 2));
    const over = r > RINGS - 2 ? (r - RINGS + 2) : 0;
    const x = E[s][0] * (t + over * 0.006), z = E[s][1] * (t + over * 0.006);
    let y = groundY(x, z) - Math.pow(Math.max(0, t - 0.94) / 0.06, 2) * 0.22 - over * 0.32;
    if (inField(x, z, -0.15)) y = -0.75;
    if (inNursery(x, z, -0.12)) y = -0.4;
    pos.push(x, y, z); uv.push((x + RX) / (2 * RX), 1 - (z + RZ) / (2 * RZ));
  }
  const w = SEG + 1;
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) { const a = r * w + s; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = patch(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }), {
    key: 'ground', fColor: `diffuseColor.rgb*=.88+.24*fbm3(vW.xz*1.7);`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

/** Dense grass. Each tuft is five bent blades; colour comes from the painted ground so it blends. */
export function buildGrass(canvas: HTMLCanvasElement, count: number, land = false) {
  const px = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], t: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.33 + 0.3, r = 0.05 + (i % 3) * 0.035, cx = Math.cos(a) * r, cz = Math.sin(a) * r, h = 0.62 + ((i * 7) % 5) * 0.1, lx = Math.cos(a) * 0.2, lz = Math.sin(a) * 0.2, w = 0.032, nx = -Math.sin(a) * w, nz = Math.cos(a) * w;
    const A = [cx - nx, 0, cz - nz], B = [cx + nx, 0, cz + nz], C = [cx - nx * 0.7 + lx * 0.35, h * 0.55, cz - nz * 0.7 + lz * 0.35], D = [cx + nx * 0.7 + lx * 0.35, h * 0.55, cz + nz * 0.7 + lz * 0.35], E = [cx + lx, h, cz + lz];
    for (const p of [A, B, D, A, D, C, C, D, E]) { pos.push(...p); t.push(p[1] / 0.9); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  const mesh = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), {
    key: 'grass',
    vHead: 'attribute float aT; varying float vT; uniform vec3 uFoot;\n',
    vMain: `vT=aT; { vec3 o=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; vec3 w=inst(instanceMatrix,windAt(o)*.6); float b=aT*aT;
      vec3 push=o-uFoot; float d=length(push.xz); push/=max(d,.01); float pr=smoothstep(.9,.1,d)*b; push=inst(instanceMatrix,push)*.6;
      transformed.xz+=w.xz*b*1.5+push.xz*pr*.5; transformed.y-=pr*.25; }`,
    fHead: 'varying float vT;\n', fNormal: 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;\n',
    fColor: 'diffuseColor.rgb*=mix(.62,1.42,vT);',
    fOut: 'outgoingLight+=diffuseColor.rgb*uSunCol*pow(max(dot(-normalize(cameraPosition-vW),uSun),0.),3.)*.8*vT;',
    uniforms: { uFoot },
  }), count);
  const R = rng(land ? 12 : 11), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < count * 4 && n < count; i++) {
    let x: number, z: number;
    if (land) { const a = R() * 6.283, r = Math.sqrt(R()) * (LAND.r - 0.4); x = LAND.x + Math.cos(a) * r; z = LAND.z + Math.sin(a) * r; c.set('#79ad48').multiplyScalar(0.85 + R() * 0.3); }
    else {
      x = (R() * 2 - 1) * RX; z = (R() * 2 - 1) * RZ;
      if (rim(x, z) > 0.985 || inField(x, z, 0.75) || inNursery(x, z, 0.3) || inHouse(x, z, 0.4) || pondDist(x, z) < 1.03) continue;
      if (pathDist(x, z) < 0.08 + R() * 0.25 || hyp(x, z, KOLAM) < 3.9 || hyp(x, z, FLOOR) < 3.4 || hyp(x, z, BANYAN) < 2.6 || (Math.abs(x - SHED[0]) < 3 && Math.abs(z - SHED[1] - 0.5) < 2)) continue;
      const k = (Math.floor(((z + RZ) / (2 * RZ)) * px.height) * px.width + Math.floor(((x + RX) / (2 * RX)) * px.width)) * 4;
      c.setRGB(px.data[k] / 255, px.data[k + 1] / 255, px.data[k + 2] / 255, THREE.SRGBColorSpace);
    }
    const s = 0.3 + R() * 0.32 + (land ? 0 : 0.34 * Math.min(1, Math.max(0, pathDist(x, z) - 0.3) / 2.5) * (rim(x, z) > 0.8 ? 1.2 : 0.7));
    m.compose(new THREE.Vector3(x, groundY(x, z) - 0.03, z), q.setFromEuler(e.set(0, R() * 6.28, 0)), new THREE.Vector3(s, s * (0.75 + R() * 0.5), s));
    mesh.setMatrixAt(n, m); mesh.setColorAt(n, c); n++;
  }
  mesh.count = n; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}
export const uFoot = { value: new THREE.Vector3(99, 0, 99) };
/** Lotus pond and the waterfall that spills from it over the edge of the island. */
export function buildPond() {
  const grp = new THREE.Group();
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2).scale(POND.rx * 1.02, 1, POND.rz * 1.02), waterMaterial({ deep: '#1f6b78', shallow: '#66b8b4', alpha: 0.9 }));
  water.position.set(POND.x, -0.1, POND.z);
  grp.add(water);
  const b = new Batch(), R = rng(17);
  for (let i = 0; i < 26; i++) {
    const a = R() * 6.28, r = Math.sqrt(R()) * 0.86, x = POND.x + Math.cos(a) * r * POND.rx, z = POND.z + Math.sin(a) * r * POND.rz, s = 0.24 + R() * 0.24;
    if (x > POND.x - 0.8 && x < POND.x + 0.9 && z > POND.z + 0.8) continue;
    b.add(new THREE.CircleGeometry(s, 16, 0.25, 5.8).rotateX(-Math.PI / 2), i % 3 ? '#4f9a4a' : '#6fb553', { at: [x, -0.07 + i * 0.0007, z], rot: [0, R() * 6, 0] });
    if (i % 3 === 0) b.group([x, 0.04, z], [0, R() * 6, 0], 0.9 + R() * 0.4, () => {
      for (let q = 0; q < 3; q++) for (let k = 0; k < 7; k++) b.add(sph(0.1, 6, 5), ['#f7a8c8', '#f27fb0', '#ffd2e2'][q], { at: [Math.cos(k * 0.9 + q * 0.4) * (0.15 - q * 0.045), 0.03 + q * 0.05, Math.sin(k * 0.9 + q * 0.4) * (0.15 - q * 0.045)], rot: [0, -(k * 0.9 + q * 0.4), 0.6 + q * 0.35], s: [1.5, 0.32, 0.72] });
      b.add(sph(0.05, 6, 5), '#ffd257', { at: [0, 0.12, 0] });
    });
  }
  const pads = new THREE.Mesh(b.build(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { key: 'pads' }));
  pads.receiveShadow = true;
  grp.add(pads);
  // waterfall: runs from the pond's front to the rim, then drops
  const pts: number[] = [], uv: number[] = [], idx: number[] = [];
  const path: V3[] = [];
  const z0 = POND.z + POND.rz * 0.86;
  let ze = z0; while (rim(POND.x, ze) < 1.0) ze += 0.05;
  for (let i = 0; i <= 8; i++) path.push([POND.x, -0.08 - i * 0.018, z0 + ((ze - z0) * i) / 8]);
  for (let i = 1; i <= 22; i++) { const t = i / 22; path.push([POND.x, -0.22 - t * t * 21, ze + 0.15 + Math.sqrt(t) * 1.9]); }
  let len = 0;
  path.forEach((p, i) => { if (i) len += Math.hypot(p[1] - path[i - 1][1], p[2] - path[i - 1][2]); const w = 0.62 + Math.max(0, i - 8) * 0.03; for (const s of [-1, 1]) { pts.push(p[0] + s * w, p[1], p[2]); uv.push(s * 0.5 + 0.5, len); } if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(idx); fg.computeVertexNormals();
  const fall = new THREE.Mesh(fg, new THREE.ShaderMaterial({
    uniforms: { ...G, uLen: { value: len } }, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: SHARED + NOISE + `varying vec2 vU; uniform float uLen; void main(){
      float sp=vU.y*(vU.y<4.?1.:.6)-uTime*3.2; float n=vn(vec2(vU.x*9.,sp*1.6))*.6+vn(vec2(vU.x*22.,sp*3.1))*.4;
      vec3 c=mix(vec3(.36,.7,.77),vec3(1.),smoothstep(.45,.8,n))*mix(vec3(1.),uCloudLit,.5); c*=mix(1.,.45,uNight);
      float e=smoothstep(0.,.14,vU.x)*smoothstep(1.,.86,vU.x); float a=e*(.62+.38*n)*(1.-smoothstep(uLen*.45,uLen,vU.y+n*4.));
      gl_FragColor=vec4(c,a); }`,
  }));
  fall.renderOrder = 4;
  grp.add(fall);
  return grp;
}

export function waterMaterial(o: { deep: string; shallow: string; alpha: number }, extra: { uniforms?: Record<string, { value: unknown }>; frag?: string } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...G, uDeep: { value: new THREE.Color(o.deep) }, uShallow: { value: new THREE.Color(o.shallow) }, uA: { value: o.alpha }, uRipple: { value: 1 }, ...extra.uniforms },
    vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: SHARED + NOISE + SKY + /* glsl */ `
      varying vec3 vP; varying vec2 vU; uniform vec3 uDeep,uShallow; uniform float uA,uRipple;
      ${extra.uniforms ? 'uniform float uMud;' : 'const float uMud=0.;'}
      float hh(vec2 p){ return vn(p*1.7+uTime*vec2(.35,.22))+.5*vn(p*3.9-uTime*vec2(.5,-.32)); }
      void main(){
        vec2 p=vP.xz; float e=.06;
        float h=hh(p); vec3 n=normalize(vec3((h-hh(p+vec2(e,0.)))*uRipple*1.1,1.,(h-hh(p+vec2(0.,e)))*uRipple*1.1));
        vec3 v=normalize(cameraPosition-vP); vec3 r=reflect(-v,n); r.y=abs(r.y);
        float f=.06+.94*pow(1.-max(dot(n,v),0.),4.);
        vec3 body=mix(uDeep,uShallow,smoothstep(.3,1.1,h)); body=mix(body,vec3(.36,.22,.12),uMud);
        body*=mix(vec3(1.),uSkyMid*1.3,.45)*mix(1.,.42,uNight);
        vec3 c=mix(body,skyCol(r),clamp(f*1.25+.12,0.,.92));
        float g=pow(max(dot(r,uSun),0.),220.); c+=uSunCol*g*5.;
        float sp=smoothstep(.985,1.,vn(p*7.+uTime*.6))*.0; c+=sp;
        float a=clamp(uA+f*.5,0.,1.);
        ${extra.frag ?? ''}
        gl_FragColor=vec4(c,a);
      }`,
  });
}
export { box, cap, cyl, dome, ico, rbox, sph };
