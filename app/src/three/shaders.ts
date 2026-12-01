// GLSL для сцены поля. Рельеф и маршрут дрона продублированы в field.ts, держать в паре.

export const TERRAIN_GLSL = /* glsl */ `
float terrain(vec2 p){
  return 0.18*sin(p.x*0.35+1.0)*cos(p.y*0.3) + 0.1*sin(p.y*0.7+p.x*0.2);
}`;

// Облако капель: каждая капля живёт uLife секунд, рождается в точке выпуска
// (сплошная обработка: на змейке дрона; DriftWise: наветренно от очага),
// оседает со скоростью по своему диаметру и сносится ветром. Цвет капли задаёт исход (uColA мимо, uColB в цель).
export const SPRAY_VERT = /* glsl */ `
uniform float uTime, uLife, uWind, uMix, uK, uH, uDwell, uN, uRows, uPathT, uPixel;
uniform vec2 uDir;
uniform vec4 uPath;
uniform vec3 uHot[8];
attribute float aSeed, aSize, aSwitch, aIdx;
attribute vec2 aJit;
varying float vAlpha;
varying float vTgt;
${TERRAIN_GLSL}
vec2 pathPos(float s){
  float r = floor(s*uRows);
  float f = fract(s*uRows);
  float x = mod(r, 2.0) < 0.5 ? mix(uPath.x, uPath.y, f) : mix(uPath.y, uPath.x, f);
  float z = mix(uPath.z, uPath.w, (r + 0.5) / uRows);
  return vec2(x, z);
}
void main(){
  float age = fract(uTime / uLife + aSeed);
  float t = age * uLife;
  float birth = uTime - t;
  float tgt = step(aSwitch, uMix);
  float vs = mix(0.22, 1.1, aSize*aSize);
  vec2 src;
  float h;
  float alive = 1.0;
  if (tgt > 0.5) {
    vec3 hs = uHot[int(aIdx)];
    vec2 target = hs.xy + aJit * hs.z * 0.8;
    src = target - uDir * uWind * uK * (uH / 0.55);
    h = uH;
    float cyc = birth / uDwell;
    float act = mod(floor(cyc), uN);
    alive = (abs(act - aIdx) < 0.5 && fract(cyc) > 0.3) ? 1.0 : 0.0;
  } else {
    src = pathPos(fract(birth / uPathT)) + aJit * 0.45;
    h = uH * 1.3;
    vs *= 0.55;
    // сплошная обработка: облако реже, чтобы читался снос к пасеке, а не сплошной туман
    alive = step(0.38, fract(aSeed * 17.31));
  }
  float tf = h / vs;
  float ta = min(t, tf);
  vec2 turb = vec2(sin(aSeed*91.0 + t*1.3), cos(aSeed*57.0 + t*1.1)) * 0.07 * ta;
  vec2 xz = src + uDir * uWind * uK * ta + turb;
  float y = terrain(xz) + 0.55 + max(h - vs*t, 0.0);
  vec4 mv = modelViewMatrix * vec4(xz.x, y, xz.y, 1.0);
  gl_Position = projectionMatrix * mv;
  float fadeIn = smoothstep(0.0, 0.25, t);
  float landed = 1.0 - smoothstep(tf, tf + 1.6, t);
  float tail = 1.0 - smoothstep(uLife*0.8, uLife, t);
  vAlpha = fadeIn * landed * tail * alive;
  // цвет по исходу: где капля осядет. На очаге зелёная (в цель), за его границей коралловая (мимо).
  vec2 land = src + uDir * uWind * uK * tf + vec2(sin(aSeed*91.0 + tf*1.3), cos(aSeed*57.0 + tf*1.1)) * 0.07 * tf;
  float hit = 0.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) < uN) {
      vec3 hs = uHot[i];
      hit = max(hit, step(distance(land, hs.xy), hs.z));
    }
  }
  vTgt = hit;
  // «мимо» рисуется кольцом, а не точкой: отличие видно и без цвета, поэтому кольцо чуть крупнее
  gl_PointSize = mix(2.2, 5.5, aSize) * mix(1.5, 1.0, hit) * uPixel * (20.0 / -mv.z);
}`;

export const SPRAY_FRAG = /* glsl */ `
uniform vec3 uColA, uColB;
uniform float uSpray;
varying float vAlpha;
varying float vTgt;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float disc = smoothstep(0.5, 0.0, d);
  float ring = smoothstep(0.5, 0.38, d) * smoothstep(0.16, 0.3, d) * 1.4;
  float a = mix(ring, disc, vTgt) * vAlpha * uSpray;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uColA, uColB, vTgt), a * 0.5);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Штрихи ветра: отрезки, которые плывут по направлению ветра и заворачиваются в коробке.
export const WIND_VERT = /* glsl */ `
uniform float uTime, uWind;
uniform vec2 uDir;
uniform vec3 uBox;
attribute vec3 aStart;
attribute float aEnd;
varying float vA;
void main(){
  vec2 d = uDir;
  vec2 p = aStart.xz + d * uWind * 0.45 * uTime;
  p = mod(p + uBox.xy, uBox.xy * 2.0) - uBox.xy;
  float len = 0.35 + uWind * 0.12;
  p -= d * len * aEnd;
  vec4 mv = modelViewMatrix * vec4(p.x, aStart.y, p.y, 1.0);
  gl_Position = projectionMatrix * mv;
  float edge = (1.0 - smoothstep(uBox.x*0.7, uBox.x, abs(p.x))) * (1.0 - smoothstep(uBox.y*0.7, uBox.y, abs(p.y)));
  vA = edge * (1.0 - aEnd * 0.9);
}`;

export const WIND_FRAG = /* glsl */ `
uniform vec3 uCol;
uniform float uOpacity;
varying float vA;
void main(){
  gl_FragColor = vec4(uCol, vA * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Пчёлы: точки кружат над ульями.
export const BEE_VERT = /* glsl */ `
uniform float uTime, uPixel;
attribute vec3 aHome;
attribute float aSeed;
${TERRAIN_GLSL}
void main(){
  float s = aSeed * 6.2831;
  float r = 0.25 + fract(aSeed*13.7) * 0.9;
  float w = 0.6 + fract(aSeed*7.3) * 1.4;
  vec2 xz = aHome.xz + vec2(cos(uTime*w + s), sin(uTime*w*1.3 + s)) * r;
  float y = terrain(xz) + 0.5 + 0.35 * sin(uTime*2.0 + s*3.0);
  vec4 mv = modelViewMatrix * vec4(xz.x, y, xz.y, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.6 * uPixel * (14.0 / -mv.z);
}`;

export const BEE_FRAG = /* glsl */ `
uniform vec3 uCol;
uniform float uOpacity;
void main(){
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  gl_FragColor = vec4(uCol, uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
