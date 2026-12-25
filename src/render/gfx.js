import * as THREE from 'three';
/** Uniforms shared by every material in the world. */
export const G = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1, 0, 0) }, uGust: { value: 1 }, uWet: { value: 0 }, uLine: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 },
  uSun: { value: new THREE.Vector3(.4, .7, .3) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uFogA: { value: new THREE.Color(.6, .7, .8) }, uFogB: { value: new THREE.Color(.9, .85, .8) }, uFog: { value: .00012 }, uFogH: { value: 0 },
  uNight: { value: 0 }, uFlash: { value: 0 }, uSky: { value: new THREE.Color(.5, .6, .8) },
};
export const FOG_GLSL = `
vec3 gFog(vec3 c, vec3 wp){ vec3 r=wp-cameraPosition; float d=length(r); r/=max(d,1e-3); float h=exp(-max(0.,(wp.y+cameraPosition.y)*.5-uFogH)*.006); float f=1.-exp(-pow(d*uFog*h,1.25)); float s=max(dot(r,uSun),0.); vec3 fc=mix(uFogA,uFogB,pow(s,6.)*.85); return mix(c,fc*(1.+uFlash),f); }`;
const FOG_U = 'uniform vec3 uFogA,uFogB,uSun; uniform float uFog,uFogH,uFlash;\n';

// --- two shadow cascades, applied to every lit material -----------------------------------------------------
const C = THREE.ShaderChunk;
C.shadowmap_pars_fragment += `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
float gTap(sampler2DShadow m, vec3 c, float t){ return (texture(m,vec3(c.xy+vec2(-.4,-1.1)*t,c.z))+texture(m,vec3(c.xy+vec2(1.1,-.4)*t,c.z))+texture(m,vec3(c.xy+vec2(.4,1.1)*t,c.z))+texture(m,vec3(c.xy+vec2(-1.1,.4)*t,c.z)))*.25; }
float gShadow(){
  vec3 a=vDirectionalShadowCoord[0].xyz; vec2 ea=abs(a.xy-.5);
  #if NUM_DIR_LIGHT_SHADOWS > 1
  if(max(ea.x,ea.y)<.485&&a.z<1.) return gTap(directionalShadowMap[0],vec3(a.xy,a.z+directionalLightShadows[0].shadowBias),1./directionalLightShadows[0].shadowMapSize.x);
  vec3 b=vDirectionalShadowCoord[1].xyz; vec2 eb=abs(b.xy-.5); float e=max(eb.x,eb.y); if(e>=.5||b.z>=1.) return 1.;
  return mix(gTap(directionalShadowMap[1],vec3(b.xy,b.z+directionalLightShadows[1].shadowBias),1./directionalLightShadows[1].shadowMapSize.x),1.,smoothstep(.4,.5,e));
  #else
  float e=max(ea.x,ea.y); if(e>=.5||a.z>=1.) return 1.;
  return mix(gTap(directionalShadowMap[0],vec3(a.xy,a.z+directionalLightShadows[0].shadowBias),1./directionalLightShadows[0].shadowMapSize.x),1.,smoothstep(.4,.5,e));
  #endif
}
#endif`;
{
  const src = C.lights_fragment_begin, a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < 0) console.error('light chunk layout changed');
  C.lights_fragment_begin = src.slice(0, a) + `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  getDirectionalLightInfo( directionalLights[0], directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
  if(receiveShadow) directLight.color *= gShadow();
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
` + src.slice(b);
}

/**
 * Adds world position, shared uniforms, height fog and optional GLSL hooks to a built-in material.
 * hooks: vPars, vPos (edit `transformed`), vEnd, fPars, fColor, fNormal, fRough, fLight, fOut
 */
export function patch(mat, hooks = {}, uniforms = {}) {
  mat.userData.own = uniforms;
  mat.onBeforeCompile = sh => {
    for (const k in G) sh.uniforms[k] = G[k]; for (const k in uniforms) sh.uniforms[k] = uniforms[k];
    const GU = 'uniform float uTime,uGust,uWet,uLine,uRain,uSnow,uNight; uniform vec3 uWind,uSunCol,uSky;\n';
    let v = sh.vertexShader, f = sh.fragmentShader; const rep = (s, k, t) => { if (!s.includes(k)) console.warn('missing chunk', k); return s.replace(k, t); };
    v = GU + FOG_U.replace('uniform vec3 uFogA,uFogB,uSun; uniform float uFog,uFogH,uFlash;', '') + 'varying vec3 vWP;\n' + (hooks.vPars || '') + v;
    v = rep(v, '#include <begin_vertex>', '#include <begin_vertex>\n' + (hooks.vPos || ''));
    v = rep(v, '#include <project_vertex>', `#include <project_vertex>
      { vec4 q=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        q=instanceMatrix*q;
      #endif
      vWP=(modelMatrix*q).xyz; }\n` + (hooks.vEnd || ''));
    f = GU + FOG_U + 'varying vec3 vWP;\n' + FOG_GLSL + '\n' + (hooks.fPars || '') + '\n' + f;
    if (hooks.fColor) f = rep(f, '#include <map_fragment>', '#include <map_fragment>\n' + hooks.fColor);
    if (hooks.fAfterColor) f = rep(f, '#include <color_fragment>', '#include <color_fragment>\n' + hooks.fAfterColor);
    if (hooks.fRough) f = rep(f, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + hooks.fRough);
    if (hooks.fNormal) f = rep(f, '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + hooks.fNormal);
    if (hooks.fEmis) f = rep(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + hooks.fEmis);
    if (hooks.fMat) f = rep(f, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + hooks.fMat);
    if (hooks.fLit) f = rep(f, '#include <aomap_fragment>', '#include <aomap_fragment>\n' + hooks.fLit);
    f = rep(f, '#include <opaque_fragment>', (hooks.fLight || '') + '\n#include <opaque_fragment>\ngl_FragColor.rgb=gFog(gl_FragColor.rgb,vWP);\n' + (hooks.fOut || ''));
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => JSON.stringify(hooks); return mat;
}

/** Fullscreen pass helper. */
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {
  constructor(frag, uniforms = {}, opt = {}) {
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'precision highp float; precision highp sampler3D; in vec2 vUv; layout(location=0) out vec4 o;\n' + frag, ...opt });
    this.u = this.mat.uniforms; this.scene = new THREE.Scene(); const m = new THREE.Mesh(tri, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  warm(r) { r.compile(this.scene, cam); return this; } // starts compiling in the background
  render(r, target, layer) { const old = r.autoClear; r.autoClear = false; r.setRenderTarget(target || null, layer); r.render(this.scene, cam); r.autoClear = old; }
}

const NOISE = `
uint h1(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
float hs(ivec3 p,int s){ return float(h1(uint(p.x)+h1(uint(p.y)+h1(uint(p.z)+uint(s)*7919u))))/4294967295.; }
float vn(vec2 p,int per,int s){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); ivec2 a=((i%per)+per)%per,b=(a+1)%per; return mix(mix(hs(ivec3(a,0),s),hs(ivec3(b.x,a.y,0),s),f.x),mix(hs(ivec3(a.x,b.y,0),s),hs(ivec3(b,0),s),f.x),f.y); }
float fb(vec2 uv,int per,int oct,int s){ float a=.5,v=0.,n=0.; for(int i=0;i<oct;i++){ v+=a*vn(uv*float(per),per,s+i); n+=a; a*=.55; per*=2; } return v/n; }
vec2 wr(vec2 uv,int per,int s){ vec2 p=uv*float(per); ivec2 i=ivec2(floor(p)); vec2 f=fract(p); float d=9.,e=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 c=((i+ivec2(x,y))%per+per)%per; vec2 o=vec2(hs(ivec3(c,1),s),hs(ivec3(c,2),s)); float q=length(vec2(x,y)+o-f); if(q<d){e=d;d=q;}else if(q<e)e=q; } return vec2(d,e-d); }`;

/** Tiling ground detail, generated on the GPU: layer 0 asphalt, 1 grass, 2 gravel, 3 sand/dirt, 4 noise RGBA. RG = normal xz, B = albedo detail, A = height. */
export function makeGroundTextures(renderer, size = 1024) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, 5, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // Heights first, slopes second, each surface its own small program: one big program took Windows 17 seconds to compile.
  const H = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const hgt = [ // each returns height, albedo
    `vec2 w=wr(uv,150,3), w2=wr(uv,70,9); float st=1.-smoothstep(.15,.62,w.x); float st2=1.-smoothstep(.1,.5,w2.x); float n=fb(uv,16,5,5); float crack=smoothstep(.02,.0,wr(uv+.02*vec2(fb(uv,12,3,1),fb(uv,12,3,2)),4,31).y)*smoothstep(.62,.82,fb(uv,5,2,77)); float h=st*.55+st2*.08+n*.12-crack*.5; float a=.42+.3*hs(ivec3(ivec2(floor(uv*150.)),0),4)*st+.3*(n-.5)+.05*st2*(vn(uv*70.,70,8))+.16*(hs(ivec3(ivec2(floor(uv*340.)),3),12)-.5)-crack*.22; return vec2(h,a);`,
    `float b=0.; for(int k=0;k<4;k++){ float fk=float(k); vec2 q=uv; q+=.012*vec2(fb(uv,18,3,20+k),fb(uv,18,3,30+k)); b=max(b,vn(q*vec2(k%2==0?190.:46.,k%2==0?46.:190.),k%2==0?190:190,40+k)*(.7+.3*fb(uv,30,2,k))); } float n=fb(uv,8,5,6); return vec2(b*.8+n*.4,.28+.55*b*b+.4*(n-.5));`,
    `vec2 w=wr(uv,60,3), w2=wr(uv,120,7); float r=sqrt(max(0.,1.-w.x*w.x*1.7)), r2=sqrt(max(0.,1.-w2.x*w2.x*1.9)); float h=max(r,r2*.6); float t=hs(ivec3(ivec2(floor(uv*60.+.5)),0),9); return vec2(h,.25+.5*h*(.6+.6*fb(uv,50,3,11))+.12*t);`,
    `float n=fb(uv,24,6,3), r=.5+.5*sin((uv.y*22.+fb(uv,4,3,8)*2.2)*6.2832); return vec2(n*.8+r*.25,.5+.45*(n-.5)+.05*r);`,
  ].map(b => new Pass(NOISE + 'vec2 hgt(vec2 uv){ ' + b + ' } void main(){ o=vec4(hgt(vUv),0.,1.); }'));
  const mix = new Pass('uniform sampler2D uH; uniform float uK; void main(){ ivec2 p=ivec2(gl_FragCoord.xy), z=textureSize(uH,0); vec2 c=texelFetch(uH,p,0).xy; float x=texelFetch(uH,ivec2((p.x+1)%z.x,p.y),0).x-c.x, y=texelFetch(uH,ivec2(p.x,(p.y+1)%z.y),0).x-c.x; vec2 n=clamp(vec2(-x,-y)*uK,-1.,1.); o=vec4(n*.5+.5,clamp(c.y,0.,1.),clamp(c.x,0.,1.)); }', { uH: { value: H.texture }, uK: { value: 1.6 } });
  const extra = new Pass(NOISE + 'void main(){ o=vec4(fb(vUv,6,6,1),fb(vUv,10,5,50),fb(vUv,32,4,90),vn(vUv*256.,256,130)); }'), all = [...hgt, mix, extra]; for (const q of all) q.warm(renderer);
  rt.texture.free = () => rt.dispose(); rt.texture.finish = () => { hgt.forEach((q, i) => { q.render(renderer, H); mix.u.uK.value = i === 0 ? 1.6 : i === 2 ? 2.2 : 1.8; mix.render(renderer, rt, i); }); extra.render(renderer, rt, 4);
  renderer.setRenderTarget(null); H.dispose(); for (const q of all) q.mat.dispose(); }; return rt.texture; // call finish() before the first picture
}
export { NOISE };
