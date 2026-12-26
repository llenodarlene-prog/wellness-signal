// MCP calculators (mcp/calculators.php) must give the same numbers as the website's
// formulas (assets/js/calc-core.js) on the same inputs. Run: node tests/mcp-calculators.test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = { globalThis: {} };
vm.runInNewContext(readFileSync('assets/js/calc-core.js', 'utf8'), ctx);
const C = ctx.WSCore || ctx.globalThis.WSCore;

const php = (id, o) => JSON.parse(execFileSync('php', ['-r', `$c = require 'mcp/calculators.php'; $in = json_decode(stream_get_contents(STDIN), true); $o = $in['o']; foreach ($c[$in['id']]['inputs'] as $k => $f) if (!isset($o[$k]) && array_key_exists('default', $f)) $o[$k] = $f['default']; $in['o'] = $o; try { echo json_encode(($c[$in['id']]['run'])($in['o'])); } catch (Throwable $e) { echo json_encode(['error' => $e->getMessage()]); }`], { input: JSON.stringify({ id, o }), encoding: 'utf8' }));
let n = 0;
const near = (a, b, label) => { n++; if (!(a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)))) throw new Error(`${label}: PHP ${a} != JS ${b}`); };
const same = (a, b, label) => { n++; if (a !== b) throw new Error(`${label}: PHP ${a} != JS ${b}`); };
const rejects = (id, o) => { n++; if (!php(id, o).error) throw new Error(`${id} should reject ${JSON.stringify(o)}`); };

// A period start N days ago, so the menstrual-cycle case stays inside its one-year window.
function recentPeriod(n) { const d = new Date(Date.now() - n * 86400000); return { last_period_year: d.getUTCFullYear(), last_period_month: d.getUTCMonth() + 1, last_period_day: d.getUTCDate(), cycle_days: 28, variation_days: 2 }; }
const cases = {
  bmi: [[{ weight_kg: 70, height_cm: 175 }, { weight_kg: 120, height_cm: 160 }, { weight_kg: 45, height_cm: 180 }], (o, r) => {
    const m = o.height_cm / 100, b = C.bmi(o.weight_kg, m);
    near(r.bmi, b, 'bmi'); same(r.category, C.bmiCategory(b), 'category'); near(r.healthy_min_kg, C.weightForBmi(18.5, m), 'min'); near(r.healthy_max_kg, C.weightForBmi(24.9, m), 'max');
  }],
  bmr: [[{ sex: 'female', age: 35, weight_kg: 65, height_cm: 165 }, { sex: 'male', age: 70, weight_kg: 90, height_cm: 182 }], (o, r) => {
    near(r.bmr_kcal_day, C.mifflin({ sex: o.sex, kg: o.weight_kg, cm: o.height_cm, age: o.age }), 'bmr');
  }],
  tdee: [[{ sex: 'male', age: 30, weight_kg: 80, height_cm: 180, activity: 'active' }, { sex: 'female', age: 55, weight_kg: 60, height_cm: 160, activity: 'sedentary' }, { sex: 'female', age: 25, weight_kg: 55, height_cm: 170, activity: 'vigorous' }], (o, r) => {
    const t = C.tdee(C.mifflin({ sex: o.sex, kg: o.weight_kg, cm: o.height_cm, age: o.age }), o.activity);
    near(r.tdee_kcal_day, t.typical, 'tdee'); near(r.range_low, t.lo, 'lo'); near(r.range_high, t.hi, 'hi');
  }],
  'calorie-deficit': [[{ maintenance_kcal: 2400, deficit_kcal: 500 }, { maintenance_kcal: 1300, deficit_kcal: 500 }], (o, r) => {
    near(r.target_kcal_day, C.deficitTarget(o.maintenance_kcal, o.deficit_kcal), 'target'); same(r.very_low_calorie, r.target_kcal_day <= 800, 'vlcd');
  }],
  macro: [[{ kcal: 2000, protein_pct: 30, carbs_pct: 40, fat_pct: 30 }, { kcal: 1800, protein_pct: 20, carbs_pct: 50, fat_pct: 30 }], (o, r) => {
    const g = C.macros(o.kcal, { protein: o.protein_pct, carbs: o.carbs_pct, fat: o.fat_pct });
    near(r.protein_g, g.protein, 'p'); near(r.carbs_g, g.carbs, 'c'); near(r.fat_g, g.fat, 'f');
  }],
  protein: [[{ weight_kg: 70, scenario: 'rda' }, { weight_kg: 95, scenario: 'exercise' }], (o, r) => {
    const p = C.protein(o.weight_kg, o.scenario); near(r.protein_low_g, p.lo, 'lo'); near(r.protein_high_g, p.hi, 'hi');
  }],
  'lean-body-mass': [[{ weight_kg: 80, body_fat_pct: 22 }, { weight_kg: 55, body_fat_pct: 30 }], (o, r) => {
    const l = C.leanMass(o.weight_kg, o.body_fat_pct); near(r.lean_kg, l.lean, 'lean'); near(r.fat_kg, l.fat, 'fat');
  }],
  'waist-hip': [[{ sex: 'male', waist: 94, hip: 100 }, { sex: 'female', waist: 30, hip: 40 }], (o, r) => {
    near(r.ratio, C.whr(o.waist, o.hip), 'whr'); same(r.who_cutoff, C.WHR_CUT[o.sex], 'cut');
  }],
  'waist-height': [[{ waist: 80, height: 170 }, { waist: 40, height: 66 }], (o, r) => near(r.ratio, o.waist / o.height, 'whtr')],
  'navy-body-fat': [[{ sex: 'male', height_cm: 178, neck_cm: 38, waist_cm: 90 }, { sex: 'female', height_cm: 165, neck_cm: 33, waist_cm: 75, hip_cm: 100 }], (o, r) => {
    near(r.body_fat_pct, C.navyBF({ sex: o.sex, height: o.height_cm / 2.54, neck: o.neck_cm / 2.54, waist: o.waist_cm / 2.54, hip: (o.hip_cm || 0) / 2.54 }), 'bf');
  }],
  'weight-loss-percentage': [[{ start: 200, current: 180 }, { start: 70, current: 74 }], (o, r) => near(r.percent_change, C.pctChange(o.start, o.current), 'pct')],
  fiber: [[{ sex: 'female', age_group: '19-50', kcal: 2000 }, { sex: 'male', age_group: '51+', kcal: 2600 }], (o, r) => {
    same(r.adequate_intake_g, C.FIBER_AI[o.sex][o.age_group], 'ai'); near(r.by_calories_g, C.fiberByKcal(o.kcal), 'kcal');
  }],
  'vo2-max': [[{ distance_m: 2400 }, { distance_m: 3100 }], (o, r) => near(r.vo2_max, C.cooper(o.distance_m), 'vo2')],
  'caffeine-intake': [[{ coffee: 2, soda: 1 }, { black_tea: 1, energy: 1, extra_mg: 80 }], (o, r) => {
    const c = C.caffeine({ coffee: o.coffee || 0, blackTea: o.black_tea || 0, greenTea: 0, soda: o.soda || 0, energy: o.energy || 0 }, o.extra_mg || 0);
    near(r.caffeine_low_mg, c.lo, 'lo'); near(r.caffeine_high_mg, c.hi, 'hi'); same(r.over_400_mg, c.hi > 400, 'over');
  }],
  'caffeine-half-life': [[{ dose_mg: 200, hours: 6, half_life_h: 5 }, { dose_mg: 95, hours: 0 }], (o, r) => near(r.remaining_mg, C.remaining(o.dose_mg, o.hours, o.half_life_h || 5), 'left')],
  'walking-time': [[{ distance_km: 5, speed_kmh: 5 }, { distance_km: 12, speed_kmh: 4.5, break_min: 20 }], (o, r) => near(r.minutes, C.walkMinutes(o.distance_km, o.speed_kmh, o.break_min || 0), 'min')],
  'swim-pace': [[{ distance_m: 1500, time_seconds: 1800 }, { distance_m: 400, time_seconds: 420 }], (o, r) => {
    near(r.seconds_per_100m, C.per100(o.time_seconds, o.distance_m, 'm', 'm'), 'pm'); near(r.seconds_per_100yd, C.per100(o.time_seconds, o.distance_m, 'm', 'yd'), 'py');
  }],
  mets: [[{ met: 8, minutes: 30, weight_kg: 70 }, { met: 2.5, minutes: 45 }], (o, r) => {
    near(r.met_minutes, C.metMinutes(o.met, o.minutes), 'mm'); same(r.intensity, C.metBand(o.met), 'band'); if (o.weight_kg) near(r.kcal, C.metKcal(o.met, o.weight_kg, o.minutes), 'kcal');
  }],
  'hiking-time': [[{ distance_km: 10, ascent_m: 600 }, { distance_km: 16, ascent_m: 1200, pace_kmh: 4, break_min: 30 }], (o, r) => near(r.minutes, C.naismith(o.distance_km, o.ascent_m, o.pace_kmh || 5) + (o.break_min || 0), 'min')],
  'heart-rate-recovery': [[{ peak_bpm: 170, after_bpm: 145 }, { peak_bpm: 150, after_bpm: 140 }], (o, r) => {
    near(r.recovery_bpm, C.hrr(o.peak_bpm, o.after_bpm), 'hrr'); same(r.at_or_below_12, r.recovery_bpm <= C.HRR_ABNORMAL, 'low');
  }],
  'sleep-efficiency': [[{ time_in_bed_min: 480, latency_min: 20, waso_min: 30 }, { time_in_bed_min: 420, early_min: 15 }], (o, r) => {
    near(r.sleep_efficiency_pct, C.sleepEfficiency(o.time_in_bed_min - (o.latency_min || 0) - (o.waso_min || 0) - (o.early_min || 0), o.time_in_bed_min), 'se');
  }],
  ftp: [[{ watts_20min: 250, level: 'classic', weight_kg: 75 }, { watts_20min: 300, level: 'recreational', weight_kg: 0 }], (o, r) => near(r.ftp_watts, C.ftpFrom20(o.watts_20min, o.level), 'ftp')],
  'safe-listening': [[{ db: 85, mode: 'adult', hours_per_week: 10 }, { db: 75, mode: 'child', hours_per_week: 0 }], (o, r) => near(r.safe_hours_per_week, C.safeListenHours(o.db, o.mode), 'safe')],
  'swimming-laps': [[{ distance_m: 1609.344, pool: '25yd' }, { distance_m: 1500, pool: '50m' }], (o, r) => near(r.lengths, C.poolLengths(o.distance_m, { '25yd': 25 * C.YD, '25m': 25, '50m': 50 }[o.pool]), 'L')],
  'marathon-pace': [[{ finish_seconds: 14400 }], (o, r) => {
    near(r.seconds_per_mile, C.paceSec(o.finish_seconds, C.RACE.marathon, C.MI), 'mi'); near(r.split_seconds.halfway, C.split(o.finish_seconds, C.RACE.marathon, C.RACE.half), 'half');
  }],
  'half-marathon-pace': [[{ finish_seconds: 7200 }], (o, r) => {
    near(r.seconds_per_km, C.paceSec(o.finish_seconds, C.RACE.half, 1000), 'km'); near(r.split_seconds['10k'], C.split(o.finish_seconds, C.RACE.half, 10000), '10k');
  }],
  'running-pace': [[{ distance_km: 10, time_seconds: 3000 }], (o, r) => { near(r.seconds_per_km, 300, 'km'); near(r.seconds_per_mile, 300 * 1.609344, 'mi'); }],
  'one-rep-max': [[{ lift: 100, reps: 5 }, { lift: 225, reps: 1, formula: 'epley' }], (o, r) => {
    const e = o.reps === 1 ? o.lift : o.lift * (1 + o.reps / 30), b = o.reps === 1 ? o.lift : o.lift * 36 / (37 - o.reps);
    near(r.one_rep_max, { epley: e, brzycki: b, average: (e + b) / 2 }[o.formula || 'average'], '1rm');
  }],
  'heart-rate-zones': [[{ age: 40 }, { age: 30, formula: 'classic', resting_bpm: 60 }], (o, r) => {
    const max = o.formula === 'classic' ? 220 - o.age : 208 - 0.7 * o.age, rest = o.resting_bpm || 0, bpm = p => Math.round(rest ? rest + (max - rest) * p : max * p);
    near(r.max_hr_bpm, max, 'max'); same(r.zones_bpm.zone_2[0], bpm(0.6), 'z2'); same(r.zones_bpm.zone_5[1], bpm(1), 'z5');
  }],
  'power-zones': [[{ ftp_watts: 250 }], (o, r) => C.COGGAN_ZONES.forEach(([z, , lo, hi], i) => {
    same(r.zones[i].low_watts, lo === null ? null : Math.round(o.ftp_watts * lo / 100), `z${z}lo`); same(r.zones[i].high_watts, hi === null ? null : Math.round(o.ftp_watts * hi / 100), `z${z}hi`);
  })],
  'steps-to-miles': [[{ steps: 10000, height_cm: 170 }, { steps: 8000, step_length_cm: 76.2 }], (o, r) => {
    const inch = o.step_length_cm ? o.step_length_cm / 2.54 : o.height_cm / 2.54 * 0.414; near(r.miles, o.steps * inch / 63360, 'mi');
  }],
  'net-carb': [[{ carbs_g: 30, fiber_g: 10, polyols_g: 8 }, { label: 'eu', carbs_g: 20, polyols_g: 5, subtract_polyols: 'no' }], (o, r) => {
    const us = (o.label || 'us') === 'us';
    near(r.net_carbs_g, C.netCarbs({ total: o.carbs_g, fiber: us ? o.fiber_g || 0 : 0, polyols: o.polyols_g || 0, label: us ? 'us' : 'eu', subtractPolyols: o.subtract_polyols !== 'no' }).net, 'net');
  }],
  'water-intake': [[{ group: 'women' }, { group: 'men' }], (o, r) => near(r.total_liters, { women: 2.7, men: 3.7 }[o.group], 'L')],
  'weighted-vest': [[{ weight_kg: 80, vest_pct: 10, speed_kmh: 5, grade_pct: 3, minutes: 45 }], (o, r) => {
    const W = o.weight_kg, L = W * o.vest_pct / 100, V = o.speed_kmh / 3.6, k = l => C.wattsToKcalPerHour(C.pandolf({ W, L: l, V, G: o.grade_pct })) * o.minutes / 60;
    near(r.kcal_with_vest, k(L), 'vest'); near(r.kcal_without, k(0), 'none');
  }],
  'rucking-calories': [[{ weight_kg: 180 * C.LB, load_kg: 30 * C.LB, speed_kmh: 3 * 1.609344, minutes: 60 }, { weight_kg: 70, load_kg: 15, speed_kmh: 5, grade_pct: 5, surface: 'grass', minutes: 30 }], (o, r) => {
    const W = o.weight_kg, V = o.speed_kmh / 3.6, eta = o.surface === 'grass' ? 1.08 : 1, k = l => C.wattsToKcalPerHour(C.pandolf({ W, L: l, V, G: o.grade_pct || 0, eta })) * o.minutes / 60;
    near(r.kcal, k(o.load_kg), 'kcal'); near(r.kcal_without_pack, k(0), 'none');
  }],
  'sleep-debt': [[{ target_hours: 8, mon: 6, tue: 7, wed: 8, thu: 5, fri: 9, sat: 10, sun: 7 }], (o, r) => { near(r.sleep_debt_hours, 2 + 1 + 3 + 1, 'debt'); near(r.net_hours_short, 56 - 52, 'net'); same(r.nights_under_target, 4, 'n'); }],
  'pilates-cost': [[{ classes_per_week: 2, drop_in: 35, package_price: 300, package_classes: 10, membership_price: 249, membership_included: 8 }], (o, r) => {
    const mc = o.classes_per_week * 52 / 12; near(r.options.drop_in.monthly, mc * 35, 'drop'); near(r.options.package.monthly, mc * 30, 'pkg'); near(r.options.membership.monthly, 249 + Math.max(0, mc - 8) * 35, 'mem');
    same(r.lowest, 'package', 'best');
  }],
  'app-subscription-cost': [[{ monthly_price: 12.99, months: 24, annual_price: 79.99 }, { monthly_price: 12.99, months: 18, annual_price: 79.99, lifetime_price: 199.99 }, { monthly_price: 12.99, months: 24, annual_price: 79.99, intro_months: 1, intro_annual_price: 39.99 }, { monthly_price: 10, months: 6, addon_monthly: 5 }], (o, r) => {
    const m = o.months, add = (o.addon_monthly || 0) * m, n = Math.min(o.intro_months || 0, m);
    near(r.monthly_total, n * (o.intro_price || 0) + (m - n) * o.monthly_price + add, 'monthly');
    if (o.annual_price) near(r.annual_total, (o.intro_annual_price || o.annual_price) + (Math.ceil(m / 12) - 1) * o.annual_price + add, 'annual');
    if (o.lifetime_price) near(r.lifetime_break_even_months, o.lifetime_price / o.monthly_price, 'be');
    if (m === 24 && !o.intro_months) { near(r.annual_total, 159.98, 'example'); same(r.cheapest_plan, 'annual', 'best'); near(r.saving_vs_monthly, 311.76 - 159.98, 'saving'); }
    if (o.intro_annual_price) near(r.annual_total, 119.98, 'intro example');
    if (m === 6) same(r.cheapest_plan, 'monthly', 'only monthly');
  }],
  'classpass-cost': [[{ membership: 79, credits: 45, credits_per_class: 8, direct_price: 30 }], (o, r) => {
    near(r.cost_per_class, 8 * 79 / 45, 'cls'); same(r.classes_per_month, 5, 'n'); near(r.credits_left, 5, 'left'); near(r.break_even_credits_per_class, 30 / (79 / 45), 'be');
  }],
  'walking-calories': [[{ weight_kg: 70, minutes: 30 }, { weight_kg: 90, minutes: 60, pace_mph: '2.5', grade_pct: 5 }], (o, r) => {
    const mph = Number(o.pace_mph || 3), vo2 = C.acsmWalk(C.mphToMpm(mph), (o.grade_pct || 0) / 100); near(r.kcal, C.kcalPerMin(vo2, o.weight_kg) * o.minutes, 'kcal');
  }],
  'treadmill-calories': [[{ weight_kg: 75, speed_kmh: 10, grade_pct: 1, minutes: 30, mode: 'run' }, { weight_kg: 60, speed_kmh: 5, grade_pct: 8, minutes: 45 }], (o, r) => {
    const spd = C.mphToMpm(o.speed_kmh / 1.609344), g = o.grade_pct / 100, vo2 = o.mode === 'run' ? C.acsmRun(spd, g) : C.acsmWalk(spd, g);
    near(r.gross_kcal, C.kcalPerMin(vo2, o.weight_kg) * o.minutes, 'gross'); near(r.net_kcal, C.kcalPerMin(vo2 - 3.5, o.weight_kg) * o.minutes, 'net');
  }],
  'hiking-calories': [[{ weight_kg: 75, pack_kg: 10, distance_km: 12, gain_m: 600, pace_mph: '2' }, { weight_kg: 60, distance_km: 5 }], (o, r) => {
    const kg = o.weight_kg, load = (o.pack_kg || 0) / kg, mph = Number(o.pace_mph || 2), s = mph * 0.44704, m = o.distance_km * 1000, g = o.gain_m ? o.gain_m / (m / 2) : 0, REST = 3.5 * 20.1 / 60;
    const gc = x => 34 * s * x * (1 - Math.pow(1.05, 1 - Math.pow(1.1, 100 * x + 32))), lm = 1 + 1.96 * Math.pow(load, 1.36);
    const cost = x => Math.max(REST, REST + (0.19 + 1.78 * Math.pow(s, 0.58) + 0.27 * Math.pow(s, 4) + gc(x)) * lm), secs = o.distance_km / 1.609344 / mph * 3600;
    near(r.kcal, (cost(g) + cost(-g)) / 2 * kg * secs / 4184, 'kcal');
  }],
  'steps-to-calories': [[{ steps: 10000, weight_kg: 70, height_cm: 170 }], (o, r) => {
    const mi = o.steps * (o.height_cm / 2.54 * 0.414) / 63360; near(r.kcal, C.kcalPerMin(C.acsmWalk(C.mphToMpm(3), 0), o.weight_kg) * mi / 3 * 60, 'kcal');
  }],
  sunscreen: [[{ weight_kg: 70, height_cm: 175, hours_outside: 5, clothing: 'swimsuit' }], (o, r) => {
    near(r.ml_per_application, Math.sqrt(175 * 70 / 3600) * 10000 * 0.81 * 2 / 1000, 'ml'); same(r.applications, 3, 'apps');
  }],
  'jet-lag': [[{ time_difference_hours: 8, preshift_days: 2 }, { time_difference_hours: -6 }], (o, r) => {
    const J = C.jetDays(o.time_difference_hours, o.preshift_days || 0); same(r.days_to_adjust, J.days, 'days'); near(r.adjust_hours_per_day, J.rate, 'rate');
  }],
  'desk-height': [[{ elbow_cm: 66, keyboard_cm: 3 }, { elbow_cm: 105, mode: 'stand', eye_cm: 160 }], (o, r) => {
    near(r.desk_surface_cm, o.elbow_cm - (o.keyboard_cm || 0), 'surface'); const [lo, hi] = o.mode === 'stand' ? [36, 46.5] : [22, 30], i = o.elbow_cm / 2.54; same(r.within_osha_range, i >= lo && i <= hi, 'osha');
  }],
  'menstrual-cycle': [[recentPeriod(10)], (o, r) => {
    const iso = `${o.last_period_year}-${String(o.last_period_month).padStart(2, '0')}-${String(o.last_period_day).padStart(2, '0')}`, p = C.periodDates(iso, o.cycle_days, o.variation_days, 3);
    same(r.next_periods[0].date, p[0].date, 'next'); same(r.next_periods[2].latest, p[2].latest, 'latest');
  }],
  'intermittent-fasting': [[{ start_hour: 20, fast_hours: 16 }, { start_hour: 19, start_minute: 30, fast_hours: 36 }], (o, r) => {
    const e = C.addClock(o.start_hour * 60 + (o.start_minute || 0), o.fast_hours * 60); same(r.fast_ends, `${String(Math.floor(e.min / 60)).padStart(2, '0')}:${String(e.min % 60).padStart(2, '0')}`, 'end'); same(r.days_later, e.dayOffset, 'day');
  }],
  'sleep-cycle': [[{ mode: 'wake', hour: 6, minute: 30, latency_min: 15 }, { mode: 'sleep', hour: 23, latency_min: 10 }], (o, r) => {
    same(r.options[1][o.mode === 'wake' ? 'bedtime' : 'wake_time'], o.mode === 'wake' ? '22:45' : '06:40', '5 cycles');
  }],
  'microneedling-cost': [[{ sessions: 3, price: 300, addon: 50, aftercare: 60, tax_pct: 8, maintenance_per_year: 2 }], (o, r) => {
    const c = C.treatmentCost({ units: 3, perUnit: 350, flat: 60, taxPct: 8 }); near(r.total, c.total, 'total'); near(r.tax, c.tax, 'tax');
  }],
  'botox-cost': [[{ units: 40, price_per_unit: 14, fees: 25, tax_pct: 0, treatments_per_year: 3 }, { pricing: 'area', area_price: 400, tax_pct: 6 }], (o, r) => {
    const u = (o.pricing || 'unit') === 'unit', c = C.treatmentCost({ units: u ? o.units : 0, perUnit: u ? o.price_per_unit : 0, flat: u ? 0 : o.area_price, fees: o.fees || 0, taxPct: o.tax_pct || 0 });
    near(r.total_per_treatment, c.total, 'total'); near(r.yearly, c.total * (o.treatments_per_year || 1), 'year');
  }],
  'recipe-nutrition': [[{ ingredients: [{ fdc_id: 167782, grams: 150 }, { fdc_id: 171686, grams: 50 }], servings: 2 }], (o, r) => {
    const db = JSON.parse(readFileSync('assets/data/fdc-sr-legacy.json', 'utf8')), by = id => db.foods.find(f => f[0] === id)[3];
    const t = C.recipeTotals(o.ingredients.map(i => ({ grams: i.grams, per100: by(i.fdc_id) })), o.servings);
    near(r.per_serving.kcal, t.perServing[0], 'kcal'); near(r.recipe.sodium_mg, t.total[7], 'na'); same(r.missing_values.sugars_g, t.missing[5], 'miss');
  }],
};
for (const [id, [inputs, check]] of Object.entries(cases)) for (const o of inputs) {
  const r = php(id, o); if (r.error) throw new Error(`${id} failed: ${r.error}`); check(o, r);
}
// Guards that the website also applies.
rejects('macro', { kcal: 2000, protein_pct: 30, carbs_pct: 30, fat_pct: 30 });
rejects('calorie-deficit', { maintenance_kcal: 1500, deficit_kcal: 1500 });
rejects('waist-hip', { sex: 'male', waist: 34, hip: 100 });
rejects('navy-body-fat', { sex: 'male', height_cm: 178, neck_cm: 40, waist_cm: 38 });
rejects('navy-body-fat', { sex: 'female', height_cm: 165, neck_cm: 33, waist_cm: 75, hip_cm: 0 });
rejects('heart-rate-recovery', { peak_bpm: 120, after_bpm: 130 });
rejects('sleep-efficiency', { time_in_bed_min: 60, latency_min: 60 });
rejects('swim-pace', { distance_m: 100, time_seconds: 10 });
rejects('caffeine-intake', { coffee: 0, black_tea: 0, green_tea: 0, soda: 0, energy: 0, extra_mg: 0 });
// The rucking page's worked example: 180 lb, 30 lb pack, 3 mph, flat = about 331 kcal an hour, about 36 more than no pack.
{ const r = php('rucking-calories', { weight_kg: 180 * C.LB, load_kg: 30 * C.LB, speed_kmh: 3 * 1.609344, grade_pct: 0, surface: 'pavement', minutes: 60 }); same(Math.round(r.kcal), 331, 'ruck331'); same(Math.round(r.kcal - r.kcal_without_pack), 36, 'ruck36'); }
rejects('rucking-calories', { weight_kg: 60, load_kg: 40, speed_kmh: 5, minutes: 30 });
rejects('net-carb', { carbs_g: 10, fiber_g: 12 });
rejects('heart-rate-zones', { age: 40, resting_bpm: 20 });
rejects('steps-to-miles', { steps: 5000 });
{ const r = php('recipe-nutrition', { ingredients: [{ food: 'oats', grams: 80 }], servings: 1 }); n++; if (!(r.per_serving.kcal > 200)) throw new Error('recipe food-name lookup failed'); }
rejects('recipe-nutrition', { ingredients: [{ food: 'zzzz unknown', grams: 10 }], servings: 1 });
rejects('menstrual-cycle', { last_period_year: 2099, last_period_month: 1, last_period_day: 1, cycle_days: 28, variation_days: 0 });
rejects('botox-cost', { pricing: 'unit', units: 0, price_per_unit: 0, area_price: 0, fees: 0, tax_pct: 0, treatments_per_year: 1 });
rejects('hiking-calories', { weight_kg: 60, pack_kg: 50, distance_km: 5, gain_m: 0, pace_mph: '2' });
// Every calculator id in calculators.php is a real calculator on the site.
const ids = JSON.parse(execFileSync('php', ['-r', `echo json_encode(array_keys(require 'mcp/calculators.php'));`], { encoding: 'utf8' }));
const { readdirSync } = await import('node:fs');
const siteCalcs = new Set(readdirSync('content/tools').map(f => (readFileSync(`content/tools/${f}`, 'utf8').match(/^calc: (.+)$/m) || [])[1]));
for (const id of ids) { n++; if (!siteCalcs.has(id)) throw new Error(`calculators.php has ${id}, which is not a site calculator`); }
for (const id of siteCalcs) { if (!id) continue; n++; if (!ids.includes(id)) throw new Error(`site calculator ${id} is missing from calculators.php`); }
console.log(`MCP calculator tests passed (${ids.length} calculators, ${n} checks).`);
