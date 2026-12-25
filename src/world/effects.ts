import * as THREE from 'three';
import { G, NOISE, SHARED } from './glsl';
import { FIELD } from './map';

/** Fire-and-forget particles. The CPU writes a birth; the GPU does the flight. */
export class Bursts {
  private N = 2600; private i = 0;
  private a = new Float32Array(this.N * 4); private v = new Float32Array(this.N * 4); private c = new Float32Array(this.N * 4); private k = new Float32Array(this.N * 4);
  mesh: THREE.InstancedMesh; private attrs: THREE.InstancedBufferAttribute[];
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1);
    this.k.fill(-99);
    this.attrs = [this.a, this.v, this.c, this.k].map((x, i) => { const b = new THREE.InstancedBufferAttribute(x, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(['aA', 'aV', 'aC', 'aK'][i], b); return b; });
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false,
      vertexShader: SHARED + NOISE + `attribute vec4 aA,aV,aC,aK; varying vec2 vU; varying vec4 vC; varying float vT,vK; void main(){
        float t=(uTime-aK.x)/max(aK.y,.01); vT=t; vU=uv; vC=aC; vK=aK.w;
        if(t<0.||t>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float s=t*aK.y; float dr=aK.w>1.5&&aK.w<2.5?1.6:.9; vec3 p=aA.xyz+aV.xyz*(1.-exp(-s*dr))/dr; p.y+=-.5*aK.z*s*s;
        if(aK.w>1.5&&aK.w<2.5){ p.x+=sin(uTime*2.+aA.w*9.+aA.x)*.35*t; p.z+=cos(uTime*1.7+aA.w*7.)*.3*t; }
        if(aK.w<.5||aK.w>1.5) p.y=max(p.y,.03);
        float sz=aA.w*(aK.w<.5?(.5+t*1.6):1.-t*t*.6); float r=aV.w+uTime*aV.w*1.4; vec2 q=(uv-.5)*sz; if(aK.w>1.5&&aK.w<2.5){ q.x*=.35+.65*abs(sin(uTime*4.+aV.w*5.)); }
        q=mat2(cos(r),-sin(r),sin(r),cos(r))*q; vec4 m=viewMatrix*vec4(p,1.); m.xy+=q; gl_Position=projectionMatrix*m; }`,
      fragmentShader: SHARED + `varying vec2 vU; varying vec4 vC; varying float vT,vK; void main(){ vec2 p=vU*2.-1.; float d=length(p); float a; vec3 c=vC.rgb;
        if(vK<.5){ a=smoothstep(1.,.1,d)*(1.-vT)*smoothstep(0.,.08,vT)*.62; c*=mix(vec3(1.),uSkyMid+uSunCol*.4,.6); c*=mix(1.,.5,uNight); }
        else if(vK<1.5){ a=pow(max(1.-d,0.),1.8)*(1.-vT*vT); c*=2.6; }
        else if(vK<2.5){ float e=length(vec2(p.x*1.15,p.y*1.9)); a=smoothstep(1.,.86,e)*smoothstep(1.,.8,vT); c*=mix(.8,1.1,vU.y)*mix(1.,.6,uNight); }
        else { a=smoothstep(1.,.75,d)*(1.-vT)*.8; c*=mix(1.,.6,uNight); }
        gl_FragColor=vec4(c,a*vC.a); }`,
    }), this.N);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
  }
  /** kind: 0 dust, 1 spark, 2 petal, 3 drop */
  emit(kind: 0 | 1 | 2 | 3, at: THREE.Vector3 | [number, number, number], n: number, o: { spread?: number; speed?: number; up?: number; g?: number; life?: number; size?: number; cols?: string[]; ring?: number; alpha?: number } = {}) {
    const [x, y, z] = Array.isArray(at) ? at : [at.x, at.y, at.z], r = () => Math.random() * 2 - 1, col = new THREE.Color();
    for (let j = 0; j < n; j++) {
      const i = this.i; this.i = (i + 1) % this.N; const s = o.spread ?? 0.2, sp = o.speed ?? 1, th = Math.random() * 6.283, u = r(), q = Math.sqrt(1 - u * u);
      this.a.set([x + r() * s, y + Math.random() * s * 0.5, z + r() * s, (o.size ?? 0.3) * (0.6 + Math.random() * 0.8)], i * 4);
      if (o.ring) this.v.set([Math.cos(th) * q * sp * (0.86 + Math.random() * 0.14), u * sp, Math.sin(th) * q * sp, r() * 3], i * 4);
      else this.v.set([r() * sp, (o.up ?? sp) * (0.4 + Math.random() * 0.8), r() * sp, r() * 3], i * 4);
      col.set((o.cols ?? ['#c9a06a'])[Math.floor(Math.random() * (o.cols?.length ?? 1))]);
      this.c.set([col.r, col.g, col.b, o.alpha ?? 1], i * 4);
      this.k.set([G.uTime.value + Math.random() * 0.12, (o.life ?? 1.2) * (0.7 + Math.random() * 0.6), o.g ?? 0, kind], i * 4);
    }
    this.attrs.forEach((b) => (b.needsUpdate = true));
  }
}

const insts = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial, n: number, order = 7) => { const x = new THREE.InstancedMesh(g, m, n); x.frustumCulled = false; x.renderOrder = order; return x; };
const RAND = `float id=float(gl_InstanceID); vec4 r=vec4(h21(vec2(id,1.3)),h21(vec2(id,7.7)),h21(vec2(id,3.1)),h21(vec2(id,11.9)));`;

export class Air {
  group = new THREE.Group();
  rainAmt = { value: 0 }; private flee = { value: 1 }; day = { value: 1 };
  private rain: THREE.InstancedMesh; private splash: THREE.InstancedMesh; private fly: THREE.InstancedMesh;
  constructor() {
    this.rain = insts(new THREE.PlaneGeometry(0.022, 1), new THREE.ShaderMaterial({ uniforms: { ...G, uR: this.rainAmt }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: SHARED + NOISE + `uniform float uR; varying float vA; varying vec2 vU; void main(){ ${RAND} vU=uv; vA=step(r.w,uR); float sp=19.+r.z*7.; vec3 p=vec3((r.x-.5)*56.,mod(r.y*26.-uTime*sp,26.)-2.,(r.z-.5)*48.); vec3 d=normalize(vec3(.13,-1.,.05)); p-=d*(p.y)*.0; p.x-=p.y*.13;
        vec3 v=normalize(cameraPosition-p); vec3 s=normalize(cross(d,v)); vec3 q=p+s*position.x*1.3+d*position.y*1.1; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: SHARED + 'varying float vA; varying vec2 vU; void main(){ if(vA<.5) discard; gl_FragColor=vec4(mix(vec3(.75,.84,.9),uSkyMid,.4)*1.1,.36*smoothstep(0.,.3,vU.y)*smoothstep(1.,.7,vU.y)); }' }), 4200);
    this.splash = insts(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { ...G, uR: this.rainAmt }, transparent: true, depthWrite: false,
      vertexShader: SHARED + NOISE + `uniform float uR; varying vec2 vU; varying float vT; void main(){ ${RAND} float c=floor(uTime*1.7+r.x*9.); float t=fract(uTime*1.7+r.x*9.); vec2 q=vec2(h21(vec2(id,c)),h21(vec2(c,id+3.)))-.5; vU=uv; vT=t; float s=step(r.w,uR)*(.1+t*.55); gl_Position=projectionMatrix*viewMatrix*vec4(position*s+vec3(q.x*38.,.24,q.y*31.),1.); }`,
      fragmentShader: 'varying vec2 vU; varying float vT; void main(){ float d=length(vU*2.-1.); float a=smoothstep(.14,0.,abs(d-.8))*(1.-vT); gl_FragColor=vec4(vec3(.85,.92,.96),a*.5); }' }), 500, 3);
    // fireflies at night, pollen by day
    this.fly = insts(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { ...G, uR: this.rainAmt }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: SHARED + NOISE + `uniform float uR; varying vec2 vU; varying float vB; void main(){ ${RAND} vU=uv; float t=uTime*(.16+r.w*.2)+id; vec3 p=vec3((r.x-.5)*40.+sin(t*1.7)*2.2,.5+r.y*r.y*4.8+sin(t*2.3)*.5,(r.z-.5)*32.+cos(t*1.3)*2.2);
        float bl=pow(max(sin(uTime*(1.3+r.w*1.6)+id*2.),0.),3.); vB=mix(.1,bl*2.3,uNight)*(1.-uR); float s=mix(.09,.27,uNight); vec4 m=viewMatrix*vec4(p,1.); m.xy+=(uv-.5)*s*(.7+r.w*.7); gl_Position=projectionMatrix*m; }`,
      fragmentShader: SHARED + 'varying vec2 vU; varying float vB; void main(){ float d=length(vU*2.-1.); float a=exp(-d*d*7.)+exp(-d*d*70.)*2.; vec3 c=mix(vec3(1.,.92,.66),vec3(.82,1.,.32),uNight); gl_FragColor=vec4(c*a*vB*smoothstep(1.,.6,d),1.); }' }), 260);
    // birds
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.42, 0.13, 0, -0.1, 0.9, 0, -0.28, 0, 0, 0.42, -0.9, 0, -0.28, -0.13, 0, -0.1, 0, 0, 0.42, -0.13, 0, -0.1, 0.13, 0, -0.1, 0.13, 0, -0.1, -0.13, 0, -0.1, 0, 0, -0.62], 3));
    const birdM = (vs: string, u: Record<string, { value: unknown }>, col: string) => new THREE.ShaderMaterial({ uniforms: { ...G, ...u }, side: THREE.DoubleSide, vertexShader: SHARED + NOISE + `uniform float uD; varying float vW2; varying float vI; void main(){ ${RAND} vec3 p=position; vI=r.x; ${vs} }`, fragmentShader: SHARED + `varying float vW2; varying float vI; void main(){ ${col} gl_FragColor=vec4(c*mix(uSkyMid*.7+uSunCol*.6,vec3(.2,.24,.4),uNight*.6),1.); }` });
    const birds = insts(bg, birdM(`float t=uTime*.13+id*.055+floor(id/9.)*2.4; float R=27.+floor(id/9.)*13.+r.y*3.; vec3 o=vec3(cos(t)*R,11.+floor(id/9.)*4.+sin(t*3.+id)*.8+r.z*2.4,sin(t)*R*.8-7.); float a=-t; float fl=sin(uTime*(8.+r.w*3.)+id*1.7)*smoothstep(-.4,.4,sin(uTime*.6+id)); p.y+=abs(p.x)*fl*.75; vW2=abs(p.x); p*=.62*uD; float cs=cos(a),sn=sin(a); p.xz=mat2(cs,sn,-sn,cs)*p.xz; gl_Position=projectionMatrix*viewMatrix*vec4(o+p,1.);`, { uD: this.day }, 'vec3 c=mix(vec3(.96),vec3(.82,.84,.86),smoothstep(.5,.9,vW2));'), 27, 0);
    const flee = insts(bg, birdM(`float t=clamp(uF*1.35-r.w*.35,0.,1.); vec3 o=vec3(${FIELD.x}.+(r.x-.5)*11.,.7,(r.y-.5)*7.); o+=vec3((r.x-.2)*36.,14.+r.z*13.,-32.+r.y*16.)*t*t*1.6; o.y+=sin(t*3.)*2.; float fl=sin(uTime*21.+id)*step(.001,t); p.y+=abs(p.x)*fl*.8; vW2=abs(p.x); p*=.46*uD*step(t,.985); float a=atan(-(r.x-.2),1.)+3.14; p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz; gl_Position=projectionMatrix*viewMatrix*vec4(o+p,1.);`.replace('void', 'void'), { uD: { value: 1 }, uF: this.flee }, 'vec3 c=mix(vec3(.25,.62,.2),vec3(.15,.42,.18),smoothstep(.3,.8,vW2)); c=mix(c,vec3(.75,.12,.1),step(.94,vI));'), 34, 0);
    (flee.material as THREE.ShaderMaterial).vertexShader = 'uniform float uF;\n' + (flee.material as THREE.ShaderMaterial).vertexShader;
    const bf = insts(bg, birdM(`float t=uTime*(.22+r.w*.12)+id*5.; vec3 o=vec3((r.x-.5)*34.+sin(t*1.9)*2.4,.9+r.y*1.4+sin(t*5.)*.35,(r.z-.5)*28.+cos(t*1.5)*2.4); float fl=sin(uTime*15.+id*3.); p.y+=abs(p.x)*fl*1.2; p.z*=.8; vW2=abs(p.x); p*=.2*uD*(1.-uNight); p*=smoothstep(5.,9.,length(o-cameraPosition)); float a=t*2.; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; gl_Position=projectionMatrix*viewMatrix*vec4(o+p,1.);`, { uD: this.day }, 'vec3 c=vI<.33?vec3(1.,.55,.06):vI<.66?vec3(.98,.93,.6):vec3(.25,.55,.95); c=mix(c,vec3(.08,.05,.04),smoothstep(.72,.8,vW2));'), 16, 0);
    this.group.add(this.rain, this.splash, this.fly, birds, flee, bf);
  }
  scare(t: number) { this.flee.value = t; }
  update(dt: number, rain: number) {
    this.rainAmt.value += (rain - this.rainAmt.value) * Math.min(1, dt * 1.4);
    this.rain.visible = this.splash.visible = this.rainAmt.value > 0.01;
    this.day.value += ((G.uNight.value > 0.6 || rain > 0.4 ? 0 : 1) - this.day.value) * Math.min(1, dt * 2);
  }
}
