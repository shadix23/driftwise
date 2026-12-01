// GlobeScene: Земля из точек суши и реальный приземный ветер над Казахстаном и соседями.
// Поле ветра: Open-Meteo, реанализ ERA5, 10 м, 18.07.2025 14:00 по Алматы (цветение подсолнечника),
// сетка 2,5 градуса (public/landing/wind-kz.json). Частицы живут только внутри сетки и гаснут у её краёв.
// По прогрессу 0..1 камера чуть приближается к Северному Казахстану, где стоит демо-поле.
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Vignette, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import { cssColor } from './field';

export const TARGET = { lat: 54.78, lon: 69.05 };
const D2R = Math.PI / 180;

/** Широта и долгота в точку на сфере: lon = 0 смотрит на +z. */
export function toVec(lat: number, lon: number, r = 1, out = new THREE.Vector3()) {
  const la = lat * D2R;
  const lo = lon * D2R;
  return out.set(Math.cos(la) * Math.sin(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.cos(lo) * r);
}

export type WindGrid = { src: string; time: string; lat0: number; lon0: number; step: number; nlat: number; nlon: number; u: number[]; v: number[] };

/** Билинейная выборка ветра из сетки, м/с: u на восток, v на север. Вне сетки null. */
function sample(w: WindGrid, lat: number, lon: number): [number, number] | null {
  const fi = (lat - w.lat0) / w.step;
  const fj = (lon - w.lon0) / w.step;
  if (fi < 0 || fj < 0 || fi >= w.nlat - 1 || fj >= w.nlon - 1) return null;
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const a = fi - i;
  const b = fj - j;
  const k = i * w.nlon + j;
  const n = w.nlon;
  const mix = (f: number[]) => (f[k] * (1 - b) + f[k + 1] * b) * (1 - a) + (f[k + n] * (1 - b) + f[k + n + 1] * b) * a;
  return [mix(w.u), mix(w.v)];
}

/** Насколько точка внутри сетки: 0 у края, 1 в глубине (для мягкого края облака частиц). */
function inner(w: WindGrid, lat: number, lon: number) {
  const fi = (lat - w.lat0) / w.step;
  const fj = (lon - w.lon0) / w.step;
  const d = Math.min(fi, fj, w.nlat - 1 - fi, w.nlon - 1 - fj);
  return Math.min(1, Math.max(0, d / 3));
}

type GlobeData = { land: number[]; kz: number[]; border: number[][] };

const COL = {
  bg: cssColor('--color-bg', '#000412'),
  ocean: cssColor('--color-scene-ocean', '#0a1126'),
  land: new THREE.Color(cssColor('--color-scene-land', '#56647c')),
  kz: new THREE.Color(cssColor('--color-ink', '#e6eef2')),
  slow: new THREE.Color(cssColor('--color-ink-2', '#a9b6c6')),
  fast: new THREE.Color(cssColor('--color-ink', '#e6eef2')),
  target: cssColor('--color-hit', '#2bf08a'),
};

function Dots({ data }: { data: GlobeData }) {
  const [land, kz] = useMemo(() => {
    const mk = (arr: number[], r: number) => {
      const pos = new Float32Array((arr.length / 2) * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < arr.length; i += 2) {
        toVec(arr[i] / 10, arr[i + 1] / 10, r, v);
        pos.set([v.x, v.y, v.z], (i / 2) * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      return g;
    };
    return [mk(data.land, 1.001), mk(data.kz, 1.002)];
  }, [data]);
  const border = useMemo(() => {
    const pts: number[] = [];
    const v = new THREE.Vector3();
    data.border.forEach((ring) => {
      for (let i = 0; i + 3 < ring.length; i += 2) {
        toVec(ring[i], ring[i + 1], 1.003, v);
        pts.push(v.x, v.y, v.z);
        toVec(ring[i + 2], ring[i + 3], 1.003, v);
        pts.push(v.x, v.y, v.z);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [data]);
  return (
    <group>
      <points geometry={land}>
        <pointsMaterial color={COL.land} map={dotTex()} alphaTest={0.3} size={2.4} sizeAttenuation={false} transparent opacity={0.8} depthWrite={false} />
      </points>
      <points geometry={kz}>
        <pointsMaterial color={COL.kz} map={dotTex()} alphaTest={0.3} size={2.6} sizeAttenuation={false} transparent opacity={0.6} depthWrite={false} toneMapped={false} />
      </points>
      <lineSegments geometry={border}>
        <lineBasicMaterial color={COL.kz} transparent opacity={0.55} toneMapped={false} />
      </lineSegments>
    </group>
  );
}

let tex: THREE.Texture | null = null;
/** Круглая точка вместо квадрата. */
function dotTex() {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(32, 32, 28, 0, Math.PI * 2);
  g.fill();
  tex = new THREE.CanvasTexture(c);
  return tex;
}

const TRAIL = 12;

function WindTrails({ grid, quality, still }: { grid: WindGrid; quality: 'high' | 'low'; still: boolean }) {
  const n = quality === 'high' ? 2600 : 1100;
  const span = useMemo(
    () => ({ la0: grid.lat0, la1: grid.lat0 + (grid.nlat - 1) * grid.step, lo0: grid.lon0, lo1: grid.lon0 + (grid.nlon - 1) * grid.step }),
    [grid],
  );
  const sim = useMemo(() => {
    const lat = new Float32Array(n);
    const lon = new Float32Array(n);
    const age = new Float32Array(n);
    const hist = new Float32Array(n * TRAIL * 3);
    const segs = n * (TRAIL - 1);
    const pos = new Float32Array(segs * 2 * 3);
    const col = new Float32Array(segs * 2 * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    return { lat, lon, age, hist, g, pos, col, filled: new Uint8Array(n) };
  }, [n]);
  const v = useMemo(() => new THREE.Vector3(), []);
  const c = useMemo(() => new THREE.Color(), []);
  const seed = (i: number, life = true) => {
    sim.lat[i] = span.la0 + Math.random() * (span.la1 - span.la0);
    sim.lon[i] = span.lo0 + Math.random() * (span.lo1 - span.lo0);
    sim.age[i] = life ? 40 + Math.random() * 80 : Math.random() * 120;
    sim.filled[i] = 0;
  };
  useMemo(() => {
    for (let i = 0; i < n; i++) seed(i, false);
  }, [n, span]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (dt: number) => {
    const s = sim;
    // градусов за секунду на 1 м/с: медленнее реального в тысячи раз, но порядок скоростей честный
    const k = dt * 0.32;
    for (let i = 0; i < n; i++) {
      s.age[i] -= dt * 10;
      let w = sample(grid, s.lat[i], s.lon[i]);
      if (s.age[i] < 0 || !w) {
        seed(i);
        w = sample(grid, s.lat[i], s.lon[i]) ?? [0, 0];
      }
      const [u, vv] = w;
      s.lat[i] += vv * k;
      s.lon[i] += (u * k) / Math.max(0.2, Math.cos(s.lat[i] * D2R));
      toVec(s.lat[i], s.lon[i], 1.006, v);
      const base = i * TRAIL * 3;
      if (!s.filled[i]) {
        for (let j = 0; j < TRAIL; j++) s.hist.set([v.x, v.y, v.z], base + j * 3);
        s.filled[i] = 1;
      } else {
        s.hist.copyWithin(base + 3, base, base + (TRAIL - 1) * 3);
        s.hist.set([v.x, v.y, v.z], base);
      }
      const speed = Math.min(1, Math.hypot(u, vv) / 9);
      const life = Math.min(1, s.age[i] / 20) * inner(grid, s.lat[i], s.lon[i]) * (0.55 + 0.45 * speed) * 1.6;
      for (let j = 0; j < TRAIL - 1; j++) {
        const o = (i * (TRAIL - 1) + j) * 6;
        s.pos.set(s.hist.subarray(base + j * 3, base + j * 3 + 3), o);
        s.pos.set(s.hist.subarray(base + (j + 1) * 3, base + (j + 1) * 3 + 3), o + 3);
        c.copy(COL.slow).lerp(COL.fast, speed);
        const a0 = (1 - j / (TRAIL - 1)) * life;
        const a1 = (1 - (j + 1) / (TRAIL - 1)) * life;
        s.col.set([c.r * a0, c.g * a0, c.b * a0, c.r * a1, c.g * a1, c.b * a1], o);
      }
    }
    s.g.attributes.position.needsUpdate = true;
    s.g.attributes.color.needsUpdate = true;
  };
  const warmed = useRef(false);
  useFrame((_, dt) => {
    if (!warmed.current) {
      for (let i = 0; i < (still ? 60 : TRAIL + 2); i++) step(0.05);
      warmed.current = true;
    }
    if (!still) step(Math.min(dt, 0.05));
  });
  return (
    <lineSegments geometry={sim.g} frustumCulled={false}>
      <lineBasicMaterial vertexColors transparent blending={THREE.AdditiveBlending} depthWrite={false} opacity={1} />
    </lineSegments>
  );
}

const ATMO_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`;
const ATMO_FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vV; uniform vec3 uCol; uniform float uPow;
void main(){ float f = pow(1.0 - abs(dot(vN, vV)), uPow); gl_FragColor = vec4(uCol * f, f);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function Marker() {
  const ring = useRef<THREE.Mesh>(null);
  const pos = useMemo(() => toVec(TARGET.lat, TARGET.lon, 1.004), []);
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()), [pos]);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    const k = (clock.elapsedTime * 0.5) % 1;
    ring.current.scale.setScalar(0.5 + k * 1.5);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
  });
  return (
    <group position={pos} quaternion={quat}>
      <mesh>
        <circleGeometry args={[0.008, 24]} />
        <meshBasicMaterial color={COL.target} toneMapped={false} />
      </mesh>
      <mesh ref={ring}>
        <ringGeometry args={[0.018, 0.021, 48]} />
        <meshBasicMaterial color={COL.target} transparent toneMapped={false} depthWrite={false} />
      </mesh>
    </group>
  );
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function Rig({ progressRef, globe, still }: { progressRef: MutableRefObject<number>; globe: MutableRefObject<THREE.Group | null>; still: boolean }) {
  const { camera, size } = useThree();
  const cur = useRef(-1);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const target = Math.min(1, Math.max(0, progressRef.current));
    cur.current = cur.current < 0 || still ? target : THREE.MathUtils.damp(cur.current, target, 4, dt);
    const g = ease(cur.current);
    const portrait = size.width / size.height < 0.9;
    // начало: Евразия с Казахстаном целиком, конец: Северный Казахстан крупнее, точка поля по центру
    const far = portrait ? 4.6 : 3.8;
    const near = portrait ? 3.4 : 2.7;
    const dist = far + (near - far) * g;
    const gr = globe.current;
    if (gr) gr.rotation.set((TARGET.lat - 6 * (1 - g)) * D2R, -(TARGET.lon - 4 * (1 - g)) * D2R, 0, 'XYZ');
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
  });
  return null;
}

function GlobeContents({ progressRef, quality, still }: { progressRef: MutableRefObject<number>; quality: 'high' | 'low'; still: boolean }) {
  const [data, setData] = useState<GlobeData | null>(null);
  const [grid, setGrid] = useState<WindGrid | null>(null);
  const globe = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let off = false;
    const load = <T,>(url: string, set: (v: T) => void) =>
      fetch(url)
        .then((r) => r.json())
        .then((d: T) => {
          if (!off) {
            set(d);
            invalidate();
          }
        })
        .catch(() => undefined);
    load<GlobeData>('/landing/globe.json', setData);
    load<WindGrid>('/landing/wind-kz.json', setGrid);
    return () => {
      off = true;
    };
  }, [invalidate]);
  const atmoU = useMemo(() => ({ uCol: { value: new THREE.Color(cssColor('--color-scene-atmo', '#1d3170')) }, uPow: { value: 3.4 } }), []);
  return (
    <>
      <color attach="background" args={[COL.bg]} />
      <group ref={globe}>
        <mesh>
          <sphereGeometry args={[1, 96, 64]} />
          <meshStandardMaterial color={COL.ocean} roughness={0.9} metalness={0} />
        </mesh>
        {data && <Dots data={data} />}
        {grid && <WindTrails grid={grid} quality={quality} still={still} />}
        <Marker />
      </group>
      <mesh scale={1.06}>
        <sphereGeometry args={[1, 64, 48]} />
        <shaderMaterial vertexShader={ATMO_VERT} fragmentShader={ATMO_FRAG} uniforms={atmoU} transparent side={THREE.BackSide} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <ambientLight intensity={0.9} />
      <directionalLight position={[-3, 2, 4]} intensity={1.2} color={cssColor('--color-scene-key', '#bfd0ff')} />
      <Rig progressRef={progressRef} globe={globe} still={still} />
      <EffectComposer multisampling={quality === 'high' ? 4 : 0} enableNormalPass={false}>
        <Vignette offset={0.35} darkness={0.6} />
      </EffectComposer>
    </>
  );
}

function Invalidate({ frameKey }: { frameKey?: number | string }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => void invalidate(), [frameKey, invalidate]);
  return null;
}

export default function GlobeScene({
  progressRef,
  quality = 'high',
  still = false,
  active = true,
  frameKey,
  className,
}: {
  progressRef: MutableRefObject<number>;
  quality?: 'high' | 'low';
  still?: boolean;
  active?: boolean;
  frameKey?: number | string;
  className?: string;
}) {
  return (
    <div className={className} role="img" aria-label="Приземный ветер над Казахстаном 18 июля 2025 года по данным реанализа ERA5, точка демо-поля на севере">
      <Canvas
        dpr={quality === 'high' ? [1, 1.75] : [1, 1.25]}
        camera={{ fov: 34, near: 0.01, far: 100, position: [0, 0, 3.8] }}
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }}
        frameloop={active ? (still ? 'demand' : 'always') : 'never'}
      >
        <GlobeContents progressRef={progressRef} quality={quality} still={still} />
        <Invalidate frameKey={frameKey} />
      </Canvas>
    </div>
  );
}
