import * as THREE from 'three';
import type { SceneParams } from '../engine/params';
import { kolam as makeKolam, rng, strandSpans } from '../engine/kolam';
import { Batch, box, cap, cyl, ico, lathe, limb, rbox, rough, sph, torus, type V3 } from './geo';
import { G, NOISE, SHARED, WIND, leafMaterial, patch, solidMaterial } from './glsl';
import { FIELD, FLOOR, KOLAM, KOLAM_R, LANTERNS, NURSERY, RX, RZ, WELL, groundY, rim } from './map';
import { waterMaterial } from './island';

export const LANES = 5;
/** Where a worker is when a field job is `p` done: lanes run left to right, then back. */
export function lanePos(p: number): { x: number; z: number; dir: number } {
  const q = Math.min(0.9999, Math.max(0, p)) * LANES, lane = Math.floor(q), f = q - lane, dir = lane % 2 ? -1 : 1;
  const u = dir > 0 ? f : 1 - f;
  return { x: FIELD.x + (u - 0.5) * (FIELD.w - 0.8), z: FIELD.z + ((lane + 0.5) / LANES - 0.5) * (FIELD.d - 0.4), dir };
}
const LANE_GLSL = /* glsl */ `
float laneCov(vec2 uv,float p){ float q=p*${LANES}.; float lane=min(floor(uv.y*${LANES}.),${LANES - 1}.); float u=mod(lane,2.)<.5?uv.x:1.-uv.x; return smoothstep(0.,.05,q-lane-u*.97); }
`;

type U = Record<string, { value: number }>;
const uni = <K extends string>(...k: K[]) => Object.fromEntries(k.map((x) => [x, { value: 0 }])) as Record<K, { value: number }>;

export class Farm {
  group = new THREE.Group();
  /** Live uniforms. The world eases these towards SceneParams. */
  soil = uni('uPlough', 'uFurrow', 'uWet', 'uDrought', 'uSmooth', 'uStub');
  rice = { ...uni('uPlant', 'uDensity', 'uHeight', 'uGreen', 'uEars', 'uBend', 'uGold', 'uDull', 'uFall', 'uCut') };
  bed = { ...uni('uPlant', 'uDensity', 'uHeight', 'uGreen', 'uEars', 'uBend', 'uGold', 'uDull', 'uFall', 'uCut') };
  private mud = { value: 0 };
  private water: THREE.Mesh; private flood: THREE.Mesh; private channel = new THREE.Group(); private chWater: THREE.Mesh;
  private bunds: THREE.Mesh; well = new THREE.Group(); bucket = new THREE.Group();
  private traps: THREE.Mesh; scarecrow = new THREE.Group(); private weeds: THREE.InstancedMesh; private weedAmt = { value: 0 };
  private insects: THREE.InstancedMesh; private insectAmt = { value: 0 };
  private sacks: THREE.Mesh[] = []; private hay = new THREE.Group(); private pongal = new THREE.Group();
  flow = 0;

  constructor(solid: THREE.Material) {
    const g = this.group;
    // Soil
    const sg = new THREE.PlaneGeometry(FIELD.w, FIELD.d, 200, 220).rotateX(-Math.PI / 2);
    const soilM = patch(new THREE.MeshStandardMaterial({ roughness: 0.96 }), {
      key: 'soil', uniforms: this.soil,
      vHead: `uniform float uPlough,uFurrow,uWet,uSmooth,uStub; varying float vC; varying float vF; ${LANE_GLSL}
        float soilH(vec2 p){ vec2 u=(p-vec2(${FIELD.x}.,${FIELD.z}.))/vec2(${FIELD.w}.,${FIELD.d}.)+.5;
          float c=laneCov(u,uPlough); float w=p.y*6.2831*1.85+.35*vn(vec2(p.x*.9,p.y*2.));
          float rg=pow(.5+.5*sin(w),.8);
          float clod=vn(p*7.)*.05+vn(p*17.)*.03;
          float flatY=(vn(p*1.4)*.05)*(1.-uSmooth*.7);
          return flatY+c*uFurrow*(rg*.27-.06+clod)+(1.-c)*vn(p*9.)*.025; }`,
      vNormal: `{ float e=.035; vec2 p=(modelMatrix*vec4(position,1.)).xz; float h=soilH(p); objectNormal=normalize(vec3(h-soilH(p+vec2(e,0.)),e,h-soilH(p+vec2(0.,e)))); }`,
      vMain: `{ vec2 p=(modelMatrix*vec4(position,1.)).xz; float h=soilH(p); transformed.y+=h; vec2 u=(p-vec2(${FIELD.x}.,${FIELD.z}.))/vec2(${FIELD.w}.,${FIELD.d}.)+.5; vC=laneCov(u,uPlough); vF=h; }`,
      fHead: `uniform float uWet,uDrought,uFurrow; varying float vC; varying float vF;
        float cr(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){ vec2 o=vec2(x,y); vec2 r=o+vec2(h21(i+o),h21(i+o+7.3))-f; float d=dot(r,r); if(d<a){b=a;a=d;} else b=min(b,d);} return sqrt(b)-sqrt(a); }`,
      fColor: `{ vec3 dry=vec3(.342,.147,.06),raw=vec3(.42,.21,.09),wet=vec3(.105,.047,.023);
        float n=fbm(vW.xz*2.3); vec3 c=mix(raw*(.75+.5*n),dry*(.7+.5*n),vC); c=mix(c,vec3(.2,.27,.07),(1.-vC)*smoothstep(.52,.7,fbm3(vW.xz*1.1))*.55);
        c*=mix(1.,.55+vF*3.2,vC*uFurrow); c=mix(c,wet*(.8+.5*n),uWet);
        float k=smoothstep(.0,.09,cr(vW.xz*1.35+n*.4)); c=mix(c,mix(vec3(.09,.04,.02),vec3(.55,.33,.17)*(.85+.3*n),k),uDrought);
        diffuseColor.rgb=c; }`,
      fRough: 'roughnessFactor=mix(.96,.34,uWet*.85);',
    });
    const soil = new THREE.Mesh(sg, soilM);
    soil.position.set(FIELD.x, -0.12, FIELD.z); soil.receiveShadow = true;
    g.add(soil);

    this.water = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.w, FIELD.d).rotateX(-Math.PI / 2), waterMaterial({ deep: '#3f7f86', shallow: '#7fc4c8', alpha: 0.62 }, { uniforms: { uMud: this.mud } }));
    this.water.position.set(FIELD.x, -0.3, FIELD.z); this.water.renderOrder = 2;
    g.add(this.water);

    // Flood sheet covers the whole island
    this.flood = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2, 1, 1).rotateX(-Math.PI / 2), waterMaterial({ deep: '#5a4130', shallow: '#8a6a4a', alpha: 0.93 }, { uniforms: { uMud: { value: 0.55 } }, frag: `float rr=pow(pow(abs(vP.x)/${RX}.,3.)+pow(abs(vP.z)/${RZ}.,3.),.3333); a*=smoothstep(1.,.93,rr);` }));
    this.flood.position.y = -1; this.flood.renderOrder = 3; this.flood.visible = false;
    g.add(this.flood);

    // Bunds
    const bb = new Batch();
    const hw = FIELD.w / 2 + 0.28, hd = FIELD.d / 2 + 0.28;
    const ridge = (a: V3, b: V3) => bb.add(rough(limb([a, [(a[0] + b[0]) / 2, 0.02, (a[2] + b[2]) / 2], b], () => 0.46, 40, 8), 0.05, 2.2), (p) => new THREE.Color(p.y > 0.34 ? '#79a544' : p.y > 0.2 ? '#8a7a48' : '#7a5236').multiplyScalar(0.85 + bb.rand() * 0.25));
    ridge([FIELD.x - hw, 0, FIELD.z - hd], [FIELD.x + hw, 0, FIELD.z - hd]); ridge([FIELD.x - hw, 0, FIELD.z + hd], [FIELD.x + hw, 0, FIELD.z + hd]);
    ridge([FIELD.x - hw, 0, FIELD.z - hd], [FIELD.x - hw, 0, FIELD.z + hd]); ridge([FIELD.x + hw, 0, FIELD.z - hd], [FIELD.x + hw, 0, FIELD.z + hd]);
    for (let i = 0; i < 90; i++) { const t = bb.rand() * 2 - 1, s = bb.rand() < 0.5 ? -1 : 1, along = bb.rand() < 0.6; const x = FIELD.x + (along ? t * hw : s * hw), z = FIELD.z + (along ? s * hd : t * hd); for (let k = 0; k < 4; k++) bb.add(new THREE.ConeGeometry(0.03, 0.34, 3), k % 2 ? '#7fae48' : '#5d9a3c', { at: [x + (bb.rand() - 0.5) * 0.3, 0.52, z + (bb.rand() - 0.5) * 0.3], rot: [(bb.rand() - 0.5) * 0.7, 0, (bb.rand() - 0.5) * 0.7], sway: 0.1 }); }
    this.bunds = new THREE.Mesh(bb.build(), solid); shadow(this.bunds); g.add(this.bunds);

    // Channel from the well
    const cb = new Batch();
    const A: V3 = [WELL[0] - 1.4, 0.06, WELL[1] + 1.1], B: V3 = [FIELD.x + FIELD.w / 2 - 0.6, 0.06, FIELD.z - FIELD.d / 2 - 0.1];
    const L = Math.hypot(B[0] - A[0], B[2] - A[2]), ang = Math.atan2(-(B[2] - A[2]), B[0] - A[0]);
    for (const s of [-1, 1]) for (let i = 0; i < 12; i++) cb.add(rough(ico(0.24, 1), 0.04, 5, i), i % 2 ? '#a99a86' : '#c0b299', { at: [A[0] + ((B[0] - A[0]) * (i + 0.5)) / 12 + Math.sin(ang) * s * 0.42, 0.09, A[2] + ((B[2] - A[2]) * (i + 0.5)) / 12 + Math.cos(ang) * s * 0.42], s: [1.1, 0.75, 1], flat: true });
    const chM = new THREE.Mesh(cb.build(), solid); shadow(chM);
    this.chWater = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.3, 0.66).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { ...G, uFlow: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: SHARED + NOISE + `varying vec2 vU; uniform float uFlow; void main(){ float n=vn(vec2(vU.x*13.-uTime*3.4,vU.y*5.)); vec3 c=mix(vec3(.16,.42,.47),vec3(.75,.93,.95),smoothstep(.55,.85,n)*.8); c*=mix(1.,.5,uNight); gl_FragColor=vec4(c,smoothstep(0.,.08,uFlow-vU.x*.92)*.92); }`,
    }));
    this.chWater.position.set((A[0] + B[0]) / 2, 0.1, (A[2] + B[2]) / 2); this.chWater.rotation.y = ang; this.chWater.renderOrder = 2;
    this.channel.add(chM, this.chWater); g.add(this.channel);

    this.buildWell(solid);
    this.buildRice();

    // Pest traps
    const tb = new Batch();
    for (const [u, v] of [[0.16, 0.24], [0.5, 0.2], [0.84, 0.3], [0.3, 0.74], [0.72, 0.78]]) {
      const x = FIELD.x + (u - 0.5) * FIELD.w, z = FIELD.z + (v - 0.5) * FIELD.d;
      tb.add(cyl(0.035, 0.045, 1.9, 6), '#7b5636', { at: [x, 0.8, z] }); tb.add(rbox(0.52, 0.66, 0.05, 0.03), '#ffd21f', { at: [x, 1.7, z], rot: [0, u * 2, 0] }); tb.add(rbox(0.6, 0.06, 0.1, 0.02), '#5b3d2a', { at: [x, 2.06, z], rot: [0, u * 2, 0] });
    }
    this.traps = new THREE.Mesh(tb.build(), solid); shadow(this.traps); g.add(this.traps);

    this.buildScarecrow(solid);

    // Weeds
    const wb = new Batch();
    for (let i = 0; i < 7; i++) wb.add(new THREE.ConeGeometry(0.05, 0.55, 3), i % 2 ? '#8a9a3a' : '#a7a744', { at: [Math.cos(i * 0.9) * 0.1, 0.24, Math.sin(i * 0.9) * 0.1], rot: [Math.sin(i * 0.9) * 0.6, 0, -Math.cos(i * 0.9) * 0.6] });
    for (let i = 0; i < 3; i++) wb.add(sph(0.05, 6, 5), '#b56ad6', { at: [Math.cos(i * 2.1) * 0.16, 0.5, Math.sin(i * 2.1) * 0.16] });
    this.weeds = new THREE.InstancedMesh(wb.build(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), {
      key: 'weeds', uniforms: { uWeed: this.weedAmt }, vHead: 'uniform float uWeed;\n',
      vMain: `{ vec3 o=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float k=h21(o.xz*3.1); transformed*=smoothstep(k*.8,k*.8+.2,uWeed); transformed+=inst(instanceMatrix,windAt(o))*max(position.y,0.)*.8; }`,
    }), 150);
    const R = rng(21), m = new THREE.Matrix4();
    for (let i = 0; i < 150; i++) { const s = 0.7 + R() * 0.8; m.compose(new THREE.Vector3(FIELD.x + (R() - 0.5) * (FIELD.w - 0.6), 0, FIELD.z + (R() - 0.5) * (FIELD.d - 0.5)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), new THREE.Vector3(s, s, s)); this.weeds.setMatrixAt(i, m); }
    this.weeds.castShadow = true; g.add(this.weeds);

    // Insects
    const ig = new THREE.BufferGeometry();
    ig.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.05, 0, 0, 0.06, 0.13, 0, 0, 0, 0, -0.05, -0.13, 0, 0, 0, 0, 0.06], 3));
    const N = 260;
    this.insects = new THREE.InstancedMesh(ig, new THREE.ShaderMaterial({
      uniforms: { ...G, uAmt: this.insectAmt }, side: THREE.DoubleSide,
      vertexShader: SHARED + NOISE + `uniform float uAmt; void main(){ float id=float(gl_InstanceID); vec2 r=vec2(h21(vec2(id,1.7)),h21(vec2(id,9.1))); float k=h21(vec2(id,4.4));
        float t=uTime*(.5+k*.6)+id; vec3 c=vec3(${FIELD.x}.+(r.x-.5)*${FIELD.w + 1}.+sin(t*1.3)*1.1,.9+k*1.7+sin(t*2.7)*.3,${FIELD.z}.+(r.y-.5)*${FIELD.d + 1}.+cos(t*1.1)*1.1);
        vec3 p=position; p.y+=abs(p.x)*sin(uTime*34.+id)*1.3; float a=t*1.3; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; p*=step(k,uAmt)*1.35; gl_Position=projectionMatrix*viewMatrix*vec4(c+p,1.); }`,
      fragmentShader: 'void main(){ gl_FragColor=vec4(.045,.03,.035,1.); }',
    }), N);
    this.insects.frustumCulled = false; g.add(this.insects);

    this.buildFloor(solid);
  }

  private buildWell(solid: THREE.Material) {
    const b = new Batch();
    for (let r = 0; r < 5; r++) for (let i = 0; i < 16; i++) { const a = ((i + (r % 2) * 0.5) / 16) * Math.PI * 2; b.add(rbox(0.5, 0.25, 0.32, 0.05), ['#b3a58f', '#a1937f', '#c2b49b', '#968a78'][(i * 3 + r) % 4], { at: [Math.cos(a) * 1.22, 0.13 + r * 0.25, Math.sin(a) * 1.22], rot: [0, -a + Math.PI / 2, 0], jitter: 0.08 }); }
    b.add(torus(1.22, 0.2, 6.3, 8, 30), '#cdbfa6', { at: [0, 1.32, 0], rot: [Math.PI / 2, 0, 0], s: [1, 1, 0.6] });
    b.add(cyl(1.05, 1.05, 0.05, 24), '#1f4a52', { at: [0, 0.35, 0] });
    b.add(cyl(2.1, 2.2, 0.14, 26), '#bfae92', { at: [0, 0.05, 0], flat: true, jitter: 0.08 });
    for (const s of [-1, 1]) b.add(limb([[s * 1.35, 0, 0], [s * 1.32, 1.7, 0], [s * 1.2, 2.9, 0]], () => 0.1, 6, 7), '#6b4024');
    b.add(cyl(0.09, 0.09, 2.9, 8), '#7e4d2c', { at: [0, 2.85, 0], rot: [0, 0, Math.PI / 2] });
    b.add(torus(0.24, 0.05, 6.3, 6, 18), '#55585c', { at: [0, 2.6, 0], rot: [0, Math.PI / 2, 0] });
    b.add(torus(0.18, 0.05, 6.3, 6, 14), '#d8b45e', { at: [1.8, 0.2, 0.7], rot: [Math.PI / 2, 0, 0] }); b.add(torus(0.17, 0.05, 6.3, 6, 14), '#c9a452', { at: [1.8, 0.29, 0.7], rot: [Math.PI / 2, 0, 0] });
    const mesh = new THREE.Mesh(b.build(), solid); shadow(mesh);
    const bb = new Batch();
    bb.add(cyl(0.012, 0.012, 1, 5), '#d8b45e', { at: [0, 0.85, 0] });
    bb.add(lathe([[0.001, 0], [0.2, 0], [0.27, 0.14], [0.24, 0.3], [0.17, 0.36], [0.2, 0.4], [0.001, 0.36]], 14), '#c98a37');
    const bm = new THREE.Mesh(bb.build(), solid); shadow(bm); this.bucket.add(bm); this.bucket.position.set(0, 1.25, 0);
    this.well.add(mesh, this.bucket); this.well.position.set(WELL[0], 0, WELL[1]); this.well.rotation.y = -0.5;
    this.group.add(this.well);
  }

  private buildRice() {
    const pos: number[] = [], nor: number[] = [], aT: number[] = [], aD: number[] = [], part: number[] = [], idx: number[] = [];
    const push = (p: V3, n: V3, t: number, d: [number, number], k: number) => { pos.push(...p); nor.push(...n); aT.push(t); aD.push(...d); part.push(k); return pos.length / 3 - 1; };
    const blades = 17, S = 5;
    for (let i = 0; i < blades; i++) {
      const a = i * 2.39996, d: [number, number] = [Math.cos(a), Math.sin(a)], r = 0.02 + (i / blades) * 0.1, out = 0.1 + (i / blades) * 0.42, h = 1 - (i % 4) * 0.09 - (i / blades) * 0.18;
      let prev: number[] = [];
      for (let s = 0; s <= S; s++) {
        const t = s / S, w = 0.024 * (s === S ? 0 : 1 - t * 0.6), o = r + out * t * t, y = h * (t - 0.16 * t * t * t * (out + 0.4));
        const x = d[0] * o, z = d[1] * o, px = -d[1] * w, pz = d[0] * w;
        const A = push([x - px, y, z - pz], [d[0] * 0.35, 1, d[1] * 0.35], t, d, 0), B = push([x + px, y, z + pz], [d[0] * 0.35, 1, d[1] * 0.35], t, d, 0);
        if (prev.length) idx.push(prev[0], prev[1], A, prev[1], B, A);
        prev = [A, B];
      }
    }
    // ears: a stalk that arches over, hung with grains
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.4, d: [number, number] = [Math.cos(a), Math.sin(a)], r = 0.04;
      for (let k = 0; k < 9; k++) {
        const t = k / 8, o = r + 0.12 + t * 0.2, y = 0.86 + t * 0.2 - (k % 2) * 0.012;
        const sx = -d[1] * 0.017 * (k % 2 ? 1 : -1), sz = d[0] * 0.017 * (k % 2 ? 1 : -1);
        const cx = d[0] * o + sx, cz = d[1] * o + sz, g = 0.0125, L = 0.027;
        const n: V3 = [d[0] * 0.5, 0.8, d[1] * 0.5];
        const v = [push([cx - d[0] * L, y, cz - d[1] * L], n, t, d, 1), push([cx - d[1] * g, y + 0.006, cz + d[0] * g], n, t, d, 1), push([cx, y + g, cz], n, t, d, 1), push([cx + d[1] * g, y + 0.006, cz - d[0] * g], n, t, d, 1), push([cx, y - g, cz], n, t, d, 1), push([cx + d[0] * L, y, cz + d[1] * L], n, t, d, 1)];
        for (let q = 1; q <= 4; q++) { const q2 = (q % 4) + 1; idx.push(v[0], v[q], v[q2], v[5], v[q2], v[q]); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1)); geo.setAttribute('aD', new THREE.Float32BufferAttribute(aD, 2)); geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    geo.setIndex(idx);

    const vHead = `attribute float aT,aPart; attribute vec2 aD; uniform float uPlant,uDensity,uHeight,uGreen,uEars,uBend,uGold,uDull,uFall,uCut; varying float vT,vPart,vR,vStub; ${LANE_GLSL}`;
    const vMain = `{ vec3 o=instanceMatrix[3].xyz; vec2 u=(o.xz-uO.xy)/uO.zw+.5; float k=h21(o.xz*2.7);
      float cov=laneCov(u,uPlant)*step(k,uDensity); float cut=laneCov(u,uCut);
      float hgt=uHeight*(.86+.28*h21(o.xz*5.1)); float wide=mix(.5,1.25,smoothstep(.1,.8,uHeight));
      vec3 p=transformed;
      if(aPart>.5){ float e=smoothstep(.02,.7,uEars-k*.18);
        vec2 base=aD*.04; float s=aT; float len=.42*e; float arch=mix(.25,2.35,uBend)*s;
        vec2 off=p.xz-aD*(.04+.12+s*.2); float oy=p.y-(.86+s*.2);
        vec2 c=base+aD*(.1+len*(sin(arch)/max(mix(.25,2.35,uBend),.01)));
        float y=.93+len*((s<.001)?0.:sin(arch+.0001)*cos(arch*.5)/max(arch,.01)*s)*(1.-uBend*.62)-uBend*s*s*.17;
        p=vec3(c.x+off.x*(1.+e*.5),y+oy*(1.+e),c.y+off.y*(1.+e*.5)); p=mix(vec3(base.x,.8,base.y),p,step(.05,e));
        p.xz*=wide; p.y*=hgt;
      } else { p.xz*=wide*(1.+uBend*.18*aT); p.y*=hgt*(1.-uBend*.05*aT); }
      vStub=cut; p.y=mix(p.y,min(p.y,.13+.05*k),cut); if(aPart>.5) p*=1.-cut; p.xz*=mix(1.,.55,cut);
      vec3 w=inst(instanceMatrix,windAt(o)); float b=p.y*p.y/max(hgt,.2); p.xz+=w.xz*b*1.35*(1.-uFall);
      float fa=uFall*(1.2+k*.25); vec2 fd=normalize(inst(instanceMatrix,vec3(.8+k,0.,.5-k)).xz); float L=p.y; p.y=L*cos(fa)+.03; p.xz+=fd*L*sin(fa);
      float d=length((o.xz-uFoot.xz)); vec2 pf=(o.xz-uFoot.xz)/max(d,.01); pf=inst(instanceMatrix,vec3(pf.x,0.,pf.y)).xz; p.xz+=pf*smoothstep(.95,.15,d)*.45*max(p.y,0.);
      p*=cov; transformed=p; vT=aT; vPart=aPart; vR=k; }`;
    const fColor = `{ vec3 young=vec3(.15,.527,.069),mature=vec3(.028,.274,.042),ripe=vec3(.76,.44,.044),dull=vec3(.42,.36,.1);
      vec3 c=mix(young,mature,uGreen*.82); c=mix(c,ripe*mix(.72,1.12,vT),smoothstep(vR*.25,.75+vR*.25,uGold)*(.55+.45*vT+.2)); c=mix(c,dull*(.7+.5*vR),uDull*.8);
      c*=mix(.34,1.3,pow(vT,.8)); if(vPart>.5) c=mix(vec3(.3,.46,.1),vec3(.86,.5,.055),clamp(uGold*1.1+uBend*.28,0.,1.))*mix(.72,1.18,vR)*mix(.78,1.12,vT); if(vPart>.5) c=mix(c,dull,uDull*.6);
      c=mix(c,vec3(.72,.5,.18)*(.6+.6*vR),vStub); diffuseColor.rgb=c; }`;
    const make = (uniforms: U, o: THREE.Vector4, cols: number, rows: number, w: number, d: number, s0: number, seed: number) => {
      const mat = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.72 }), {
        key: 'rice', uniforms: { ...uniforms, uO: { value: o }, uFoot: this.foot },
        vHead: 'uniform vec4 uO; uniform vec3 uFoot;\n' + vHead, vMain,
        fHead: 'uniform float uGreen,uGold,uDull,uBend; varying float vT,vPart,vR,vStub;\n', fColor,
        fNormal: 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;\n',
        fOut: 'outgoingLight+=diffuseColor.rgb*uSunCol*pow(max(dot(-normalize(cameraPosition-vW),uSun),0.),3.)*1.1*vT;',
      });
      const mesh = new THREE.InstancedMesh(geo, mat, cols * rows);
      const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
      depth.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, G, uniforms, { uO: { value: o }, uFoot: this.foot });
        sh.vertexShader = SHARED + NOISE + WIND + 'uniform vec4 uO; uniform vec3 uFoot;\n' + vHead + '\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain);
      };
      depth.customProgramCacheKey = () => 'rice-depth';
      mesh.customDepthMaterial = depth;
      const R = rng(seed), m = new THREE.Matrix4();
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = o.x + ((c + 0.5) / cols - 0.5) * w + (R() - 0.5) * 0.12, z = o.y + ((r + 0.5) / rows - 0.5) * d + (R() - 0.5) * 0.1, s = s0 * (0.88 + R() * 0.24);
        m.compose(new THREE.Vector3(x, 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6.28, 0)), new THREE.Vector3(s, s, s));
        mesh.setMatrixAt(r * cols + c, m);
      }
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.group.add(mesh);
    };
    make(this.rice, new THREE.Vector4(FIELD.x, FIELD.z, FIELD.w, FIELD.d), 28, 18, FIELD.w - 0.7, FIELD.d - 0.7, 1.62, 31);
    make(this.bed, new THREE.Vector4(NURSERY.x, NURSERY.z, NURSERY.w, NURSERY.d), 14, 20, NURSERY.w - 0.35, NURSERY.d - 0.35, 1.0, 32);
    // nursery bed: soil framed by low bunds
    const b = new Batch();
    b.add(new THREE.PlaneGeometry(NURSERY.w, NURSERY.d, 12, 16).rotateX(-Math.PI / 2), '#5b3d2a', { at: [NURSERY.x, 0, NURSERY.z], jitter: 0.3 });
    for (const s of [-1, 1]) { b.add(rough(cap(0.17, NURSERY.d, 4, 8), 0.03, 3), '#8a6242', { at: [NURSERY.x + s * (NURSERY.w / 2 + 0.05), 0.03, NURSERY.z], rot: [Math.PI / 2, 0, 0] }); b.add(rough(cap(0.17, NURSERY.w, 4, 8), 0.03, 3), '#8a6242', { at: [NURSERY.x, 0.03, NURSERY.z + s * (NURSERY.d / 2 + 0.05)], rot: [0, 0, Math.PI / 2] }); }
    const bm = new THREE.Mesh(b.build(), solidMaterial()); shadow(bm); this.group.add(bm);
  }
  foot = { value: new THREE.Vector3(99, 0, 99) };

  private buildScarecrow(solid: THREE.Material) {
    const b = new Batch();
    b.add(cyl(0.06, 0.07, 2.9, 7), '#7b5636', { at: [0, 1.3, 0] }); b.add(cyl(0.05, 0.05, 2.1, 7), '#7b5636', { at: [0, 1.95, 0], rot: [0, 0, Math.PI / 2] });
    b.add(cyl(0.3, 0.42, 1.0, 12), '#d42a4a', { at: [0, 1.6, 0], grad: [0.8, 1.05], sway: 0.05 });
    for (const s of [-1, 1]) { b.add(cyl(0.15, 0.2, 0.75, 9), '#d42a4a', { at: [s * 0.58, 1.93, 0], rot: [0, 0, s * 1.5], sway: 0.1 }); for (let i = 0; i < 5; i++) b.add(cyl(0.012, 0.012, 0.34, 4), '#e2c15c', { at: [s * 1.06, 1.93 + (i - 2) * 0.03, (i - 2) * 0.03], rot: [0, 0, s * (1.2 + i * 0.16)] }); }
    for (let i = 0; i < 6; i++) b.add(sph(0.05, 6, 5), i % 2 ? '#fff4e0' : '#ffc21a', { at: [Math.cos(i) * 0.3, 1.35 + (i % 3) * 0.25, 0.32] });
    // painted clay pot for a head
    b.add(sph(0.42, 18, 14), '#3a2a24', { at: [0, 2.62, 0], s: [1, 0.92, 1] }); b.add(torus(0.24, 0.05, 6.3, 6, 18), '#2c1f1a', { at: [0, 2.98, 0], rot: [Math.PI / 2, 0, 0] });
    for (const s of [-1, 1]) { b.add(sph(0.12, 10, 8), '#fff8ea', { at: [s * 0.15, 2.7, 0.34], s: [1, 1.05, 0.5] }); b.add(sph(0.055, 8, 6), '#1a1210', { at: [s * 0.14, 2.7, 0.41], s: [1, 1, 0.5] }); b.add(cap(0.02, 0.16, 3, 6), '#fff8ea', { at: [s * 0.16, 2.87, 0.34], rot: [0, 0, Math.PI / 2 + s * 0.35] }); }
    b.add(torus(0.15, 0.025, Math.PI, 6, 14), '#fff8ea', { at: [0, 2.52, 0.38], rot: [0, 0, Math.PI] }); b.add(sph(0.045, 8, 6), '#d42a4a', { at: [0, 2.82, 0.4], s: [1, 1.4, 0.4] });
    const m = new THREE.Mesh(b.build(), solid); shadow(m); this.scarecrow.add(m); this.scarecrow.position.set(FIELD.x + 1.4, 0, FIELD.z - 0.6); this.scarecrow.rotation.y = 0.2;
    this.group.add(this.scarecrow);
  }

  private buildFloor(solid: THREE.Material) {
    const [fx, fz] = FLOOR;
    for (let i = 0; i < 14; i++) {
      const b = new Batch(); const lay = i < 6 ? 0 : i < 11 ? 1 : 2, k = lay === 0 ? i : lay === 1 ? i - 6 : i - 11;
      b.add(rough(cap(0.26, 0.44, 6, 12), 0.03, 4, i), i % 3 ? '#d9c08c' : '#cdb079', { s: [1.15, 1, 0.95], rot: [0, 0, lay ? Math.PI / 2 : 0.05], grad: [0.8, 1.05] });
      if (!lay) { b.add(cyl(0.11, 0.05, 0.12, 8), '#c9ab72', { at: [0, 0.5, 0] }); b.add(torus(0.1, 0.02, 6.3, 5, 12), '#c22f3a', { at: [0, 0.46, 0], rot: [Math.PI / 2, 0, 0] }); }
      const m = new THREE.Mesh(b.build(), solid); shadow(m);
      m.position.set(fx + 1.05 + (k % 3) * 0.62 - lay * 0.1, 0.46 + lay * 0.5, fz - 1.5 + Math.floor(k / 3) * 0.6 + lay * 0.12); m.rotation.y = i;
      this.sacks.push(m); this.group.add(m);
    }
    const h = new Batch();
    for (const [x, z, s] of [[-1.6, -1.5, 1.2], [-2.5, 0.2, 0.85]] as const) {
      h.add(rough(new THREE.ConeGeometry(0.95 * s, 1.9 * s, 20, 8), 0.06, 3), '#dcb24a', { at: [fx + x, 0.9 * s, fz + z], grad: [0.75, 1.1], jitter: 0.25, flat: true });
      for (let i = 0; i < 120; i++) { const a = h.rand() * 6.28, t = h.rand(); h.add(box(0.025, 0.36, 0.02), i % 2 ? '#edcb6a' : '#c99a34', { at: [fx + x + Math.cos(a) * 0.93 * s * (1 - t), 1.85 * s * t, fz + z + Math.sin(a) * 0.93 * s * (1 - t)], rot: [Math.sin(a) * 0.5 + h.rand() * 0.3, 0, -Math.cos(a) * 0.5] }); }
    }
    h.add(rough(new THREE.ConeGeometry(0.9, 0.6, 18, 3), 0.03, 4), '#e6be55', { at: [fx - 0.2, 0.3, fz + 1.2], jitter: 0.2, flat: true });
    const hm = new THREE.Mesh(h.build(), solid); shadow(hm); this.hay.add(hm); this.group.add(this.hay);
    // Pongal: three pots boiling over on stoves, sugarcane, turmeric
    const p = new Batch(); const [kx, kz] = [KOLAM[0], KOLAM[1]];
    for (const s of [-1, 0, 1]) {
      const x = kx + s * 1.25, z = kz + 0.1 + Math.abs(s) * 0.35;
      for (let i = 0; i < 3; i++) p.add(rbox(0.26, 0.26, 0.26, 0.04), '#a8543a', { at: [x + Math.cos(i * 2.1) * 0.3, 0.14, z + Math.sin(i * 2.1) * 0.3], rot: [0, i, 0] });
      p.add(lathe([[0.001, 0], [0.24, 0.02], [0.42, 0.26], [0.36, 0.5], [0.24, 0.6], [0.32, 0.7], [0.3, 0.72], [0.001, 0.68]], 18), ['#b5502e', '#d9a441', '#c4613a'][s + 1], { at: [x, 0.26, z], grad: [0.75, 1.1] });
      for (let i = 0; i < 9; i++) p.add(sph(0.1, 7, 6), '#fff8ea', { at: [x + Math.cos(i * 0.7) * 0.22, 0.98 - (i % 3) * 0.1, z + Math.sin(i * 0.7) * 0.24], glow: 0.15 });
      p.add(torus(0.4, 0.03, 6.3, 6, 18), '#ffc21a', { at: [x, 0.62, z], rot: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 4; i++) p.add(new THREE.ConeGeometry(0.09, 0.3, 6), '#ff8a1f', { at: [x + (i - 1.5) * 0.1, 0.16, z + 0.05], glow: 2.6 });
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { p.add(limb([[kx + s * (2.5 + i * 0.12), 0, kz - 0.8], [kx + s * (1.7 + i * 0.1), 2.1, kz - 0.7], [kx + s * 0.15, 3.4 + i * 0.1, kz - 0.7]], (t) => 0.07 + (((t * 12) % 1) < 0.12 ? 0.02 : 0) - t * 0.02, 34, 6), i % 2 ? '#7a3f5c' : '#8f5470', { sway: (q) => q.y * 0.04 }); for (let k = 0; k < 5; k++) p.add(new THREE.ConeGeometry(0.05, 1.2, 4), '#6fae3c', { at: [kx + s * (0.3 + k * 0.12), 3.35, kz - 0.7 + (k - 2) * 0.14], rot: [(k - 2) * 0.5, 0, s * (1.2 + k * 0.2)], sway: 0.3 }); }
    const pm = new THREE.Mesh(p.build(), solid); shadow(pm); this.pongal.add(pm); this.group.add(this.pongal);
  }

  /** Writes the current numbers into the scene. */
  apply(p: SceneParams, time: number, festival: number) {
    const s = this.soil;
    s.uPlough.value = p.plough; s.uFurrow.value = p.furrow; s.uSmooth.value = 1 - p.furrow; s.uWet.value = p.wet; s.uDrought.value = p.drought; s.uStub.value = p.cut;
    const r = this.rice;
    r.uPlant.value = p.planted; r.uDensity.value = p.density; r.uHeight.value = p.height * 0.8; r.uGreen.value = p.green; r.uEars.value = p.ears; r.uBend.value = p.bend;
    r.uGold.value = p.gold; r.uDull.value = p.dull; r.uFall.value = p.flood; r.uCut.value = p.cut;
    const b = this.bed;
    b.uPlant.value = p.sprouted; b.uDensity.value = 1; b.uHeight.value = 0.06 + p.sprout * 0.36; b.uGreen.value = 0.1; b.uDull.value = p.drought; b.uFall.value = p.flood;
    this.water.visible = p.water > 0.01; this.water.position.y = -0.14 + p.water * 0.33;
    this.mud.value = THREE.MathUtils.clamp(1 - p.planted * 0.8 - 0.1, 0, 0.75);
    this.flood.visible = p.flood > 0.01; this.flood.position.y = -0.6 + p.flood * 1.02 + Math.sin(time * 1.3) * 0.03 * p.flood;
    this.bunds.scale.y = Math.max(0.02, p.bunds); this.bunds.visible = p.bunds > 0.02;
    this.channel.visible = p.bunds > 0.02; this.channel.scale.y = Math.max(0.02, p.bunds);
    (this.chWater.material as THREE.ShaderMaterial).uniforms.uFlow.value = this.flow;
    this.well.position.y = -3.2 * (1 - p.well); this.well.visible = p.well > 0.01;
    this.traps.scale.y = Math.max(0.001, p.traps); this.traps.visible = p.traps > 0.01;
    this.scarecrow.scale.setScalar(Math.max(0.001, p.scarecrow)); this.scarecrow.visible = p.scarecrow > 0.01; this.scarecrow.rotation.z = Math.sin(time * 1.1) * 0.03;
    this.weedAmt.value = p.weeds * (1 - p.cut); this.weeds.visible = this.weedAmt.value > 0.01;
    this.insectAmt.value = p.pests; this.insects.visible = p.pests > 0.01;
    this.hay.scale.setScalar(Math.max(0.001, p.cut)); this.hay.visible = p.cut > 0.02;
    this.sacks.forEach((m, i) => { const k = THREE.MathUtils.clamp((p.sacks - i) * 1, 0, 1) * p.cut; m.visible = k > 0.02; m.scale.setScalar(Math.max(0.001, k)); });
    this.pongal.visible = festival > 0.02; this.pongal.scale.setScalar(Math.max(0.001, festival)); if (festival > 0.02) { this.pongal.position.set(KOLAM[0] * (1 - festival), 0, KOLAM[1] * (1 - festival)); }
  }
}

export function shadow(m: THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; }

/** The day's kolam on the ground. Its line grows with the share of tasks done. */
export class Kolam3D {
  group = new THREE.Group();
  private mesh?: THREE.Mesh; private fill?: THREE.Mesh;
  private seed = -1;
  progress = { value: 0 }; fade = { value: 1 }; colour = { value: 0 };
  tip = new THREE.Vector3();
  private path: { x: number; z: number; t: number }[] = [];
  constructor() { this.group.position.set(KOLAM[0], 0.045, KOLAM[1]); this.group.rotation.y = 0.12; }
  set(seed: number) {
    if (seed === this.seed) return;
    this.seed = seed;
    this.group.clear(); this.mesh?.geometry.dispose(); this.fill?.geometry.dispose();
    const k = makeKolam(seed), spans = strandSpans(k), R = KOLAM_R, W = 0.05;
    const pos: number[] = [], at: number[] = [], side: number[] = [], idx: number[] = [];
    this.path = [];
    k.strands.forEach((s, si) => {
      const n = s.length, sp = spans[si]; let acc = 0; const total = s.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0);
      const base = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const a = s[(i - 1 + n - 1) % (n - 1)], b = s[(i + 1) % (n - 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        if (i) acc += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
        const t = sp.start + (sp.end - sp.start) * (acc / total);
        this.path.push({ x: s[i][0] * R, z: s[i][1] * R, t });
        for (const q of [-1, 1]) { pos.push(s[i][0] * R - (dy / l) * W * q, 0, s[i][1] * R + (dx / l) * W * q); at.push(t); side.push(q); }
        if (i) { const v = base + i * 2; idx.push(v - 2, v, v - 1, v - 1, v, v + 1); }
      }
    });
    for (const [x, y] of k.dots) { const c = pos.length / 3; pos.push(x * R, 0.002, y * R); at.push(-1); side.push(0); for (let i = 0; i <= 10; i++) { const a = (i / 10) * 6.2832; pos.push(x * R + Math.cos(a) * 0.062, 0.002, y * R + Math.sin(a) * 0.062); at.push(-1); side.push(0.6); if (i) idx.push(c, c + i + 1, c + i); } }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(at, 1)); g.setAttribute('aS', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...G, uP: this.progress, uF: this.fade }, transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute float aL,aS; varying float vL,vS; varying vec3 vP; void main(){ vL=aL; vS=aS; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: SHARED + NOISE + `varying float vL,vS; varying vec3 vP; uniform float uP,uF; void main(){
        if(vL>uP) discard; float n=vn(vP.xz*26.); float a=smoothstep(1.,.62,abs(vS))*(.82+.3*n);
        vec3 base=vec3(.98,.95,.88)*(uSkyMid*.35+uSunCol*.62+.2); float tip=vL<0.?0.:smoothstep(.035,0.,uP-vL)*step(.001,uP)*step(uP,.999);
        vec3 c=base+vec3(1.,.72,.25)*tip*2.2+base*uNight*.85; float gone=smoothstep(uF-.25,uF+.02,vn(vP.xz*3.)*.9); a*=1.-gone;
        gl_FragColor=vec4(c,a*(vL<0.?.92:1.)); }`,
    }));
    this.mesh.renderOrder = 1;
    // powder colours around each dot
    const fb: number[] = [], fc: number[] = [], fi: number[] = [];
    const pal = ['#d42a4a', '#ffc21a', '#2f8f3a', '#e0399a', '#2c8f9e', '#ff8a1f'].map((c) => new THREE.Color(c));
    for (const [x, y] of k.dots) { const c = fb.length / 3, col = pal[Math.round(Math.hypot(x, y) * 7) % pal.length], r = 0.235 * (R / 2.7); fb.push(x * R, -0.004, y * R); fc.push(col.r, col.g, col.b, 1); for (let i = 0; i <= 14; i++) { const a = (i / 14) * 6.2832; fb.push(x * R + Math.cos(a) * r, -0.004, y * R + Math.sin(a) * r); fc.push(col.r, col.g, col.b, 0.25); if (i) fi.push(c, c + i + 1, c + i); } }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(fb, 3)); f.setAttribute('aC', new THREE.Float32BufferAttribute(fc, 4)); f.setIndex(fi);
    this.fill = new THREE.Mesh(f, new THREE.ShaderMaterial({
      uniforms: { ...G, uK: this.colour, uF: this.fade }, transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: 'attribute vec4 aC; varying vec4 vC; varying vec3 vP; void main(){ vC=aC; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: SHARED + NOISE + 'varying vec4 vC; varying vec3 vP; uniform float uK,uF; void main(){ float n=vn(vP.xz*30.); gl_FragColor=vec4(vC.rgb*(uSkyMid*.4+uSunCol*.7+.1)*(.8+.4*n),smoothstep(0.,.5,vC.a+n*.3)*uK*uF*.92); }',
    }));
    this.group.add(this.fill, this.mesh);
  }
  /** World position of the drawing tip, for sparks and the farmer's hand. */
  tipAt(p: number): THREE.Vector3 {
    let q = this.path[0];
    for (const s of this.path) { if (s.t <= p) q = s; else break; }
    this.tip.set(q?.x ?? 0, 0.05, q?.z ?? 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y).add(this.group.position);
    return this.tip;
  }
}

/** One clay lamp per task, set around the kolam. A finished task lights its lamp. */
export class Lamps {
  group = new THREE.Group();
  readonly max = 16;
  private bowls: THREE.InstancedMesh; private flames: THREE.InstancedMesh; private lit = new Float32Array(16); private target = new Float32Array(16);
  light = new THREE.PointLight('#ff9a3c', 0, 15, 1.7);
  n = 0; pos: THREE.Vector3[] = [];
  constructor() {
    const b = new Batch();
    b.add(lathe([[0.001, 0.01], [0.12, 0.0], [0.2, 0.08], [0.235, 0.15], [0.2, 0.15], [0.12, 0.09], [0.001, 0.08]], 16), '#b5502e', { grad: [0.8, 1.15] });
    b.add(new THREE.ConeGeometry(0.075, 0.13, 8), '#c4613a', { at: [0, 0.125, 0.225], rot: [1.75, 0, 0] }); b.add(cyl(0.185, 0.185, 0.02, 14), '#e2a73a', { at: [0, 0.125, 0] });
    this.bowls = new THREE.InstancedMesh(b.build(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), { key: 'bowl' }), this.max);
    this.bowls.castShadow = this.bowls.receiveShadow = true;
    const fg = new THREE.PlaneGeometry(0.34, 0.62).translate(0, 0.27, 0);
    fg.setAttribute('aOn', new THREE.InstancedBufferAttribute(this.lit, 1));
    this.flames = new THREE.InstancedMesh(fg, new THREE.ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: SHARED + `attribute float aOn; varying vec2 vU; varying float vO; varying float vI; void main(){ vU=uv; vO=aOn; vI=float(gl_InstanceID); vec4 c=viewMatrix*modelMatrix*instanceMatrix*vec4(0.,.12,.2,1.); vec3 p=position*aOn; p.x+=sin(uTime*9.+vI*2.)*.03*uv.y*uWind; c.xy+=p.xy; gl_Position=projectionMatrix*c; }`,
      fragmentShader: SHARED + NOISE + `varying vec2 vU; varying float vO,vI; void main(){ vec2 p=vU-vec2(.5,.28); p.x*=1.6; p.x+=(vn(vec2(vU.y*4.-uTime*5.,vI))-.5)*.14*vU.y; float w=mix(.24,.02,smoothstep(0.,.62,p.y)); w*=smoothstep(-.24,.02,p.y); float f=smoothstep(w,w*.25,abs(p.x))*step(-.2,p.y);
        vec3 c=mix(vec3(1.,.32,.04),vec3(1.,.86,.5),smoothstep(.9,.1,abs(p.x)/max(w,.01)+p.y*.8)); float halo=exp(-dot(p,p)*16.)*(.12+.3*uNight); gl_FragColor=vec4((c*f*2.6+vec3(1.,.5,.15)*halo)*vO,1.); }`,
    }), this.max);
    this.flames.frustumCulled = false; this.flames.renderOrder = 6;
    this.light.position.set(KOLAM[0], 1.1, KOLAM[1] + 0.4);
    this.group.add(this.bowls, this.flames, this.light);
    this.layout(0);
  }
  layout(n: number) {
    n = Math.min(this.max, n); if (n === this.n && this.pos.length === n) return;
    this.n = n; this.pos = [];
    const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), r = KOLAM_R + 0.42;
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + ((i - (n - 1) / 2) * Math.min(0.5, 5.6 / Math.max(1, n)));
      const p = new THREE.Vector3(KOLAM[0] + Math.cos(a) * r, 0.05, KOLAM[1] + Math.sin(a) * r); this.pos.push(p);
      m.compose(p, q.setFromEuler(e.set(0, -a + Math.PI / 2, 0)), new THREE.Vector3(1.15, 1.15, 1.15));
      this.bowls.setMatrixAt(i, m); this.flames.setMatrixAt(i, m);
    }
    this.bowls.count = this.flames.count = n; this.bowls.instanceMatrix.needsUpdate = this.flames.instanceMatrix.needsUpdate = true;
    this.bowls.computeBoundingSphere();
  }
  set(on: boolean[]) { this.layout(on.length); on.slice(0, this.max).forEach((v, i) => (this.target[i] = v ? 1 : 0)); }
  update(dt: number, time: number) {
    let sum = 0;
    for (let i = 0; i < this.max; i++) { const t = i < this.n ? this.target[i] : 0; this.lit[i] += (t - this.lit[i]) * Math.min(1, dt * 5); sum += this.lit[i]; }
    this.flames.geometry.attributes.aOn.needsUpdate = true;
    this.light.intensity = Math.min(1, sum / 5) * (4 + 20 * G.uNight.value) * (0.92 + 0.08 * Math.sin(time * 11) * Math.sin(time * 7.3));
  }
}

/** Lantern string between the house and the banyan. */
export function buildLanterns() {
  const b = new Batch();
  const cols = ['#ff8a1f', '#ffc21a', '#d42a4a', '#2c8f9e'];
  LANTERNS.forEach(([x, z], i) => { const y = groundY(x, z); b.add(cyl(0.05, 0.07, 3.1, 7), '#6b4024', { at: [x, y + 1.55, z] }); if (i) string(LANTERNS[i - 1], [x, z]); });
  string([-14.8, -5.6], LANTERNS[0]); string(LANTERNS.at(-1)!, [-15, 6.9]);
  function string(a: [number, number], c: [number, number]) {
    const ya = groundY(...a) + 3, yc = groundY(...c) + 3, P = (t: number): V3 => [a[0] + (c[0] - a[0]) * t, ya + (yc - ya) * t - Math.sin(Math.PI * t) * 0.55, a[1] + (c[1] - a[1]) * t];
    b.add(limb([P(0), P(0.25), P(0.5), P(0.75), P(1)], () => 0.018, 14, 4), '#3a2a20', { sway: 0.05 });
    for (let i = 1; i < 5; i++) { const p = P(i / 5); b.add(sph(0.2, 12, 9), cols[(i + Math.round(a[1])) & 3], { at: [p[0], p[1] - 0.28, p[2]], s: [1, 1.15, 1], glow: 1.5, sway: 0.09 }); b.add(cyl(0.07, 0.07, 0.05, 8), '#d9a441', { at: [p[0], p[1] - 0.06, p[2]], sway: 0.07 }); }
  }
  return b;
}
export { leafMaterial, rim };
