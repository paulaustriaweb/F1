import * as THREE from 'three';
import { patch, G } from './gfx.js'; import { mod, clamp, lerp, smooth, fbm2, noise2 } from '../core/util.js'; import { SURF, KERB_W } from '../track/Track.js';

const PALETTES = {
  forest: { g1: '#33471f', g2: '#53652f', dirt: '#4a3b27', gravel: '#a8967a', turf: '#33633a' },
  park: { g1: '#45552a', g2: '#6f7a40', dirt: '#5d4a30', gravel: '#b3a388', turf: '#33663a' },
  airfield: { g1: '#46632a', g2: '#74833c', dirt: '#5b4c33', gravel: '#a99a80', turf: '#23602b' },
  alpine: { g1: '#40592a', g2: '#687c3a', dirt: '#54452e', gravel: '#9d968a', turf: '#2b6a2e' },
  desert: { g1: '#a5865c', g2: '#c4a679', dirt: '#8a6d4a', gravel: '#c0a980', turf: '#a5865c' },
};
const col = h => new THREE.Color(h);
const TEX = `precision highp sampler2DArray; uniform sampler2DArray uTex; uniform vec3 uG1,uG2,uDirt,uGravel,uTurf,uKA,uKB; uniform float uDesert;\n`;
const GRASS = `
vec3 grassCol(vec3 wp,out vec2 nn,float far){ vec4 n=texture(uTex,vec3(wp.xz*.0031,4.)); vec4 n2=texture(uTex,vec3(wp.zx*.021,4.)); float lay=uDesert>.5?3.:1.; vec4 t=texture(uTex,vec3(wp.xz*(uDesert>.5?.16:.42),lay)); vec4 t2=texture(uTex,vec3(wp.zx*.071,lay)); nn=((t.rg-.5)*(1.-far)+(t2.rg-.5)*.8)*2.;
  float m=clamp(n.r*1.5-.28+(n2.g-.5)*.7,0.,1.); vec3 c=mix(uG1,uG2,m); c=mix(c,uDirt,smoothstep(.6,.8,n2.r*.6+n.g*.5)*(uDesert>.5?.6:.45)); return c*(.38+.75*mix(t.b,.5,far*.7)+.45*t2.b); }
vec3 snowMix(vec3 c,vec3 wp,float up,float amt){ if(uSnow<=0.) return c; float n=texture(uTex,vec3(wp.xz*.013,4.)).r+.35*texture(uTex,vec3(wp.xz*.11,4.)).g; float s=smoothstep(.95-uSnow*.75,1.12-uSnow*.6,n*.55+up*.55)*amt; return mix(c,vec3(.82,.86,.93)*(.86+.2*n),s*uSnow); }`;

export function groundUniforms(track, tex) {
  const P = PALETTES[track.def.env], k = track.def.kerb;
  return { uTex: { value: tex }, uG1: { value: col(P.g1) }, uG2: { value: col(P.g2) }, uDirt: { value: col(P.dirt) }, uGravel: { value: col(P.gravel) }, uTurf: { value: col(P.turf) }, uKA: { value: col(k[0]) }, uKB: { value: col(k[1]) }, uDesert: { value: track.def.env === 'desert' ? 1 : 0 }, uL: { value: track.L }, uAsph: { value: .1 * track.def.tarmac }, uSSR: G.uSSR || (G.uSSR = { value: 1 }), uPitA: { value: new THREE.Vector4(track.pit.wall0, track.pit.wall1, track.pit.off, 0) }, uSpk: { value: 1 } };
}

/** The whole drivable corridor (asphalt, kerbs, run-off, verges) as one chunked mesh; surface detail is resolved per pixel. */
export function buildGround(track, tex) {
  const T = track, N = T.N, U = groundUniforms(T, tex), grp = new THREE.Group();
  const mat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), {
    vPars: 'attribute vec4 aA; attribute vec4 aB; attribute vec3 aC; varying vec4 vA; varying vec4 vB; varying vec3 vC;\n',
    vPos: 'vA=aA; vB=aB; vC=aC;',
    fPars: TEX + `uniform float uL,uAsph,uSSR; uniform vec4 uPitA; varying vec4 vA; varying vec4 vB; varying vec3 vC; float gMask; vec2 gN; float gSpec; float gWet;
    float ln(float x,float c,float w,float aa){ return smoothstep(w*.5+aa,w*.5-aa,abs(x-c)); }` + GRASS,
    fColor: `{
      float d=vA.x, s=vA.y, e=d>=0.?d-vA.z:-d-vA.w, kerb=vB.y, dist=length(vWP-cameraPosition), far=smoothstep(20.,160.,dist), aa=max(fwidth(d),.002), as=max(fwidth(s),.002);
      vec4 big=texture(uTex,vec3(vWP.xz*.0043,4.)), mid=texture(uTex,vec3(vWP.zx*.037,4.)); float edgeN=(mid.b-.5)*.5+(mid.g-.5)*.8; vec2 nn=vec2(0.); vec3 c; float wetK=1., rough=1.; gSpec=.04;
      vec4 a1=texture(uTex,vec3(vWP.xz*.43,0.)); vec4 a2=texture(uTex,vec3(vec2(d,s*.25)*.061,0.));
      vec3 asp=vec3(uAsph)*vec3(1.,1.,1.03)*(.52+.78*a1.b+.25*(a2.b-.4))*(.86+.3*big.r); vec2 aN=(a1.rg-.5)*1.15*(1.-far);
      float road=smoothstep(aa,-aa,e), line=exp(-pow((d-vB.x)/2.1,2.));
      if(e<aa*2.){ // racing surface
        float rub=line*(.40+.25*mid.g)*(1.-.3*uWet); c=asp*(1.-rub*.62); float seam=ln(d,(vA.z-vA.w)*.5+.15,.05,aa)*(1.-far); c*=1.-.35*seam; float patchy=step(.63,texture(uTex,vec3(vec2(floor(s/23.),floor(d/4.))*.137,4.)).a); c*=1.-.12*patchy*(1.-line);
        float marb=smoothstep(.35,.0,line)*smoothstep(.62,.8,texture(uTex,vec3(vWP.xz*.9,4.)).a)*.10*(1.-far)*(1.-uWet); c+=marb*.0-marb*c*.6;
        nn=aN*(1.-line*.45); gSpec=.05+.07*line;
        vec3 paint=vec3(.72); float w=0.; w=max(w,ln(e,-.11,.16,aa)); // edge lines
        float q=s>uL*.5?s-uL:s; // start line and grid boxes
        if(q>-190.&&q<6.){ float chk=step(.5,fract(d*.5))==step(.5,fract(q*.5+.25))?1.:0.; float band=smoothstep(as,-as,abs(q-.0)-1.); vec3 ck=mix(vec3(.03),paint,chk); c=mix(c,ck,band*.92);
          for(int sd=0;sd<2;sd++){ float side=sd==0?1.:-1., o=sd==0?0.:8., cx=side*3.3; float g=-q-7.-o, id=floor(g/16.); if(g>-1.&&id<11.){ float f=g-max(id,0.)*16.; float bx=abs(d-cx); float bar=smoothstep(as,-as,abs(f-.0)-.09)*smoothstep(aa,-aa,bx-1.35); float leg=smoothstep(aa,-aa,abs(bx-1.35)-.07)*smoothstep(as,-as,abs(f-.45)-.5); w=max(w,max(bar,leg)); } } }
        w*=.72+.4*a1.b-.25*line; c=mix(c,paint,clamp(w,0.,1.)*(1.-.35*(1.-a2.b))); wetK=mix(1.,.75,w); }
      else {
        vec2 gn; vec3 gr=grassCol(vWP,gn,far); float eK=e+edgeN*.12; float inK=step(.32,kerb)*smoothstep(aa,-aa,e-${KERB_W.toFixed(2)});
        float wg=vC.x, wt=vC.y, wp=vC.z; vec3 rc=gr; vec2 rn=gn; float isT=step(.5,wt+wp+(mid.g-.5)*.1), isG=step(.5,wg+(mid.g-.5)*.25);
        // mown stripes
        rc*=uDesert>.5?1.:1.+.10*(smoothstep(-.1,.1,sin(s*.42))-.5)*(1.-uSnow);
        if(isT>.5){ rc=asp*(1.12+.1*mid.r); rn=aN; gSpec=.04; if(wp<.5){ rc=mix(rc,uTurf*(.35+.5*a1.b),smoothstep(aa,-aa,abs(e-2.2)-.55)*step(.32,kerb)*.85); }
          else { float w=0.; float pe=e; w=max(w,ln(pe,3.95,.14,aa)); w=max(w,ln(pe,uPitA.z-1.6,.14,aa)); float q=s>uL*.5?s-uL:s; float inb=step(uPitA.x+10.,q)*step(q,uPitA.y-10.); float f=fract((q-uPitA.x-10.)/11.5); w=max(w,inb*smoothstep(aa,-aa,abs(pe-uPitA.z-.6)-2.)*smoothstep(as,-as,abs(f*11.5-5.75)-.07)); w=max(w,inb*ln(pe,uPitA.z+2.6,.1,aa)*step(.25,f)*step(f,.8)); rc=mix(rc,vec3(.7),w*.8*(.6+.5*a1.b)); wetK=.9; } }
        else if(isG>.5){ float x=e-3.2+edgeN*.5; vec4 gv=texture(uTex,vec3(vWP.xz*.62,2.)); vec4 g2=texture(uTex,vec3(vWP.zx*.13,2.)); vec3 gc=uGravel*(.25+.9*gv.b)*(.8+.4*mid.r)*(.9+.12*sin(s*2.4+mid.g*3.)*(1.-far)); if(x>0.){ rc=gc; rn=(gv.rg-.5)*2.4*(1.-far)+vec2(0.,cos(s*2.4+mid.g*3.)*.12); wetK=.35; } else { rc=mix(asp*1.12,gc,smoothstep(-.5,0.,x)*.5*mid.b*1.6); rn=aN; } }
        else { wetK=.25; }
        rc*=1.-.28*smoothstep(.9,0.,e)*(1.-isT);
        if(inK>.0){ float st=smoothstep(-as*.5,as*.5,abs(fract(s/3.2)-.5)-.25+0.*as); vec3 kc=mix(uKA,uKB,clamp(st,0.,1.))*(.55+.5*a1.b)*(1.-.35*smoothstep(.55,.0,e)*(.5+mid.g)); float sw=fract(s/.8); rn=mix(aN*.6,vec2(0.,(sw-.5)*.35*(1.-far)),.6); rc=kc; wetK=.8; gSpec=.06; }
        c=rc; nn=rn; }
      c=snowMix(c,vWP,1.,e<0.?smoothstep(.5,.05,line)*.75:.98);
      // water
      float dry=1.-uLine*line, w=uWet*dry*wetK; float pud=smoothstep(.60-.24*w,.72-.16*w,big.g*.55+mid.r*.35+(1.-a1.a)*.12)*smoothstep(.22,.6,w)*wetK*(1.-uSnow*.8);
      if(e<0.) pud=max(pud,smoothstep(.62,.8,1.-abs(d)*0.-smoothstep(0.,1.2,-e))*smoothstep(.4,.8,w)*step(.45,big.r)*.8);
      c*=mix(1.,.42,smoothstep(0.,.45,w)*(wetK>.5?1.:.7)); c=mix(c,c*.6+vec3(.004,.0045,.005),pud); nn*=1.-.45*smoothstep(0.,.8,w); nn=mix(nn,vec2(0.),pud*.95);
      if(uRain>.02&&w>.1&&dist<34.){ vec2 rp=vWP.xz*2.6; vec2 ic=floor(rp), fc=fract(rp)-.5; float h=fract(sin(dot(ic,vec2(12.9898,78.233)))*43758.5453), tt=fract(uTime*1.7+h), r=length(fc-(h-.5)*.4); float ring=sin((r-tt*.55)*34.)*smoothstep(.10,.0,abs(r-tt*.5))*(1.-tt); nn+=normalize(fc+1e-4)*ring*.55*step(h,uRain*1.1)*(1.-dist/34.)*max(pud,.35*w); }
      c*=mix(1.,mix(1.,.34,smoothstep(3.,26.,e)),uNight); gWet=max(w*.55,pud); gMask=clamp(w*(.46+.16*mid.g)+pud*.62,0.,.98)*step(.05,w); gN=nn; diffuseColor.rgb=c; }`,
    fNormal: `normal=normalize(normal+(viewMatrix*vec4(gN.x,0.,gN.y,0.)).xyz*.42);`,
    fLight: `{ vec3 V=normalize(cameraPosition-vWP); vec3 Nw=normalize(vec3(gN.x*.35,1.,gN.y*.35)); vec3 H=normalize(V+uSun); float lum=dot(reflectedLight.directDiffuse,vec3(.333))/max(dot(diffuseColor.rgb,vec3(.333)),1e-3); float nh=max(dot(Nw,H),0.), nv=max(dot(Nw,V),0.); float fr=pow(1.-nv,5.); float p=mix(14.,260.,gWet); outgoingLight+=uSunCol*lum*pow(nh,p)*(gSpec*(.6+3.*fr)+gWet*1.6*(p/60.))*.55; outgoingLight+=uSky*fr*.18*(1.-gMask*uSSR); if(uSSR<.5) outgoingLight+=uFogA*gMask*(.05+.95*fr); }`,
    fOut: `gl_FragColor.a=1.-gMask*uSSR;`,
  }, U);
  // lateral stations
  const stations = i => { const l = [], w = T.wL[i], W = T.wR[i], a = T.outL[i] - w, b = T.outR[i] - W; const f = (e, m) => [0, .35, KERB_W, KERB_W + .35, 3.05, 3.05 + (m - 3.05) * .45, m][e]; for (let k = 6; k >= 0; k--) l.push(w + Math.min(f(k, Math.max(a, 3.3)), Math.max(a, 3.3) - (6 - k) * .02)); l.push(w * .33, -W * .33); for (let k = 0; k <= 6; k++) l.push(-W - Math.min(f(k, Math.max(b, 3.3)), Math.max(b, 3.3) - (6 - k) * .02)); return l; };
  const M = 16, CH = 56, wt = t => [t === SURF.GRAVEL ? 1 : 0, t === SURF.TARMAC ? 1 : 0, t === SURF.PIT ? 1 : 0];
  for (let c0 = 0; c0 < N; c0 += CH) {
    const n = Math.min(CH, N - c0) + 1, P = new Float32Array(n * M * 3), Nn = new Float32Array(n * M * 3), A = new Float32Array(n * M * 4), B = new Float32Array(n * M * 4), Cc = new Float32Array(n * M * 3), I = [];
    for (let r = 0; r < n; r++) {
      const i = (c0 + r) % N, st = stations(i), lx = T.tz[i], lz = -T.tx[i], s = (c0 + r) * T.ds;
      for (let m = 0; m < M; m++) {
        const d = st[m], q = r * M + m, h = T.height(i, d), left = d >= 0, h2 = T.height(i, d + (left ? -.4 : .4)), sl = (h - h2) / .4 * (left ? 1 : -1);
        P.set([T.x[i] + lx * d, h, T.z[i] + lz * d], q * 3); const v = new THREE.Vector3(-lx * sl - T.tx[i] * T.grade[i], 1, -lz * sl - T.tz[i] * T.grade[i]).normalize(); Nn.set([v.x, v.y, v.z], q * 3);
        A.set([d, s, T.wL[i], T.wR[i]], q * 4); B.set([T.line.n[i], left ? T.kerbL[i] : T.kerbR[i], 0, 0], q * 4); Cc.set(wt((left ? T.runL : T.runR)[i]), q * 3);
        if (r < n - 1 && m < M - 1) { const a = q, b = q + 1, c = q + M, e = c + 1; I.push(a, b, c, b, e, c); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.BufferAttribute(B, 4)); g.setAttribute('aC', new THREE.BufferAttribute(Cc, 3)); g.setIndex(I); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; grp.add(mesh);
  }
  grp.name = 'ground'; return { group: grp, mat, U };
}

/** Continuous open-terrain height, blended from nearby track elevation plus hills. */
export function makeTerrainFn(T) {
  const step = 10, pts = []; for (let i = 0; i < T.N; i += step) pts.push(T.x[i], T.z[i], T.y[i]);
  const { hills, hillScale, env } = T.def, seed = T.id.length * 13.7; let cx = 0, cz = 0; for (let i = 0; i < pts.length; i += 3) { cx += pts[i]; cz += pts[i + 1]; } cx /= pts.length / 3; cz /= pts.length / 3;
  return (x, z) => {
    let w = 0, h = 0, md = 1e12; for (let i = 0; i < pts.length; i += 3) { const dx = pts[i] - x, dz = pts[i + 1] - z, q = dx * dx + dz * dz; if (q < md) md = q; const k = 1 / ((q + 350) * (q + 350)); w += k; h += k * pts[i + 2]; }
    const D = Math.sqrt(md), f = smooth(45, 520, D), g = smooth(300, 1900, D);
    let n = (fbm2(x / hillScale + seed, z / hillScale - seed, 5) - .42) * 2; const base = h / w;
    let y = base + f * hills * (n + .25) + (fbm2(x / 46, z / 46, 3) - .5) * 2.2 * smooth(30, 90, D);
    if (env === 'alpine') { const m = fbm2(x / 1500 + 5, z / 1500, 5); y += g * (90 + 900 * Math.pow(Math.max(0, m - .25), 1.25)); } else if (env === 'forest') y += g * 60 * (n + .7); return y;
  };
}

export function buildTerrain(track, U, hf, quality) {
  const T = track; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
  const mg = 700; x0 -= mg; x1 += mg; z0 -= mg; z1 += mg; const cell = 15, nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const mat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), {
    fPars: TEX + 'vec2 gN; uniform float uForest;\n' + GRASS,
    fColor: `{ float dist=length(vWP-cameraPosition), far=smoothstep(30.,200.,dist); vec3 c=grassCol(vWP,gN,far); vec3 fn=normalize(cross(dFdx(vWP),dFdy(vWP))); float up=abs(fn.y); vec4 n=texture(uTex,vec3(vWP.xz*.0021,4.));
      if(uForest>.0){ float f=smoothstep(.42,.6,n.r+.12*(n.b-.5)); vec3 fc=vec3(.012,.026,.011)*(.6+1.5*texture(uTex,vec3(vWP.xz*.03,4.)).b)*(1.+.8*texture(uTex,vec3(vWP.xz*.0074,4.)).g); c=mix(c,fc,smoothstep(260.,520.,dist)*max(f,step(.99,uForest)*.8)); }
      if(uForest>1.5){ float rk=smoothstep(.84,.62,up+.1*(n.g-.5)); c=mix(c,vec3(.17,.165,.16)*(.6+.9*n.b),rk); float sn=smoothstep(300.,560.,vWP.y+260.*(n.r-.5)+90.*(n.b-.5)+up*120.-60.); c=mix(c,vec3(.78,.83,.92),sn*smoothstep(.35,.65,up)); }
      c=snowMix(c,vWP,up,1.); c*=mix(1.,.62,uWet)*mix(1.,mix(.30,.075,smoothstep(20.,320.,dist)),uNight); diffuseColor.rgb=c; }`,
    fNormal: `normal=normalize(normal+(viewMatrix*vec4(gN.x,0.,gN.y,0.)).xyz*.4);`,
  }, { ...U, uForest: { value: { forest: 1, park: .6, airfield: .3, alpine: 2, desert: 0 }[T.def.env] } });
  const grp = new THREE.Group(); grp.name = 'terrain';
  const H = new Float32Array((nx + 1) * (nz + 1)); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell; let y = hf(x, z); const q = T.nearest(x, z, 95);
    if (q.i >= 0) { const k = q.i, left = (x - T.x[k]) * T.tz[k] - (z - T.z[k]) * T.tx[k] >= 0, B = left ? T.skL[k] : T.skR[k]; if (q.d < B + cell * 1.0) y = Math.min(y, T.height(k, (left ? 1 : -1) * Math.min(q.d, left ? T.outL[k] : T.outR[k]))) - lerp(4.5, .5, smooth(B - 14, B + cell, q.d)); }
    H[j * (nx + 1) + i] = y;
  }
  const CH = 24; for (let a = 0; a < nz; a += CH) for (let b = 0; b < nx; b += CH) {
    const w = Math.min(CH, nx - b), h = Math.min(CH, nz - a), P = [], I = []; for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { P.push(x0 + (b + i) * cell, H[(a + j) * (nx + 1) + b + i], z0 + (a + j) * cell); if (i < w && j < h) { const q = j * (w + 1) + i; I.push(q, q + w + 1, q + 1, q + 1, q + w + 1, q + w + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const Nn = []; for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const I0 = clamp(b + i, 1, nx - 1), J0 = clamp(a + j, 1, nz - 1), f = (p, q) => H[q * (nx + 1) + p]; const v = new THREE.Vector3(f(I0 - 1, J0) - f(I0 + 1, J0), 2 * cell, f(I0, J0 - 1) - f(I0, J0 + 1)).normalize(); Nn.push(v.x, v.y, v.z); }
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; grp.add(m);
  }
  // embankments joining the corridor to open terrain
  const sk = (sgn, out, lim) => {
    const CH2 = 90; for (let c = 0; c < T.N; c += CH2) {
      const n = Math.min(CH2, T.N - c) + 1, P = [], I = []; for (let r = 0; r < n; r++) {
        const i = (c + r) % T.N, lx = T.tz[i] * sgn, lz = -T.tx[i] * sgn, o = out[i], L = lim[i], y0 = T.height(i, sgn * o);
        for (let k = 0; k < 4; k++) { const f = k / 3, d = lerp(o - .3, L, f), x = T.x[i] + lx * d, z = T.z[i] + lz * d; P.push(x, lerp(y0 - .02, hf(x, z), f * f * (3 - 2 * f)), z); if (r < n - 1 && k < 3) { const a = r * 4 + k, b = a + 1, e = a + 4, g = e + 1; sgn > 0 ? I.push(a, e, b, b, e, g) : I.push(a, b, e, b, g, e); } }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; grp.add(m);
    }
  };
  sk(1, T.outL, T.skL); sk(-1, T.outR, T.skR);
  // distant ring of hills
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R0 = Math.hypot(x1 - x0, z1 - z0) / 2, seg = 256, rings = Array.from({ length: 24 }, (_, i) => .86 + 4.0 * Math.pow(i / 23, 1.35)), P = [], I = [], env = T.def.env, amp = { forest: 210, park: 60, airfield: 45, alpine: 1500, desert: 90 }[env];
  rings.forEach((r, a) => { for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, x = cx + Math.cos(t) * R0 * r, z = cz + Math.sin(t) * R0 * r, u = Math.cos(t) * r, v = Math.sin(t) * r; let y; if (a === 0) y = hf(x, z) - 25; else { const n = fbm2(u * 2.1 + 31, v * 2.1 + 17, 5), W = env === 'alpine' ? 1.25 * smooth(1.0, 3.1, r) * (1 - .35 * smooth(3.6, 4.86, r)) : 1.35 * smooth(.9, 2.8, r) * (1 - .3 * smooth(3.6, 4.86, r)); if (env === 'alpine') { const rd = (f, o, p) => Math.pow(1 - Math.abs(noise2(u * f + o, v * f + o * .7) * 2 - 1), p), wx2 = (fbm2(u * 1.3 + 4, v * 1.3 + 8, 2) - .5) * .5; const h = .52 * Math.pow(1 - Math.abs(noise2((u + wx2) * 1.05 + 9, (v - wx2) * 1.05 + 3) * 2 - 1), 1.35) + .27 * rd(2.3, 5, 1.4) + .13 * rd(4.9, 11, 1.3) + .055 * rd(10.3, 17, 1.2) + .03 * rd(21, 23, 1.1); y = hf(x, z) + amp * .78 * Math.max(0, h - .22) * W * (.62 + .76 * n); } else y = hf(x, z) + amp * Math.max(0, n - .22) * W; } P.push(x, y, z); if (a < rings.length - 1 && i < seg) { const q = a * (seg + 1) + i; I.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const far = new THREE.Mesh(g, mat); far.matrixAutoUpdate = false; far.frustumCulled = false; grp.add(far);
  return { group: grp, mat, bounds: { x0, x1, z0, z1, cx, cz, R0 } };
}
