import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export type Quality = 'full' | 'balanced' | 'light';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quad = (fs: string, uniforms: Record<string, THREE.IUniform>) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }));
const set = (q: FullScreenQuad, o: Record<string, unknown>) => {
  const u = (q.material as THREE.ShaderMaterial).uniforms;
  for (const k in o) u[k].value = o[k];
};

/** Ambient occlusion, depth of field, bloom, sun shafts and the final grade. */
export class Post {
  scene!: THREE.WebGLRenderTarget;
  private dof!: THREE.WebGLRenderTarget;
  private ao!: THREE.WebGLRenderTarget;
  private rays!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  focus = 40; blur = 0; exposure = 1; sat = 1; vignette = 0.28; bloom = 0.55; fade = 0; flash = 0; ray = 0;
  sunUv = new THREE.Vector2(0.5, 0.5);
  quality: Quality = 'full';

  private aoQ = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tD; uniform mat4 uIP,uP; uniform vec2 uR;
    vec3 vp(vec2 u){ float z=texture2D(tD,u).x; vec4 p=uIP*vec4(vec3(u,z)*2.-1.,1.); return p.xyz/p.w; }
    void main(){
      vec3 p=vp(vUv);
      if(-p.z>150.){ gl_FragColor=vec4(1.); return; }
      vec2 px=1./uR;
      vec3 r=vp(vUv+vec2(px.x,0.)),l=vp(vUv-vec2(px.x,0.)),t=vp(vUv+vec2(0.,px.y)),b=vp(vUv-vec2(0.,px.y));
      vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l; vec3 dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b;
      vec3 n=normalize(cross(dx,dy));
      vec2 g=floor(gl_FragCoord.xy); float rot=mod(g.x*5.+g.y*3.,16.)/16.*6.2831;
      float rad=1.1; float occ=0.;
      float sr=clamp(rad*uP[1][1]*.5/-p.z,.004,.12);
      for(int i=0;i<14;i++){
        float fi=(float(i)+.5)/14.; float a=rot+fi*21.; vec2 o=vec2(cos(a),sin(a)*uR.x/uR.y)*sr*fi;
        vec3 q=vp(vUv+o)-p; float d=length(q);
        occ+=max(dot(q/d,n)-.12,0.)*smoothstep(rad*1.6,rad*.3,d);
      }
      gl_FragColor=vec4(vec3(clamp(1.-occ/14.*2.2,0.,1.)),1.);
    }`, { tD: { value: null }, uIP: { value: null }, uP: { value: null }, uR: { value: new THREE.Vector2() } });

  private dofQ = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC,tD; uniform float uN,uFr,uF,uB; uniform vec2 uR;
    float z(vec2 u){ float d=texture2D(tD,u).x; return uN*uFr/(uFr-d*(uFr-uN)); }
    float coc(float d){ return clamp(abs(d-uF)/max(d,.1)*1.5-.05,0.,1.)*uB; }
    void main(){
      float d0=z(vUv),c0=coc(d0); vec3 s=texture2D(tC,vUv).rgb; float w=1.;
      for(int i=0;i<36;i++){
        float r=sqrt((float(i)+.5)/36.),a=float(i)*2.39996; vec2 o=vec2(cos(a),sin(a))*r;
        vec2 u=vUv+o*uB*13./uR; float d=z(u); float c=coc(d); if(d>d0) c=min(c,c0*2.);
        float k=smoothstep(r-.12,r+.12,c/max(uB,.001)*1.); vec3 q=min(texture2D(tC,u).rgb,vec3(6.));
        s+=q*k; w+=k;
      }
      gl_FragColor=vec4(s/w,1.);
    }`, { tC: { value: null }, tD: { value: null }, uN: { value: 1 }, uFr: { value: 1 }, uF: { value: 1 }, uB: { value: 0 }, uR: { value: new THREE.Vector2() } });

  private pre = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC; uniform vec2 uT;
    void main(){ vec3 c=vec3(0.); for(int x=0;x<2;x++)for(int y=0;y<2;y++) c+=min(texture2D(tC,vUv+(vec2(x,y)-.5)*uT*2.).rgb,vec3(12.));
      c*=.25; float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.92,1.7,l),1.); }`, { tC: { value: null }, uT: { value: new THREE.Vector2() } });
  private down = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC; uniform vec2 uT;
    void main(){ vec3 s=texture2D(tC,vUv).rgb*4.;
      s+=texture2D(tC,vUv-uT).rgb+texture2D(tC,vUv+uT).rgb+texture2D(tC,vUv+vec2(uT.x,-uT.y)).rgb+texture2D(tC,vUv+vec2(-uT.x,uT.y)).rgb;
      gl_FragColor=vec4(s/8.,1.); }`, { tC: { value: null }, uT: { value: new THREE.Vector2() } });
  private upQ = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC; uniform vec2 uT;
    void main(){ vec3 s=vec3(0.);
      s+=texture2D(tC,vUv+vec2(-2.,0.)*uT).rgb+texture2D(tC,vUv+vec2(2.,0.)*uT).rgb+texture2D(tC,vUv+vec2(0.,2.)*uT).rgb+texture2D(tC,vUv+vec2(0.,-2.)*uT).rgb;
      s+=2.*(texture2D(tC,vUv+vec2(-1.,1.)*uT).rgb+texture2D(tC,vUv+vec2(1.,1.)*uT).rgb+texture2D(tC,vUv+vec2(1.,-1.)*uT).rgb+texture2D(tC,vUv+vec2(-1.,-1.)*uT).rgb);
      gl_FragColor=vec4(s/12.,1.); }`, { tC: { value: null }, uT: { value: new THREE.Vector2() } });
  private raysQ = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC,tD; uniform vec2 uS;
    void main(){ vec2 d=(uS-vUv)/40.; vec2 u=vUv; float s=0.,w=1.; 
      for(int i=0;i<40;i++){ u+=d; if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.) s+=step(.9999,texture2D(tD,u).x)*w*min(dot(texture2D(tC,u).rgb,vec3(.33)),2.); w*=.955; }
      gl_FragColor=vec4(vec3(s/40.),1.); }`, { tC: { value: null }, tD: { value: null }, uS: { value: new THREE.Vector2() } });

  private out = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC,tB,tA,tR; uniform vec2 uR; uniform vec3 uSunC;
    uniform float uE,uSat,uV,uBl,uAO,uFade,uFlash,uRay,uT;
    vec3 neutral(vec3 c){ // Khronos PBR neutral: keeps the palette's hues
      float s=.8-.04,d=.15; float x=min(c.r,min(c.g,c.b)); float o=x<.08?x-6.25*x*x:.04; c-=o;
      float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float k=1.-s; float np=1.-k*k/(p+k-s); c*=np/p;
      float g=1.-1./(d*(p-np)+1.); return mix(c,vec3(np),g); }
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec3 c=texture2D(tC,vUv).rgb;
      if(uAO>0.){ float a=0.; vec2 t=2./uR; for(int x=0;x<4;x++)for(int y=0;y<4;y++) a+=texture2D(tA,vUv+(vec2(x,y)-1.5)*t).r;
        a/=16.; c*=mix(vec3(1.),mix(vec3(.3,.22,.34),vec3(1.),a),uAO); }
      c+=texture2D(tB,vUv).rgb*uBl;
      if(uRay>0.) c+=uSunC*texture2D(tR,vUv).r*uRay;
      c*=uE; c=neutral(c);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat);
      c=mix(c,c*c*(3.-2.*c),.22);
      vec2 q=vUv-.5; c*=1.-uV*smoothstep(.25,.95,dot(q,q)*2.2);
      c=mix(c,vec3(1.),uFlash); c*=1.-uFade;
      c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
      c+=(h(vUv*uR+fract(uT))-.5)/180.;
      gl_FragColor=vec4(c,1.);
    }`, { tC: { value: null }, tB: { value: null }, tA: { value: null }, tR: { value: null }, uR: { value: new THREE.Vector2() }, uSunC: { value: new THREE.Color() },
    uE: { value: 1 }, uSat: { value: 1 }, uV: { value: 0 }, uBl: { value: 0 }, uAO: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uRay: { value: 0 }, uT: { value: 0 } });

  /** Edge smoothing for the light level, which has no multisampling. */
  private ldr!: THREE.WebGLRenderTarget;
  private aa = quad(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC; uniform vec2 uT; const vec3 L=vec3(.299,.587,.114);
    void main(){ vec3 m=texture2D(tC,vUv).rgb; float a=dot(texture2D(tC,vUv+vec2(-1.,-1.)*uT).rgb,L),b=dot(texture2D(tC,vUv+vec2(1.,-1.)*uT).rgb,L),c=dot(texture2D(tC,vUv+vec2(-1.,1.)*uT).rgb,L),d=dot(texture2D(tC,vUv+uT).rgb,L),l=dot(m,L);
      float lo=min(l,min(min(a,b),min(c,d))),hi=max(l,max(max(a,b),max(c,d))); if(hi-lo<max(.035,hi*.09)){ gl_FragColor=vec4(m,1.); return; }
      vec2 r=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float k=max((a+b+c+d)*.03125,.0078); r=clamp(r/(min(abs(r.x),abs(r.y))+k),-6.,6.)*uT;
      vec3 p=.5*(texture2D(tC,vUv-r/6.).rgb+texture2D(tC,vUv+r/6.).rgb),q=p*.5+.25*(texture2D(tC,vUv-r*.5).rgb+texture2D(tC,vUv+r*.5).rgb); float z=dot(q,L);
      gl_FragColor=vec4(z<lo||z>hi?p:q,1.); }`, { tC: { value: null }, uT: { value: new THREE.Vector2() } });

  constructor(private r: THREE.WebGLRenderer) {}

  resize(w: number, h: number) {
    [this.scene, this.dof, this.ao, this.rays, this.ldr, ...this.mips].forEach((t) => { t?.depthTexture?.dispose(); t?.dispose(); });
    const half = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.quality === 'light' ? 0 : 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.dof = new THREE.WebGLRenderTarget(w, h, half); this.ldr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    this.ao = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false });
    this.rays = new THREE.WebGLRenderTarget(w >> 2, h >> 2, half);
    this.mips = Array.from({ length: 6 }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), half));
  }

  private pass(q: FullScreenQuad, to: THREE.WebGLRenderTarget | null) { this.r.setRenderTarget(to); q.render(this.r); }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, sunCol: THREE.Color) {
    const { r } = this;
    r.setRenderTarget(this.scene);
    r.render(scene, cam);
    let col = this.scene.texture;
    const depth = this.scene.depthTexture;
    const { width: w, height: h } = this.scene;
    const full = this.quality === 'full';
    if (full) {
      set(this.aoQ, { tD: depth, uIP: cam.projectionMatrixInverse, uP: cam.projectionMatrix });
      (this.aoQ.material as THREE.ShaderMaterial).uniforms.uR.value.set(w >> 1, h >> 1);
      this.pass(this.aoQ, this.ao);
    }
    const rays = full && this.ray > 0.01;
    if (rays) { set(this.raysQ, { tC: col, tD: depth, uS: this.sunUv }); this.pass(this.raysQ, this.rays); }
    if (this.blur > 0.02 && this.quality !== 'light') {
      set(this.dofQ, { tC: col, tD: depth, uN: cam.near, uFr: cam.far, uF: this.focus, uB: this.blur });
      (this.dofQ.material as THREE.ShaderMaterial).uniforms.uR.value.set(w / Math.max(1, h / 900), 900 * (h / Math.max(1, h)));
      this.pass(this.dofQ, this.dof);
      col = this.dof.texture;
    }
    const px = (q: FullScreenQuad, t: THREE.WebGLRenderTarget) => (q.material as THREE.ShaderMaterial).uniforms.uT.value.set(1 / t.width, 1 / t.height);
    set(this.pre, { tC: col }); px(this.pre, this.scene); this.pass(this.pre, this.mips[0]);
    for (let i = 1; i < this.mips.length; i++) { set(this.down, { tC: this.mips[i - 1].texture }); px(this.down, this.mips[i - 1]); this.pass(this.down, this.mips[i]); }
    const um = this.upQ.material as THREE.ShaderMaterial;
    um.blending = THREE.AdditiveBlending; um.transparent = true;
    const ac = r.autoClear; r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { set(this.upQ, { tC: this.mips[i].texture }); px(this.upQ, this.mips[i]); this.pass(this.upQ, this.mips[i - 1]); }
    r.autoClear = ac;
    set(this.out, { tC: col, tB: this.mips[0].texture, tA: this.ao.texture, tR: this.rays.texture, uE: this.exposure, uSat: this.sat, uV: this.vignette,
      uBl: this.bloom / 3, uAO: full ? 0.62 : 0, uFade: this.fade, uFlash: this.flash, uRay: rays ? this.ray : 0, uT: time, uSunC: sunCol });
    (this.out.material as THREE.ShaderMaterial).uniforms.uR.value.set(w, h);
    if (this.quality !== 'light') { this.pass(this.out, null); return; }
    this.pass(this.out, this.ldr); set(this.aa, { tC: this.ldr.texture }); px(this.aa, this.ldr); this.pass(this.aa, null);
  }
}
