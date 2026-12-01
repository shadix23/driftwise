// Аврора-ветер hero: тонкие светящиеся ленты на прозрачном фоне, свой WebGL2 без зависимостей.
// API повторяет Aurora из React Bits (colorStops, speed, height, layers, paused), но код написан заново:
// файл не копия, поэтому ограничения MIT + Commons Clause на него не распространяются.
// Слой кладётся поверх 3D-канваса с mix-blend-mode: screen. tone 0..1 уводит ленты из зелёного в коралл.
import { useEffect, useRef } from 'react';

type Props = {
  colorStops?: [string, string, string];
  /** второй набор, к которому ведёт tone (кадры «мимо») */
  missStops?: [string, string, string];
  speed?: number;
  /** толщина лент в долях высоты */
  height?: number;
  layers?: number;
  paused?: boolean;
  /** 0 = colorStops, 1 = missStops */
  tone?: number;
  className?: string;
};

const VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime, uHeight, uLayers, uReveal, uTone;
uniform vec3 uA[3];
uniform vec3 uB[3];
out vec4 outColor;

vec3 perm(vec3 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = perm(perm(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m*m; m = m*m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
vec3 ramp(vec3 s[3], float x){
  return x < 0.5 ? mix(s[0], s[1], x * 2.0) : mix(s[1], s[2], (x - 0.5) * 2.0);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float t = uTime;
  vec3 acc = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    if (fi >= uLayers) break;
    // лента идёт сверху-слева вниз-вправо, как ветер, сносящий облако на очаг
    float base = 0.58 - fi * 0.13 - (uv.x - 0.55) * (0.55 + fi * 0.08);
    float n = snoise(vec2(uv.x * (1.1 + fi * 0.35) + t * 0.11 + fi * 7.1, fi * 3.3 + t * 0.05));
    float c = base + n * 0.09;
    float w = uHeight * (0.30 + 0.16 * fi) * (0.8 + 0.2 * snoise(vec2(uv.x * 1.6 - t * 0.07, fi)));
    float d = (uv.y - c) / max(w, 0.02);
    // ядро ленты плюс мягкий ореол
    float band = exp(-d * d * 3.2) + 0.16 * exp(-d * d * 0.4);
    // редкие мягкие лучи: ленты из нитей, а не сплошная завеса
    float rays = 0.8 + 0.2 * snoise(vec2(uv.x * 7.0 + fi * 13.0, t * 0.2 + fi));
    float lift = 0.75 + 0.25 * smoothstep(-1.0, 1.5, d);
    float edge = smoothstep(0.18, 0.5, uv.x) * (1.0 - smoothstep(0.9, 1.0, uv.x));
    float k = band * rays * lift * edge * (1.0 - fi * 0.28) * 0.85;
    vec3 col = mix(ramp(uA, clamp(uv.x * 1.15, 0.0, 1.0)), ramp(uB, clamp(uv.x * 1.15, 0.0, 1.0)), uTone);
    acc += col * k;
    alpha += k;
  }
  // проявление слева направо
  float rv = smoothstep(0.0, 0.25, uReveal * 1.25 - uv.x);
  acc *= rv; alpha *= rv;
  alpha = clamp(alpha, 0.0, 1.0);
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  outColor = vec4(clamp(acc * 0.9, 0.0, 1.0) + dither, alpha);
}`;

const hex = (h: string): [number, number, number] => {
  const v = parseInt(h.replace('#', ''), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

export default function Aurora({
  colorStops = ['#2B4FBF', '#2BF08A', '#2BF08A'],
  missStops = ['#2B4FBF', '#FF6B5B', '#FF6B5B'],
  speed = 0.4,
  height = 0.28,
  layers = 3,
  paused = false,
  tone = 0,
  className = '',
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ paused, tone, speed, height, layers });
  live.current = { paused, tone, speed, height, layers };

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const gl = cv.getContext('webgl2', { premultipliedAlpha: false, antialias: false, alpha: true });
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.warn(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = U('uRes'), uTime = U('uTime'), uHeight = U('uHeight'), uLayers = U('uLayers'), uReveal = U('uReveal'), uTone = U('uTone');
    gl.uniform3fv(U('uA'), colorStops.flatMap(hex));
    gl.uniform3fv(U('uB'), missStops.flatMap(hex));
    gl.clearColor(0, 0, 0, 0);

    // ленты размыты сами по себе, половинного разрешения хватает
    const resize = () => {
      const r = cv.getBoundingClientRect();
      const s = 0.5;
      cv.width = Math.max(1, Math.round(r.width * s));
      cv.height = Math.max(1, Math.round(r.height * s));
      gl.viewport(0, 0, cv.width, cv.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cv);

    let raf = 0;
    let last = performance.now();
    let t = 3;
    const born = performance.now();
    let toneNow = live.current.tone;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const L = live.current;
      if (L.paused || !visible) return; // в скрытой вкладке rAF и так стоит
      t += dt * L.speed;
      toneNow += (L.tone - toneNow) * Math.min(1, dt * 2.5);
      const reveal = Math.min(1, (now - born) / 1200);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, cv.width, cv.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uHeight, L.height);
      gl.uniform1f(uLayers, L.layers);
      gl.uniform1f(uReveal, 1 - Math.pow(1 - reveal, 3));
      gl.uniform1f(uTone, toneNow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      gl.deleteProgram(prog);
      gl.deleteBuffer(buf);
    };
    // цвета задаются один раз
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={canvas} aria-hidden className={className} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
