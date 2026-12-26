import * as THREE from 'three';
import { G, NOISE, SHARED, SKY } from './glsl';

export interface SkyKey {
  top: string; mid: string; low: string; sun: string; sunI: number; amb: string; ground: string; ambI: number;
  lit: string; dark: string; elev: number; azim: number; exp: number; sat: number; night: number;
}
const K = (o: SkyKey) => o;
/** The sky follows the clock: pink morning, clear noon, orange evening, moonlit night. */
export const KEYS = {
  dawn: K({ top: '#5f86d8', mid: '#f0a9c0', low: '#ffd7b5', sun: '#ffb289', sunI: 3.5, amb: '#dccbf2', ground: '#b98f86', ambI: 2.0, lit: '#ffe0d2', dark: '#a884c6', elev: 15, azim: -58, exp: 1.04, sat: 1.06, night: 0.12 }),
  noon: K({ top: '#2f7fd6', mid: '#86c9f0', low: '#d8f0f4', sun: '#fff1d2', sunI: 4.0, amb: '#cfe6ff', ground: '#b5aa78', ambI: 1.9, lit: '#ffffff', dark: '#86b0dc', elev: 56, azim: -30, exp: 1.0, sat: 1.08, night: 0 }),
  dusk: K({ top: '#4a5fae', mid: '#f58f78', low: '#ffcf8f', sun: '#ffb988', sunI: 3.6, amb: '#e6cbe6', ground: '#b98f8c', ambI: 2.15, lit: '#ffd2a0', dark: '#9a62a0', elev: 13, azim: 38, exp: 1.08, sat: 1.04, night: 0.3 }),
  night: K({ top: '#0b1540', mid: '#24407c', low: '#4a6aa6', sun: '#9fc0ff', sunI: 1.7, amb: '#7f9ae0', ground: '#4a5c90', ambI: 2.1, lit: '#7f9bd8', dark: '#22346b', elev: 42, azim: 30, exp: 1.12, sat: 1.0, night: 1 }),
  storm: K({ top: '#2b3540', mid: '#4d5a63', low: '#74807f', sun: '#b9c6cc', sunI: 1.1, amb: '#9aa9b2', ground: '#6d6a60', ambI: 1.8, lit: '#8b979c', dark: '#3e484f', elev: 50, azim: -20, exp: 0.95, sat: 0.78, night: 0.35 }),
};
export type KeyName = keyof typeof KEYS;

/** Where the sky stands at an hour of the day, 0 to 24. `day` runs from dawn (0) through noon (0.5) to dusk (1). */
export function skyAt(hour: number): { day: number; night: number } {
  const day = hour < 6 ? 0 : hour < 12 ? (hour - 6) / 12 : hour < 15 ? 0.5 : hour < 18.5 ? 0.5 + (hour - 15) / 7 : 1;
  const night = hour < 5 || hour > 19.5 ? 1 : hour > 18.5 ? hour - 18.5 : hour < 6 ? 6 - hour : 0;
  return { day, night };
}

const cA = new THREE.Color(), cB = new THREE.Color();
const mixC = (a: string, b: string, t: number, out: THREE.Color) => out.copy(cA.set(a)).lerp(cB.set(b), t);

/** A mixable copy of a sky key. */
export class SkyState {
  top = new THREE.Color(); mid = new THREE.Color(); low = new THREE.Color(); sun = new THREE.Color(); amb = new THREE.Color();
  ground = new THREE.Color(); lit = new THREE.Color(); dark = new THREE.Color();
  sunI = 1; ambI = 1; elev = 30; azim = 0; exp = 1; sat = 1; night = 0;
  set(a: SkyKey, b: SkyKey, t: number) {
    mixC(a.top, b.top, t, this.top); mixC(a.mid, b.mid, t, this.mid); mixC(a.low, b.low, t, this.low);
    mixC(a.sun, b.sun, t, this.sun); mixC(a.amb, b.amb, t, this.amb); mixC(a.ground, b.ground, t, this.ground);
    mixC(a.lit, b.lit, t, this.lit); mixC(a.dark, b.dark, t, this.dark);
    for (const k of ['sunI', 'ambI', 'elev', 'azim', 'exp', 'sat', 'night'] as const) this[k] = a[k] + (b[k] - a[k]) * t;
    return this;
  }
  lerp(o: SkyState, t: number) {
    for (const k of ['top', 'mid', 'low', 'sun', 'amb', 'ground', 'lit', 'dark'] as const) this[k].lerp(o[k], t);
    for (const k of ['sunI', 'ambI', 'elev', 'azim', 'exp', 'sat', 'night'] as const) this[k] += (o[k] - this[k]) * t;
    return this;
  }
}

export class Sky {
  group = new THREE.Group();
  sun = new THREE.DirectionalLight();
  hemi = new THREE.HemisphereLight();
  state = new SkyState().set(KEYS.dawn, KEYS.dawn, 0);
  dir = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, shadowSize: number) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { ...G },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: SHARED + NOISE + SKY + /* glsl */ `
        varying vec3 vD;
        void main(){
          vec3 d=normalize(vD);
          vec3 c=skyCol(d);
          float s=dot(d,uSun);
          float disc=smoothstep(.99935,.9996,s);
          c+=uSunCol*disc*mix(9.,2.2,uNight)*(1.-uStorm);
          // stars
          if(uNight>.02 && d.y>0.){
            vec2 q=vec2(atan(d.z,d.x)*24.,d.y*38.);
            vec2 id=floor(q); vec2 f=fract(q)-.5; float r=h21(id);
            vec2 o=(vec2(h21(id+3.1),h21(id+7.7))-.5)*.7;
            float tw=.6+.4*sin(uTime*(1.+r*3.)+r*40.);
            float st=smoothstep(.09*r,.0,length(f-o))*step(.62,r)*tw;
            float band=fbm(d.xz*3.+d.y*2.);
            c+=vec3(.85,.92,1.)*st*2.2*uNight*uNight*smoothstep(0.,.25,d.y)*(1.-uStorm);
            c+=vec3(.16,.2,.42)*smoothstep(.48,.85,band)*uNight*smoothstep(.1,.5,d.y)*.7;
          }
          // high thin cloud
          if(d.y>.02){
            vec2 p=d.xz/(d.y+.16);
            float n=fbm(p*vec2(.7,1.5)+uTime*.006);
            float w=smoothstep(.5,.86,n)*smoothstep(.02,.22,d.y)*(1.-.7*uNight);
            c=mix(c,mix(uCloudDark,uCloudLit,.75)+uSunCol*pow(max(s,0.),8.)*.3,w*.62);
          }
          gl_FragColor=vec4(c,1.);
        }`,
    }));
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.group.add(dome);
    this.group.add(cloudSea(), puffs());
    const sh = this.sun.shadow;
    this.sun.castShadow = shadowSize > 0;
    if (shadowSize) sh.mapSize.set(shadowSize, shadowSize);
    sh.camera.left = -30; sh.camera.right = 30; sh.camera.top = 27; sh.camera.bottom = -27; sh.camera.near = 10; sh.camera.far = 150;
    sh.bias = -0.0004; sh.normalBias = 0.045; sh.radius = 3;
    scene.add(this.sun, this.sun.target, this.hemi, this.group);
    scene.fog = new THREE.Fog('#fff', 85, 380);
  }

  /** Centre of what the sun should shadow. The extra island pushes it right. */
  update(scene: THREE.Scene, cx: number) {
    const s = this.state;
    const e = THREE.MathUtils.degToRad(s.elev), a = THREE.MathUtils.degToRad(s.azim);
    this.dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    G.uSun.value.copy(this.dir);
    // Low suns sit behind the farm in the sky, but the key light swings to the side so faces are not all in shade.
    const la = a * 0.92, le = Math.max(e, 0.5);
    this.sun.position.set(Math.sin(la) * Math.cos(le) * 60 + cx, Math.sin(le) * 60, Math.cos(la) * Math.cos(le) * 60 * 0.72 + 4);
    this.sun.target.position.set(cx, 0, 0);
    this.sun.color.copy(s.sun); this.sun.intensity = s.sunI;
    this.hemi.color.copy(s.amb); this.hemi.groundColor.copy(s.ground); this.hemi.intensity = s.ambI;
    G.uSunCol.value.copy(s.sun); G.uSkyTop.value.copy(s.top); G.uSkyMid.value.copy(s.mid); G.uSkyLow.value.copy(s.low);
    G.uCloudLit.value.copy(s.lit); G.uCloudDark.value.copy(s.dark); G.uNight.value = s.night;
    (scene.fog as THREE.Fog).color.copy(s.low).lerp(s.mid, 0.25);
  }
}

/** The sea of clouds the farm floats on: a displaced plane with billowed noise. */
function cloudSea() {
  const g = new THREE.PlaneGeometry(760, 760, 260, 260).rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    uniforms: { ...G },
    vertexShader: SHARED + NOISE + /* glsl */ `
      varying vec3 vP; varying float vH; varying vec3 vN;
      float H(vec2 p){
        vec2 q=p*.021+uTime*vec2(.007,.003);
        float a=1.-abs(fbm(q)*2.-1.); a=a*a;
        float b=1.-abs(fbm3(q*3.1+4.)*2.-1.);
        float far=smoothstep(40.,240.,length(p));
        return a*13.*(1.+far*.8)+b*3.6-6.;
      }
      void main(){
        vec3 p=position; float e=1.4;
        float h=H(p.xz); p.y+=h;
        vN=normalize(vec3(h-H(position.xz+vec2(e,0.)),e*.9,h-H(position.xz+vec2(0.,e))));
        vH=h; vP=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
      }`,
    fragmentShader: SHARED + NOISE + SKY + /* glsl */ `
      varying vec3 vP; varying float vH; varying vec3 vN;
      void main(){
        vec3 n=normalize(vN); vec3 vd=normalize(cameraPosition-vP);
        float wrap=dot(n,normalize(uSun+vec3(0.,.35,0.)))*.5+.5;
        float t=clamp(pow(wrap,1.5)*1.05+vH*.03-.12,0.,1.);
        vec3 c=mix(uCloudDark,uCloudLit,t);
        c+=uSunCol*pow(1.-max(dot(n,vd),0.),3.)*.22*pow(max(dot(-vd,uSun),0.),2.);
        float d=length(vP.xz-cameraPosition.xz);
        c=mix(c,mix(uSkyLow,uSkyMid,.1),smoothstep(90.,350.,d));
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = -23;
  mesh.frustumCulled = false;
  return mesh;
}

/** Soft puffs that drift past the island and give the view depth. */
function puffs() {
  const N = 46;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { ...G }, transparent: true, depthWrite: false,
    vertexShader: SHARED + /* glsl */ `
      attribute vec4 aP; varying vec2 vU; varying float vS; varying float vA;
      void main(){
        vU=uv; vS=aP.w;
        vec3 c=aP.xyz; float w=300.; c.x=mod(c.x+uTime*(.5+aP.w*.35)+w*.5,w)-w*.5;
        vA=smoothstep(150.,110.,abs(c.x));
        vec4 mv=viewMatrix*vec4(c,1.);
        float s=16.+aP.w*24.;
        vA*=smoothstep(12.,40.,-mv.z);
        mv.xy+=(uv-.5)*vec2(s*1.9,s*.8);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: SHARED + NOISE + /* glsl */ `
      varying vec2 vU; varying float vS; varying float vA;
      void main(){
        vec2 p=vU-.5; float r=length(p*vec2(1.,1.25))*2.;
        float n=fbm(vU*vec2(4.6,2.6)+vS*31.+uTime*.012);
        float a=smoothstep(1.,.15,r+(n-.5)*1.15);
        vec3 c=mix(uCloudDark,uCloudLit,clamp(vU.y*.9+n*.5,0.,1.));
        gl_FragColor=vec4(c,a*.66*vA);
      }`,
  }), N);
  const a = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const ang = (i / N) * Math.PI * 2 * 7.3, r = 46 + ((i * 37) % 80);
    a[i * 4] = Math.cos(ang) * r * 1.4;
    a[i * 4 + 1] = -13 + ((i * 13) % 9) + (i % 7 === 0 ? 22 : 0);
    a[i * 4 + 2] = i % 5 === 0 ? 26 + (i % 3) * 5 : -Math.abs(Math.sin(ang) * r) - 18;
    a[i * 4 + 3] = (i * 0.618) % 1;
  }
  mesh.geometry.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
