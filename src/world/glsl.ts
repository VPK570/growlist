import * as THREE from 'three';

/** Uniforms shared by every material, so one write per frame lights the whole world. */
export const G = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  uNight: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uSkyTop: { value: new THREE.Color() },
  uSkyMid: { value: new THREE.Color() },
  uSkyLow: { value: new THREE.Color() },
  uCloudLit: { value: new THREE.Color() },
  uCloudDark: { value: new THREE.Color() },
  uStorm: { value: 0 },
};

export const NOISE = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float fbm3(vec2 p){ float a=.5,s=0.; for(int i=0;i<3;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

export const SHARED = /* glsl */ `
uniform float uTime,uWind,uNight,uStorm;
uniform vec3 uSun,uSunCol,uSkyTop,uSkyMid,uSkyLow,uCloudLit,uCloudDark;
`;

export const WIND = /* glsl */ `
vec3 windAt(vec3 p){
  float g=.55*(sin(uTime*.8+p.x*.13+p.z*.1)*.5+.5)+.45*vn(p.xz*.16-uTime*.55);
  float f=sin(uTime*2.4+p.x*.9+p.z*.7+p.y*.5);
  return vec3(g*.3+f*.05,f*.03,g*.14+f*.04)*uWind;
}
// world vector into an instance's own space, so every tuft leans the same way
vec3 inst(mat4 m,vec3 v){ return (v*mat3(m))/dot(m[0].xyz,m[0].xyz); }
`;

export const SKY = /* glsl */ `
vec3 skyCol(vec3 d){
  float h=d.y;
  vec3 c=mix(uSkyLow,uSkyMid,smoothstep(-.06,.2,h));
  c=mix(c,uSkyTop,smoothstep(.12,.72,h));
  float s=max(dot(d,uSun),0.);
  c+=uSunCol*(pow(s,5.)*.09+pow(s,40.)*.16)*(1.-uStorm*.9);
  return c;
}
`;

type Patch = {
  key: string;
  uniforms?: Record<string, { value: unknown }>;
  vHead?: string; vMain?: string; vNormal?: string;
  fHead?: string; fColor?: string; fOut?: string; fNormal?: string; fRough?: string;
};

/** Adds code to a standard material at named points, with the shared uniforms wired in. */
export function patch<M extends THREE.Material>(mat: M, p: Patch): M {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, G, p.uniforms);
    sh.vertexShader = SHARED + NOISE + WIND + 'varying vec3 vW;\n' + (p.vHead ?? '') + '\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${p.vNormal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${p.vMain ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wq=instanceMatrix*wq;
        #endif
        vW=(modelMatrix*wq).xyz; }`);
    sh.fragmentShader = SHARED + NOISE + SKY + 'varying vec3 vW;\n' + (p.fHead ?? '') + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${p.fColor ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.fRough ?? ''}`)
      .replace('#include <normal_fragment_begin>', p.fNormal ?? '#include <normal_fragment_begin>')
      .replace('#include <opaque_fragment>', `
        { // sky rim light and slow cloud shadows
          vec3 vd=normalize(cameraPosition-vW);
          vec3 wn=inverseTransformDirection(normal,viewMatrix);
          float fr=pow(1.-max(dot(wn,vd),0.),3.);
          outgoingLight+=diffuseColor.rgb*mix(uSkyMid,uSunCol,.4)*fr*.38*(wn.y*.5+.5);
          float cs=smoothstep(.42,.68,fbm3(vW.xz*.05+uTime*vec2(.02,.008)));
          outgoingLight*=mix(1.,.74,cs*(1.-uNight));
        }
        ${p.fOut ?? ''}
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => p.key;
  return mat;
}

const UNFLIPPED = /* glsl */ `
float faceDirection=1.0;
vec3 normal=normalize(vNormal);
vec3 nonPerturbedNormal=normal;
`;

const swayHead = 'attribute float aSway; attribute float aGlow; varying float vGlow; varying float vSway;\n';
const swayMain = `{ vec4 w0=modelMatrix*vec4(transformed,1.); transformed+=windAt(w0.xyz)*aSway; vGlow=aGlow; vSway=aSway; }`;
const glowOut = `outgoingLight+=diffuseColor.rgb*vGlow*mix(.12,3.4,uNight);`;

/** Material for every still object: vertex colours, wind on leaves, lamps that wake at night. */
export function solidMaterial() {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }), {
    key: 'solid', vHead: swayHead, vMain: swayMain, fHead: 'varying float vGlow; varying float vSway;\n', fOut: glowOut,
  });
}
export function leafMaterial() {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide }), {
    key: 'leaf', vHead: swayHead, vMain: swayMain, fHead: 'varying float vGlow; varying float vSway;\n', fNormal: UNFLIPPED,
    fOut: glowOut + `{ // light through the leaves
      vec3 vd=normalize(cameraPosition-vW);
      float back=pow(max(dot(-vd,uSun),0.),3.);
      outgoingLight+=diffuseColor.rgb*uSunCol*back*.9*vec3(1.1,1.15,.5); }`,
  });
}
export function swayDepth() {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, G);
    sh.vertexShader = SHARED + NOISE + WIND + 'attribute float aSway;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{ vec4 w0=modelMatrix*vec4(transformed,1.); transformed+=windAt(w0.xyz)*aSway; }`);
  };
  return m;
}
