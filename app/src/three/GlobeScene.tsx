// GlobeScene: своя Земля из точек суши с частицами ветра. По прогрессу 0..1 камера
// идёт из космоса к Северному Казахстану, где стоит демо-поле. Поле ветра процедурное:
// пассаты, западный перенос умеренных широт и вихри поверх них (не реальные данные).
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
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

/** Процедурный ветер, м/с: u на восток, v на север. */
function wind(lat: number, lon: number, t: number): [number, number] {
  const p = lat * D2R;
  const l = lon * D2R;
  const u = -7 * Math.cos(3 * p) + 4 * Math.sin(2 * l + 3 * p + t * 0.04) + 2.5 * Math.cos(4 * l - 2 * p);
  const v = 3 * Math.sin(3 * l - 2 * p + t * 0.03) + 2 * Math.cos(1.5 * l + 4 * p);
  return [u, v * Math.cos(p) + 0.2];
}

type GlobeData = { land: number[]; kz: number[]; border: number[][] };

const COL = {
  bg: cssColor('--color-bg', '#000000'),
  ocean: '#0a0c0f',
  land: new THREE.Color('#a3a3a3'),
  kz: new THREE.Color(cssColor('--color-accent', '#5ec8b4')),
  slow: new THREE.Color(cssColor('--color-wind', '#6aa9d6')),
  fast: new THREE.Color('#e4eef5'),
  plume: cssColor('--color-cloud', '#e0906f'),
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
        <pointsMaterial color={COL.land} map={dotTex()} alphaTest={0.3} size={2.6} sizeAttenuation={false} transparent opacity={0.85} depthWrite={false} />
      </points>
      <points geometry={kz}>
        <pointsMaterial color={COL.kz} map={dotTex()} alphaTest={0.3} size={3.2} sizeAttenuation={false} transparent opacity={1} depthWrite={false} toneMapped={false} />
      </points>
      <lineSegments geometry={border}>
        <lineBasicMaterial color={COL.kz} transparent opacity={0.9} toneMapped={false} />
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

const TRAIL = 9;

function WindTrails({ quality, still }: { quality: 'high' | 'low'; still: boolean }) {
  const n = quality === 'high' ? 4200 : 1600;
  const sim = useMemo(() => {
    const lat = new Float32Array(n);
    const lon = new Float32Array(n);
    const age = new Float32Array(n);
    const hist = new Float32Array(n * TRAIL * 3);
    for (let i = 0; i < n; i++) {
      lat[i] = Math.asin(Math.random() * 2 - 1) / D2R;
      lon[i] = Math.random() * 360 - 180;
      age[i] = Math.random() * 120;
    }
    const segs = n * (TRAIL - 1);
    const pos = new Float32Array(segs * 2 * 3);
    const col = new Float32Array(segs * 2 * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    return { lat, lon, age, hist, g, pos, col, filled: new Uint8Array(n), t: 0 };
  }, [n]);
  const v = useMemo(() => new THREE.Vector3(), []);
  const c = useMemo(() => new THREE.Color(), []);
  const step = (dt: number) => {
    const s = sim;
    s.t += dt;
    const k = dt * 1.3;
    for (let i = 0; i < n; i++) {
      s.age[i] -= dt * 10;
      if (s.age[i] < 0 || Math.abs(s.lat[i]) > 84) {
        s.lat[i] = Math.asin(Math.random() * 2 - 1) / D2R;
        s.lon[i] = Math.random() * 360 - 180;
        s.age[i] = 60 + Math.random() * 90;
        s.filled[i] = 0;
      }
      const [u, w] = wind(s.lat[i], s.lon[i], s.t);
      s.lat[i] += w * k;
      s.lon[i] += (u * k) / Math.max(0.2, Math.cos(s.lat[i] * D2R));
      if (s.lon[i] > 180) s.lon[i] -= 360;
      if (s.lon[i] < -180) s.lon[i] += 360;
      toVec(s.lat[i], s.lon[i], 1.012, v);
      const base = i * TRAIL * 3;
      if (!s.filled[i]) {
        for (let j = 0; j < TRAIL; j++) s.hist.set([v.x, v.y, v.z], base + j * 3);
        s.filled[i] = 1;
      } else {
        s.hist.copyWithin(base + 3, base, base + (TRAIL - 1) * 3);
        s.hist.set([v.x, v.y, v.z], base);
      }
      const speed = Math.min(1, Math.hypot(u, w) / 11);
      const life = Math.min(1, s.age[i] / 20);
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
      for (let i = 0; i < TRAIL + 2; i++) step(0.05);
      warmed.current = true;
    }
    if (!still) step(Math.min(dt, 0.05));
  });
  return (
    <lineSegments geometry={sim.g} frustumCulled={false}>
      <lineBasicMaterial vertexColors transparent blending={THREE.AdditiveBlending} depthWrite={false} opacity={0.9} />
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
    const k = (clock.elapsedTime * 0.6) % 1;
    ring.current.scale.setScalar(0.4 + k * 1.6);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = 1 - k;
  });
  return (
    <group position={pos} quaternion={quat}>
      <mesh>
        <circleGeometry args={[0.006, 20]} />
        <meshBasicMaterial color={[1.8, 0.9, 0.35]} toneMapped={false} />
      </mesh>
      <mesh ref={ring}>
        <ringGeometry args={[0.016, 0.019, 48]} />
        <meshBasicMaterial color={COL.plume} transparent toneMapped={false} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, 0.04]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0012, 0.0012, 0.08, 6]} />
        <meshBasicMaterial color={[2.4, 1.2, 0.4]} toneMapped={false} />
      </mesh>
    </group>
  );
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function Rig({ progressRef, globe, still }: { progressRef: MutableRefObject<number>; globe: MutableRefObject<THREE.Group | null>; still: boolean }) {
  const { camera, size, pointer } = useThree();
  const spin = useRef(0);
  const cur = useRef(-1);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const target = Math.min(1, Math.max(0, progressRef.current));
    cur.current = cur.current < 0 || still ? target : THREE.MathUtils.damp(cur.current, target, 5, dt);
    const g = ease(cur.current);
    if (!still) spin.current += dt * 0.05 * (1 - g);
    const portrait = size.width / size.height < 0.9;
    // в портрете глобус целиком помещается по ширине и стоит над текстом, не уходя под шапку
    const far = portrait ? 8.6 : 4.9;
    const near = portrait ? 1.6 : 1.5;
    const dist = far + (near - far) * g;
    const gr = globe.current;
    if (gr) {
      const lonOff = (1 - g) * (1.1 + spin.current);
      gr.rotation.set(TARGET.lat * D2R * (0.35 + 0.65 * g) + (still ? 0 : pointer.y * 0.04 * (1 - g)), -TARGET.lon * D2R + lonOff + (still ? 0 : pointer.x * 0.06 * (1 - g)), 0, 'XYZ');
    }
    // в начале глобус справа сверху, текст слева снизу; к концу точка поля в центре
    const ox = portrait ? 0 : -0.95 * (1 - g);
    const oy = portrait ? -1.18 * (1 - g) : -0.3 * (1 - g);
    camera.position.set(ox, oy - 0.02 * g, dist);
    camera.lookAt(ox, oy, 0);
  });
  return null;
}

function GlobeContents({ progressRef, quality, still }: { progressRef: MutableRefObject<number>; quality: 'high' | 'low'; still: boolean }) {
  const [data, setData] = useState<GlobeData | null>(null);
  const globe = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let off = false;
    fetch('/landing/globe.json')
      .then((r) => r.json())
      .then((d: GlobeData) => {
        if (!off) {
          setData(d);
          invalidate();
        }
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [invalidate]);
  const atmoU = useMemo(() => ({ uCol: { value: new THREE.Color('#6f8a94') }, uPow: { value: 3.2 } }), []);
  return (
    <>
      <color attach="background" args={[COL.bg]} />
      <Stars quality={quality} />
      <group ref={globe}>
        <mesh>
          <sphereGeometry args={[1, 96, 64]} />
          <meshStandardMaterial color={COL.ocean} roughness={0.9} metalness={0} />
        </mesh>
        {data && <Dots data={data} />}
        <WindTrails quality={quality} still={still} />
        <Marker />
      </group>
      <mesh scale={1.09}>
        <sphereGeometry args={[1, 64, 48]} />
        <shaderMaterial vertexShader={ATMO_VERT} fragmentShader={ATMO_FRAG} uniforms={atmoU} transparent side={THREE.BackSide} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <ambientLight intensity={0.9} />
      <directionalLight position={[-3, 2, 4]} intensity={1.6} color="#f2ece4" />
      <Rig progressRef={progressRef} globe={globe} still={still} />
      <EffectComposer multisampling={quality === 'high' ? 4 : 0} enableNormalPass={false}>
        <Bloom mipmapBlur intensity={0.7} luminanceThreshold={0.55} luminanceSmoothing={0.3} />
        <Vignette offset={0.3} darkness={0.75} />
      </EffectComposer>
    </>
  );
}

function Stars({ quality }: { quality: 'high' | 'low' }) {
  const geo = useMemo(() => {
    const n = quality === 'high' ? 1800 : 700;
    const p = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.randomDirection().multiplyScalar(30 + Math.random() * 20);
      p.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return g;
  }, [quality]);
  return (
    <points geometry={geo}>
      <pointsMaterial color="#d4d4d4" size={0.06} sizeAttenuation transparent opacity={0.55} depthWrite={false} />
    </points>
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
    <div className={className} role="img" aria-label="Земля с потоками ветра, камера приближается к Северному Казахстану">
      <Canvas
        dpr={quality === 'high' ? [1, 1.75] : [1, 1.25]}
        camera={{ fov: 36, near: 0.01, far: 100, position: [0, 0, 3.1] }}
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }}
        frameloop={active ? (still ? 'demand' : 'always') : 'never'}
      >
        <GlobeContents progressRef={progressRef} quality={quality} still={still} />
        <Invalidate frameKey={frameKey} />
      </Canvas>
    </div>
  );
}
