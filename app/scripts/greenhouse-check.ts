// Проверки движка теплицы: node --experimental-strip-types scripts/greenhouse-check.ts
import { computeFlow, inCanopy, sprayDeposit } from '../src/engine/greenhouse/flow.ts';
import { planForMode, planGreenhouse } from '../src/engine/greenhouse/plan.ts';
import { CROPS, climateReport, dewPoint, vpd } from '../src/engine/greenhouse/climate.ts';
import { beePlan, hivesNeeded, purgeHours } from '../src/engine/greenhouse/bees.ts';
import { DEMO_CLIMATE, DEMO_HOUSE as H } from '../src/engine/greenhouse/demo.ts';

let fail = 0;
const ok = (cond: boolean, msg: string) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`);
  if (!cond) fail++;
};
const f = (x: number, d = 2) => x.toFixed(d);

// поток
const haf = computeFlow(H, 'haf');
const off = computeFlow(H, 'off');
const at = (fl: typeof haf, x: number, y: number) => { const i = Math.floor(y / fl.cellM) * fl.cols + Math.floor(x / fl.cellM); return { u: fl.u[i], v: fl.v[i] }; };
ok(off.maxSpeed === 0, 'вентиляция выключена: воздух неподвижен');
ok(at(haf, 20, 1.8).u > 0 && at(haf, 20, 9).u < 0, 'HAF-контур: пролёт 0 к дальнему торцу, пролёт 1 обратно');
ok(at(haf, 59, 7).v > 0, 'у дальнего торца поток поворачивает из пролёта 0 в пролёт 1');
ok(Math.abs(at(haf, 14, 3.6).u) > Math.abs(at(haf, 30, 3.6).u), 'струя вентилятора затухает с расстоянием');
ok(inCanopy(H, 20, 0.9) && !inCanopy(H, 20, 1.8) && !inCanopy(H, 2, 0.9), 'ряд, проход и головной проход различаются');

// перенос тумана
const stop = { aisleY: 3.6, x0: 14, x1: 18, side: 1 as const };
const spread = (m: Float32Array, cols: number, cell: number) => { let s = 0, w = 0; for (let i = 0; i < m.length; i++) { const x = (i % cols + 0.5) * cell; s += m[i] * Math.abs(x - 16); w += m[i]; } return s / w; };
const dOff = sprayDeposit(H, off, stop, 'off', 1500);
const dHaf = sprayDeposit(H, haf, stop, 'haf', 1500);
ok(spread(dHaf.m, haf.cols, haf.cellM) > 2 * spread(dOff.m, off.cols, off.cellM), `HAF уносит туман дальше (${f(spread(dHaf.m, haf.cols, haf.cellM), 1)} м против ${f(spread(dOff.m, off.cols, off.cellM), 1)} м)`);
let mass = 0; for (const x of dOff.m) mass += x;
ok(Math.abs(mass + dOff.airborne - 1) < 1e-3, 'масса сохраняется');

// оптимизатор
const p = planGreenhouse(H);
const pHaf = planForMode(H, 'haf');
ok(p.stops.length === H.hotspots.length, `по точке на очаг (${p.stops.length}), режим ${p.mode}, ${f(p.ms, 0)} мс`);
ok(p.smart.liters < p.blanket.liters * 0.1, `раствора меньше в 10+ раз (${f(p.smart.liters, 1)} против ${f(p.blanket.liters, 0)} л)`);
ok(p.smart.onTarget > p.blanket.onTarget * 5, `доля на очагах ${f(p.smart.onTarget * 100, 0)}% против ${f(p.blanket.onTarget * 100, 1)}%`);
ok(p.smart.hiveLoad <= pHaf.smart.hiveLoad, `у ульев не больше, чем с HAF (${f(p.smart.hiveLoad * 100)}% против ${f(pHaf.smart.hiveLoad * 100)}%)`);
ok(p.smart.flowerAreaM2 < p.blanket.flowerAreaM2 * 0.25, `цветущих рядов под химией ${f(p.smart.flowerAreaM2, 0)} против ${f(p.blanket.flowerAreaM2, 0)} кв. м`);
ok(p.stops.every((s) => Math.abs(s.aisleY / H.rowPitch - Math.round(s.aisleY / H.rowPitch)) < 1e-6), 'опрыскиватель стоит в проходах');
ok(p.routeM > 0 && p.route.length === p.stops.length, `маршрут ${f(p.routeM, 0)} м`);

// климат
ok(Math.abs(vpd(25, 60) - 1.27) < 0.02, `VPD 25 °C, 60% = ${f(vpd(25, 60))} кПа`);
ok(Math.abs(dewPoint(20, 50) - 9.3) < 0.2, `точка росы 20 °C, 50% = ${f(dewPoint(20, 50), 1)} °C`);
const c = climateReport(DEMO_CLIMATE, 'tomato');
ok(c.actions.some((a) => a.kind === 'dehumid') && c.actions.some((a) => a.kind === 'cool') && c.actions.some((a) => a.kind === 'light'), `действия: ${c.actions.map((a) => `${a.kind} ${a.from}-${a.to}`).join(', ')}`);
ok(c.index !== null && c.indexAfter !== null && c.indexAfter > c.index + 15, `индекс цветения ${c.index} -> ${c.indexAfter}`);
ok(c.sprayHours.length > 0 && c.sprayHours.every((x) => DEMO_CLIMATE[x].par <= 5), `окно обработки ${c.sprayHours.join(',')}`);
ok(climateReport(DEMO_CLIMATE, 'cucumber').crop.pollinator === 'none', 'огурец: шмели не нужны');
const tn = CROPS.tomato.norm!, cn = CROPS.cucumber.norm!;
ok(tn.day[0] === 21 && tn.day[1] === 26 && tn.night[0] === 16 && tn.night[1] === 18, 'томат: день 21-26, ночь 16-18 (Univ. of Arizona CEAC)');
ok(tn.pollenDay === 32 && tn.pollenNight === 26, 'томат: порог пыльцы 32/26 °C (Sato, Peet, Thomas 2000)');
ok(['rh', 'vpd', 'dli'].every((k) => CROPS.tomato.guide.includes(k as never)), 'томат: RH, VPD, DLI помечены как ориентир');
ok(cn.day[0] === 24 && cn.day[1] === 26 && cn.night[0] === 19 && cn.night[1] === 22 && cn.dli >= 25 && cn.dli <= 30, 'огурец: день 24-26, ночь 19-22, DLI 25-30');
const pep = climateReport(DEMO_CLIMATE, 'pepper');
ok(CROPS.pepper.norm === null && pep.index === null && pep.actions.length === 0, 'перец: норм в источниках нет, индекс не считаем');
ok(CROPS.tomato.sources.length > 0 && CROPS.cucumber.sources.length > 0, 'у норм есть источники');

// шмели
const b = beePlan(H, p, c, 'close');
ok(b.action !== 'none' && b.closeAt < b.sprayFrom && b.sprayTo < b.purgeTo && b.purgeTo <= b.returnAt, `шмели: ${b.action}, закрыть ${f(b.closeAt, 1)}, обработка ${f(b.sprayFrom, 1)}-${f(b.sprayTo, 1)}, вернуть ${f(b.returnAt, 1)}`);
const rm = beePlan(H, p, c, 'remove', 3);
ok(rm.action === 'remove' && rm.days === 3 && rm.returnAt >= rm.sprayTo + 72, `«вынести на 3 дня»: вернуть через ${f((rm.returnAt - rm.sprayTo) / 24, 1)} сут, утром`);
ok(beePlan(H, p, c, 'incompatible').action === 'block', 'несовместимый препарат: обработку не планируем');
ok(beePlan(H, p, c, 'compatible').action === 'none', 'совместимый препарат и туман не у ульев: ульи на месте');
ok(beePlan(H, p, climateReport(DEMO_CLIMATE, 'cucumber'), 'remove').action === 'none', 'огурец: ульи не нужны');
ok(hivesNeeded(1728) === 2 && H.hives.length === hivesNeeded(H.lengthM * H.spans * H.spanW), 'плотность 1 семья на 1000 кв. м: в демо-теплице 2 улья');
const h2 = { ...H, rateLM2: 0.2 };
ok(Math.abs(planGreenhouse(h2, { modes: ['off'] }).smart.liters / planGreenhouse(H, { modes: ['off'] }).smart.liters - 0.2 / 0.12) < 1e-6, 'норма раствора - параметр: литры пропорциональны норме');
ok(purgeHours(0.6, 3) < purgeHours(0.1, 3), 'шире форточки -> быстрее продувка');
process.exit(fail ? 1 : 0);
