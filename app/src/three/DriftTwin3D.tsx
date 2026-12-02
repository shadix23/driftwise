// 3D-режим приложения: двойник текущего анализа. Снимок лежит текстурой на рельефе, посев из инстансов
// с цветом снимка, очаги из движка зрения подсвечены, ульи с буферами и пчёлами, дрон летит маршрутом
// оптимизатора (или змейкой сплошной обработки), капли считает тот же лагранжев движок, что и 2D-карта.
// Всё, что меняется каждый кадр, читается из refs; React перерисовывает только при смене данных.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line, OrbitControls, QuadraticBezierLine } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useReducedMotion } from 'motion/react';
import { Drone as DroneIcon, Map as MapIcon, Rotate3d, Wind as WindIcon } from 'lucide-react';
import * as THREE from 'three';
import type { DriftParams, Plan, Pt, Scene, VisionResult, Zone } from '../engine/types';
import type { Mode, Stage } from '../components/MapStage';
import { mulberry32, spawn, step, turbulence, windTo, type Particle, type Turb } from '../engine/drift';
import { hiveBufferM } from '../engine/optimize';
import { Hint } from '../components/ui';
import { DroneBody } from './FieldScene';
import { terrain, smooth } from './field';
import { BEE_FRAG, BEE_VERT, TERRAIN_GLSL } from './shaders';
import {
  blanketPath,
  frameOf,
  hiveLoads,
  lowPower,
  mToWorld,
  paintDeposit,
  paintField,
  polyline,
  samplePhoto,
  themeColor,
  uvToWorld,
  worldToUv,
  type Frame,
} from './twin';

export type TwinProps = {
  scene: Scene;
  img: HTMLImageElement | null;
  vision: VisionResult | null;
  stage: Stage;
  zones: Zone[];
  plan: Plan | null;
  blanketMask: Uint8Array | null;
  mode: Mode;
  drift: DriftParams;
  spotR: number;
  showMask: boolean;
  addingHive: boolean;
  onAddHive: (p: Pt) => void;
  /** false: холст не рисует кадры (включён 2D) */
  active: boolean;
};

type Q = 'high' | 'low';
type PresetKey = 'home' | 'top' | 'wind' | 'drone';
type Live = {
  drift: DriftParams;
  mode: Mode;
  showDrift: boolean;
  spotR: number;
  T: Turb;
  /** множитель ветра от порыва, общий для капель и штрихов */
  gustMul: number;
  gustK: number;
};
type DroneState = { pos: THREE.Vector3; head: THREE.Vector3 };

/** секунд модели на секунду экрана, как у 2D-карты */
const SPEED = 2.2;

const palette = () => ({
  bg: themeColor('--color-bg', [0, 0, 0]),
  surface: themeColor('--color-surface', [17, 17, 17]),
  plume: themeColor('--color-plume', [224, 144, 111]),
  leaf: themeColor('--color-leaf', [94, 200, 180]),
  rust: themeColor('--color-rust', [229, 83, 75]),
  pollen: themeColor('--color-pollen', [244, 183, 64]),
  glow: themeColor('--color-pollen-glow', [255, 227, 138]),
  wind: themeColor('--color-wind', [106, 169, 214]),
  ink: themeColor('--color-ink', [238, 238, 238]),
  ink2: themeColor('--color-ink-2', [180, 180, 180]),
  necrosis: themeColor('--color-necrosis', [184, 68, 61]),
  mildew: themeColor('--color-mildew', [218, 218, 218]),
  weed: themeColor('--color-weed', [165, 146, 232]),
  sky: themeColor('--color-sky', [191, 208, 255]),
  ground: themeColor('--color-ground', [5, 11, 30]),
});
type Pal = ReturnType<typeof palette>;

/* ---------- геометрия по рельефу ---------- */

function groundRing(cx: number, cz: number, r0: number, r1: number, seg = 72, lift = 0.03) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    for (const r of [r0, r1]) {
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      pos.push(x, terrain(x, z) + lift, z);
    }
    if (i < seg) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function fieldGeometry(f: Frame, lift: number, segX = 160) {
  const segZ = Math.max(8, Math.round((segX * f.H) / f.W));
  const g = new THREE.PlaneGeometry(f.W, f.H, segX, segZ).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, terrain(p.getX(i), p.getZ(i)) + lift);
  g.computeVertexNormals();
  return g;
}

/* ---------- поле: снимок на рельефе, окрестность, карта осевшего препарата ---------- */

function Ground({ f, pal, tex, onPick }: { f: Frame; pal: Pal; tex: THREE.Texture; onPick: (e: ThreeEvent<MouseEvent>) => void }) {
  const field = useMemo(() => fieldGeometry(f, 0), [f]);
  const outer = useMemo(() => {
    const g = new THREE.PlaneGeometry(80, 60, 80, 60).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, terrain(x, z) - 0.03);
      const d = Math.max(0, Math.hypot(x / (f.W * 0.5), z / (f.H * 0.5)) - 1);
      c.copy(pal.surface).lerp(pal.bg, Math.min(1, d * 0.9));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, [f, pal]);
  return (
    <group>
      <mesh geometry={outer}>
        <meshStandardMaterial vertexColors roughness={1} />
      </mesh>
      <mesh geometry={field} onClick={onPick}>
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive={pal.ink} emissiveIntensity={0.5} roughness={0.95} />
      </mesh>
    </group>
  );
}

function Deposit({ f, tex, showRef, depKey }: { f: Frame; tex: THREE.Texture; showRef: MutableRefObject<Live>; depKey: string }) {
  const geo = useMemo(() => fieldGeometry(f, 0.018, 96), [f]);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const t = useRef(0);
  const reduce = useReducedMotion();
  useEffect(() => void (t.current = 0), [depKey]);
  useFrame((_, dt) => {
    if (!mat.current) return;
    t.current += Math.min(dt, 0.05);
    // препарат «ложится» вслед за дроном: карта проявляется за 3 с после смены режима
    const target = showRef.current.showDrift ? (reduce ? 1 : smooth(0.6, 3.6, t.current)) : 0;
    mat.current.opacity = reduce ? target : THREE.MathUtils.damp(mat.current.opacity, target, 4, Math.min(dt, 0.05));
  });
  return (
    <mesh geometry={geo} renderOrder={1}>
      <meshBasicMaterial ref={mat} map={tex} transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/* ---------- посев из инстансов: цвет снимка, больные клетки никнут и буреют ---------- */

function Crop({ f, vision, photo, q, pal }: { f: Frame; vision: VisionResult; photo: Uint8ClampedArray | null; q: Q; pal: Pal }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { cols, rows, veg, infest } = vision.grid;
  const per = q === 'high' ? 2 : 1;
  const cellU = f.W / cols;
  const geo = useMemo(() => new THREE.ConeGeometry(0.16, 1, 5).translate(0, 0.5, 0), []);
  const plants = useMemo(() => {
    const out: { x: number; z: number; k: number; c: number }[] = [];
    const rnd = mulberry32(5);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const k = r * cols + c;
        if (veg[k] < 0.35) continue;
        const n = Math.max(1, Math.round(per * Math.min(1, veg[k] + 0.2)));
        for (let j = 0; j < n; j++) {
          const [x, z] = uvToWorld(f, (c + rnd()) / cols, (r + rnd()) / rows);
          out.push({ x, z, k, c: infest[k] });
        }
      }
    return out;
  }, [f, cols, rows, veg, infest, per]);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    const rnd = mulberry32(9);
    plants.forEach((p, i) => {
      const sick = Math.min(1, p.c * 1.6);
      const hgt = cellU * (0.22 + rnd() * 0.18) * (1 - sick * 0.4);
      o.position.set(p.x, terrain(p.x, p.z), p.z);
      o.rotation.set((rnd() - 0.5) * 0.2 + sick * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.2);
      o.scale.set(cellU * 0.32, hgt, cellU * 0.32);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (photo) {
        const k = p.k * 4;
        col.setRGB(Math.min(1, (photo[k] / 255) * 1.2), Math.min(1, (photo[k + 1] / 255) * 1.2), Math.min(1, (photo[k + 2] / 255) * 1.2), THREE.SRGBColorSpace);
      } else col.copy(pal.ink2).multiplyScalar(0.45);
      col.lerp(pal.necrosis, sick * 0.85);
      m.setColorAt(i, col);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [plants, photo, cellU, pal]);
  if (!plants.length) return null;
  return (
    <instancedMesh key={plants.length} ref={ref} args={[geo, undefined, plants.length]} frustumCulled={false}>
      <meshStandardMaterial roughness={0.9} flatShading />
    </instancedMesh>
  );
}

/* ---------- очаги: кольцо по рельефу и световой столб, зеленеют, когда препарат на них лёг ---------- */

const BEAM_VERT = /* glsl */ `
varying float vY;
void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uCol; uniform float uOp;
varying float vY;
void main(){ float k = clamp(1.0 - vY, 0.0, 1.0); float a = clamp(k * k * uOp, 0.0, 1.0); gl_FragColor = vec4(uCol * 1.6, a); }`;

function Beacons({ f, vision, pal, liveRef, dep }: { f: Frame; vision: VisionResult; pal: Pal; liveRef: MutableRefObject<Live>; dep: Float32Array | null }) {
  const items = useMemo(() => {
    const cls: Record<string, THREE.Color> = { rust: pal.necrosis, necrosis: pal.necrosis, mildew: pal.mildew, weed: pal.weed };
    return vision.detections.map((d) => {
      const [x, z] = uvToWorld(f, d.centroid.x, d.centroid.y);
      const rM = Math.max(Math.sqrt(d.areaM2 / Math.PI), 0.5 * Math.min(d.box.w * f.widthM, d.box.h * f.heightM), 3);
      const r = Math.max(0.18, rM * f.uPerM);
      return { id: d.id, x, z, r, col: cls[d.cls] ?? pal.necrosis, cell: Math.min(vision.grid.rows - 1, Math.floor(d.centroid.y * vision.grid.rows)) * vision.grid.cols + Math.min(vision.grid.cols - 1, Math.floor(d.centroid.x * vision.grid.cols)) };
    });
  }, [vision, f, pal]);
  const cover = useMemo(() => {
    if (!dep) return items.map(() => 0);
    let mx = 0;
    for (let k = 0; k < dep.length; k++) mx = Math.max(mx, dep[k]);
    return items.map((it) => (mx > 0 ? smooth(0.15, 0.6, dep[it.cell] / mx) : 0));
  }, [items, dep]);
  const rings = useMemo(() => items.map((it) => groundRing(it.x, it.z, it.r * 0.9, it.r, 64, 0.05)), [items]);
  const ringMats = useRef<THREE.MeshBasicMaterial[]>([]);
  const beamMats = useRef<THREE.ShaderMaterial[]>([]);
  const k = useRef<number[]>([]);
  const tmp = useMemo(() => new THREE.Color(), []);
  const reduce = useReducedMotion();
  useFrame(({ clock }, dt) => {
    const show = liveRef.current.showDrift;
    items.forEach((it, i) => {
      k.current[i] = THREE.MathUtils.damp(k.current[i] ?? 0, show ? cover[i] : 0, reduce ? 1e3 : 1.6, Math.min(dt, 0.05) || 0.05);
      tmp.copy(it.col).lerp(pal.leaf, k.current[i]);
      const blink = 0.7 + 0.3 * Math.sin(clock.elapsedTime * 2.4 + i);
      const rm = ringMats.current[i];
      if (rm) (rm.color.copy(tmp).multiplyScalar(1.5), (rm.opacity = 0.9 * blink));
      const bm = beamMats.current[i];
      if (bm) (bm.uniforms.uCol.value.copy(tmp), (bm.uniforms.uOp.value = 0.32 * blink * (1 - k.current[i] * 0.55)));
    });
  });
  return (
    <group>
      {items.map((it, i) => (
        <group key={it.id}>
          <mesh geometry={rings[i]} renderOrder={2}>
            <meshBasicMaterial ref={(m) => void (m && (ringMats.current[i] = m))} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[it.x, terrain(it.x, it.z) + 0.9, it.z]} renderOrder={3}>
            <cylinderGeometry args={[it.r * 0.92, it.r * 0.92, 1.8, 40, 1, true]} />
            <shaderMaterial
              ref={(m) => void (m && (beamMats.current[i] = m))}
              vertexShader={BEAM_VERT}
              fragmentShader={BEAM_FRAG}
              uniforms={{ uCol: { value: it.col.clone() }, uOp: { value: 0.3 } }}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ---------- ульи: буфер краснеет, если облако до него дотянулось; над ульями пчёлы ---------- */

function Hives({ f, zones, pal, loads, bufU, q, liveRef }: { f: Frame; zones: Zone[]; pal: Pal; loads: Record<string, number>; bufU: number; q: Q; liveRef: MutableRefObject<Live> }) {
  const hives = useMemo(
    () =>
      zones
        .filter((z) => z.kind === 'hive' && z.center)
        .map((z) => {
          const [x, z2] = uvToWorld(f, z.center!.x, z.center!.y);
          return { id: z.id, x, z: z2 };
        }),
    [zones, f],
  );
  const geos = useMemo(() => hives.map((h) => ({ ring: groundRing(h.x, h.z, bufU * 0.94, bufU, 80, 0.04), fill: groundRing(h.x, h.z, 0, bufU * 0.94, 64, 0.035) })), [hives, bufU]);
  const ringM = useRef<THREE.MeshBasicMaterial[]>([]);
  const fillM = useRef<THREE.MeshBasicMaterial[]>([]);
  const pulse = useRef<THREE.Mesh[]>([]);
  const heat = useRef<number[]>([]);
  const tmp = useMemo(() => new THREE.Color(), []);
  const reduce = useReducedMotion();
  useFrame(({ clock }, dt) => {
    const show = liveRef.current.showDrift;
    hives.forEach((h, i) => {
      const hot = show && (loads[h.id] ?? 0) > 0.05 ? 1 : 0;
      heat.current[i] = THREE.MathUtils.damp(heat.current[i] ?? 0, hot, reduce ? 1e3 : 2.2, Math.min(dt, 0.05) || 0.05);
      const k = heat.current[i];
      tmp.copy(pal.pollen).lerp(pal.rust, k);
      ringM.current[i]?.color.copy(tmp).multiplyScalar(1 + k * 0.8);
      if (fillM.current[i]) (fillM.current[i].color.copy(tmp), (fillM.current[i].opacity = 0.08 + 0.16 * k));
      const p = pulse.current[i];
      if (p) {
        const s = (clock.elapsedTime * 0.8 + i * 0.27) % 1;
        p.scale.setScalar(1 + s * 0.5);
        const m = p.material as THREE.MeshBasicMaterial;
        m.opacity = (1 - s) * 0.7 * k;
        m.color.copy(pal.rust).multiplyScalar(1.6);
      }
    });
  });
  const homes = useMemo(() => hives.map((h) => ({ x: h.x, z: h.z, r: 1 })), [hives]);
  return (
    <group>
      {hives.map((h, i) => {
        const y = terrain(h.x, h.z);
        return (
          <group key={h.id}>
            <mesh geometry={geos[i].fill} renderOrder={1}>
              <meshBasicMaterial ref={(m) => void (m && (fillM.current[i] = m))} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
            </mesh>
            <mesh geometry={geos[i].ring} renderOrder={2}>
              <meshBasicMaterial ref={(m) => void (m && (ringM.current[i] = m))} transparent opacity={0.95} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
            </mesh>
            <mesh ref={(m) => void (m && (pulse.current[i] = m))} position={[h.x, y + 0.06, h.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[bufU * 0.96, bufU, 72]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} toneMapped={false} />
            </mesh>
            <group position={[h.x, y, h.z]} scale={0.8}>
              <mesh position={[0, 0.17, 0]}>
                <boxGeometry args={[0.34, 0.26, 0.28]} />
                <meshStandardMaterial color={pal.pollen} roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.33, 0]}>
                <boxGeometry args={[0.4, 0.06, 0.34]} />
                <meshStandardMaterial color={pal.ink2} roughness={0.5} />
              </mesh>
            </group>
          </group>
        );
      })}
      {homes.length > 0 && <Bees homes={homes} q={q} pal={pal} />}
    </group>
  );
}

function Bees({ homes, q, pal }: { homes: { x: number; z: number }[]; q: Q; pal: Pal }) {
  const per = q === 'high' ? 28 : 12;
  const mat = useRef<THREE.ShaderMaterial>(null);
  const dpr = useThree((s) => s.viewport.dpr);
  const geo = useMemo(() => {
    const n = homes.length * per;
    const home = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    const rnd = mulberry32(3);
    for (let i = 0; i < n; i++) {
      const h = homes[Math.floor(i / per)];
      home.set([h.x, 0, h.z], i * 3);
      seed[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(home.slice(), 3));
    g.setAttribute('aHome', new THREE.BufferAttribute(home, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [homes, per]);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPixel: { value: 1 }, uCol: { value: pal.glow.clone() }, uOpacity: { value: 0.95 } }), [pal]);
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

/* ---------- предписание: точки выпуска поднимаются по порядку маршрута, дуги к очагам ---------- */

function Route({ f, vision, plan, pal, hU }: { f: Frame; vision: VisionResult; plan: Plan; pal: Pal; hU: number }) {
  const { cols, rows } = vision.grid;
  const pts = useMemo(
    () =>
      plan.route
        .map((i) => plan.points[i])
        .filter(Boolean)
        .map((p) => {
          const [x, z] = uvToWorld(f, (p.col + 0.5) / cols, (p.row + 0.5) / rows);
          const [hx, hz] = uvToWorld(f, (p.hitCol + 0.5) / cols, (p.hitRow + 0.5) / rows);
          return { id: p.id, x, z, hx, hz, gy: terrain(x, z) };
        }),
    [plan, f, cols, rows],
  );
  const path = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (!b) {
        out.push([a.x, terrain(a.x, a.z) + 0.06, a.z]);
        break;
      }
      const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2));
      for (let j = 0; j < n; j++) {
        const x = a.x + ((b.x - a.x) * j) / n;
        const z = a.z + ((b.z - a.z) * j) / n;
        out.push([x, terrain(x, z) + 0.06, z]);
      }
    }
    return out;
  }, [pts]);
  const beams = useRef<THREE.Group[]>([]);
  const line = useRef<THREE.Object3D & { material?: { dashOffset: number; opacity: number } }>(null);
  const t = useRef(0);
  const reduce = useReducedMotion();
  useEffect(() => void (t.current = reduce ? 99 : 0), [plan, reduce]);
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05);
    const per = Math.min(0.14, 1.6 / Math.max(1, pts.length));
    beams.current.forEach((b, i) => {
      if (!b) return;
      const k = smooth(0.3 + i * per, 0.75 + i * per, t.current);
      b.scale.set(1, Math.max(0.001, k), 1);
      b.visible = k > 0.001;
    });
    if (line.current?.material) {
      line.current.material.dashOffset -= Math.min(dt, 0.05) * 0.6;
      line.current.material.opacity = smooth(0.2, 1.2, t.current) * 0.9;
    }
  });
  return (
    <group>
      {path.length > 1 && <Line ref={line as never} points={path} color={pal.leaf} lineWidth={1.6} dashed dashSize={0.16} gapSize={0.12} transparent depthWrite={false} toneMapped={false} />}
      {pts.map((p, i) => {
        const top = p.gy + hU;
        const far = Math.hypot(p.hx - p.x, p.hz - p.z) > 0.15;
        const ty = terrain(p.hx, p.hz) + 0.08;
        return (
          <group key={p.id}>
            <group ref={(g) => void (g && (beams.current[i] = g))} position={[p.x, p.gy, p.z]}>
              <mesh position={[0, hU / 2, 0]}>
                <cylinderGeometry args={[0.018, 0.018, hU, 6]} />
                <meshBasicMaterial color={pal.leaf} toneMapped={false} transparent opacity={0.85} />
              </mesh>
              <mesh position={[0, hU, 0]}>
                <sphereGeometry args={[0.075, 16, 12]} />
                <meshBasicMaterial color={pal.leaf.clone().multiplyScalar(2.2)} toneMapped={false} />
              </mesh>
            </group>
            {far && (
              <QuadraticBezierLine
                start={[p.x, top, p.z]}
                end={[p.hx, ty, p.hz]}
                mid={[(p.x + p.hx) / 2, top + 0.35, (p.z + p.hz) / 2]}
                color={pal.leaf.clone().multiplyScalar(1.4)}
                lineWidth={1.4}
                transparent
                opacity={0.7}
                toneMapped={false}
                depthWrite={false}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}

/* ---------- дрон и облако капель: физика движка, светящиеся следы, тень облака ---------- */

const SPRAY_VERT = /* glsl */ `
attribute float aA, aS, aC;
uniform float uPixel;
varying float vA, vC;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vA = aA; vC = aC;
  gl_PointSize = aS * uPixel * (16.0 / -mv.z);
}`;
const SPRAY_FRAG = /* glsl */ `
uniform vec3 uColA, uColB;
varying float vA, vC;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uColA, uColB, vC), a * 0.55);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// тень облака: та же точка, спроецированная по солнцу на рельеф
const SHADOW_VERT = /* glsl */ `
attribute float aA, aS;
uniform float uPixel;
uniform vec2 uSun;
varying float vA;
${TERRAIN_GLSL}
void main(){
  float h = max(position.y - terrain(position.xz), 0.0);
  vec2 xz = position.xz + uSun * h;
  vec4 mv = modelViewMatrix * vec4(xz.x, terrain(xz) + 0.03, xz.y, 1.0);
  gl_Position = projectionMatrix * mv;
  vA = aA * (0.25 + 0.75 * smoothstep(0.05, 0.8, h));
  gl_PointSize = aS * 2.4 * uPixel * (16.0 / -mv.z);
}`;
const SHADOW_FRAG = /* glsl */ `
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vA * 0.16;
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;
const TRAIL_VERT = /* glsl */ `
attribute float aA, aC;
varying float vA, vC;
void main(){ vA = aA; vC = aC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TRAIL_FRAG = /* glsl */ `
uniform vec3 uColA, uColB;
varying float vA, vC;
void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(mix(uColA, uColB, vC) * 2.4, clamp(vA, 0.0, 1.0)); }`;

type P = { p: Particle; wx: number; wy: number; land: number; c: number; tr: number; alive: boolean };

function Sim({
  f,
  vision,
  plan,
  blanketMask,
  liveRef,
  droneRef,
  q,
  pal,
  reduce,
  mode,
  showDrift,
}: {
  f: Frame;
  vision: VisionResult | null;
  plan: Plan | null;
  blanketMask: Uint8Array | null;
  liveRef: MutableRefObject<Live>;
  droneRef: MutableRefObject<DroneState>;
  q: Q;
  pal: Pal;
  reduce: boolean;
  mode: Mode;
  showDrift: boolean;
}) {
  const MAXP = q === 'high' ? 2600 : 1100;
  const TR = q === 'high' ? 90 : 36;
  const HIST = 20;
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);
  const drone = useRef<THREE.Group>(null);
  const dShadow = useRef<THREE.Mesh>(null);
  const rotors = useRef<THREE.Group[]>([]);
  const sprayMat = useRef<THREE.ShaderMaterial>(null);
  const shadowMat = useRef<THREE.ShaderMaterial>(null);

  const cols = vision?.grid.cols ?? 48;
  const rows = vision?.grid.rows ?? 32;
  const cellM = vision?.grid.cellM ?? f.widthM / 48;
  const blanket = useMemo(() => polyline(blanketPath(blanketMask, cols, rows)), [blanketMask, cols, rows]);
  const route = useMemo(() => (plan ? plan.route.map((i) => plan.points[i]).filter(Boolean).map((p) => ({ x: (p.col + 0.5) / cols, y: (p.row + 0.5) / rows })) : []), [plan, cols, rows]);

  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage));
    return g;
  }, [MAXP]);
  const trailGeo = useMemo(() => {
    const n = TR * (HIST - 1) * 2;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    return g;
  }, [TR]);

  const sim = useRef({
    parts: [] as P[],
    hist: new Float32Array(0),
    histN: new Int16Array(0),
    trOwner: new Int32Array(0),
    trC: new Float32Array(0),
    trA: new Float32Array(0),
    rnd: mulberry32(17),
    tSim: 0,
    tMode: 0,
    from: new THREE.Vector3(),
    prev: new THREE.Vector3(),
    clock: 0,
    histClock: 0,
  });
  useEffect(() => {
    const s = sim.current;
    s.hist = new Float32Array(TR * HIST * 3);
    s.histN = new Int16Array(TR);
    s.trOwner = new Int32Array(TR).fill(-1);
    s.trC = new Float32Array(TR);
    s.trA = new Float32Array(TR);
    s.parts = [];
  }, [TR]);
  // смена режима или маршрута: дрон заново пролетает маршрут, стартуя с того места, где был
  useEffect(() => {
    const s = sim.current;
    s.tMode = 0;
    s.from.copy(droneRef.current.pos);
  }, [mode, showDrift, plan, blanketMask, droneRef]);

  const park = useMemo(() => {
    const [x, z] = uvToWorld(f, 0.04, 0.96);
    return new THREE.Vector3(x, terrain(x, z) + 0.12, z);
  }, [f]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const vel = useMemo(() => new THREE.Vector3(), []);
  const Tg = useRef<Turb>({ ...liveRef.current.T });

  const advance = (dtReal: number) => {
    const s = sim.current;
    const L = liveRef.current;
    const dt = dtReal * SPEED;
    s.tSim += dt;
    s.tMode += dt;
    s.clock += dtReal;
    const hU = L.drift.releaseH * f.uPerM * f.V;
    // порывы: общий множитель ветра пульсирует, если порыв выше среднего ветра
    const tt = s.clock;
    const g = 0.55 * Math.sin(tt * 0.9) + 0.3 * Math.sin(tt * 2.3 + 1.3) + 0.15 * Math.sin(tt * 5.1 + 0.4);
    L.gustK = Math.max(0, g);
    L.gustMul = 1 + (Math.max(0, L.drift.gust - L.drift.wind) / Math.max(1, L.drift.wind)) * 0.8 * L.gustK;
    Object.assign(Tg.current, L.T);
    Tg.current.uh = L.T.uh * L.gustMul;
    const { tx, ty } = windTo(L.drift.windDir);

    // дрон
    let goalU = { x: 0.04, y: 0.96 };
    let emitN = 0;
    let emitR = cellM * 0.8;
    let flyH = hU;
    let parked = !L.showDrift;
    if (!parked && L.mode === 'smart' && route.length) {
      const hover = 0.9;
      const fly = 0.7;
      const cyc = route.length * (hover + fly) + 1.5;
      const t = s.tMode % cyc;
      const i = Math.min(route.length - 1, Math.floor(t / (hover + fly)));
      const local = t - i * (hover + fly);
      const a = route[i];
      if (local < hover && t < route.length * (hover + fly)) {
        goalU = a;
        emitN = 7;
        emitR = L.spotR;
      } else {
        const b = route[Math.min(route.length - 1, i + 1)];
        const k = smooth(0, 1, (local - hover) / fly);
        goalU = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
    } else if (!parked && blanket.total > 0) {
      const period = 26;
      const sPos = (s.tMode % period) / period;
      goalU = blanket.at(sPos);
      const c = Math.min(cols - 1, Math.max(0, Math.floor(goalU.x * cols)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor(goalU.y * rows)));
      if (blanketMask?.[r * cols + c]) emitN = 5;
      flyH = hU * 1.1;
    } else parked = true;
    const [gx, gz] = uvToWorld(f, goalU.x, goalU.y);
    tmp.set(gx, terrain(gx, gz) + (parked ? 0.12 : flyH), gz);
    // плавный перелёт к началу маршрута после смены режима
    const blend = smooth(0, 2.2, s.tMode);
    if (blend < 1) {
      tmp.lerp(s.from, 1 - blend);
      tmp.y += Math.sin(blend * Math.PI) * 0.5;
      if (blend < 0.5) emitN = 0;
    }
    if (parked && !L.showDrift) tmp.copy(park);
    const D = droneRef.current;
    vel.copy(tmp).sub(D.pos);
    D.pos.copy(tmp);
    if (vel.lengthSq() > 1e-7) {
      const hv = vel.clone().setY(0);
      if (hv.lengthSq() > 1e-8) D.head.lerp(hv.normalize(), Math.min(1, dtReal * 6)).normalize();
    }
    if (drone.current) {
      drone.current.position.copy(D.pos);
      const yaw = Math.atan2(-D.head.z, D.head.x);
      drone.current.rotation.y = yaw;
      const sp = dtReal > 0 ? Math.min(1, vel.length() / dtReal / 2) : 0;
      drone.current.rotation.z = THREE.MathUtils.damp(drone.current.rotation.z, -sp * 0.25, 6, dtReal || 0.016);
    }
    if (dShadow.current) {
      const h = D.pos.y - terrain(D.pos.x, D.pos.z);
      const sx = D.pos.x + h * 0.55;
      const sz = D.pos.z + h * 0.35;
      dShadow.current.position.set(sx, terrain(sx, sz) + 0.025, sz);
      (dShadow.current.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - Math.min(0.7, h / 3));
    }
    const spin = parked ? 6 : 40;
    rotors.current.forEach((r, i) => r && (r.rotation.y += (i % 2 ? -1 : 1) * spin * dtReal));

    // выпуск капель в метрах снимка
    const nEmit = Math.round(emitN * Math.min(3, dtReal * 60));
    if (nEmit > 0) {
      const xm = goalU.x * f.widthM;
      const ym = goalU.y * f.heightM;
      const cKind = L.mode === 'smart' ? 1 : 0;
      for (let i = 0; i < nEmit && s.parts.length < MAXP; i++) {
        const pt = spawn(s.rnd, Tg.current, L.drift.droplet, emitR, L.drift.evap);
        const P0: P = { p: pt, wx: xm + pt.x, wy: ym + pt.y, land: -1, c: cKind, tr: -1, alive: true };
        // каждая N-я капля оставляет светящийся след
        if (s.rnd() < (q === 'high' ? 0.06 : 0.05)) {
          const slot = s.trOwner.indexOf(-1);
          if (slot >= 0) {
            P0.tr = slot;
            s.trOwner[slot] = 1;
            s.histN[slot] = 0;
          }
        }
        s.parts.push(P0);
      }
    }

    // шаг физики: смещение в осях ветра поворачивается в мир по текущему ветру, компас гнёт облако сразу
    const dry = Math.min(1, Math.max(0, (1 - L.drift.evap) / 0.25));
    const pos = geo.attributes.position.array as Float32Array;
    const aA = geo.attributes.aA.array as Float32Array;
    const aS = geo.attributes.aS.array as Float32Array;
    const aC = geo.attributes.aC.array as Float32Array;
    const stepDt = Math.min(0.08, dt);
    const sampleHist = s.clock - s.histClock > 0.045;
    if (sampleHist) s.histClock = s.clock;
    let n = 0;
    for (let i = s.parts.length - 1; i >= 0; i--) {
      const P1 = s.parts[i];
      const pt = P1.p;
      if (P1.land < 0) {
        const x0 = pt.x;
        const y0 = pt.y;
        step(pt, Tg.current, stepDt, s.rnd);
        const dx = pt.x - x0;
        const dy = pt.y - y0;
        P1.wx += dx * tx - dy * ty;
        P1.wy += dx * ty + dy * tx;
        if (pt.z <= 0) {
          pt.z = 0;
          P1.land = 0;
        }
      } else P1.land += dt;
      const out = P1.wx < -f.widthM * 0.4 || P1.wx > f.widthM * 1.4 || P1.wy < -f.heightM * 0.4 || P1.wy > f.heightM * 1.4;
      // испарение: в сухую жару мелкие капли тают быстрее
      const evapRate = 0.015 + 0.2 * dry * (pt.vs < 0.6 ? 1.6 : 1);
      const melt = Math.exp(-pt.t * evapRate);
      if (out || pt.t > 45 || P1.land > 2.2 || melt < 0.08) {
        if (P1.tr >= 0) s.trOwner[P1.tr] = -1;
        s.parts[i] = s.parts[s.parts.length - 1];
        s.parts.pop();
        continue;
      }
      const [X, Z] = mToWorld(f, P1.wx, P1.wy);
      const Y = terrain(X, Z) + 0.03 + pt.z * f.uPerM * f.V;
      const zr = Math.min(1, pt.z / Math.max(0.5, Tg.current.H));
      pos[n * 3] = X;
      pos[n * 3 + 1] = Y;
      pos[n * 3 + 2] = Z;
      aA[n] = (P1.land < 0 ? 0.55 + 0.45 * zr : 0.6 * (1 - P1.land / 2.2)) * melt;
      aS[n] = (3.2 + 5 * (1 - zr)) * (0.55 + 0.45 * melt) * (P1.land < 0 ? 1 : 0.8);
      aC[n] = P1.c;
      n++;
      if (P1.tr >= 0 && (sampleHist || s.histN[P1.tr] === 0)) {
        const base = P1.tr * HIST * 3;
        s.hist.copyWithin(base + 3, base, base + (HIST - 1) * 3);
        s.hist[base] = X;
        s.hist[base + 1] = Y;
        s.hist[base + 2] = Z;
        if (s.histN[P1.tr] === 0) for (let j = 1; j < HIST; j++) s.hist.set([X, Y, Z], base + j * 3);
        s.histN[P1.tr] = Math.min(HIST, s.histN[P1.tr] + 1);
        // хвост помнит цвет режима и тает вместе с каплей
        s.trC[P1.tr] = P1.c;
        s.trA[P1.tr] = melt * (P1.land < 0 ? 1 : 1 - P1.land / 2.2);
      }
    }
    geo.setDrawRange(0, n);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aA.needsUpdate = true;
    geo.attributes.aS.needsUpdate = true;
    geo.attributes.aC.needsUpdate = true;

    // следы
    const tp = trailGeo.attributes.position.array as Float32Array;
    const ta = trailGeo.attributes.aA.array as Float32Array;
    const tc = trailGeo.attributes.aC.array as Float32Array;
    const { trC, trA } = s;
    let v = 0;
    for (let t = 0; t < TR; t++) {
      const live = s.trOwner[t] >= 0 && s.histN[t] > 0;
      const base = t * HIST * 3;
      const life = live ? trA[t] : 0;
      for (let j = 0; j < HIST - 1; j++) {
        const a0 = base + j * 3;
        const a1 = base + (j + 1) * 3;
        tp.set(s.hist.subarray(a0, a0 + 3), v * 3);
        tp.set(s.hist.subarray(a1, a1 + 3), (v + 1) * 3);
        const fa = (1 - j / (HIST - 1)) * 0.85 * life;
        const fb = (1 - (j + 1) / (HIST - 1)) * 0.85 * life;
        ta[v] = fa;
        ta[v + 1] = fb;
        tc[v] = tc[v + 1] = trC[t];
        v += 2;
      }
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.aA.needsUpdate = true;
    trailGeo.attributes.aC.needsUpdate = true;
  };

  useFrame((_, dt) => {
    if (sprayMat.current) sprayMat.current.uniforms.uPixel.value = dpr;
    if (shadowMat.current) shadowMat.current.uniforms.uPixel.value = dpr;
    if (reduce) return;
    advance(Math.min(dt, 0.05));
  });
  // без движения: прогнать модель вперёд и показать один кадр облака
  useEffect(() => {
    if (!reduce) return;
    sim.current.parts = [];
    sim.current.tMode = 3;
    for (let i = 0; i < 110; i++) advance(0.05);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce, mode, showDrift, plan, blanketMask, liveRef.current.drift]);

  const sprayU = useMemo(() => ({ uPixel: { value: 1 }, uColA: { value: pal.plume.clone() }, uColB: { value: pal.leaf.clone() } }), [pal]);
  const shadowU = useMemo(() => ({ uPixel: { value: 1 }, uSun: { value: new THREE.Vector2(0.55, 0.35) } }), []);
  const trailU = useMemo(() => ({ uColA: { value: pal.plume.clone() }, uColB: { value: pal.leaf.clone() } }), [pal]);
  return (
    <group>
      <points geometry={geo} frustumCulled={false} renderOrder={4}>
        <shaderMaterial ref={shadowMat} vertexShader={SHADOW_VERT} fragmentShader={SHADOW_FRAG} uniforms={shadowU} transparent depthWrite={false} />
      </points>
      <points geometry={geo} frustumCulled={false} renderOrder={6}>
        <shaderMaterial ref={sprayMat} vertexShader={SPRAY_VERT} fragmentShader={SPRAY_FRAG} uniforms={sprayU} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>
      <lineSegments geometry={trailGeo} frustumCulled={false} renderOrder={5}>
        <shaderMaterial vertexShader={TRAIL_VERT} fragmentShader={TRAIL_FRAG} uniforms={trailU} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </lineSegments>
      <mesh ref={dShadow} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
        <circleGeometry args={[0.42, 28]} />
        <meshBasicMaterial color={pal.bg} transparent opacity={0.4} depthWrite={false} />
      </mesh>
      <group ref={drone} scale={0.85}>
        <DroneBody rotorsRef={rotors} />
      </group>
    </group>
  );
}

/* ---------- ветер: штрихи плывут по накопленному смещению, поворот компаса не дёргает картинку ---------- */

const WIND_VERT = /* glsl */ `
uniform vec2 uOff, uDir, uBox;
uniform float uLen;
attribute vec3 aStart;
attribute float aEnd;
varying float vA;
void main(){
  vec2 p = aStart.xz + uOff;
  p = mod(p + uBox, uBox * 2.0) - uBox;
  p -= uDir * uLen * aEnd;
  vec4 mv = modelViewMatrix * vec4(p.x, aStart.y, p.y, 1.0);
  gl_Position = projectionMatrix * mv;
  float edge = (1.0 - smoothstep(uBox.x * 0.75, uBox.x, abs(p.x))) * (1.0 - smoothstep(uBox.y * 0.75, uBox.y, abs(p.y)));
  vA = edge * (1.0 - aEnd * 0.92);
}`;
const WIND_FRAG = /* glsl */ `
uniform vec3 uCol;
uniform float uOpacity;
varying float vA;
void main(){
  gl_FragColor = vec4(uCol, clamp(vA * uOpacity, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function WindField({ f, liveRef, q, pal, reduce }: { f: Frame; liveRef: MutableRefObject<Live>; q: Q; pal: Pal; reduce: boolean }) {
  const n = q === 'high' ? 560 : 220;
  const mat = useRef<THREE.ShaderMaterial>(null);
  const geo = useMemo(() => {
    const start = new Float32Array(n * 6);
    const end = new Float32Array(n * 2);
    const rnd = mulberry32(21);
    for (let i = 0; i < n; i++) {
      const x = (rnd() - 0.5) * f.W * 1.5;
      const z = (rnd() - 0.5) * f.H * 1.5;
      const y = 0.3 + rnd() * 1.9;
      start.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(start.slice(), 3));
    g.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    return g;
  }, [n, f]);
  const uniforms = useMemo(
    () => ({
      uOff: { value: new THREE.Vector2() },
      uDir: { value: new THREE.Vector2(1, 0) },
      uBox: { value: new THREE.Vector2(f.W * 0.75, f.H * 0.75) },
      uLen: { value: 0.4 },
      uCol: { value: pal.wind.clone() },
      uOpacity: { value: 0.3 },
    }),
    [f, pal],
  );
  useFrame((_, dtRaw) => {
    const m = mat.current;
    if (!m) return;
    const L = liveRef.current;
    const dt = reduce ? 0 : Math.min(dtRaw, 0.05);
    const { tx, ty } = windTo(L.drift.windDir);
    const sp = Math.max(0.12, L.drift.wind * f.uPerM * SPEED * 1.3 * L.gustMul);
    m.uniforms.uDir.value.set(tx, ty);
    m.uniforms.uOff.value.x += tx * sp * dt;
    m.uniforms.uOff.value.y += ty * sp * dt;
    m.uniforms.uLen.value = 0.35 + L.drift.wind * 0.12 * L.gustMul;
    const gusty = L.drift.gust > L.drift.wind + 0.3 ? 1 : 0;
    m.uniforms.uOpacity.value = 0.34 + 0.4 * L.gustK * gusty;
  });
  return (
    <lineSegments geometry={geo} frustumCulled={false}>
      <shaderMaterial ref={mat} vertexShader={WIND_VERT} fragmentShader={WIND_FRAG} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </lineSegments>
  );
}

/* ---------- камера: пролёт при первом включении, пресеты, орбита ---------- */

type Ctl = THREE.EventDispatcher<{ start: object }> & { target: THREE.Vector3; update: () => void };

function Rig({ f, preset, liveRef, droneRef, reduce, onFree }: { f: Frame; preset: { k: PresetKey; n: number }; liveRef: MutableRefObject<Live>; droneRef: MutableRefObject<DroneState>; reduce: boolean; onFree: () => void }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as Ctl | null;
  const invalidate = useThree((s) => s.invalidate);
  const st = useRef({ phase: 'init' as 'init' | 'intro' | 'tween' | 'free' | 'chase', t: 0, fromP: new THREE.Vector3(), fromT: new THREE.Vector3(), toP: new THREE.Vector3(), toT: new THREE.Vector3(), curve: null as THREE.CatmullRomCurve3 | null, target: new THREE.Vector3() });
  const onFreeRef = useRef(onFree);
  onFreeRef.current = onFree;

  const fit = () => {
    const v = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const aspect = size.width / Math.max(1, size.height);
    return Math.max(f.W / (2 * v * aspect), f.H / (2 * v)) * 1.08;
  };
  const goal = (k: PresetKey, P: THREE.Vector3, T: THREE.Vector3) => {
    const d = fit();
    if (k === 'top') {
      P.set(0, d * 1.02, 0.01);
      T.set(0, 0, 0);
    } else if (k === 'wind') {
      const { tx, ty } = windTo(liveRef.current.drift.windDir);
      let nx = -ty;
      let nz = tx;
      if (nz < 0) ((nx = -nx), (nz = -nz));
      P.set(nx * d * 0.82, d * 0.2, nz * d * 0.82);
      T.set(0, 0.5, 0);
    } else {
      const aspect = size.width / Math.max(1, size.height);
      P.set(0, 0.7, 0.86).normalize().multiplyScalar(d * (aspect < 1.2 ? 0.94 : 1.02));
      T.set(0, 0, 0.35);
    }
  };

  useEffect(() => {
    const s = st.current;
    if (s.phase === 'init' || s.phase === 'intro') return;
    if (preset.k === 'drone') s.phase = 'chase';
    else {
      s.fromP.copy(camera.position);
      s.fromT.copy(s.target);
      goal(preset.k, s.toP, s.toT);
      s.t = 0;
      s.phase = 'tween';
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.n]);

  useEffect(() => {
    if (!controls) return;
    // пользователь взялся за камеру: пролёт и пресет уступают управление
    const on = () => {
      const s = st.current;
      if (s.phase !== 'free') {
        s.phase = 'free';
        onFreeRef.current();
      }
    };
    controls.addEventListener('start', on);
    return () => controls.removeEventListener('start', on);
  }, [controls]);

  useFrame((_, dtRaw) => {
    const s = st.current;
    const dt = Math.min(dtRaw, 0.05);
    if (s.phase === 'init') {
      goal('home', s.toP, s.toT);
      if (reduce) {
        camera.position.copy(s.toP);
        s.target.copy(s.toT);
        s.phase = 'free';
      } else {
        const d = s.toP.length();
        const at = (ang: number, r: number, y: number) => new THREE.Vector3(Math.sin(ang) * r, y, Math.cos(ang) * r);
        s.curve = new THREE.CatmullRomCurve3([at(-1.35, d * 1.25, 0.9), at(-0.75, d * 0.62, d * 0.16), at(-0.25, d * 0.85, d * 0.45), s.toP.clone()], false, 'centripetal');
        s.fromT.set(-f.W * 0.22, 0.3, 0);
        s.t = 0;
        s.phase = 'intro';
      }
    }
    if (s.phase === 'intro' && s.curve) {
      s.t += dt;
      const k = smooth(0, 2.8, s.t);
      camera.position.copy(s.curve.getPoint(k));
      s.target.lerpVectors(s.fromT, s.toT, smooth(0, 1, k * 1.15));
      if (k >= 1) s.phase = 'free';
    } else if (s.phase === 'tween') {
      s.t += dt;
      const k = reduce ? 1 : smooth(0, 0.9, s.t);
      camera.position.lerpVectors(s.fromP, s.toP, k);
      s.target.lerpVectors(s.fromT, s.toT, k);
      if (k >= 1) s.phase = 'free';
    } else if (s.phase === 'chase') {
      const D = droneRef.current;
      const want = D.pos.clone().addScaledVector(D.head, -2.4).add(new THREE.Vector3(0, 1.1, 0));
      const look = D.pos.clone().addScaledVector(D.head, 1.6);
      look.y -= 0.4;
      const lam = reduce ? 100 : 3.5;
      camera.position.set(THREE.MathUtils.damp(camera.position.x, want.x, lam, dt), THREE.MathUtils.damp(camera.position.y, want.y, lam, dt), THREE.MathUtils.damp(camera.position.z, want.z, lam, dt));
      s.target.set(THREE.MathUtils.damp(s.target.x, look.x, lam * 1.4, dt), THREE.MathUtils.damp(s.target.y, look.y, lam * 1.4, dt), THREE.MathUtils.damp(s.target.z, look.z, lam * 1.4, dt));
    } else if (controls) {
      s.target.copy(controls.target);
      return;
    }
    if (controls) {
      controls.target.copy(s.target);
      controls.update();
    } else camera.lookAt(s.target);
  });
  return null;
}

/* ---------- сцена ---------- */

export default function DriftTwin3D(p: TwinProps) {
  const { scene, img, vision, stage, zones, plan, blanketMask, mode, drift, spotR, showMask, addingHive, onAddHive, active } = p;
  const reduce = !!useReducedMotion();
  const q: Q = useMemo(() => (lowPower() ? 'low' : 'high'), []);
  const f = useMemo(() => frameOf(scene), [scene]);
  const pal = useMemo(palette, []);
  const showDrift = stage === 'drift' || stage === 'plan';
  const dep = plan && showDrift ? (mode === 'smart' ? plan.depSmart : plan.depBlanket) : null;
  const bufM = hiveBufferM(scene);
  const loads = useMemo(() => hiveLoads(vision, dep, zones, scene, bufM), [vision, dep, zones, scene, bufM]);
  const T = useMemo(() => turbulence(drift), [drift]);
  const liveRef = useRef<Live>({ drift, mode, showDrift, spotR, T, gustMul: 1, gustK: 0 });
  Object.assign(liveRef.current, { drift, mode, showDrift, spotR, T });
  const droneRef = useRef<DroneState>({ pos: new THREE.Vector3(), head: new THREE.Vector3(1, 0, 0) });
  const [preset, setPreset] = useState<{ k: PresetKey | 'free'; n: number }>({ k: 'home', n: 0 });

  // текстура поля
  const fieldCanvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = q === 'high' ? 1600 : 1024;
    c.height = Math.round((c.width * scene.heightM) / scene.widthM);
    return c;
  }, [q, scene.heightM, scene.widthM]);
  const fieldTex = useMemo(() => {
    const t = new THREE.CanvasTexture(fieldCanvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [fieldCanvas]);
  useEffect(() => {
    paintField(fieldCanvas, img, stage === 'scan' ? null : vision, zones, plan, showMask);
    fieldTex.needsUpdate = true;
  }, [fieldCanvas, fieldTex, img, vision, zones, plan, showMask, stage]);

  const depCanvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = Math.round((512 * scene.heightM) / scene.widthM);
    return c;
  }, [scene.heightM, scene.widthM]);
  const depTex = useMemo(() => {
    const t = new THREE.CanvasTexture(depCanvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [depCanvas]);
  useEffect(() => {
    paintDeposit(depCanvas, dep, vision?.grid.cols ?? 1, vision?.grid.rows ?? 1, mode === 'smart', mode === 'smart' ? plan?.targetMask : null);
    depTex.needsUpdate = true;
  }, [depCanvas, depTex, dep, vision, mode, plan]);
  useEffect(() => () => (fieldTex.dispose(), depTex.dispose()), [fieldTex, depTex]);

  const photo = useMemo(() => (vision ? samplePhoto(img, vision.grid.cols, vision.grid.rows) : null), [img, vision]);

  const onPick = (e: ThreeEvent<MouseEvent>) => {
    if (!addingHive || e.delta > 6) return;
    e.stopPropagation();
    const uv = worldToUv(f, e.point.x, e.point.z);
    if (uv.x >= 0 && uv.x <= 1 && uv.y >= 0 && uv.y <= 1) onAddHive(uv);
  };

  const hU = drift.releaseH * f.uPerM * f.V;
  const presets: { k: PresetKey; label: string; icon: React.ReactNode }[] = [
    { k: 'home', label: 'Обзор', icon: <Rotate3d size={15} /> },
    { k: 'top', label: 'Сверху', icon: <MapIcon size={15} /> },
    { k: 'wind', label: 'По ветру', icon: <WindIcon size={15} /> },
    { k: 'drone', label: 'За дроном', icon: <DroneIcon size={15} /> },
  ];

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[24px] bg-night select-none max-lg:aspect-square! lg:h-full ${addingHive ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      style={{ aspectRatio: `${scene.widthM} / ${scene.heightM}`, ['--ar' as string]: scene.widthM / scene.heightM }}
      role="img"
      aria-label={`Трёхмерная модель поля «${scene.title}»: очаги, ульи, дрон и облако препарата`}
    >
      <Canvas
        className="absolute! inset-0"
        dpr={q === 'high' ? [1, 1.75] : [1, 1.25]}
        camera={{ fov: 40, near: 0.1, far: 140, position: [0, 14, 16] }}
        gl={{ antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false }}
        frameloop={active ? (reduce ? 'demand' : 'always') : 'never'}
      >
        <color attach="background" args={[pal.bg]} />
        <fog attach="fog" args={[pal.bg, 22, 52]} />
        {/* ночная градация: холодный верхний свет слабее, окружение синее */}
        <hemisphereLight args={[pal.sky, pal.ground, 1.0]} />
        <directionalLight position={[-14, 11, -9]} intensity={1.4} color={pal.sky} />
        <directionalLight position={[10, 12, 8]} intensity={0.4} color={pal.ink2} />
        <Ground f={f} pal={pal} tex={fieldTex} onPick={onPick} />
        <Deposit f={f} tex={depTex} showRef={liveRef} depKey={`${mode}-${showDrift}-${plan?.ms ?? 0}`} />
        {vision && stage !== 'scan' && <Crop f={f} vision={vision} photo={photo} q={q} pal={pal} />}
        {vision && stage !== 'scan' && <Beacons f={f} vision={vision} pal={pal} liveRef={liveRef} dep={dep} />}
        {stage !== 'pick' && <Hives f={f} zones={zones} pal={pal} loads={loads} bufU={bufM * f.uPerM} q={q} liveRef={liveRef} />}
        {plan && vision && stage === 'plan' && mode === 'smart' && <Route f={f} vision={vision} plan={plan} pal={pal} hU={hU} />}
        <Sim f={f} vision={vision} plan={plan} blanketMask={blanketMask} liveRef={liveRef} droneRef={droneRef} q={q} pal={pal} reduce={reduce} mode={mode} showDrift={showDrift} />
        {stage !== 'scan' && <WindField f={f} liveRef={liveRef} q={q} pal={pal} reduce={reduce} />}
        <OrbitControls makeDefault enableDamping dampingFactor={0.09} minDistance={2.5} maxDistance={42} maxPolarAngle={Math.PI * 0.46} rotateSpeed={0.7} zoomSpeed={0.8} />
        <Rig f={f} preset={preset as { k: PresetKey; n: number }} liveRef={liveRef} droneRef={droneRef} reduce={reduce} onFree={() => setPreset((s) => ({ k: 'free', n: s.n }))} />
        {q === 'high' ? (
          <EffectComposer multisampling={4} enableNormalPass={false}>
            <Bloom mipmapBlur intensity={0.9} luminanceThreshold={0.6} luminanceSmoothing={0.25} />
            <Vignette offset={0.3} darkness={0.65} />
          </EffectComposer>
        ) : (
          <EffectComposer multisampling={0} enableNormalPass={false}>
            <Bloom mipmapBlur intensity={0.75} luminanceThreshold={0.62} luminanceSmoothing={0.25} />
          </EffectComposer>
        )}
      </Canvas>

      {/* пресеты камеры */}
      <div className="gs-surface absolute bottom-2 left-2 z-[5] flex gap-0.5 rounded-lg p-[3px] lg:bottom-4 lg:left-4" role="group" aria-label="Камера">
        {presets.map((b) => {
          const on = preset.k === b.k;
          return (
            <button
              key={b.k}
              type="button"
              onClick={() => setPreset((s) => ({ k: b.k, n: s.n + 1 }))}
              aria-pressed={on}
              aria-label={b.label}
              title={b.label}
              className={`gs-ghost press focus-ring flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium max-lg:size-9 max-lg:justify-center max-lg:px-0 ${on ? 'text-ink' : 'text-ink-2 hover:text-ink'}`}
            >
              {b.icon}
              <span className="max-lg:hidden">{b.label}</span>
            </button>
          );
        })}
      </div>
      <div className="gs-surface absolute right-2 top-2 rounded-md p-0.5 lg:right-3 lg:top-3">
        <Hint label="Легенда 3D">
          <span className="grid gap-1.5 py-0.5">
            <span>Тяните, чтобы вращать, колесо или два пальца приближают.</span>
            <span className="text-ink">Следы показывают путь капель по ветру, тень облака лежит на поле, кольца очагов зеленеют, когда препарат на них лёг.</span>
          </span>
        </Hint>
      </div>
      {addingHive && (
        <div className="gs-surface pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-md px-3 py-1.5 text-[13.5px] font-medium">Нажмите на поле, где стоит улей</div>
      )}
    </div>
  );
}
