// FieldScene: 3D-двойник поля для лендинга и будущего 3D-режима приложения.
// Поле подсолнечника из инстансов, рельеф, пасека с буферами, агродрон, облако капель на GPU,
// штрихи ветра. Всё, что меняется каждый кадр, читается из stateRef, без перерисовки React.
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { QuadraticBezierLine, RoundedBox } from '@react-three/drei';
import { Bloom, DepthOfField, EffectComposer, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BEE_FRAG, BEE_VERT, SPRAY_FRAG, SPRAY_VERT, WIND_FRAG, WIND_VERT } from './shaders';
import {
  DEFAULT_HIVES,
  DEFAULT_HOTSPOTS,
  DRIFT_K,
  PATH,
  computeReleases,
  fromImage,
  pathPos,
  releaseHeight,
  smooth,
  terrain,
  cssColor,
  defaultFieldState,
  type FieldState,
  type Release,
  type Spot,
} from './field';

export type { Spot, Release };

export type { FieldState };
export { defaultFieldState };

export type FieldSceneProps = Partial<FieldState> & {
  /** Живое состояние; если задано, пропсы ветра и режима берутся из него каждый кадр */
  stateRef?: MutableRefObject<FieldState>;
  hotspots?: Spot[];
  hives?: Spot[];
  /** Свои точки выпуска; по умолчанию считаются обратной задачей от ветра */
  releases?: Release[];
  quality?: 'high' | 'low';
  camera?: 'story' | 'overview';
  /** Кадр без движения (prefers-reduced-motion) */
  still?: boolean;
  /** Рисовать ли кадры (вне экрана false) */
  active?: boolean;
  className?: string;
  label?: string;
  /** Смена значения перерисовывает кадр в режиме still */
  frameKey?: number | string;
};

const C = {
  bg: cssColor('--color-bg', '#000412'),
  plume: new THREE.Color(cssColor('--color-cloud', '#ff6b5b')),
  mint: new THREE.Color(cssColor('--color-accent', '#2bf08a')),
  red: new THREE.Color(cssColor('--color-risk', '#ff6b5b')),
  pollen: new THREE.Color(cssColor('--color-bee', '#c3ceda')),
  safe: new THREE.Color(cssColor('--color-accent', '#2bf08a')),
  /** очаг до обработки: ледяной контур */
  spot: new THREE.Color(cssColor('--color-ink', '#e6eef2')),
  /** спокойный буфер пасеки: ледяной, под облаком становится коралловым */
  hive: new THREE.Color(cssColor('--color-bee', '#c3ceda')),
  wind: new THREE.Color(cssColor('--color-wind', '#c3ceda')),
};

/** Ночная градация сцены: все цвета предметов из токенов --color-scene-* (landing.css), запасные такие же. */
const S = (name: string, fallback: string) => cssColor(`--color-scene-${name}`, fallback);
const P = {
  sky: S('sky', '#3a4f86'),
  groundLight: S('ground-light', '#05081a'),
  key: S('key', '#bfd0ff'),
  fill: S('fill', '#2b4fbf'),
  soil: S('soil', '#171a22'),
  grass: S('grass', '#10161b'),
  road: S('road', '#2b3242'),
  far: S('far', '#000412'),
  tree: S('tree', '#0f1a20'),
  stem: S('stem', '#2a4630'),
  leaf: S('leaf', '#2c5e3c'),
  leaf2: S('leaf-2', '#326a44'),
  bud: S('bud', '#4c6440'),
  disc: S('disc', '#33462c'),
  wall: S('wall', '#8e9cb0'),
  roof: S('roof', '#4d5a6c'),
  window: S('window', '#bfd0ff'),
  hive: S('hive', '#a3afc0'),
  hive2: S('hive-2', '#6f7d92'),
  hiveRoof: S('hive-roof', '#8f9cb0'),
  metal: S('metal', '#1b2436'),
  shell: S('shell', '#c9d3de'),
  joint: S('joint', '#46536a'),
  arm: S('arm', '#223049'),
  motor: S('motor', '#0e1424'),
  prop: S('prop', '#0a0f1c'),
  rotor: S('rotor', '#c3ceda'),
};

/* ---------- поле подсолнечника ---------- */

function sunflowerGeometry() {
  const paint = (g: THREE.BufferGeometry, hex: string) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const stem = paint(new THREE.CylinderGeometry(0.018, 0.026, 0.56, 5, 1, true).translate(0, 0.28, 0), P.stem);
  const leaf = paint(new THREE.ConeGeometry(0.13, 0.03, 4).rotateZ(Math.PI / 2).translate(0.09, 0.32, 0), P.leaf);
  const leaf2 = paint(new THREE.ConeGeometry(0.12, 0.03, 4).rotateZ(-Math.PI / 2).translate(-0.08, 0.44, 0), P.leaf2);
  const head = paint(new THREE.CylinderGeometry(0.1, 0.09, 0.05, 9), P.bud); // бутон: корзинка ещё зелёная, до цветения
  const disc = paint(new THREE.CylinderGeometry(0.05, 0.05, 0.055, 9).translate(0, 0.004, 0), P.disc);
  const face = mergeGeometries([head, disc])!;
  face.rotateZ(-0.9).translate(0.04, 0.6, 0);
  return mergeGeometries([stem, leaf, leaf2, face])!;
}

function Sunflowers({ quality, hotspots }: { quality: 'high' | 'low'; hotspots: Spot[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(sunflowerGeometry, []);
  const step = quality === 'high' ? 0.2 : 0.32;
  const plants = useMemo(() => {
    const out: { x: number; z: number; sick: number; chl: boolean }[] = [];
    const [x0] = fromImage(0.085, 0);
    const [, z0] = fromImage(0, 0.075);
    const [hx, hz] = fromImage(0.785, 0.655);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let x = x0; x < 8; x += step)
      for (let z = z0; z < 5.3; z += step) {
        if (x > hx && z > hz) continue;
        const px = x + (rnd() - 0.5) * step * 0.7;
        const pz = z + (rnd() - 0.5) * step * 0.7;
        let sick = 0;
        let chl = false;
        hotspots.forEach((s, i) => {
          const d = Math.hypot(px - s.x, pz - s.z) / s.r;
          if (d < 1) {
            sick = Math.max(sick, 1 - d * d * 0.6);
            if (i === 3) chl = true;
          }
        });
        out.push({ x: px, z: pz, sick: sick * (0.6 + rnd() * 0.4), chl });
      }
    return out;
  }, [step, hotspots]);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    const healthy = new THREE.Color(1, 1, 1);
    const necro = new THREE.Color(0.36, 0.34, 0.27);
    const chlor = new THREE.Color(1.15, 1.2, 0.55);
    let s = 3;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    plants.forEach((p, i) => {
      const k = p.chl ? p.sick * 0.7 : p.sick;
      o.position.set(p.x, terrain(p.x, p.z), p.z);
      o.rotation.set((rnd() - 0.5) * 0.12 + (p.chl ? 0 : k * 0.3), (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.12);
      const sc = (0.85 + rnd() * 0.3) * (1 - k * 0.35);
      o.scale.set(sc, sc * (1 - k * 0.25), sc);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      col.copy(healthy).lerp(p.chl ? chlor : necro, k);
      m.setColorAt(i, col);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [plants]);

  return (
    <instancedMesh ref={ref} args={[geo, undefined, plants.length]} frustumCulled={false}>
      <meshStandardMaterial vertexColors roughness={0.85} metalness={0} />
    </instancedMesh>
  );
}

/* ---------- рельеф, лесополоса, дом ---------- */

function Ground() {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(60, 44, 120, 88).rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const soil = new THREE.Color(P.soil);
    const grass = new THREE.Color(P.grass);
    const road = new THREE.Color(P.road);
    const far = new THREE.Color(P.far);
    const c = new THREE.Color();
    const [roadX] = fromImage(0.075, 0);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, terrain(x, z));
      const inField = x > -7.3 && x < 8.2 && z > -4.6 && z < 5.5;
      c.copy(inField ? soil : grass);
      if (Math.abs(x - roadX) < 0.22 && z > -5.6 && z < 9) c.copy(road);
      const d = Math.max(0, Math.hypot(x / 1.4, z) - 11);
      c.lerp(far, Math.min(1, d / 10));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors roughness={1} />
    </mesh>
  );
}

function Treeline({ quality }: { quality: 'high' | 'low' }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = quality === 'high' ? 90 : 44;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const x = -10 + (20 * i) / n + (rnd() - 0.5) * 0.3;
      const z = -5.9 - rnd() * 1.4;
      const sc = 0.55 + rnd() * 0.5;
      o.position.set(x, terrain(x, z) + sc * 0.9, z);
      o.scale.set(sc, sc * (1.2 + rnd() * 0.5), sc);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [n]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]}>
      <icosahedronGeometry args={[0.75, 1]} />
      <meshStandardMaterial color={P.tree} roughness={1} flatShading />
    </instancedMesh>
  );
}

function House() {
  const [x, z] = fromImage(0.885, 0.79);
  const y = terrain(x, z);
  return (
    <group position={[x, y, z]} rotation={[0, 0.06, 0]}>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[2.2, 0.9, 1.7]} />
        <meshStandardMaterial color={P.wall} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.15, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1, 0.6, 1]}>
        <coneGeometry args={[1.75, 0.85, 4]} />
        <meshStandardMaterial color={P.roof} roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0.4, 0.4, 0.86]}>
        <planeGeometry args={[0.35, 0.3]} />
        <meshStandardMaterial color={P.window} emissive={P.window} emissiveIntensity={0.55} />
      </mesh>
    </group>
  );
}

/* ---------- ульи и буферы ---------- */

function Hives({ hives, stateRef }: { hives: Spot[]; stateRef: MutableRefObject<FieldState> }) {
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  const pulses = useRef<THREE.Mesh[]>([]);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const r = stateRef.current.risk;
    col.copy(C.hive).lerp(C.red, r);
    mats.current.forEach((m) => m && m.color.copy(col));
    const t = clock.elapsedTime;
    pulses.current.forEach((p, i) => {
      if (!p) return;
      const k = (t * 0.7 + i * 0.2) % 1;
      p.scale.setScalar(1 + k * 0.6);
      (p.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.55 * r;
      (p.material as THREE.MeshBasicMaterial).color.copy(col);
    });
  });
  return (
    <group>
      {hives.map((h, i) => {
        const y = terrain(h.x, h.z);
        return (
          <group key={i} position={[h.x, y, h.z]}>
            <mesh position={[0, 0.2, 0]} castShadow>
              <boxGeometry args={[0.36, 0.3, 0.3]} />
              <meshStandardMaterial color={i % 2 ? P.hive : P.hive2} roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.39, 0]}>
              <boxGeometry args={[0.42, 0.06, 0.36]} />
              <meshStandardMaterial color={P.hiveRoof} roughness={0.6} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
              <ringGeometry args={[h.r * 0.93, h.r, 64]} />
              <meshBasicMaterial
                ref={(m) => void (m && (mats.current[i] = m))}
                transparent
                opacity={0.9}
                toneMapped={false}
              />
            </mesh>
            <mesh ref={(m) => void (m && (pulses.current[i] = m))} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
              <ringGeometry args={[h.r * 0.97, h.r, 64]} />
              <meshBasicMaterial transparent opacity={0} toneMapped={false} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function Bees({ hives, quality }: { hives: Spot[]; quality: 'high' | 'low' }) {
  const per = quality === 'high' ? 26 : 12;
  const mat = useRef<THREE.ShaderMaterial>(null);
  const dpr = useThree((s) => s.viewport.dpr);
  const geo = useMemo(() => {
    const n = hives.length * per;
    const home = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const h = hives[Math.floor(i / per)];
      home.set([h.x, 0, h.z], i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(home.slice(), 3));
    g.setAttribute('aHome', new THREE.BufferAttribute(home, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [hives, per]);
  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uPixel: { value: 1 }, uCol: { value: C.pollen.clone() }, uOpacity: { value: 0.95 } }),
    [],
  );
  useFrame((_, dt) => {
    if (!mat.current) return;
    mat.current.uniforms.uTime.value += Math.min(dt, 0.05);
    mat.current.uniforms.uPixel.value = dpr;
  });
  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial ref={mat} vertexShader={BEE_VERT} fragmentShader={BEE_FRAG} uniforms={uniforms} transparent depthWrite={false} />
    </points>
  );
}

/* ---------- очаги (рамка детекции CV) ---------- */

function Hotspots({ hotspots, stateRef }: { hotspots: Spot[]; stateRef: MutableRefObject<FieldState> }) {
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  const fills = useRef<THREE.MeshBasicMaterial[]>([]);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const s = stateRef.current;
    col.copy(C.spot).lerp(C.safe, s.covered);
    const blink = 0.75 + 0.25 * Math.sin(clock.elapsedTime * 3);
    mats.current.forEach((m) => m && (m.color.copy(col), (m.opacity = 0.95 * blink)));
    fills.current.forEach((m) => m && (m.color.copy(col), (m.opacity = 0.1 + 0.12 * s.covered)));
  });
  return (
    <group>
      {hotspots.map((h, i) => (
        <group key={i} position={[h.x, terrain(h.x, h.z) + 0.72, h.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <mesh>
            <ringGeometry args={[h.r * 0.95, h.r, 72]} />
            <meshBasicMaterial ref={(m) => void (m && (mats.current[i] = m))} transparent toneMapped={false} depthWrite={false} />
          </mesh>
          <mesh>
            <circleGeometry args={[h.r * 0.95, 48]} />
            <meshBasicMaterial ref={(m) => void (m && (fills.current[i] = m))} transparent toneMapped={false} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ---------- точки выпуска и дуги сноса ---------- */

type Line2Like = THREE.Object3D & { material: THREE.Material & { opacity: number; dashOffset: number } };

function ReleaseMarks({ releases, stateRef }: { releases: Release[]; stateRef: MutableRefObject<FieldState> }) {
  const lines = useRef<Line2Like[]>([]);
  const group = useRef<THREE.Group>(null);
  const beams = useRef<THREE.MeshBasicMaterial[]>([]);
  useFrame((_, dt) => {
    const m = smooth(0.35, 1, stateRef.current.mix);
    if (group.current) group.current.visible = m > 0.01;
    lines.current.forEach((l) => {
      if (!l) return;
      l.material.opacity = m;
      l.material.dashOffset -= Math.min(dt, 0.05) * 0.8;
    });
    beams.current.forEach((b) => b && (b.opacity = m * 0.85));
  });
  return (
    <group ref={group}>
      {releases.map((r, i) => {
        const gy = terrain(r.x, r.z);
        const top = gy + 0.55 + r.h;
        const ty = terrain(r.target.x, r.target.z) + 0.72;
        const mid: [number, number, number] = [(r.x + r.target.x) / 2, top + 0.6, (r.z + r.target.z) / 2];
        return (
          <group key={i}>
            <QuadraticBezierLine
              ref={(l: unknown) => void (l && (lines.current[i] = l as Line2Like))}
              start={[r.x, top, r.z]}
              end={[r.target.x, ty, r.target.z]}
              mid={mid}
              color={C.mint}
              lineWidth={2}
              dashed
              dashSize={0.22}
              gapSize={0.14}
              transparent
              toneMapped={false}
              depthWrite={false}
            />
            <mesh position={[r.x, gy + (0.55 + r.h) / 2, r.z]}>
              <cylinderGeometry args={[0.02, 0.02, 0.55 + r.h, 6]} />
              <meshBasicMaterial ref={(m) => void (m && (beams.current[i] = m))} color={C.mint} transparent toneMapped={false} />
            </mesh>
            <mesh position={[r.x, top, r.z]}>
              <sphereGeometry args={[0.09, 16, 12]} />
              <meshBasicMaterial color={[0.6, 2.2, 1.4]} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/* ---------- агродрон ---------- */

function Drone({ releases, stateRef, still }: { releases: Release[]; stateRef: MutableRefObject<FieldState>; still: boolean }) {
  const g = useRef<THREE.Group>(null);
  const rotors = useRef<THREE.Group[]>([]);
  const prev = useRef(new THREE.Vector3());
  const t = useRef(4);
  const dwell = 2.4;
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dtRaw) => {
    const dt = still ? 0 : Math.min(dtRaw, 0.05);
    t.current += dt;
    const s = stateRef.current;
    const time = t.current;
    // сплошная обработка: змейка
    const [bx, bz] = pathPos((time / PATH.period) % 1);
    const bh = releaseHeight(s.windSpeed) * 1.15;
    // DriftWise: перелёты между точками выпуска
    let tx = bx;
    let tz = bz;
    let th = bh;
    if (releases.length) {
      const cyc = time / dwell;
      const idx = Math.floor(cyc) % releases.length;
      const prevIdx = (idx + releases.length - 1) % releases.length;
      const k = smooth(0, 0.3, cyc - Math.floor(cyc));
      const a = releases[prevIdx];
      const b = releases[idx];
      tx = a.x + (b.x - a.x) * k;
      tz = a.z + (b.z - a.z) * k;
      th = a.h + (b.h - a.h) * k + Math.sin(k * Math.PI) * 0.8;
    }
    const m = smooth(0.2, 0.8, s.mix);
    const x = bx + (tx - bx) * m;
    const z = bz + (tz - bz) * m;
    const h = bh + (th - bh) * m;
    tmp.set(x, terrain(x, z) + 0.55 + h, z);
    if (!g.current) return;
    const vel = tmp.clone().sub(prev.current);
    g.current.position.copy(tmp);
    if (vel.lengthSq() > 1e-6 && dt > 0) {
      const yaw = Math.atan2(-vel.z, vel.x);
      g.current.rotation.y = THREE.MathUtils.damp(g.current.rotation.y, yaw, 4, dt);
      const sp = Math.min(1, vel.length() / dt / 3);
      g.current.rotation.z = THREE.MathUtils.damp(g.current.rotation.z, -sp * 0.22, 6, dt);
    }
    prev.current.copy(tmp);
    rotors.current.forEach((r, i) => r && (r.rotation.y += (i % 2 ? -1 : 1) * (still ? 0.6 : 0.9)));
  });
  return (
    <group ref={g} scale={0.85}>
      <DroneBody rotorsRef={rotors} />
    </group>
  );
}

const ARMS: [number, number][] = [
  [0.42, 0.42],
  [-0.42, 0.42],
  [0.42, -0.42],
  [-0.42, -0.42],
];

/** Корпус агродрона с винтами; винты пишутся в rotorsRef, вращает их владелец. Общий для лендинга и 3D-режима приложения. */
export function DroneBody({ rotorsRef }: { rotorsRef: MutableRefObject<THREE.Group[]> }) {
  const rotors = rotorsRef;
  const arms = ARMS;
  return (
    <>
      <RoundedBox args={[0.5, 0.16, 0.42]} radius={0.06} smoothness={3} castShadow>
        <meshStandardMaterial color={P.metal} roughness={0.45} metalness={0.4} />
      </RoundedBox>
      <mesh position={[0, -0.16, 0]}>
        <cylinderGeometry args={[0.13, 0.11, 0.2, 16]} />
        <meshStandardMaterial color={P.shell} roughness={0.5} />
      </mesh>
      <mesh position={[0, -0.3, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.012, 0.012, 0.9, 6]} />
        <meshStandardMaterial color={P.joint} />
      </mesh>
      <mesh position={[0.26, 0.02, 0]}>
        <sphereGeometry args={[0.025, 8, 8]} />
        <meshBasicMaterial color={[3, 1.4, 0.4]} toneMapped={false} />
      </mesh>
      <mesh position={[-0.26, 0.02, 0]}>
        <sphereGeometry args={[0.025, 8, 8]} />
        <meshBasicMaterial color={[0.4, 2.6, 1.2]} toneMapped={false} />
      </mesh>
      {arms.map(([ax, az], i) => (
        <group key={i}>
          <mesh position={[ax / 2, 0, az / 2]} rotation={[0, Math.atan2(-az, ax), 0]}>
            <boxGeometry args={[0.6, 0.035, 0.05]} />
            <meshStandardMaterial color={P.arm} roughness={0.5} metalness={0.3} />
          </mesh>
          <mesh position={[ax, 0.04, az]}>
            <cylinderGeometry args={[0.045, 0.05, 0.08, 12]} />
            <meshStandardMaterial color={P.motor} metalness={0.6} roughness={0.4} />
          </mesh>
          <group ref={(r) => void (r && (rotors.current[i] = r))} position={[ax, 0.09, az]}>
            <mesh>
              <boxGeometry args={[0.56, 0.008, 0.045]} />
              <meshStandardMaterial color={P.prop} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.29, 32]} />
              <meshBasicMaterial color={P.rotor} transparent opacity={0.08} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          </group>
        </group>
      ))}
    </>
  );
}

/* ---------- облако капель ---------- */

function Spray({
  hotspots,
  stateRef,
  quality,
  still,
}: {
  hotspots: Spot[];
  stateRef: MutableRefObject<FieldState>;
  quality: 'high' | 'low';
  still: boolean;
}) {
  const count = quality === 'high' ? 20000 : 8000;
  const mat = useRef<THREE.ShaderMaterial>(null);
  const dpr = useThree((s) => s.viewport.dpr);
  const n = Math.max(1, Math.min(8, hotspots.length));
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const a = (k: number) => new Float32Array(count * k);
    const seed = a(1), size = a(1), sw = a(1), idx = a(1), jit = a(2);
    for (let i = 0; i < count; i++) {
      seed[i] = Math.random();
      size[i] = Math.random();
      sw[i] = Math.random();
      idx[i] = Math.floor(Math.random() * n);
      const ang = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random());
      jit[i * 2] = Math.cos(ang) * rr;
      jit[i * 2 + 1] = Math.sin(ang) * rr;
    }
    g.setAttribute('position', new THREE.BufferAttribute(a(3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aSwitch', new THREE.BufferAttribute(sw, 1));
    g.setAttribute('aIdx', new THREE.BufferAttribute(idx, 1));
    g.setAttribute('aJit', new THREE.BufferAttribute(jit, 2));
    return g;
  }, [count, n]);
  const uniforms = useMemo(() => {
    const hot = Array.from({ length: 8 }, () => new THREE.Vector3());
    return {
      uTime: { value: 6 },
      uLife: { value: 9 },
      uWind: { value: 3 },
      uDir: { value: new THREE.Vector2(-1, 0) },
      uMix: { value: 0 },
      uK: { value: DRIFT_K },
      uH: { value: 3 },
      uDwell: { value: 2.4 },
      uN: { value: n },
      uRows: { value: PATH.rows },
      uPathT: { value: PATH.period },
      uPath: { value: new THREE.Vector4(PATH.x0, PATH.x1, PATH.z0, PATH.z1) },
      uHot: { value: hot },
      uPixel: { value: 1 },
      uSpray: { value: 1 },
      uColA: { value: C.plume.clone() },
      uColB: { value: C.mint.clone() },
    };
  }, [n]);
  useFrame((_, dt) => {
    const m = mat.current;
    if (!m) return;
    const s = stateRef.current;
    const u = m.uniforms;
    // время дрона и облака идут вместе: старт 4 с, шаг кадра
    if (!still) u.uTime.value += Math.min(dt, 0.05);
    u.uWind.value = s.windSpeed;
    u.uDir.value.set(Math.cos(s.windDir), Math.sin(s.windDir));
    u.uMix.value = s.mix;
    u.uH.value = releaseHeight(s.windSpeed);
    u.uSpray.value = s.spray;
    u.uPixel.value = dpr;
    hotspots.slice(0, 8).forEach((h, i) => u.uHot.value[i].set(h.x, h.z, h.r));
  });
  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial
        ref={mat}
        vertexShader={SPRAY_VERT}
        fragmentShader={SPRAY_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ---------- ветер ---------- */

function Wind({ stateRef, quality, still }: { stateRef: MutableRefObject<FieldState>; quality: 'high' | 'low'; still: boolean }) {
  const n = quality === 'high' ? 140 : 60; // ветер теперь показывает аврора, штрихов втрое меньше
  const mat = useRef<THREE.ShaderMaterial>(null);
  const geo = useMemo(() => {
    const start = new Float32Array(n * 2 * 3);
    const end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * 28;
      const z = (Math.random() - 0.5) * 20;
      const y = 0.9 + Math.random() * 3.5;
      start.set([x, y, z, x, y, z], i * 6);
      end[i * 2] = 0;
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(start.slice(), 3));
    g.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    return g;
  }, [n]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWind: { value: 3 },
      uDir: { value: new THREE.Vector2(-1, 0) },
      uBox: { value: new THREE.Vector3(14, 10, 0) },
      uCol: { value: C.wind.clone() },
      uOpacity: { value: 0.1 },
    }),
    [],
  );
  useFrame((_, dt) => {
    const m = mat.current;
    if (!m) return;
    const s = stateRef.current;
    if (!still) m.uniforms.uTime.value += Math.min(dt, 0.05);
    m.uniforms.uWind.value = s.windSpeed;
    m.uniforms.uDir.value.set(Math.cos(s.windDir), Math.sin(s.windDir));
  });
  return (
    <lineSegments geometry={geo} frustumCulled={false}>
      <shaderMaterial ref={mat} vertexShader={WIND_VERT} fragmentShader={WIND_FRAG} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </lineSegments>
  );
}

/* ---------- камера ---------- */

type Key = { p: [number, number, number]; t: [number, number, number] };
const STORY: Key[] = [
  { p: [13, 11.5, 15], t: [0, 0.8, 0] },
  { p: [9.5, 7.2, 11], t: [0, 1.8, -0.5] },
  { p: [-15, 3.6, 6], t: [-6.2, 0.6, 0] },
  { p: [3, 15.5, 9.5], t: [0.3, 0, 0.4] },
];

function CameraRig({ mode, stateRef, still }: { mode: 'story' | 'overview'; stateRef: MutableRefObject<FieldState>; still: boolean }) {
  const { camera, size, pointer } = useThree();
  const look = useRef(new THREE.Vector3());
  const goalP = useMemo(() => new THREE.Vector3(), []);
  const goalT = useMemo(() => new THREE.Vector3(), []);
  const a = useMemo(() => new THREE.Vector3(), []);
  const b = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const portrait = size.width / size.height < 0.9;
    if (mode === 'story') {
      const pr = Math.min(3, Math.max(0, stateRef.current.progress));
      const i = Math.min(2, Math.floor(pr));
      const f = smooth(0, 1, pr - i);
      goalP.copy(a.fromArray(STORY[i].p)).lerp(b.fromArray(STORY[i + 1].p), f);
      goalT.copy(a.fromArray(STORY[i].t)).lerp(b.fromArray(STORY[i + 1].t), f);
      if (!still) {
        const orbit = Math.sin(clock.elapsedTime * 0.08) * 0.8 * (1 - smooth(0.4, 1, pr));
        goalP.x += orbit;
        goalP.x += pointer.x * 0.6;
        goalP.y += pointer.y * 0.3;
      }
    } else {
      goalP.set(6, 13, 12.5);
      goalT.set(-1.2, 0, 0);
      if (!still) {
        goalP.x += pointer.x * 0.8;
        goalP.y += pointer.y * 0.4;
      }
    }
    if (portrait) goalP.sub(goalT).multiplyScalar(1.55).add(goalT);
    if (first.current || still) {
      camera.position.copy(goalP);
      look.current.copy(goalT);
      first.current = false;
    } else {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, goalP.x, 3.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, goalP.y, 3.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, goalP.z, 3.2, dt);
      look.current.x = THREE.MathUtils.damp(look.current.x, goalT.x, 3.2, dt);
      look.current.y = THREE.MathUtils.damp(look.current.y, goalT.y, 3.2, dt);
      look.current.z = THREE.MathUtils.damp(look.current.z, goalT.z, 3.2, dt);
    }
    camera.lookAt(look.current);
  });
  return null;
}

/** В режиме still кадр рисуется только при смене frameKey. */
function Invalidate({ frameKey }: { frameKey?: number | string }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => void invalidate(), [frameKey, invalidate]);
  return null;
}

/* ---------- сцена целиком ---------- */

/** нижний цвет полусферы: чуть светлее токена ground-light, чтобы тени поля не проваливались в чёрное */
const MOON_GROUND = new THREE.Color(P.groundLight).lerp(new THREE.Color(P.sky), 0.28);

function SceneContents(props: Required<Pick<FieldSceneProps, 'quality' | 'camera' | 'still'>> & {
  stateRef: MutableRefObject<FieldState>;
  hotspots: Spot[];
  hives: Spot[];
  releases: Release[];
  frameKey?: number | string;
}) {
  const { quality, camera, still, stateRef, hotspots, hives, releases, frameKey } = props;
  return (
    <>
      <color attach="background" args={[C.bg]} />
      <fog attach="fog" args={[C.bg, 20, 46]} />
      {/* лунный свет: сцена остаётся ночной, но бутоны, очаги и ульи читаются */}
      <hemisphereLight args={[P.sky, MOON_GROUND, 1.45]} />
      <directionalLight position={[-14, 9, -9]} intensity={2.1} color={P.key} />
      <directionalLight position={[10, 12, 8]} intensity={0.85} color={P.fill} />
      <Ground />
      <Treeline quality={quality} />
      <House />
      <Sunflowers quality={quality} hotspots={hotspots} />
      <Hotspots hotspots={hotspots} stateRef={stateRef} />
      <Hives hives={hives} stateRef={stateRef} />
      <Bees hives={hives} quality={quality} />
      <ReleaseMarks releases={releases} stateRef={stateRef} />
      <Drone releases={releases} stateRef={stateRef} still={still} />
      <Spray hotspots={hotspots} stateRef={stateRef} quality={quality} still={still} />
      <Wind stateRef={stateRef} quality={quality} still={still} />
      <CameraRig mode={camera} stateRef={stateRef} still={still} />
      {quality === 'high' ? (
        <EffectComposer multisampling={4} enableNormalPass={false}>
          <DepthOfField focusDistance={0.02} focalLength={0.06} bokehScale={1.6} />
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.72} luminanceSmoothing={0.25} />
          <Vignette offset={0.3} darkness={0.55} />
        </EffectComposer>
      ) : (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <Bloom mipmapBlur intensity={0.8} luminanceThreshold={0.72} luminanceSmoothing={0.25} />
          <Vignette offset={0.3} darkness={0.55} />
        </EffectComposer>
      )}
      <Invalidate frameKey={frameKey} />
    </>
  );
}

/** Готовый холст со сценой поля. */
export default function FieldScene({
  stateRef: extRef,
  hotspots = DEFAULT_HOTSPOTS,
  hives = DEFAULT_HIVES,
  releases,
  quality = 'high',
  camera = 'overview',
  still = false,
  active = true,
  className,
  label = 'Трёхмерная модель поля: агродрон, облако препарата, ветер и пасека',
  frameKey,
  onReady,
  ...rest
}: FieldSceneProps & { onReady?: () => void }) {
  const ownRef = useRef<FieldState>(defaultFieldState(rest));
  const stateRef = extRef ?? ownRef;
  if (!extRef) Object.assign(ownRef.current, rest);
  const wind = extRef ? extRef.current.windSpeed : (rest.windSpeed ?? 3);
  const dir = extRef ? extRef.current.windDir : (rest.windDir ?? Math.PI + 0.08);
  const rel = useMemo(() => releases ?? computeReleases(hotspots, wind, dir), [releases, hotspots, wind, dir]);
  return (
    <div className={className} role="img" aria-label={label}>
      <Canvas
        dpr={quality === 'high' ? [1, 1.75] : [1, 1.25]}
        camera={{ fov: 38, near: 0.1, far: 120, position: [13, 10.5, 15] }}
        gl={{ antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false }}
        frameloop={active ? (still ? 'demand' : 'always') : 'never'}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.2;
          if (onReady) requestAnimationFrame(() => requestAnimationFrame(onReady));
        }}
      >
        <SceneContents
          quality={quality}
          camera={camera}
          still={still}
          stateRef={stateRef}
          hotspots={hotspots}
          hives={hives}
          releases={rel}
          frameKey={frameKey}
        />
      </Canvas>
    </div>
  );
}
