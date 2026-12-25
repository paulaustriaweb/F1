import * as THREE from 'three';
import { G, Pass, NOISE } from './gfx.js'; import { clamp, lerp, smooth, DEG } from '../core/util.js';

const ATMO = `
const float RE=6360e3, RA=6440e3; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6); 
float rsi(vec3 p,vec3 d,float r){ float b=dot(p,d),c=dot(p,p)-r*r,q=b*b-c; return q<0.?-1.:-b+sqrt(q); }
vec2 od(vec3 p,vec3 d){ float t=rsi(p,d,RA),s=t/6.; vec2 o=vec2(0.); for(int i=0;i<6;i++){ float h=max(length(p+d*(float(i)+.5)*s)-RE,0.); o+=vec2(exp(-h/8e3),exp(-h/1200.))*s; } return o; }
vec3 trans(vec2 o,float mie){ return exp(-(BR*o.x+vec3(mie)*1.1*o.y)); }
vec3 atmo(vec3 d,vec3 sun,float mie){ d.y=max(d.y,.045); d=normalize(d); vec3 p=vec3(0.,RE+60.,0.); float t=rsi(p,d,RA),s=t/14.,mu=dot(d,sun); vec2 o=vec2(0.); vec3 R=vec3(0.),M=R; for(int i=0;i<14;i++){ vec3 q=p+d*(float(i)+.5)*s; float h=max(length(q)-RE,0.); vec2 e=vec2(exp(-h/8e3),exp(-h/1200.))*s; o+=e; if(rsi(q,sun,RE)<0.||dot(q,sun)>0.){ vec3 T=trans(o+od(q,sun),mie); R+=T*e.x; M+=T*e.y; } }
  float g=.76, pr=.0597*(1.+mu*mu), pm=.1194*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5)); vec3 c=20.*(R*BR*pr+M*mie*pm)+R*BR*1.3+M*mie*.3; float l=dot(c,vec3(.25,.55,.2)); return mix(vec3(l)*vec3(.92,1.,1.12),c,.8); }`;

/** u: azimuth, v: elevation (sqrt distributed towards the horizon). */
export const SKY_LOOKUP = `
vec2 skyUV(vec3 d){ return vec2(atan(d.x,d.z)*.15915494+.5, sqrt(clamp(asin(clamp(d.y,0.,1.))/1.5707963,0.,1.))); }`;

export class Sky {
  constructor(renderer, scene, q) {
    this.r = renderer; this.scene = scene; const w = q.sky || 2048, h = w / 4; this.tiles = 16;
    const mk = () => { const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); t.texture.wrapS = THREE.RepeatWrapping; return t; };
    this.rt = [mk(), mk()]; this.cur = 0; this.mix = 1; this.job = null;
    // 3D cloud noise: R = perlin-worley base, G = worley detail
    this.n3 = new THREE.WebGL3DRenderTarget(64, 64, 64, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); const t3 = this.n3.texture; t3.wrapS = t3.wrapT = t3.wrapR = THREE.RepeatWrapping;
    const n = new Pass(NOISE + `uniform float uZ;
      float vn3(vec3 p,int per,int s){ ivec3 i=ivec3(floor(p)); vec3 f=fract(p); f=f*f*(3.-2.*f); float r[8]; int k=0; for(int z=0;z<2;z++)for(int y=0;y<2;y++)for(int x=0;x<2;x++){ r[k++]=hs(((i+ivec3(x,y,z))%per+per)%per,s); } return mix(mix(mix(r[0],r[1],f.x),mix(r[2],r[3],f.x),f.y),mix(mix(r[4],r[5],f.x),mix(r[6],r[7],f.x),f.y),f.z); }
      float wo(vec3 uvw,int per,int s){ vec3 p=uvw*float(per); ivec3 i=ivec3(floor(p)); vec3 f=fract(p); float d=9.; for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec3 c=((i+ivec3(x,y,z))%per+per)%per; vec3 o=vec3(hs(c,s),hs(c,s+1),hs(c,s+2)); d=min(d,length(vec3(x,y,z)+o-f)); } return 1.-min(d,1.); }
      void main(){ vec3 p=vec3(vUv,uZ); float pn=0.,a=.5,t=0.; int per=4; for(int i=0;i<4;i++){ pn+=a*vn3(p*float(per),per,i*7+3); t+=a; a*=.55; per*=2; } pn/=t; float w=wo(p,4,11)*.6+wo(p,8,23)*.28+wo(p,16,37)*.12; float d=wo(p,8,51)*.55+wo(p,16,63)*.3+wo(p,24,77)*.15; o=vec4(clamp(pn*.62+w*.55-.08,0.,1.),d,w,1.); }`, { uZ: { value: 0 } });
    this.prepare = () => { for (let z = 0; z < 64; z++) { n.u.uZ.value = (z + .5) / 64; n.render(renderer, this.n3, z); } renderer.setRenderTarget(null); n.mat.dispose(); }; n.warm(renderer); // call prepare() before the first sky
    this.bake = new Pass(ATMO + `uniform sampler3D uN; uniform vec3 uSunD,uSunC,uGlow; uniform float uCov,uDark,uT,uNightK,uMie,uFogK; uniform vec2 uWindO;
      const float B0=1100., B1=3300.;
      float dens(vec3 p,bool hi){ float h=(p.y-B0)/(B1-B0); if(h<0.||h>1.) return 0.; vec3 q=p; q.xz+=uWindO; float base=texture(uN,q*vec3(.000085,.00013,.000085)).r; float big=texture(uN,vec3(q.xz*.0000165,.37).xzy).r; float cov=clamp(uCov*1.02+(big-.5)*(1.1-uCov)*1.15,0.,1.); float top=mix(.42,1.,uCov*uCov+big*.35); float hg=smoothstep(0.,.10,h)*smoothstep(top,top*.35,h); float d=clamp((base*hg-(1.-cov)*.86)/max(1.-(1.-cov)*.86,.08),0.,1.); if(hi&&d>0.){ float e=texture(uN,q*.00052+.3).g; d=clamp(d-e*.34*(1.-d),0.,1.); } return d; }
      float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ float az=(vUv.x-.5)*6.2831853, el=vUv.y*vUv.y*1.5707963; vec3 d=vec3(sin(az)*cos(el),sin(el),cos(az)*cos(el)); vec3 sky=atmo(d,uSunD,uMie)*(1.-uNightK*.985)+uNightK*(vec3(.004,.0055,.011)*(1.2-d.y)+uGlow*exp(-d.y*7.)); float mu=dot(d,uSunD);
        // high cirrus
        { vec2 q=d.xz/(d.y+.12)*.55+uWindO*2e-5; float c=texture(uN,vec3(q*vec2(.35,1.1),.2)).r*.6+texture(uN,vec3(q*vec2(1.1,3.1),.7)).r*.4; c=smoothstep(.52,.86,c+uCov*.08)*.42*smoothstep(.02,.22,d.y); sky=mix(sky,uSunC*(.055+.11*pow(max(mu,0.),8.))+sky*.7,c*(1.-uNightK)); }
        vec3 grey=mix(vec3(dot(sky,vec3(.3,.5,.2))),sky,.45); sky=mix(sky,grey*mix(1.,.55,uDark),smoothstep(.55,1.,uCov));
        float r=6360e3, dy=max(d.y,.012), t0=B0/dy, t1=min(B1/dy,42000.); t0=(-dy*r+sqrt(dy*dy*r*r+2.*r*B0+B0*B0)); t1=(-dy*r+sqrt(dy*dy*r*r+2.*r*B1+B1*B1)); float T=1.; vec3 L=vec3(0.); float dep=0.,dw=0.;
        if(t0<60000.){ int ST=46; float dt=(min(t1,t0+16000.)-t0)/float(ST), t=t0+dt*hash(gl_FragCoord.xy); vec3 amb=mix(vec3(.30,.40,.58),vec3(.36,.39,.43),uCov)*mix(1.,.40,uDark)*(1.-uNightK*.97)*max(uSunD.y+.25,.1)*1.1; amb+=uGlow*1.6*uNightK;
          float g1=.62,g2=-.22; float ph=mix((1.-g1*g1)/pow(1.+g1*g1-2.*g1*mu,1.5),(1.-g2*g2)/pow(1.+g2*g2-2.*g2*mu,1.5),.42)*.0796*3.2;
          for(int i=0;i<ST;i++){ vec3 p=d*t; p.y+=dot(p.xz,p.xz)/(2.*r); float de=dens(p,true); if(de>.002){ float h=(p.y-B0)/(B1-B0), ls=0.,st=70.; vec3 q=p; for(int k=0;k<5;k++){ q+=uSunD*st; ls+=dens(q,false)*st; st*=1.7; } float ext=de*.0062*(1.+uDark*.8); float beer=exp(-ls*.0058)*.78+.22*exp(-ls*.0011); float pow1=1.-.65*exp(-de*7.); vec3 c=uSunC*beer*ph*pow1*(1.-uDark*.75)*(1.-uNightK)+amb*(.30+.75*h)*(1.-.35*de); float a=exp(-ext*dt); L+=T*(1.-a)*c; dep+=t*T*(1.-a); dw+=T*(1.-a); T*=a; if(T<.012) break; } t+=dt; } }
        if(dw>0.){ float f=1.-exp(-(dep/dw)*mix(3.4e-5,8e-5,uFogK)); L=mix(L,sky*(1.-T),f); } T=mix(T,1.,0.); vec3 c=sky*T+L; c*=mix(1.,.62+.38*smoothstep(0.,.35,d.y),1.-uCov*.5); float hz=exp(-d.y*mix(14.,5.,uFogK))*mix(.10,.95,uFogK); { vec2 q=d.xz/(d.y+.16); float n=texture(uN,vec3(q*.21+uWindO*1.2e-5,.31)).r*.62+texture(uN,vec3(q*.63+uWindO*2.4e-5,.77)).r*.38; float st=smoothstep(.55,1.,uCov)*(1.-uNightK); c*=mix(1.,mix(.92,.42+1.12*smoothstep(.28,.72,n),.45+.55*uDark),st); } vec3 fg=mix(vec3(dot(sky,vec3(.33))),sky,.4)*mix(1.,.8,uDark); c=mix(c,fg,hz); o=vec4(max(c,0.),T*(1.-hz*uFogK)); }`,
    { uN: { value: t3 }, uSunD: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uCov: { value: .3 }, uDark: { value: 0 }, uT: { value: 0 }, uNightK: { value: 0 }, uMie: { value: 6e-6 }, uFogK: { value: 0 }, uWindO: { value: new THREE.Vector2() } });
    // standard equirect copy (with ground) for reflections and ambient light
    this.eq = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, depthBuffer: false }); this.eq.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.eqP = new Pass(SKY_LOOKUP + 'uniform sampler2D uS; uniform vec3 uGr; void main(){ float el=(vUv.y-.5)*3.14159265, az=(vUv.x-.5)*6.2831853; vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az)); vec3 h=texture(uS,skyUV(normalize(vec3(d.x,max(d.y,.01),d.z)))).rgb; vec3 g=uGr*(1.+.6*smoothstep(0.,-.25,d.y)); o=vec4(min(mix(h,g,smoothstep(.012,-.02,d.y)),vec3(60.)),1.); }', { uS: { value: null }, uGr: { value: new THREE.Vector3(.1, .1, .1) } });
    this.sm = new THREE.WebGLRenderTarget(32, 16, { type: THREE.FloatType, depthBuffer: false }); this.smP = new Pass(SKY_LOOKUP + 'uniform sampler2D uS; void main(){ vec3 s=vec3(0.); for(int i=0;i<16;i++){ vec2 u=vUv+(vec2(i%4,i/4)-1.5)/4./vec2(32.,16.); s+=min(texture(uS,u).rgb,vec3(20.)); } o=vec4(s/16.,texture(uS,vUv).a); }', { uS: { value: null } });
    for (const p of [this.bake, this.eqP, this.smP]) p.warm(renderer); this.pm = new THREE.PMREMGenerator(renderer); this.env = null; this.envMats = [];
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { uA: { value: null }, uB: { value: null }, uMix: { value: 1 }, uSun: G.uSun, uSunCol: G.uSunCol, uTime: G.uTime, uNight: G.uNight, uFlash: G.uFlash, uFogA: G.uFogA, uDisc: { value: 1 } },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww; gl_Position.z=p.w*.999999; }',
      fragmentShader: SKY_LOOKUP + `varying vec3 vD; uniform sampler2D uA,uB; uniform float uMix,uTime,uNight,uFlash,uDisc; uniform vec3 uSun,uSunCol,uFogA; float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
        void main(){ vec3 d=normalize(vD); vec3 q=normalize(vec3(d.x,max(d.y,.0015),d.z)); vec2 u=skyUV(q); vec4 a=textureGrad(uB,u,vec2(0.),vec2(0.)); if(uMix<1.) a=mix(textureGrad(uA,u,vec2(0.),vec2(0.)),a,uMix); vec3 c=a.rgb; float m=dot(d,uSun);
          c+=uSunCol*uDisc*a.a*(smoothstep(.99986,.99994,m)*70.+pow(max(m,0.),900.)*1.6+pow(max(m,0.),60.)*.07)*(1.-uNight);
          if(uNight>.01){ vec3 g=floor(d*170.); float s=step(.9972,h(g)); vec3 f=fract(d*170.)-.5; c+=uNight*s*exp(-dot(f,f)*26.)*.5*a.a*smoothstep(.05,.4,d.y)*(.6+.4*sin(uTime*3.+h(g+1.)*40.)); }
          c+=uFlash*vec3(.55,.62,.8)*(.25+(1.-a.a)*1.1)*(.5+.5*smoothstep(-.4,.9,dot(d,normalize(vec3(sin(floor(uTime*.5)*7.),.35,cos(floor(uTime*.5)*7.))))));
          gl_FragColor=vec4(mix(c,uFogA*(1.+uFlash),smoothstep(.004,-.03,d.y)),1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 900; scene.add(this.dome);
    this.look = { sunI: 1, hemiUp: new THREE.Color(), hemiDn: new THREE.Color(), exposure: 1 };
  }
  /** p: {az, el (deg), cloud, dark, fog, night, ground:[r,g,b]} */
  setup(p) {
    this.p = { ...p }; const a = p.az * DEG, e = p.el * DEG; const sun = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); G.uSun.value.copy(sun); this.sunDir = sun; G.uNight.value = p.night ? 1 : 0;
    // sun colour from atmospheric path length
    const air = 1 / (Math.max(Math.sin(e), .02) + .15 * Math.pow(Math.max(p.el, .5) + 3.885, -1.253)), od = [.049, .114, .28].map(k => Math.exp(-k * air * .92 - .035 * air)); this.sunCol = od;
    const u = this.bake.u; u.uSunD.value.copy(sun); u.uSunC.value.set(od[0] * 20, od[1] * 20, od[2] * 20); u.uNightK.value = p.night ? 1 : 0; u.uGlow.value.set(.030, .021, .012).multiplyScalar(p.night ? 1 : 0);
  }
  request(cloud, dark, fog, windO) { if (this.job) return false; const u = this.bake.u; u.uCov.value = cloud; u.uDark.value = dark; u.uFogK.value = fog; u.uMie.value = lerp(4.5e-6, 1.6e-5, Math.max(fog, cloud * .4)); if (windO) u.uWindO.value.copy(windO); this.job = { tile: 0, cloud, dark, fog }; return true; }
  now(cloud, dark, fog) { this.job = null; this.request(cloud, dark, fog); while (this.job) this.#tile(); this.mix = 1; this.#apply(); }
  #tile() {
    const j = this.job, t = this.rt[1 - this.cur], h = t.height / this.tiles; t.scissorTest = true; t.scissor.set(0, j.tile * h, t.width, h); this.bake.render(this.r, t); t.scissorTest = false; this.r.setRenderTarget(null);
    if (++j.tile >= this.tiles) { this.cur = 1 - this.cur; this.mix = 0; this.job = null; this.state = j; this.#light(j); }
  }
  #light(j) {
    const r = this.r, tex = this.rt[this.cur].texture; this.smP.u.uS.value = tex; this.smP.render(r, this.sm); const b = new Float32Array(32 * 16 * 4); r.readRenderTargetPixels(this.sm, 0, 0, 32, 16, b);
    let up = [0, 0, 0], W = 0, hz = [0, 0, 0], hzS = [0, 0, 0], hw = 0, hs = 0, vis = 0; const sunAz = Math.atan2(this.sunDir.x, this.sunDir.z);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { const v = (y + .5) / 16, el = v * v * Math.PI / 2, o = (y * 32 + x) * 4, w = Math.cos(el) * v * (.35 + Math.sin(el)); for (let c = 0; c < 3; c++) up[c] += b[o + c] * w; W += w; if (y === 2 || y === 3) { const az = ((x + .5) / 32 - .5) * Math.PI * 2, k = Math.pow(Math.max(0, Math.cos(az - sunAz)), 4); for (let c = 0; c < 3; c++) { hz[c] += b[o + c] * (1 - k); hzS[c] += b[o + c] * k; } hw += 1 - k; hs += k; } }
    { const su = ((sunAz / Math.PI / 2 + .5) * 32) | 0, sv = Math.sqrt(Math.asin(clamp(this.sunDir.y, 0, 1)) / (Math.PI / 2)) * 16 | 0; let n = 0; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { vis += b[((clamp(sv + c, 0, 15) * 32 + ((su + a + 32) % 32))) * 4 + 3]; n++; } vis /= n; }
    up = up.map(v => v / W); hz = hz.map(v => v / hw); hzS = hzS.map(v => v / Math.max(hs, 1e-3)); const night = this.p.night, cov = j.cloud, sunK = night ? 0 : Math.pow(clamp(vis * 1.15), 1.5) * (1 - smooth(.6, .85, cov) * .97) * (1 - j.fog * .5);
    this.next = { sunK, up, hz, hzS, night, cov, fog: j.fog, dark: j.dark };
    const gr = this.p.ground, irr = sunK * 8.4 * this.sunDir.y; this.eqP.u.uS.value = tex; this.eqP.u.uGr.value.set(...gr.map((g, i) => g * (up[i] * 1.0 + irr * this.sunCol[i] / 3.1 + (night ? .16 : 0)))); this.eqP.render(r, this.eq); r.setRenderTarget(null);
    const e = this.pm.fromEquirectangular(this.eq.texture); for (const m of this.envMats) m.envMap = e.texture; this.old?.dispose(); this.old = this.env; this.env = e;
  }
  addEnv(m) { this.envMats.push(m); if (this.env) m.envMap = this.env.texture; return m; }
  #apply() {
    const n = this.next, L = this.look, k = this.mix; if (!n) return; const mixc = (c, a) => { c.r = lerp(c.r, a[0], k); c.g = lerp(c.g, a[1], k); c.b = lerp(c.b, a[2], k); };
    L.sunI = lerp(L.sunI, n.night ? 2.4 : n.sunK * 8.4, k); const fl = [1, .97, .9]; G.uSunCol.value.setRGB(...(n.night ? fl : this.sunCol)).multiplyScalar(L.sunI); L.sunColor = n.night ? fl : this.sunCol;
    const amb = n.night ? n.up.map((v, i) => v * 2 + [.30, .31, .34][i] * .9) : (() => { const g = n.up[0] * .3 + n.up[1] * .5 + n.up[2] * .2, k = lerp(1.75, 3.1, smooth(.35, .9, n.cov)); return n.up.map(v => lerp(g, v, .55) * k); })(); mixc(L.hemiUp, amb); const irr = L.sunI * (n.night ? .5 : this.sunDir.y); mixc(L.hemiDn, this.p.ground.map((g, i) => g * (amb[i] * .8 + irr * .9)));
    mixc(G.uFogA.value, n.hz.map(v => v * (n.night ? 1.2 : .94))); mixc(G.uFogB.value, n.hzS.map(v => v * .98)); mixc(G.uSky.value, n.up);
    G.uFog.value = lerp(G.uFog.value, lerp(n.night ? .00006 : .00009, .0021, n.fog * n.fog * .8 + n.fog * .2), k);
    // exposure from scene brightness
    const E = (amb[1] + irr * .55) * .16; L.exposure = lerp(L.exposure, n.night ? 1.55 : clamp(.80 / Math.pow(Math.max(E, .02), .70), .4, 3.6) * (1 - .24 * n.dark), k); this.dome.material.uniforms.uDisc.value = n.night ? 0 : clamp(n.sunK * 1.4);
  }
  update(dt) {
    if (this.job) this.#tile(); if (this.mix < 1) { this.mix = Math.min(1, this.mix + dt / 2.5); this.#apply(); }
    const u = this.dome.material.uniforms; u.uA.value = this.rt[1 - this.cur].texture; u.uB.value = this.rt[this.cur].texture; u.uMix.value = this.job ? 1 : this.mix; if (this.mix < 1 && this.job) this.job.tile = 0;
  }
}
