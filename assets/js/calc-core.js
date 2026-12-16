// Wellness Signal calculator core: pure, unit-tested formulas shared by the
// calculators. No DOM access, no network, no storage. Inputs are canonical
// units (kg, cm, years, kcal) unless a function says otherwise. Results are
// returned unrounded; rounding happens only at display time.
//
// Sources (verified November 2026):
// - Mifflin MD et al., Am J Clin Nutr 1990;51:241-7 (PMID 2305711)
// - FAO/WHO/UNU, Human Energy Requirements, 2001 (PAL bands and examples)
// - 21 CFR 101.9(c)(1)(i)(B): general factors 4, 4 and 9 kcal per gram
// - RDA 0.8 g/kg protein (Wolfe & Cifelli, Adv Nutr 2017, PMC5347101)
// - Jager R et al., ISSN position stand: protein and exercise, 2017 (PMID 28642676)
// - WHO, Waist Circumference and Waist-Hip Ratio, Expert Consultation 2008 (cut-offs 0.90 M, 0.85 W)
// - Hodgdon JA, Beckett MB 1984 Navy circumference equations, as given in PMC10282178 and PMC9008774
// - Munro MG et al., FIGO 2018 normal uterine bleeding (PMID 30198563): cycles 24 to 38 days
// - Fiber AI 14 g/1,000 kcal; 25/38 g (19-50), 21/30 g (51+), as given in PMC9043041
// - Caffeine half-life about 3 to 7 h (PMC13414015) or 4 to 6 h in many adults (PMC13278887)
// - Pandolf KB et al. 1977 load carriage equation, as given in PMC4511810
// - 21 CFR 101.9(c)(6) and EU Regulation 1169/2011 Annex I (carbohydrate, fibre, polyols)
// - Herrmann SD et al., 2024 Adult Compendium of Physical Activities (PMC10818145)
// - Naismith's rule as quoted in Wood et al. 2023 (arXiv:2303.16065)
// - Cole CR et al., NEJM 1999 (PMID 10536127): heart rate recovery
// - USDA FoodData Central SR Legacy (2018), public domain CC0 1.0: nutrient values per 100 g
// - CDC adult BMI categories; WHO Expert Consultation, Lancet 2004 (PMID 14726171) Asian action points
// - CDC Yellow Book, Jet Lag Disorder: 1.5 h/day westward, 1 h/day eastward adaptation
// - Reed & Sacco 2016 (PMID 26194727) sleep efficiency; NSF 2017 sleep quality indicators (PMID 28346153)
// - Borszcz 2019/2020 and Sitko 2023 (FTP 20-min factors); Coggan power training levels
// - FDA, Spilling the Beans: How Much Caffeine Is Too Much? (12 fl oz typical amounts)
(function (root) {
  const LB = 0.45359237;
  const IN = 2.54;

  const toKg = (w, unit) => (unit === 'kg' ? w : w * LB);
  const toCm = (h, unit) => (unit === 'cm' ? h : h * IN);

  // Mifflin-St Jeor resting energy expenditure, kcal/day (simplified sex-specific form).
  const mifflin = ({ sex, kg, cm, age }) => 10 * kg + 6.25 * cm - 5 * age + (sex === 'female' ? -161 : 5);

  // FAO/WHO/UNU 2001 physical activity level bands (TEE = BMR x PAL) and the
  // example mean PAL for each lifestyle from the report's factorial table.
  const PAL = {
    sedentary: { lo: 1.4, hi: 1.69, typical: 1.53, label: 'Sedentary or light activity' },
    active: { lo: 1.7, hi: 1.99, typical: 1.76, label: 'Active or moderately active' },
    vigorous: { lo: 2.0, hi: 2.4, typical: 2.25, label: 'Vigorous or vigorously active' },
  };
  const tdee = (bmr, level) => {
    const p = PAL[level];
    if (!p) throw new Error(`unknown activity level ${level}`);
    return { typical: bmr * p.typical, lo: bmr * p.lo, hi: bmr * p.hi, pal: p };
  };

  // Calorie target: plain arithmetic, not a weight-change prediction.
  const deficitTarget = (maintenance, deficit) => maintenance - deficit;

  // Atwater general factors (21 CFR 101.9).
  const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 };
  const macros = (kcal, pct) => {
    const sum = pct.protein + pct.carbs + pct.fat;
    if (Math.abs(sum - 100) > 0.01) throw new Error('percentages must total 100');
    const g = k => (kcal * pct[k] / 100) / KCAL_PER_G[k];
    return { protein: g('protein'), carbs: g('carbs'), fat: g('fat') };
  };

  // Protein scenarios in g per kg body weight per day.
  const PROTEIN = {
    rda: { lo: 0.8, hi: 0.8, label: 'General adult RDA' },
    exercise: { lo: 1.4, hi: 2.0, label: 'Most exercising adults (ISSN)' },
  };
  const protein = (kg, scenario) => {
    const s = PROTEIN[scenario];
    if (!s) throw new Error(`unknown scenario ${scenario}`);
    return { lo: kg * s.lo, hi: kg * s.hi, s };
  };


  // Cooper 12-minute run (Cooper KH, JAMA 1968): VO2max = (metres - 504.9) / 44.73, mL/kg/min.
  const MI = 1609.344;
  const cooper = meters => (meters - 504.9) / 44.73;

  // Percent change from a starting value. Positive = increase.
  const pctChange = (start, current) => ((current - start) / start) * 100;

  // Official road race distances in metres (World Athletics).
  const RACE = { marathon: 42195, half: 21097.5 };
  // Even-pace split time (seconds) at a distance (metres) for a finish time (seconds).
  const split = (finishSec, raceM, atM) => finishSec * (atM / raceM);
  const paceSec = (finishSec, raceM, unitM) => finishSec / (raceM / unitM);

  // ACSM metabolic equations, VO2 in mL/kg/min. Speed in m/min, grade as a decimal.
  const acsmWalk = (sMpm, grade) => 0.1 * sMpm + 1.8 * sMpm * grade + 3.5;
  const acsmRun = (sMpm, grade) => 0.2 * sMpm + 0.9 * sMpm * grade + 3.5;
  // About 5 kcal per litre of oxygen.
  const kcalPerMin = (vo2, kg) => vo2 * kg / 1000 * 5;
  const mphToMpm = mph => mph * MI / 60;


  // Lean body mass from a known body fat percentage. Lean mass is everything that
  // is not fat (muscle, bone, organs, water), not muscle alone.
  const leanMass = (kg, bfPct) => {
    if (!(bfPct >= 0 && bfPct < 100)) throw new Error('body fat must be 0 to under 100');
    return { lean: kg * (1 - bfPct / 100), fat: kg * bfPct / 100 };
  };

  // Waist-to-hip ratio and WHO 2008 cut-offs for substantially increased risk.
  const whr = (waist, hip) => waist / hip;
  const WHR_CUT = { male: 0.90, female: 0.85 };

  // US Navy circumference equations (Hodgdon & Beckett 1984), all lengths in inches.
  // Men: abdomen at the navel. Women: waist at its narrowest plus hips at the widest.
  const navyBF = ({ sex, height, neck, waist, hip }) => {
    const L = Math.log10;
    if (sex === 'female') {
      const x = waist + hip - neck;
      if (!(x > 0)) throw new Error('waist + hip must exceed neck');
      return 163.205 * L(x) - 97.684 * L(height) - 78.387;
    }
    const x = waist - neck;
    if (!(x > 0)) throw new Error('waist must exceed neck');
    return 86.010 * L(x) - 70.041 * L(height) + 36.76;
  };

  // FDA typical caffeine per 12 fl oz (mg), low and high (FDA consumer update).
  const CAFFEINE_12OZ = {
    coffee: [113, 247], blackTea: [71, 71], greenTea: [37, 37], soda: [23, 83], energy: [41, 246],
  };
  // servings: { key: number of 12 fl oz servings }, extraMg: exact mg from labels.
  const caffeine = (servings, extraMg = 0) => {
    let lo = extraMg, hi = extraMg;
    for (const [k, n] of Object.entries(servings)) {
      const r = CAFFEINE_12OZ[k];
      if (!r) throw new Error(`unknown drink ${k}`);
      if (!(n >= 0)) throw new Error('servings must be 0 or more');
      lo += r[0] * n; hi += r[1] * n;
    }
    return { lo, hi };
  };

  // Walking time in minutes: distance ÷ speed (same distance unit per hour) plus breaks.
  const walkMinutes = (distance, speedPerHour, breakMin = 0) => {
    if (!(speedPerHour > 0)) throw new Error('speed must be above zero');
    return distance / speedPerHour * 60 + breakMin;
  };


  // Calendar arithmetic on ISO dates (YYYY-MM-DD) in UTC, so daylight saving never shifts a day.
  const addDays = (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return t.toISOString().slice(0, 10);
  };
  const daysBetween = (a, b) => {
    const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
    return Math.round((p(b) - p(a)) / 86400000);
  };
  // Predicted period starts: last start + k × cycle length, each with ± variation days.
  const periodDates = (lastStart, cycle, variation = 0, count = 3) => {
    if (!(cycle >= 15 && cycle <= 90)) throw new Error('cycle length out of range');
    return Array.from({ length: count }, (_, i) => {
      const k = i + 1;
      return { date: addDays(lastStart, cycle * k), earliest: addDays(lastStart, cycle * k - variation), latest: addDays(lastStart, cycle * k + variation) };
    });
  };
  // FIGO 2018: regular cycles are 24 to 38 days long.
  const FIGO_CYCLE = { lo: 24, hi: 38 };

  // Dietary fiber Adequate Intakes for adults (g/day) and the 14 g per 1,000 kcal basis.
  const FIBER_AI = { female: { '19-50': 25, '51+': 21 }, male: { '19-50': 38, '51+': 30 } };
  const fiberByKcal = kcal => 14 * kcal / 1000;

  // First-order elimination: amount left = dose × 0.5^(hours ÷ half-life).
  const remaining = (dose, hours, halfLife) => {
    if (!(halfLife > 0)) throw new Error('half-life must be above zero');
    return dose * Math.pow(0.5, hours / halfLife);
  };

  // Swim pace. 1 yard = 0.9144 m exactly (NIST).
  const YD = 0.9144;
  const toMeters = (d, unit) => (unit === 'yd' ? d * YD : d);
  // Seconds per 100 of the chosen unit.
  const per100 = (seconds, distance, unit, outUnit) => {
    const m = toMeters(distance, unit);
    const out = outUnit === 'yd' ? m / YD : m;
    return seconds / out * 100;
  };

  // Pandolf et al. 1977 load-carriage equation, metabolic rate in watts.
  // W body mass kg, L load kg, V speed m/s, G grade %, eta terrain factor (1.0 blacktop or treadmill).
  const pandolf = ({ W, L, V, G = 0, eta = 1 }) =>
    1.5 * W + 2.0 * (W + L) * Math.pow(L / W, 2) + eta * (W + L) * (1.5 * V * V + 0.35 * V * G);
  const wattsToKcalPerHour = w => w * 3600 / 4184;


  // Net carbs: no legal definition. US labels include fiber and sugar alcohols in total
  // carbohydrate (21 CFR 101.9); EU labels list fiber separately but include polyols (Reg. 1169/2011).
  const netCarbs = ({ total, fiber = 0, polyols = 0, label = 'us', subtractPolyols = true }) => {
    let net = total - (label === 'us' ? fiber : 0) - (subtractPolyols ? polyols : 0);
    return { net: Math.max(0, net), raw: net };
  };

  // METs (2024 Adult Compendium): 1 MET = 3.5 mL O2/kg/min, about 1 kcal/kg/h.
  const metMinutes = (met, minutes) => met * minutes;
  const metKcal = (met, kg, minutes) => met * kg * minutes / 60;
  const metBand = met => (met < 3 ? 'light' : met < 6 ? 'moderate' : 'vigorous');

  // Naismith's rule: 1 h per 5 km (3 mi) plus 1 h per 600 m (2,000 ft) of ascent. Minutes.
  const naismith = (km, ascentM, baseKmh = 5, mPerHour = 600) => (km / baseKmh + ascentM / mPerHour) * 60;

  // Heart rate recovery: peak HR minus HR one minute after stopping (Cole et al. 1999).
  const hrr = (peak, after) => peak - after;
  const HRR_ABNORMAL = 12; // 12 bpm or less was defined as abnormal

  // Clock arithmetic in minutes since midnight; returns { min, dayOffset }.
  const addClock = (startMin, addMin) => ({ min: ((startMin + addMin) % 1440 + 1440) % 1440, dayOffset: Math.floor((startMin + addMin) / 1440) });


  // Recipe nutrition: sum grams × (value per 100 g ÷ 100) for each nutrient. Missing values are
  // never treated as zero; they are counted so the page can mark the total as incomplete.
  const recipeTotals = (items, servings = 1, nNutrients = 8) => {
    if (!(servings > 0)) throw new Error('servings must be above zero');
    const total = Array(nNutrients).fill(0), missing = Array(nNutrients).fill(0);
    let grams = 0;
    for (const it of items) {
      if (!(it.grams >= 0)) throw new Error('grams must be 0 or more');
      grams += it.grams;
      for (let i = 0; i < nNutrients; i++) {
        const v = it.per100[i];
        if (v == null) missing[i]++; else total[i] += it.grams * v / 100;
      }
    }
    return { total, perServing: total.map(x => x / servings), missing, grams };
  };
  const OZ = 28.349523125;


  // BMI = kg / m². The US-units factor 703.07 = 0.45359237 kg/lb ÷ (0.0254 m/in)², both exact.
  const BMI_US = LB / (0.0254 * 0.0254);
  const bmi = (kg, m) => kg / (m * m);
  const bmiCategory = b => (b < 18.5 ? 'Underweight' : b < 25 ? 'Healthy weight' : b < 30 ? 'Overweight' : b < 35 ? 'Obesity, class 1' : b < 40 ? 'Obesity, class 2' : 'Obesity, class 3');
  // Weight (kg) for a target BMI at a given height (m).
  const weightForBmi = (target, m) => target * m * m;
  // WHO 2004 expert consultation: additional public health action points for Asian populations.
  const WHO_ASIA_POINTS = [23, 27.5, 32.5, 37.5];


  // Time zones (IANA) via the built-in Intl API, so daylight saving is handled for the given date.
  // Offset from UTC in minutes for a zone at local noon on an ISO date.
  const tzOffset = (tz, iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const at = new Date(Date.UTC(y, m - 1, d, 12));
    const name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at).find(p => p.type === 'timeZoneName').value;
    const mt = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
    return mt ? (mt[1] === '-' ? -1 : 1) * (Number(mt[2]) * 60 + Number(mt[3] || 0)) : 0;
  };
  // Shortest body-clock shift between two zones: positive = destination ahead (shift earlier, eastward).
  const zoneShift = (from, to, iso) => {
    let d = tzOffset(to, iso) - tzOffset(from, iso);
    if (d > 720) d -= 1440;
    if (d <= -720) d += 1440;
    return d / 60;
  };
  // CDC Yellow Book average adaptation: 1 h/day eastward, 1.5 h/day westward.
  const jetDays = (hours, preShift = 0) => {
    const h = Math.abs(hours), rate = hours > 0 ? 1 : 1.5;
    const pre = Math.min(preShift, h);
    return { rate, pre, remaining: h - pre, days: Math.ceil((h - pre) / rate - 1e-9) };
  };


  // Sleep efficiency = total sleep time ÷ time in bed × 100 (Reed & Sacco 2016).
  const sleepEfficiency = (tstMin, tibMin) => {
    if (!(tibMin > 0)) throw new Error('time in bed must be above zero');
    return tstMin / tibMin * 100;
  };
  // National Sleep Foundation good-sleep indicators (Ohayon et al. 2017).
  const NSF_SLEEP = { efficiency: 85, latency: 30, waso: 20, awakenings: 1 };

  // Swimming lengths: distance ÷ pool length (both in meters).
  const poolLengths = (distM, poolM) => {
    if (!(poolM > 0)) throw new Error('pool length must be above zero');
    return distM / poolM;
  };

  // FTP from a 20-minute test. Classic Allen & Coggan factor 0.95; Sitko et al. 2023 level-specific factors.
  const FTP_FACTORS = { classic: 0.95, professional: 0.96, wellTrained: 0.95, trained: 0.92, recreational: 0.88 };
  const ftpFrom20 = (watts20, level = 'classic') => {
    const f = FTP_FACTORS[level];
    if (!f) throw new Error(`unknown level ${level}`);
    return watts20 * f;
  };
  // Coggan power training levels, % of FTP (TrainingPeaks, A. Coggan). null = open-ended.
  const COGGAN_ZONES = [
    [1, 'Active recovery', null, 55], [2, 'Endurance', 56, 75], [3, 'Tempo', 76, 90],
    [4, 'Lactate threshold', 91, 105], [5, 'VO2 max', 106, 120], [6, 'Anaerobic capacity', 121, null],
    [7, 'Neuromuscular power', null, null],
  ];

  // Treatment cost: units × price per unit (or a flat price) + fees, then tax %.
  const treatmentCost = ({ units = 0, perUnit = 0, flat = 0, fees = 0, taxPct = 0 }) => {
    const sub = units * perUnit + flat + fees;
    return { subtotal: sub, tax: sub * taxPct / 100, total: sub * (1 + taxPct / 100) };
  };

  // Safe listening (WHO-ITU H.870 via WHO): 80 dB for 40 h/week (adults), 75 dB (children);
  // 3 dB exchange rate (WHO: 90 dB -> about 4 h/week; NIOSH uses the same 3 dB halving).
  const WHO_LISTEN = { adult: 80, child: 75 };
  const safeListenHours = (db, mode = 'adult') => {
    if (!(mode in WHO_LISTEN)) throw new Error('mode');
    return 40 / Math.pow(2, (db - WHO_LISTEN[mode]) / 3);
  };

  const core = { LB, IN, toKg, toCm, mifflin, PAL, tdee, deficitTarget, KCAL_PER_G, macros, PROTEIN, protein, MI, cooper, pctChange, RACE, split, paceSec, acsmWalk, acsmRun, kcalPerMin, mphToMpm, leanMass, whr, WHR_CUT, navyBF, CAFFEINE_12OZ, caffeine, walkMinutes, addDays, daysBetween, periodDates, FIGO_CYCLE, FIBER_AI, fiberByKcal, remaining, YD, toMeters, per100, pandolf, wattsToKcalPerHour, netCarbs, metMinutes, metKcal, metBand, naismith, hrr, HRR_ABNORMAL, addClock, recipeTotals, OZ, BMI_US, bmi, bmiCategory, weightForBmi, WHO_ASIA_POINTS, tzOffset, zoneShift, jetDays, sleepEfficiency, NSF_SLEEP, poolLengths, FTP_FACTORS, ftpFrom20, COGGAN_ZONES, treatmentCost, WHO_LISTEN, safeListenHours };
  root.WSCore = core;
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
})(typeof globalThis !== 'undefined' ? globalThis : this);
