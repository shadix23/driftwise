import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { beeRisk, offsetMeters, releaseHeight } from '../three/field';
import { hasWebGL, useInView, useQuality, useReducedMotion } from './env';

const FieldScene = lazy(() => import('../three/FieldScene'));

/* ---------- 1. Новизна ---------- */

export function Novelty() {
  return (
    <section id="idea" className="bg-surface py-[clamp(96px,14vh,160px)]">
      <div className="wrap">
        <p className="eyebrow text-green">Главная идея</p>
        <h2 className="display mt-5 max-w-[16ch] text-[clamp(44px,7vw,112px)]">Не где болеет, а откуда брызгать.</h2>
        <div className="mt-[clamp(48px,8vh,88px)] grid gap-6 md:grid-cols-2">
          <DriftDiagram mode="over" />
          <DriftDiagram mode="upwind" />
        </div>
      </div>
    </section>
  );
}

function DriftDiagram({ mode }: { mode: 'over' | 'upwind' }) {
  const up = mode === 'upwind';
  const plume = up ? '#34c77b' : '#ff8a3d';
  const droneX = up ? 470 : 300;
  return (
    <figure className="m-0 rounded-[28px] bg-surface-2 p-6 md:p-8">
      <div className="flex items-baseline justify-between">
        <span className={`eyebrow ${up ? 'text-green' : 'text-plume'}`}>{up ? 'DriftWise' : 'Над очагом'}</span>
        <span className="eyebrow text-wind">ветер ←</span>
      </div>
      <svg viewBox="0 0 600 300" className="mt-4 w-full" aria-hidden>
        <line x1="0" y1="250" x2="600" y2="250" stroke="#24332b" strokeWidth="2" />
        {/* ветер */}
        {[60, 100, 140].map((y, i) => (
          <line key={y} x1={560 - i * 20} y1={y} x2={420 - i * 20} y2={y} stroke="#5aa9ff" strokeOpacity="0.5" strokeWidth="2" className="dash-flow" />
        ))}
        {/* очаг */}
        <ellipse cx="300" cy="250" rx="70" ry="12" fill="#ff5a4e" fillOpacity={up ? 0.15 : 0.35} stroke={up ? '#34c77b' : '#ff5a4e'} strokeWidth="2" />
        {/* улей */}
        <g transform="translate(70 222)">
          <rect width="34" height="28" rx="3" fill="#ffc83d" />
          <ellipse cx="17" cy="28" rx="56" ry="10" fill="none" stroke={up ? '#34c77b' : '#ff5a4e'} strokeWidth="2" strokeDasharray="4 5" />
        </g>
        {/* дрон */}
        <g transform={`translate(${droneX} 92)`}>
          <rect x="-22" y="-6" width="44" height="12" rx="5" fill="#eaf2ec" />
          <line x1="-40" y1="-10" x2="40" y2="-10" stroke="#eaf2ec" strokeWidth="3" strokeLinecap="round" />
        </g>
        {/* облако */}
        {up ? (
          <path d={`M ${droneX} 104 Q 400 150 310 240`} fill="none" stroke={plume} strokeWidth="26" strokeOpacity="0.28" strokeLinecap="round" />
        ) : (
          <path d="M 300 104 Q 230 170 90 228" fill="none" stroke={plume} strokeWidth="26" strokeOpacity="0.3" strokeLinecap="round" />
        )}
        <path
          d={up ? `M ${droneX} 104 Q 400 150 310 240` : 'M 300 104 Q 230 170 90 228'}
          fill="none"
          stroke={plume}
          strokeWidth="2.5"
          className="dash-flow"
        />
      </svg>
    </figure>
  );
}

/* ---------- 2. Ползунок ветра ---------- */

export function WindLab() {
  const [wind, setWind] = useState(3);
  const [ref, inView] = useInView<HTMLDivElement>('100px');
  const quality = useQuality();
  const reduced = useReducedMotion();
  const [gl] = useState(() => hasWebGL());
  const risk = beeRisk(wind);
  const status =
    wind < 1.3
      ? { t: 'Штиль: риск инверсии, ждать', c: 'text-bee', d: 'bg-bee' }
      : wind > 4.5
        ? { t: 'Лететь нельзя: снос дойдёт до ульев', c: 'text-risk', d: 'bg-risk' }
        : { t: 'Окно открыто', c: 'text-green', d: 'bg-green' };
  return (
    <section id="wind" className="relative bg-night">
      <div ref={ref} className="relative h-[min(92svh,880px)] min-h-[620px] overflow-hidden">
        {gl ? (
          <Suspense fallback={null}>
            {inView || wind !== 3 ? (
              <FieldScene
                className="absolute inset-0"
                camera="overview"
                quality={quality}
                still={reduced}
                active={inView}
                windSpeed={wind}
                mix={1}
                covered={1}
                spray={1}
                risk={risk}
                frameKey={wind}
                label={`Модель поля при ветре ${wind.toFixed(1)} м/с: точки выпуска и облако препарата`}
              />
            ) : null}
          </Suspense>
        ) : (
          <img src="/landing/hero-poster.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-night to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t from-night via-night/70 to-transparent" />
        <div className="wrap relative flex h-full flex-col justify-between py-[clamp(56px,9vh,96px)]">
          <h2 className="display max-w-[12ch] text-[clamp(40px,6vw,88px)]">Подвиньте ветер.</h2>
          <div className="grid items-end gap-8 md:grid-cols-[minmax(0,520px)_1fr]">
            <div>
              <label htmlFor="wind" className="flex items-end justify-between">
                <span className="eyebrow text-text-2">Скорость ветра</span>
                <span className="text-[clamp(48px,6vw,80px)] font-semibold leading-none tracking-tight text-wind tnum">
                  <NumberFlow value={wind} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
                  <span className="ml-2 text-[0.4em] font-medium">м/с</span>
                </span>
              </label>
              <input
                id="wind"
                type="range"
                min={0.5}
                max={7}
                step={0.1}
                value={wind}
                onChange={(e) => setWind(Number(e.target.value))}
                className="wind-range mt-4"
                aria-valuetext={`${wind.toFixed(1)} метра в секунду, ${status.t}`}
              />
              <p className={`mt-3 flex items-center gap-2.5 text-[17px] font-medium ${status.c}`} aria-live="polite">
                <span className={`h-2.5 w-2.5 rounded-full ${status.d}`} />
                {status.t}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-6 md:justify-self-end md:text-right">
              <div>
                <dt className="eyebrow text-text-2">Высота выпуска</dt>
                <dd className="m-0 mt-2 text-[32px] font-semibold tnum">
                  <NumberFlow value={releaseHeight(wind)} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} /> м
                </dd>
              </div>
              <div>
                <dt className="eyebrow text-text-2">Сдвиг против ветра</dt>
                <dd className="m-0 mt-2 text-[32px] font-semibold tnum">
                  <NumberFlow value={Math.round(offsetMeters(wind))} locales="ru-RU" /> м
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 3. Как это работает: 4 шага, sticky ---------- */

const STEPS = [
  { n: '01', t: 'Снимок', d: 'Фото поля с дрона. Зрение работает в браузере, без сети.' },
  { n: '02', t: 'Очаги', d: 'Сегментация и детектор находят некроз и хлороз, VLM уточняет диагноз.' },
  { n: '03', t: 'Снос и план', d: 'Модель частиц ведёт облако по ветру, оптимизатор ставит точки выпуска.' },
  { n: '04', t: 'Окно и задание', d: 'Пчелобезопасное окно и полётное задание в KML, GeoJSON, CSV.' },
];

const HOT = [
  { x: 456, y: 384, r: 120, k: 'некроз' },
  { x: 1164, y: 246, r: 125, k: 'некроз' },
  { x: 671, y: 717, r: 112, k: 'некроз' },
  { x: 1087, y: 538, r: 100, k: 'хлороз' },
];
const HIVES = [0.25, 0.39, 0.53, 0.67, 0.81].map((v) => v * 1024);

export function HowItWorks() {
  const [step, setStep] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setStep(Number((e.target as HTMLElement).dataset.i))),
      { rootMargin: '-45% 0px -45% 0px' },
    );
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  const on = (i: number) => ({ opacity: step >= i ? 1 : 0, transition: 'opacity 420ms cubic-bezier(.2,0,0,1)' });
  return (
    <section id="how" className="bg-white text-ink">
      <div className="wrap py-[clamp(96px,14vh,160px)]">
        <p className="eyebrow text-green-2">Как это работает</p>
        <h2 className="display mt-5 text-[clamp(40px,6vw,88px)]">Четыре шага от снимка до вылета.</h2>
        <div className="mt-16 grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="order-2 md:order-1">
            {STEPS.map((s, i) => (
              <div
                key={s.n}
                ref={(r) => void (refs.current[i] = r)}
                data-i={i}
                className="flex min-h-[46svh] flex-col justify-center border-t border-ink/10 py-10 transition-opacity duration-300 md:min-h-[72svh]"
                style={{ opacity: step === i ? 1 : 0.32 }}
              >
                <span className="eyebrow text-green-2">{s.n}</span>
                <h3 className="display mt-3 text-[clamp(32px,3.6vw,52px)]">{s.t}</h3>
                <p className="mt-4 max-w-[34ch] text-[19px] leading-snug text-ink-2">{s.d}</p>
              </div>
            ))}
          </div>
          <div className="order-1 md:order-2">
            <div className="sticky top-[max(80px,12svh)] overflow-hidden rounded-[28px] bg-night shadow-[0_30px_80px_-30px_rgba(12,19,16,.5)]">
              <div className="relative aspect-[3/2]">
                <img src="/landing/field.jpg" srcSet="/landing/field-sm.jpg 720w, /landing/field.jpg 1280w" sizes="(max-width: 820px) 100vw, 60vw" alt="Снимок поля подсолнечника с дрона: пасека слева, три очага болезни" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                <svg viewBox="0 0 1536 1024" className="absolute inset-0 h-full w-full" aria-hidden>
                  <rect x="0" y="0" width="1536" height="1024" fill="#0c1310" style={{ opacity: step >= 2 ? 0.35 : 0, transition: 'opacity 420ms' }} />
                  {step === 0 && (
                    <line x1="0" y1="0" x2="0" y2="1024" stroke="#34c77b" strokeWidth="6">
                      <animate attributeName="x1" values="0;1536;0" dur="4s" repeatCount="indefinite" />
                      <animate attributeName="x2" values="0;1536;0" dur="4s" repeatCount="indefinite" />
                    </line>
                  )}
                  <g style={on(1)}>
                    {HOT.map((h) => (
                      <g key={h.x}>
                        <circle cx={h.x} cy={h.y} r={h.r} fill="none" stroke={step >= 3 ? '#34c77b' : '#ff5a4e'} strokeWidth="6" />
                        <rect x={h.x - h.r} y={h.y - h.r - 50} width={h.k.length * 22 + 28} height="40" rx="8" fill={step >= 3 ? '#34c77b' : '#ff5a4e'} />
                        <text x={h.x - h.r + 14} y={h.y - h.r - 22} fill="#0c1310" fontFamily="JetBrains Mono" fontSize="24" fontWeight="500">{h.k}</text>
                      </g>
                    ))}
                  </g>
                  <g style={on(2)}>
                    {HIVES.map((y) => (
                      <circle key={y} cx="52" cy={y} r="70" fill="#ffc83d" fillOpacity="0.12" stroke="#ffc83d" strokeWidth="4" strokeDasharray="10 10" />
                    ))}
                    {HOT.map((h) => (
                      <g key={h.x}>
                        <path d={`M ${h.x + 260} ${h.y - 30} Q ${h.x + 150} ${h.y - 90} ${h.x + 20} ${h.y}`} fill="none" stroke="#34c77b" strokeWidth="5" className="dash-flow" />
                        <circle cx={h.x + 260} cy={h.y - 30} r="14" fill="#34c77b" />
                      </g>
                    ))}
                  </g>
                  <g style={on(3)}>
                    <polyline points={HOT.map((h) => `${h.x + 260},${h.y - 30}`).join(' ')} fill="none" stroke="#eaf2ec" strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" />
                  </g>
                </svg>
                <div className="absolute bottom-4 left-4 right-4 flex flex-wrap gap-2" style={on(3)}>
                  {['Окно: вечер, ветер 2,7 м/с', 'KML', 'GeoJSON', 'CSV'].map((t, i) => (
                    <span key={t} className={`rounded-full px-3.5 py-2 font-mono text-[13px] ${i === 0 ? 'bg-green text-night' : 'bg-night/80 text-text'}`}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 4. Цифры ---------- */

const ROWS = [
  { k: 'Рабочий раствор', a: 14.8, b: 99.8, unit: 'л', d: 1, better: 'less' },
  { k: 'Препарата на очагах', a: 87, b: 11, unit: '%', d: 0, better: 'more' },
  { k: 'Нагрузка на зоны пчёл', a: 0.6, b: 100, unit: '', d: 1, better: 'less' },
] as const;

export function Numbers() {
  const [ref, inView] = useInView<HTMLDivElement>('-20% 0px');
  const [seen, setSeen] = useState(false);
  useEffect(() => void (inView && setSeen(true)), [inView]);
  return (
    <section id="numbers" className="bg-night py-[clamp(96px,14vh,160px)]">
      <div className="wrap">
        <p className="eyebrow text-text-2">Демо-поле подсолнечника, 11,8 га</p>
        <h2 className="display mt-5 text-[clamp(40px,6vw,88px)]">Одно поле, два плана.</h2>
        <div ref={ref} className="mt-16 divide-y divide-line border-y border-line">
          {ROWS.map((r) => {
            const max = Math.max(r.a, r.b);
            return (
              <div key={r.k} className="grid items-end gap-x-10 gap-y-4 py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                <div>
                  <p className="text-[19px] text-text-2">{r.k}</p>
                  <p className="mt-2 text-[clamp(64px,9vw,136px)] font-semibold leading-[0.95] tracking-tight text-green tnum">
                    <NumberFlow value={seen ? r.a : 0} locales="ru-RU" format={{ minimumFractionDigits: r.d, maximumFractionDigits: r.d }} />
                    {r.unit && <span className="ml-2 text-[0.4em] font-medium">{r.unit}</span>}
                  </p>
                </div>
                <div className="space-y-3 pb-3">
                  <Bar label="DriftWise" value={r.a} max={max} color="#34c77b" seen={seen} unit={r.unit} d={r.d} />
                  <Bar label="Сплошная" value={r.b} max={max} color="#ff8a3d" seen={seen} unit={r.unit} d={r.d} />
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-6 font-mono text-[13px] text-text-2">Выход модели на демо-снимке, не полевое измерение.</p>
      </div>
    </section>
  );
}

function Bar({ label, value, max, color, seen, unit, d }: { label: string; value: number; max: number; color: string; seen: boolean; unit: string; d: number }) {
  return (
    <div className="grid grid-cols-[96px_1fr_64px] items-center gap-3 font-mono text-[13px]">
      <span className="text-text-2">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-surface-2">
        <span
          className="block h-full rounded-full"
          style={{ width: seen ? `${Math.max(1.5, (value / max) * 100)}%` : '0%', background: color, transition: 'width 1100ms cubic-bezier(.2,0,0,1)' }}
        />
      </span>
      <span className="text-right tnum text-text">
        {value.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d })}
        {unit && ` ${unit}`}
      </span>
    </div>
  );
}

/* ---------- 5. Кому ---------- */

const PEOPLE = [
  { who: 'Оператор дрона', what: 'Готовое задание: точки, высота, курс, литры.', c: '#5aa9ff' },
  { who: 'Фермер', what: 'Меньше препарата и никаких претензий от соседей.', c: '#34c77b' },
  { who: 'Пасечник', what: 'Журнал обработок с временем и координатами.', c: '#ffc83d' },
];

export function People() {
  return (
    <section id="people" className="bg-surface py-[clamp(96px,14vh,160px)]">
      <div className="wrap">
        <h2 className="display text-[clamp(40px,6vw,88px)]">Три человека у одного поля.</h2>
        <ul className="mt-16 border-t border-line">
          {PEOPLE.map((p) => (
            <li key={p.who} className="grid items-baseline gap-3 border-b border-line py-9 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <span className="display flex items-center gap-4 text-[clamp(30px,3.6vw,52px)]">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: p.c }} aria-hidden />
                {p.who}
              </span>
              <span className="text-[clamp(19px,1.6vw,24px)] text-text-2">{p.what}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- 6. Технологии ---------- */

const LAYERS = [
  { t: 'Зрение в браузере', s: 'ExG, VARI, Оцу, HSV  офлайн' },
  { t: 'VLM-диагноз', s: 'болезнь и препарат по снимку' },
  { t: 'Модель частиц', s: 'спектр капель, оседание, порывы' },
  { t: 'Оптимизатор', s: 'в буфер ульев не больше 3%' },
];

export function Tech() {
  return (
    <section id="tech" className="bg-night py-[clamp(96px,14vh,160px)]">
      <div className="wrap">
        <p className="eyebrow text-green">Технологии</p>
        <h2 className="display mt-5 max-w-[18ch] text-[clamp(40px,6vw,88px)]">Четыре слоя, и все работают в демо.</h2>
        <div className="relative mt-16">
          <svg className="absolute left-0 top-[42px] hidden h-[4px] w-full md:block" viewBox="0 0 1200 4" preserveAspectRatio="none" aria-hidden>
            <line x1="0" y1="2" x2="1200" y2="2" stroke="#24332b" strokeWidth="2" />
            <line x1="0" y1="2" x2="1200" y2="2" stroke="#34c77b" strokeWidth="3" className="pulse-line" pathLength="120" />
          </svg>
          <ol className="relative grid gap-4 md:grid-cols-4">
            {LAYERS.map((l, i) => (
              <li key={l.t} className="rounded-[24px] bg-surface p-6 transition-transform duration-200 hover:-translate-y-0.5">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-surface-2 font-mono text-[13px] text-green">{i + 1}</span>
                <h3 className="mt-6 text-[22px] font-semibold">{l.t}</h3>
                <p className="mt-2 font-mono text-[13px] text-text-2">{l.s}</p>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex items-center justify-between rounded-[24px] border border-dashed border-line px-6 py-5">
            <span className="text-[19px]">Полётное задание для агродрона</span>
            <span className="font-mono text-[13px] text-green">KML  GeoJSON  CSV</span>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 7. Факты и честные ограничения ---------- */

const FACTS = [
  { v: '35%', t: 'мирового урожая зависит от опылителей', src: 'FAO, IPBES 2016', href: 'https://www.fao.org/newsroom/detail/Pollinators-vital-to-our-food-supply-under-threat/en' },
  { v: '46 + 57', t: 'агродронов закупил Минсельхоз РК: обработка и мониторинг', src: 'Kapital.kz', href: 'https://kapital.kz/economic/133266/minsel-khoz-zakupil-46-agrodronov.html' },
  { v: '25%', t: 'стоимости агродрона возмещает государство', src: 'gov.kz', href: 'https://www.gov.kz/memleket/entities/agroindust/press/news/details/910560?lang=ru' },
];

const LIMITS = [
  'Экономия посчитана моделью на демо-снимке, полевых замеров пока нет.',
  'Модель сноса упрощённая, сверка по ISO 22866 впереди.',
  'Детектор на индексах и правилах, YOLO-seg ещё не дообучен.',
  'Этикетка препарата и закон важнее подсказки.',
];

export function Honest() {
  return (
    <section id="facts" className="bg-white py-[clamp(96px,14vh,160px)] text-ink">
      <div className="wrap grid gap-16 md:grid-cols-2">
        <div>
          <h2 className="display text-[clamp(36px,4.6vw,64px)]">Почему сейчас.</h2>
          <ul className="mt-10 space-y-8">
            {FACTS.map((f) => (
              <li key={f.v}>
                <p className="text-[clamp(44px,5vw,72px)] font-semibold leading-none tracking-tight text-green-2 tnum">{f.v}</p>
                <p className="mt-2 text-[19px]">
                  {f.t}.{' '}
                  <a href={f.href} target="_blank" rel="noreferrer" className="link font-mono text-[13px] text-ink-2">
                    {f.src}
                  </a>
                </p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="display text-[clamp(36px,4.6vw,64px)]">Честно о пределах.</h2>
          <ul className="mt-10 border-t border-ink/10">
            {LIMITS.map((l) => (
              <li key={l} className="border-b border-ink/10 py-5 text-[19px] leading-snug">
                {l}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ---------- 8. Финал ---------- */

export function Close() {
  return (
    <section id="demo" className="relative overflow-hidden bg-night py-[clamp(120px,20vh,220px)]">
      <img src="/landing/hero-poster.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" loading="lazy" />
      <div className="absolute inset-0 bg-gradient-to-t from-night via-night/40 to-night" />
      <div className="wrap relative">
        <img src="/landing/logo-3d.png" alt="" width={160} height={160} className="logo-float mb-6 h-[clamp(112px,12vw,160px)] w-auto" loading="lazy" />
        <h2 className="display max-w-[14ch] text-[clamp(48px,8vw,128px)]">Подвиньте ветер сами.</h2>
        <div className="mt-10 flex flex-wrap gap-4">
          <a href="/app" className="btn btn-green">
            Открыть демо <span className="arr" aria-hidden>→</span>
          </a>
          <a href="https://github.com/shadix23/driftwise" target="_blank" rel="noreferrer" className="btn btn-ghost text-text">
            Код на GitHub
          </a>
        </div>
      </div>
    </section>
  );
}
