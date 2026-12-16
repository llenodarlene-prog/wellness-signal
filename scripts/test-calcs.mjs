// Unit tests for assets/js/calc-core.js. Expected values are worked out by
// hand from the published formulas, not copied from the code under test.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const ctx = { globalThis: {} };
ctx.globalThis = ctx;
vm.runInNewContext(await readFile('assets/js/calc-core.js', 'utf8'), ctx);
const C = ctx.WSCore;
let n = 0;
const near = (a, b, tol = 1e-6, msg = '') => { n++; assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`); };
const throws = (fn, msg) => { n++; assert.throws(fn, undefined, msg); };

// Unit conversion
near(C.toKg(160, 'lb'), 72.5747792, 1e-6, '160 lb');
near(C.toKg(70, 'kg'), 70, 0, 'kg passthrough');
near(C.toCm(66, 'in'), 167.64, 1e-9, '66 in');
near(C.toCm(170, 'cm'), 170, 0, 'cm passthrough');

// Mifflin-St Jeor: 10w + 6.25h - 5a + 5 (male) / -161 (female)
near(C.mifflin({ sex: 'male', kg: 80, cm: 180, age: 30 }), 800 + 1125 - 150 + 5, 1e-9, 'male 80/180/30'); // 1780
near(C.mifflin({ sex: 'female', kg: 60, cm: 165, age: 40 }), 600 + 1031.25 - 200 - 161, 1e-9, 'female 60/165/40'); // 1270.25
near(C.mifflin({ sex: 'female', kg: 72.5747792, cm: 167.64, age: 35 }), 725.747792 + 1047.75 - 175 - 161, 1e-6, 'female imperial'); // 1437.497792
near(C.mifflin({ sex: 'male', kg: 50, cm: 150, age: 78 }), 500 + 937.5 - 390 + 5, 1e-9, 'boundary age 78'); // 1052.5

// TDEE = BMR x PAL (FAO 2001)
near(C.tdee(1780, 'sedentary').typical, 1780 * 1.53, 1e-9, 'sedentary typical'); // 2723.4
near(C.tdee(1780, 'active').lo, 1780 * 1.7, 1e-9, 'active low');
near(C.tdee(1270.25, 'vigorous').hi, 1270.25 * 2.4, 1e-9, 'vigorous high'); // 3048.6
throws(() => C.tdee(1500, 'extreme'), 'unknown PAL');

// Deficit arithmetic
near(C.deficitTarget(2500, 500), 2000, 0, 'deficit 500');
near(C.deficitTarget(1800, 0), 1800, 0, 'deficit 0');

// Macros: 2,000 kcal at 20/50/30 -> 100 g protein, 250 g carbs, 66.67 g fat
let m = C.macros(2000, { protein: 20, carbs: 50, fat: 30 });
near(m.protein, 100, 1e-9, 'protein g'); near(m.carbs, 250, 1e-9, 'carb g'); near(m.fat, 600 / 9, 1e-9, 'fat g');
m = C.macros(1800, { protein: 30, carbs: 40, fat: 30 });
near(m.protein, 135, 1e-9); near(m.carbs, 180, 1e-9); near(m.fat, 60, 1e-9);
near(m.protein * 4 + m.carbs * 4 + m.fat * 9, 1800, 1e-9, 'macros sum back to calories');
throws(() => C.macros(2000, { protein: 30, carbs: 30, fat: 30 }), 'must total 100');

// Protein: 70 kg -> RDA 56 g; exercise 98 to 140 g
let p = C.protein(70, 'rda');
near(p.lo, 56, 1e-9, 'rda 70kg');
p = C.protein(70, 'exercise');
near(p.lo, 98, 1e-9); near(p.hi, 140, 1e-9);
p = C.protein(C.toKg(160, 'lb'), 'rda');
near(p.lo, 58.05982336, 1e-6, 'rda 160 lb');
throws(() => C.protein(70, 'bodybuilder'), 'unknown scenario');


// Cooper: 2,400 m -> (2400 - 504.9) / 44.73 = 42.367
near(C.cooper(2400), 1895.1 / 44.73, 1e-9, 'cooper 2400 m');
near(C.cooper(1.5 * 1609.344), (2414.016 - 504.9) / 44.73, 1e-9, 'cooper 1.5 mi'); // 42.68
near(C.cooper(504.9), 0, 1e-12, 'cooper zero point');

// Percent change
near(C.pctChange(200, 180), -10, 1e-12, 'loss 10%');
near(C.pctChange(80, 84), 5, 1e-12, 'gain 5%');
near(C.pctChange(150, 150), 0, 0, 'no change');

// Race pace: 4:00:00 marathon -> 14,400 s / 26.2188 mi = 549.2 s/mi (9:09)
near(C.paceSec(14400, 42195, 1609.344), 14400 / (42195 / 1609.344), 1e-9, 'marathon pace/mi');
near(C.paceSec(14400, 42195, 1000), 14400 / 42.195, 1e-9, 'marathon pace/km'); // 341.27
near(C.split(14400, 42195, 21097.5), 7200, 1e-9, 'halfway split');
near(C.split(7200, 21097.5, 10000), 7200 * 10000 / 21097.5, 1e-9, 'half 10K split'); // 3412.73
near(C.RACE.half * 2, C.RACE.marathon, 0, 'half is half');

// ACSM: walking 3 mph (80.4672 m/min) flat -> 0.1*80.4672 + 3.5 = 11.54672
near(C.mphToMpm(3), 80.4672, 1e-9, 'mph to m/min');
near(C.acsmWalk(80.4672, 0), 11.54672, 1e-9, 'walk flat');
near(C.acsmWalk(80.4672, 0.05), 8.04672 + 1.8 * 80.4672 * 0.05 + 3.5, 1e-9, 'walk 5%');
// Running 6 mph (160.9344 m/min) at 1% -> 32.18688 + 1.44841 + 3.5 = 37.13529
near(C.acsmRun(160.9344, 0.01), 0.2 * 160.9344 + 0.9 * 160.9344 * 0.01 + 3.5, 1e-9, 'run 1%');
near(C.kcalPerMin(10, 70), 3.5, 1e-12, 'kcal/min');


// Lean body mass: 180 lb at 25% fat -> 135 lb lean, 45 lb fat
let lb = C.leanMass(180, 25); near(lb.lean, 135, 1e-9, 'lean'); near(lb.fat, 45, 1e-9, 'fat');
near(C.leanMass(70, 0).lean, 70, 0, 'bf 0');
throws(() => C.leanMass(70, 100), 'bf 100'); throws(() => C.leanMass(70, -1), 'bf negative');

// Waist-to-hip ratio: 32 / 40 = 0.8
near(C.whr(32, 40), 0.8, 1e-12, 'whr'); near(C.WHR_CUT.male, 0.9, 0); near(C.WHR_CUT.female, 0.85, 0);

// Navy, man: height 70, neck 15, abdomen 34 -> 86.010*log10(19) - 70.041*log10(70) + 36.76
near(C.navyBF({ sex: 'male', height: 70, neck: 15, waist: 34 }), 86.010 * Math.log10(19) - 70.041 * Math.log10(70) + 36.76, 1e-9, 'navy male');
near(C.navyBF({ sex: 'male', height: 70, neck: 15, waist: 34 }), 17.513, 1e-3, 'navy male value'); // by hand: 86.010*1.27875 - 70.041*1.84510 + 36.76 = 109.986 - 129.233 + 36.76
// Navy, woman: height 64, neck 13, waist 28, hip 38 -> 163.205*log10(53) - 97.684*log10(64) - 78.387
near(C.navyBF({ sex: 'female', height: 64, neck: 13, waist: 28, hip: 38 }), 163.205 * Math.log10(53) - 97.684 * Math.log10(64) - 78.387, 1e-9, 'navy female');
near(C.navyBF({ sex: 'female', height: 64, neck: 13, waist: 28, hip: 38 }), 26.589, 1e-3, 'navy female value'); // 163.205*1.72428 - 97.684*1.80618 - 78.387
throws(() => C.navyBF({ sex: 'male', height: 70, neck: 16, waist: 15 }), 'neck > waist');

// Caffeine: 2 coffees + 1 black tea -> 2*113+71 = 297 to 2*247+71 = 565; plus 80 mg label
let cf = C.caffeine({ coffee: 2, blackTea: 1 }, 80); near(cf.lo, 377, 0, 'caf lo'); near(cf.hi, 645, 0, 'caf hi');
near(C.caffeine({}).hi, 0, 0, 'caf none'); throws(() => C.caffeine({ latte: 1 }), 'unknown drink');

// Walking: 3 miles at 3 mph = 60 min; 5 km at 4 km/h + 10 min break = 85 min
near(C.walkMinutes(3, 3), 60, 1e-12, 'walk'); near(C.walkMinutes(5, 4, 10), 85, 1e-12, 'walk break');
throws(() => C.walkMinutes(3, 0), 'zero speed');


// Dates: across a month end, a leap day and the US DST change
near(C.daysBetween('2026-11-01', '2026-11-29'), 28, 0, 'days');
if (C.addDays('2026-01-25', 28) !== '2026-02-22') throw new Error('addDays month'); n++;
if (C.addDays('2028-02-20', 10) !== '2028-03-01') throw new Error('addDays leap'); n++;
if (C.addDays('2026-03-01', 28) !== '2026-03-29') throw new Error('addDays dst'); n++;
let pd = C.periodDates('2026-11-01', 28, 3, 3);
if (pd[0].date !== '2026-11-29' || pd[0].earliest !== '2026-11-26' || pd[0].latest !== '2026-12-02' || pd[2].date !== '2027-01-24') throw new Error('periodDates'); n++;
throws(() => C.periodDates('2026-11-01', 10), 'cycle too short');

// Fiber: 2,000 kcal -> 28 g; AI table
near(C.fiberByKcal(2000), 28, 1e-12, 'fiber kcal'); near(C.FIBER_AI.male['19-50'], 38, 0); near(C.FIBER_AI.female['51+'], 21, 0);

// Caffeine half-life: 200 mg, 10 h, 5 h half-life -> 50 mg
near(C.remaining(200, 10, 5), 50, 1e-12, 'half-life'); near(C.remaining(200, 0, 5), 200, 0, 't0');
throws(() => C.remaining(200, 5, 0), 'zero half-life');

// Swim: 1,000 yd in 20:00 -> per 100 yd 120 s; per 100 m 120 / 0.9144 = 131.234 s
near(C.per100(1200, 1000, 'yd', 'yd'), 120, 1e-9, 'swim yd'); near(C.per100(1200, 1000, 'yd', 'm'), 120 / 0.9144, 1e-9, 'swim yd->m');
near(C.per100(1500, 1500, 'm', 'm'), 100, 1e-12, 'swim m');

// Pandolf: W 80, L 20, V 1.34, G 0 -> 120 + 2*100*0.0625 + 100*1.5*1.7956 = 120 + 12.5 + 269.34 = 401.84 W
near(C.pandolf({ W: 80, L: 20, V: 1.34, G: 0 }), 401.84, 1e-9, 'pandolf flat');
// add 5% grade: + 100*0.35*1.34*5 = 234.5 -> 636.34 W
near(C.pandolf({ W: 80, L: 20, V: 1.34, G: 5 }), 636.34, 1e-9, 'pandolf grade');
near(C.wattsToKcalPerHour(4184 / 3.6), 1000, 1e-9, 'W to kcal/h');


// Net carbs: US 30 total - 10 fiber - 8 polyols = 12; EU 20 carbs - 8 polyols = 12; floor at 0
near(C.netCarbs({ total: 30, fiber: 10, polyols: 8 }).net, 12, 0, 'net us');
near(C.netCarbs({ total: 30, fiber: 10, polyols: 8, subtractPolyols: false }).net, 20, 0, 'net us keep polyols');
near(C.netCarbs({ total: 20, fiber: 10, polyols: 8, label: 'eu' }).net, 12, 0, 'net eu');
near(C.netCarbs({ total: 5, fiber: 6 }).net, 0, 0, 'net floor'); near(C.netCarbs({ total: 5, fiber: 6 }).raw, -1, 0, 'net raw');

// METs: 4 MET x 30 min = 120 MET-min; 70 kg -> 140 kcal
near(C.metMinutes(4, 30), 120, 0, 'met-min'); near(C.metKcal(4, 70, 30), 140, 1e-12, 'met kcal');
if (C.metBand(2.9) !== 'light' || C.metBand(3) !== 'moderate' || C.metBand(6) !== 'vigorous') throw new Error('metBand'); n++;

// Naismith: 10 km + 600 m = 2 h + 1 h = 180 min; 9 mi (14.484 km) + 2,000 ft (609.6 m) -> 3 h + 1.016 h
near(C.naismith(10, 600), 180, 1e-9, 'naismith');
near(C.naismith(9 * 1.609344, 2000 * 0.3048), (9 * 1.609344 / 5 + 609.6 / 600) * 60, 1e-9, 'naismith imperial');

// HRR: 160 - 140 = 20; cut-off 12
near(C.hrr(160, 140), 20, 0, 'hrr'); near(C.HRR_ABNORMAL, 12, 0);

// Clock: 20:00 + 16 h = 12:00 next day
let ck = C.addClock(20 * 60, 16 * 60); near(ck.min, 720, 0, 'clock'); near(ck.dayOffset, 1, 0, 'clock day');


// Recipe: overnight oats example from USDA SR Legacy values (kcal, protein, fat, carbs, fiber)
const oats = [
  { grams: 81, per100: [379, 13.15, 6.52, 67.7, 10.1] }, { grams: 244, per100: [50, 3.3, 1.98, 4.8, 0] },
  { grams: 101, per100: [89, 1.09, 0.33, 22.84, 2.6] }, { grams: 32, per100: [598, 22.21, 51.36, 22.31, 5] },
  { grams: 21, per100: [304, 0.3, 0, 82.4, 0.2] }];
let rt = C.recipeTotals(oats, 2, 5);
near(rt.total[0], 379 * 0.81 + 50 * 2.44 + 89 * 1.01 + 598 * 0.32 + 304 * 0.21, 1e-9, 'recipe kcal'); // 774.08
near(rt.perServing[0], 387.04, 1e-9, 'recipe kcal per serving');
near(rt.total[3], 67.7 * 0.81 + 4.8 * 2.44 + 22.84 * 1.01 + 22.31 * 0.32 + 82.4 * 0.21, 1e-9, 'recipe carbs'); // 54.837 + 11.712 + 23.068 + 7.139 + 17.304 = 114.06 near(rt.grams, 479, 0, 'recipe grams');
let rm = C.recipeTotals([{ grams: 100, per100: [100, null] }, { grams: 50, per100: [200, 4] }], 1, 2);
near(rm.total[1], 2, 1e-12, 'missing not zero-filled sum'); near(rm.missing[1], 1, 0, 'missing counted');
throws(() => C.recipeTotals([], 0), 'zero servings');
near(C.OZ * 16, 453.59237, 1e-9, 'oz');


// BMI: 70 kg, 1.75 m -> 22.857; US factor 703.0696; 160 lb at 66 in -> 25.82
near(C.bmi(70, 1.75), 70 / 3.0625, 1e-12, 'bmi metric');
near(C.BMI_US, 703.0695796, 1e-6, 'bmi 703 factor');
near(C.bmi(C.toKg(160, 'lb'), 66 * 0.0254), 160 / (66 * 66) * C.BMI_US, 1e-9, 'bmi imperial equals metric'); // 25.82
if (C.bmiCategory(18.49) !== 'Underweight' || C.bmiCategory(18.5) !== 'Healthy weight' || C.bmiCategory(25) !== 'Overweight' || C.bmiCategory(30) !== 'Obesity, class 1' || C.bmiCategory(40) !== 'Obesity, class 3') throw new Error('bmiCategory'); n++;
near(C.weightForBmi(25, 1.6764), 25 * 1.6764 * 1.6764, 1e-12, 'weight for bmi'); // 70.26 kg at 5 ft 6 in


// Time zones with daylight saving: New York -> London is +5 h in July, +4 h on Mar 15 2026 (US DST started Mar 8, UK Mar 29)
near(C.zoneShift('America/New_York', 'Europe/London', '2026-07-01'), 5, 0, 'NY-LON summer');
near(C.zoneShift('America/New_York', 'Europe/London', '2026-03-15'), 4, 0, 'NY-LON DST gap');
// Los Angeles -> Tokyo in January: +17 h wraps to -7 h (a 7 h westward body-clock shift)
near(C.zoneShift('America/Los_Angeles', 'Asia/Tokyo', '2026-01-15'), -7, 0, 'LA-TYO wrap');
near(C.zoneShift('Europe/London', 'Asia/Kolkata', '2026-01-15'), 5.5, 0, 'half-hour zone');
// Jet lag days: 6 h east, no pre-shift -> 6 days; with 2 h pre-shift -> 4; 9 h west -> 6 days
near(C.jetDays(6).days, 6, 0, 'east 6'); near(C.jetDays(6, 2).days, 4, 0, 'east pre 2'); near(C.jetDays(-9).days, 6, 0, 'west 9');
near(C.jetDays(-7).days, 5, 0, 'west 7'); // 7 / 1.5 = 4.67 -> 5


// Sleep efficiency: 8 h in bed (480 min), 20 min to fall asleep, 40 min awake -> 420/480 = 87.5%
near(C.sleepEfficiency(420, 480), 87.5, 1e-12, 'sleep eff'); throws(() => C.sleepEfficiency(400, 0), 'zero tib');
// Pool lengths: 1 mile (1609.344 m) in a 25 yd pool (22.86 m) = 70.4 lengths; 1500 m in 50 m = 30
near(C.poolLengths(1609.344, 25 * 0.9144), 70.4, 1e-9, 'mile in 25yd'); near(C.poolLengths(1500, 50), 30, 0, '1500 in 50m');
// FTP: 250 W 20-min -> 237.5 classic; 220 recreational -> 220 at 0.88 = 220
near(C.ftpFrom20(250), 237.5, 1e-12, 'ftp classic'); near(C.ftpFrom20(250, 'recreational'), 220, 1e-9, 'ftp rec'); near(C.ftpFrom20(250, 'professional'), 240, 1e-9, 'ftp pro');
throws(() => C.ftpFrom20(250, 'elite'), 'ftp level');
near(C.COGGAN_ZONES[3][2], 91, 0, 'z4 low'); near(C.COGGAN_ZONES[3][3], 105, 0, 'z4 high');
// Cost: 20 units x $15 + $25 fee = $325; 8% tax -> $351
let tc = C.treatmentCost({ units: 20, perUnit: 15, fees: 25, taxPct: 8 }); near(tc.subtotal, 325, 1e-12, 'cost sub'); near(tc.total, 351, 1e-9, 'cost total');
// Safe listening: 80 dB adult -> 40 h; 90 dB -> 3.97 h (WHO says about 4); 83 dB -> 20 h; child 75 dB -> 40 h
near(C.safeListenHours(80), 40, 1e-12, 'listen 80'); near(C.safeListenHours(83), 20, 1e-9, 'listen 83'); near(C.safeListenHours(90), 3.969, 1e-3, 'listen 90');
near(C.safeListenHours(75, 'child'), 40, 1e-12, 'listen child'); throws(() => C.safeListenHours(80, 'teen'), 'listen mode');
// Microneedling: 3 sessions x ($300 + $0) + $40 aftercare = $940; 0% tax
tc = C.treatmentCost({ units: 3, perUnit: 300, flat: 40 }); near(tc.total, 940, 1e-12, 'mn course');
// Vest: Pandolf at 2.5 mph (1.1176 m/s), 70 kg, 10.5 kg vest -> about 10% over no vest
{ const V = 2.5 * 1609.344 / 3600; const a = C.pandolf({ W: 70, L: 0, V }), b = C.pandolf({ W: 70, L: 10.5, V }); near(b / a - 1, 0.101, 0.005, 'vest pct'); }

console.log(`Calculator core tests passed (${n} assertions).`);
