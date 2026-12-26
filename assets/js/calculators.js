// Wellness Signal calculators. Runs entirely in the browser: nothing entered is
// stored, sent to a server, or passed to analytics.
(() => {
  const money = n => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const num = (n, d = 1) => n.toLocaleString('en-US', { maximumFractionDigits: d });
  const pct = n => `${num(n, 1)}%`;

  const KM_PER_MI = 1.609344;
  const OZ_PER_L = 33.814;
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  // National Academies Adequate Intake for total water (drinks and food), adults 19+.
  const WATER_AI = { men: 3.7, women: 2.7 };
  const toKg = (w, unit) => (unit === 'kg' ? w : w * 0.45359237);
  // ACSM walking equation: VO2 (mL/kg/min) = 0.1 × speed + 1.8 × speed × grade + 3.5, speed in m/min.
  const walkVO2 = (mph, grade) => { const s = mph * 26.8224; return 0.1 * s + 1.8 * s * grade + 3.5; };
  // About 5 kcal per litre of oxygen consumed.
  const walkKcalMin = (kg, mph, grade) => walkVO2(mph, grade) * kg / 1000 * 5;
  const intensity = mets => (mets < 3 ? 'below moderate' : mets < 6 ? 'moderate' : 'vigorous');
  const parseDur = text => {
    const parts = String(text || '').trim().split(':').map(Number);
    if (!parts.length || parts.some(n => !Number.isFinite(n) || n < 0) || parts.length > 3) return null;
    const [h, m, s] = parts.length === 3 ? parts : parts.length === 2 ? [0, ...parts] : [0, parts[0], 0];
    return h * 60 + m + s / 60;
  };
  const fmtDur = mins => {
    const total = Math.round(mins * 60);
    const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  };
  const fmtH = m => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min`;
  const parseClock = text => { const m = /^(\d{1,2}):(\d{2})/.exec(text || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const fmtClock = mins => {
    const t = ((Math.round(mins) % 1440) + 1440) % 1440;
    const h = Math.floor(t / 60), m = t % 60;
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };
  // Step length in inches: measured, or a rough height-based rule of thumb (about 41% of height).
  const strideInches = (v, errors) => {
    if (v.method === 'measured') {
      if (!(v.stride > 0)) { errors.stride = 'Enter your measured step length.'; return 0; }
      return v.hunit === 'cm' ? v.stride / 2.54 : v.stride;
    }
    if (!(v.height > 0)) { errors.height = 'Enter your height.'; return 0; }
    return (v.hunit === 'cm' ? v.height / 2.54 : v.height) * 0.414;
  };


  // Even-pace race splits for the marathon and half marathon calculators.
  const raceCalc = (v, race) => {
    const C = window.WSCore;
    const mins = parseDur(v.time);
    if (!(mins > 0)) return { errors: { time: 'Enter your goal time as h:mm:ss, for example 4:00:00.' } };
    const D = C.RACE[race];
    const fin = mins * 60;
    const lo = race === 'marathon' ? 120 : 57, hi = race === 'marathon' ? 600 : 300;
    if (mins < lo || mins > hi) return { errors: { time: `Enter a time between ${fmtDur(lo)} and ${fmtDur(hi)}.` } };
    const at = race === 'marathon' ? [5000, 10000, 15000, 20000, C.RACE.half, 25000, 30000, 35000, 40000] : [5000, 10000, 15000, 20000];
    const lab = m => (m === C.RACE.half ? 'Halfway (13.1 mi)' : `${m / 1000}K`);
    const perMi = C.paceSec(fin, D, C.MI) / 60, perKm = C.paceSec(fin, D, 1000) / 60;
    return {
      hero: { icon: 'stopwatch', value: fmtDur(perMi), label: 'per mile goal pace' },
      rows: [
        ['Pace per mile', fmtDur(perMi)],
        ['Pace per kilometer', fmtDur(perKm), 'flag'],
        ['Speed', `${num(D / C.MI / (mins / 60), 2)} mph`, 'gauge'],
        ...at.map(m => [`Split at ${lab(m)}`, fmtDur(C.split(fin, D, m) / 60), 'route']),
        ['Finish', fmtDur(mins), 'flag'],
      ],
      insight: `To finish in ${fmtDur(mins)}, run about ${fmtDur(perMi)} per mile (${fmtDur(perKm)} per km) the whole way. The splits assume an even pace.`,
    };
  };

  // Each calculator returns { rows: [[label, value, emphasis?]], note? } or { errors: {field: message} }.
  const calcs = {
    'pilates-cost': v => {
      const errors = {};
      if (!(v.perWeek > 0)) errors.perWeek = 'Enter classes per week above zero.';
      if (!(v.dropIn >= 0) || v.dropIn === null) errors.dropIn = 'Enter the drop-in price.';
      if (v.pkgPrice && !(v.pkgClasses > 0)) errors.pkgClasses = 'Enter how many classes the package includes.';
      if (Object.keys(errors).length) return { errors };
      const extras = v.extras || 0;
      const mc = v.perWeek * 52 / 12;
      const options = [['Drop-in', mc * v.dropIn + extras]];
      if (v.pkgPrice) options.push(['Class package', mc * (v.pkgPrice / v.pkgClasses) + extras]);
      if (v.memPrice) {
        const over = v.memIncluded ? Math.max(0, mc - v.memIncluded) : 0;
        options.push(['Membership', v.memPrice + over * v.dropIn + extras]);
      }
      const rows = [['Classes per month', num(mc, 1)]];
      options.forEach(([name, monthly]) => {
        rows.push([`${name}: cost per class`, money(monthly / mc)]);
        rows.push([`${name}: monthly / annual`, `${money(monthly)} / ${money(monthly * 12)}`]);
      });
      const best = options.reduce((a, b) => (b[1] < a[1] ? b : a));
      rows.push(['Lowest estimated cost', `${best[0]} (${money(best[1])} a month)`, true]);
      if (v.memPrice && v.dropIn > 0) rows.push(['Membership break-even', `${num(v.memPrice / v.dropIn, 1)} drop-in classes a month`]);
      return { rows, bars: { title: 'Monthly cost by payment option', items: options, best: best[0] } };
    },

    'app-subscription-cost': v => {
      const errors = {};
      if (!(v.monthly >= 0) || v.monthly === null) errors.monthly = 'Enter the monthly plan price.';
      if (!(v.months >= 1)) errors.months = 'Enter at least one month.';
      else if (v.months > 120) errors.months = 'Use 120 months or fewer.';
      const im = Math.round(v.introMonths || 0);
      if (im > 0 && !(v.introPrice >= 0)) errors.introPrice = 'Enter the introductory price, or set its months to 0.';
      if (Object.keys(errors).length) return { errors };
      const m = Math.round(v.months), add = (v.addon || 0) * m;
      const introN = v.introPrice >= 0 ? Math.min(im, m) : 0;
      const plans = [['Monthly plan', introN * (v.introPrice || 0) + (m - introN) * v.monthly + add]];
      if (v.annual > 0) {
        const years = Math.ceil(m / 12);
        const first = v.introAnnual > 0 ? v.introAnnual : v.annual;
        plans.push(['Annual plan', first + (years - 1) * v.annual + add]);
      }
      if (v.lifetime > 0) plans.push(['Lifetime plan', v.lifetime + add]);
      const best = plans.reduce((a, b) => (b[1] < a[1] ? b : a));
      const rows = [];
      plans.forEach(([name, total]) => rows.push([`${name}: total / per month`, `${money(total)} / ${money(total / m)}`]));
      rows.push(['Lowest estimated cost', `${best[0]} (${money(best[1])} over ${m} months)`, true]);
      if (best[0] !== 'Monthly plan') rows.push(['Saving over the monthly plan', money(plans[0][1] - best[1])]);
      if (v.lifetime > 0 && v.monthly > 0) rows.push(['Lifetime break-even', `${num(v.lifetime / v.monthly, 1)} months at the standard monthly price`]);
      if (m % 12 && plans.some(p => p[0] === 'Annual plan')) rows.push(['Note', `${m} months needs ${Math.ceil(m / 12)} annual payments, so the annual total includes unused months.`]);
      return { rows, bars: { title: `Total cost over ${m} months`, items: plans, best: best[0] } };
    },

    'classpass-cost': v => {
      const errors = {};
      if (!(v.membership >= 0) || v.membership === null) errors.membership = 'Enter your monthly price.';
      if (!(v.credits > 0)) errors.credits = 'Enter credits above zero.';
      if (!(v.perClass > 0)) errors.perClass = 'Enter credits per class above zero.';
      if (Object.keys(errors).length) return { errors };
      const perCredit = v.membership / v.credits;
      const classCost = v.perClass * perCredit;
      const total = v.credits + (v.extraCredits || 0);
      const classes = Math.floor(total / v.perClass);
      const rows = [
        ['Estimated cost per class', money(classCost), true],
        ['Cost per credit', money(perCredit)],
        ['Classes per month', String(classes)],
        ['Credits left over', num(total - classes * v.perClass, 0)],
        ['Total monthly spend', money(v.membership + (v.extraCost || 0))],
      ];
      if (v.direct) {
        const diff = v.direct - classCost;
        rows.push(['Compared with direct booking', diff >= 0 ? `${money(diff)} less per class on ClassPass` : `${money(-diff)} more per class on ClassPass`]);
        rows.push(['Break-even credits per class', num(v.direct / perCredit, 1)]);
      }
      const bars = v.direct ? { title: 'Cost per class', items: [['ClassPass', classCost], ['Direct drop-in', v.direct]] } : null;
      return { rows, bars, note: 'Extra credits are counted at their own price in total spend, not in the cost per credit.' };
    },

    'whoop-oura-cost': (v, form) => {
      const tier = form.elements.tier.value;
      if (tier !== 'custom' && v.whoopAnnual !== Number(tier)) { form.elements.whoopAnnual.value = tier; v.whoopAnnual = Number(tier); }
      const years = form.elements.years.value === 'custom' ? v.customYears : Number(form.elements.years.value);
      const errors = {};
      if (!(v.ring >= 0) || v.ring === null) errors.ring = 'Enter the ring price.';
      if (!(v.ouraAnnual >= 0) || v.ouraAnnual === null) errors.ouraAnnual = 'Enter the Oura membership price.';
      if (!(v.whoopAnnual >= 0) || v.whoopAnnual === null) errors.whoopAnnual = 'Enter the WHOOP membership price.';
      if (!(years > 0)) errors.customYears = 'Enter the number of years.';
      if (Object.keys(errors).length) return { errors };
      const oura = y => v.ring + v.ouraAnnual * y;
      const whoop = y => v.whoopAnnual * y;
      const rows = [1, 3, 5].map(y => [`${y}-year total`, `Oura ${money(oura(y))} · WHOOP ${money(whoop(y))}`]);
      const o = oura(years), w = whoop(years), d = o - w;
      rows.push([`Your ${num(years, 0)}-year total`, `Oura ${money(o)} · WHOOP ${money(w)}`, true]);
      rows.push(['Difference', d === 0 ? 'The same' : `${d > 0 ? 'Oura' : 'WHOOP'} costs ${money(Math.abs(d))} more`]);
      if (w > 0) rows.push(['Percentage difference', `${pct(Math.abs(d) / w * 100)} ${d >= 0 ? 'more' : 'less'} for Oura than WHOOP`]);
      return { rows, bars: { title: `Total cost over ${num(years, 0)} ${years === 1 ? 'year' : 'years'}`, items: [['Oura', o], ['WHOOP', w]] } };
    },

    'sauna-electricity': v => {
      const errors = {};
      if (!(v.rate >= 0) || v.rate === null) errors.rate = 'Enter your electricity rate.';
      if (!(v.minutes > 0)) errors.minutes = 'Enter session length.';
      if (!(v.perWeek > 0)) errors.perWeek = 'Enter sessions per week.';
      if (!v.infraredKw && !v.traditionalKw) errors.traditionalKw = 'Enter at least one heater rating.';
      if (Object.keys(errors).length) return { errors };
      const rows = [];
      const annual = {};
      [['Infrared', v.infraredKw], ['Traditional', v.traditionalKw]].forEach(([name, kw]) => {
        if (!kw) return;
        const kwh = kw * v.minutes / 60;
        const session = kwh * v.rate;
        annual[name] = session * v.perWeek * 52;
        rows.push([`${name}: per session`, `${num(kwh, 2)} kWh · ${money(session)}`]);
        rows.push([`${name}: monthly / annual`, `${money(annual[name] / 12)} / ${money(annual[name])}`, true]);
      });
      if (annual.Infrared !== undefined && annual.Traditional !== undefined) {
        const d = annual.Traditional - annual.Infrared;
        rows.push(['Annual difference', d === 0 ? 'The same' : `${d > 0 ? 'Traditional' : 'Infrared'} costs ${money(Math.abs(d))} more a year`]);
      }
      return { rows, bars: { title: 'Estimated electricity cost per year', items: Object.entries(annual) } };
    },

    'wellness-cost-participant': v => {
      const errors = {};
      if (!(v.programme >= 0) || v.programme === null) errors.programme = 'Enter the program cost.';
      if (!(v.eligible > 0)) errors.eligible = 'Enter eligible employees above zero.';
      if (!(v.participants >= 0) || v.participants === null) errors.participants = 'Enter participants.';
      else if (v.participants > v.eligible) errors.participants = 'Participants cannot exceed eligible employees.';
      if (!(v.completed >= 0) || v.completed === null) errors.completed = 'Enter completions.';
      else if (v.completed > v.participants) errors.completed = 'Completions cannot exceed participants.';
      if (Object.keys(errors).length) return { errors };
      const total = v.programme + (v.implementation || 0);
      return { rows: [
        ['Total program cost', money(total), true],
        ['Cost per eligible employee', money(total / v.eligible)],
        ['Cost per participant', v.participants ? money(total / v.participants) : 'No participants'],
        ['Cost per completion', v.completed ? money(total / v.completed) : 'No completions'],
        ['Participation rate', pct(v.participants / v.eligible * 100)],
        ['Completion rate', v.participants ? pct(v.completed / v.participants * 100) : 'n/a'],
      ], bars: { title: 'Participation funnel', unit: 'count', items: [['Eligible', v.eligible], ['Participated', v.participants], ['Completed', v.completed]] } };
    },

    'retreat-budget': (v, form) => {
      const mode = form.elements.accMode.value;
      const errors = {};
      if (!(v.programme >= 0) || v.programme === null) errors.programme = 'Enter the program fee.';
      if (!(v.nights >= 0) || v.nights === null) errors.nights = 'Enter the number of nights.';
      if (!(v.travellers >= 1)) errors.travellers = 'Enter at least one traveler.';
      if (mode === 'nightly' && !(v.nightly >= 0 && v.nightly !== null)) errors.nightly = 'Enter the nightly rate.';
      if (mode === 'package' && !(v.accPackage >= 0 && v.accPackage !== null)) errors.accPackage = 'Enter the package price.';
      if (Object.keys(errors).length) return { errors };
      const acc = mode === 'nightly' ? v.nightly * v.nights : mode === 'package' ? v.accPackage : 0;
      const travel = (v.flights || 0) + (v.ground || 0);
      const extras = (v.meals || 0) + (v.treatments || 0) + (v.other || 0);
      const total = v.programme + acc + travel + extras;
      return { rows: [
        ['Program fee', money(v.programme)],
        ['Accommodation', mode === 'included' ? 'Included' : money(acc)],
        ['Travel', money(travel)],
        ['Extras', money(extras)],
        ['Total trip cost', money(total), true],
        ['Cost per traveler', money(total / v.travellers)],
        ['Cost per day', money(total / (v.nights + 1))],
      ], bars: { title: 'Where the budget goes', items: [['Program', v.programme], ['Accommodation', acc], ['Travel', travel], ['Extras', extras]].filter(([, n]) => n > 0) } };
    },

    'app-subscription': v => {
      const errors = {};
      if (!(v.monthly >= 0) || v.monthly === null) errors.monthly = 'Enter the monthly price.';
      if (!(v.annual >= 0) || v.annual === null) errors.annual = 'Enter the annual price.';
      if (!(v.years >= 1)) errors.years = 'Enter at least one year.';
      if (Object.keys(errors).length) return { errors };
      const fee = v.signup || 0;
      const yearMonthly = v.monthly * 12;
      const saving = yearMonthly - v.annual;
      const rows = [
        ['Monthly billing per year', money(yearMonthly)],
        ['Annual plan per year', money(v.annual)],
        ['Annual plan per month', money(v.annual / 12)],
        ['Annual savings', saving >= 0 ? money(saving) : `Annual plan costs ${money(-saving)} more`, true],
      ];
      if (yearMonthly > 0) rows.push(['Savings percentage', pct(saving / yearMonthly * 100)]);
      rows.push([`${num(v.years, 0)}-year totals`, `Monthly ${money(yearMonthly * v.years + fee)} · Annual ${money(v.annual * v.years + fee)}`]);
      rows.push([`${num(v.years, 0)}-year difference`, money(Math.abs(saving * v.years))]);
      return { rows, bars: { title: `Total over ${num(v.years, 0)} ${v.years === 1 ? 'year' : 'years'}`, items: [['Monthly billing', yearMonthly * v.years + fee], ['Annual plan', v.annual * v.years + fee]] }, note: v.trialDays ? `A ${num(v.trialDays, 0)}-day free trial delays your first charge but is not deducted here.` : '' };
    },
    // ---------- Phase 1 tools ----------

    'walking-calories': v => {
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      if (!(v.minutes > 0)) errors.minutes = 'Enter a duration greater than zero.';
      if (!(v.grade >= 0 && v.grade <= 25)) errors.grade = 'Enter an incline from 0% to 25%.';
      if (Object.keys(errors).length) return { errors };
      const kg = toKg(v.weight, v.wunit);
      const mph = Number(v.pace);
      const kcalMin = walkKcalMin(kg, mph, v.grade / 100);
      const total = kcalMin * v.minutes;
      const mets = walkVO2(mph, v.grade / 100) / 3.5;
      const miles = mph * v.minutes / 60;
      return {
        hero: { icon: 'flame', value: num(total, 0), label: 'estimated calories burned' },
        rows: [
          ['Estimated calories', `${num(total, 0)} kcal`],
          ['Distance', `${num(miles, 2)} mi (${num(miles * KM_PER_MI, 2)} km)`, 'route'],
          ['Pace', `${num(mph, 1)} mph · ${fmtDur(60 / mph)} per mile`, 'gauge'],
          ['Calories per hour', `${num(kcalMin * 60, 0)} kcal`, 'clock'],
          ['Intensity', `${num(mets, 1)} METs · ${intensity(mets)}`, 'activity'],
        ],
        range: { title: 'Intensity on the MET scale', min: 1, max: 10, value: mets, fmt: n => `${num(n, 1)} MET${n === 1 ? '' : 's'}`, bands: [['Below moderate', 1, 3], ['Moderate', 3, 6], ['Vigorous', 6, 10]] },
        insight: `At ${num(mph, 1)} mph${v.grade ? ` on a ${num(v.grade, 1)}% incline` : ''}, ${num(v.minutes, 0)} minutes works out to about ${num(total, 0)} calories, or roughly ${num(kcalMin * 60, 0)} an hour. This is a gross estimate that includes the energy you burn at rest.`,
        note: mph > 3.7 ? 'The ACSM walking equation was developed for speeds of about 1.9 to 3.7 mph, so treat faster results as rougher estimates.' : '',
      };
    },

    'hiking-calories': v => {
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      if (!(v.pack >= 0)) errors.pack = 'Enter a pack weight of 0 or more.';
      else if (v.weight > 0 && v.pack > v.weight * 0.7) errors.pack = 'Enter a pack under 70% of your body weight.';
      if (!(v.miles > 0)) errors.miles = 'Enter a distance greater than zero.';
      if (!(v.gain >= 0)) errors.gain = 'Enter an elevation gain of 0 or more.';
      if (Object.keys(errors).length) return { errors };
      const kg = toKg(v.weight, v.wunit);
      const load = toKg(v.pack || 0, v.wunit) / kg;
      const mph = Number(v.pace);
      const s = mph * 0.44704;
      const meters = v.miles * 1609.344;
      const grade = v.gain ? (v.gain * 0.3048) / (meters / 2) : 0;
      if (grade > 0.4) return { errors: { gain: 'That gain is steeper than a 40% average grade for this distance. Check the distance and gain.' } };
      const REST = 3.5 * 20.1 / 60;
      const gradeCost = g => 34 * s * g * (1 - Math.pow(1.05, 1 - Math.pow(1.1, 100 * g + 32)));
      const loadMult = 1 + 1.96 * Math.pow(load, 1.36);
      const cost = g => Math.max(REST, REST + (0.19 + 1.78 * Math.pow(s, 0.58) + 0.27 * Math.pow(s, 4) + gradeCost(g)) * loadMult);
      const secs = v.miles / mph * 3600;
      const up = cost(grade), down = cost(-grade);
      const avg = (up + down) / 2;
      const total = avg * kg * secs / 4184;
      const baseTotal = (REST + 0.19 + 1.78 * Math.pow(s, 0.58) + 0.27 * Math.pow(s, 4)) * kg * secs / 4184;
      const mets = avg / REST;
      const perMile = total / v.miles;
      return {
        hero: { icon: 'flame', value: num(total, 0), label: 'estimated calories burned' },
        rows: [
          ['Estimated calories', `${num(total, 0)} kcal`],
          ['Moving time', fmtDur(secs / 60), 'clock'],
          ['Average grade', `${num(grade * 100, 1)}% up and down`, 'mountain'],
          ['Calories per mile', `${num(perMile, 0)} kcal`, 'route'],
          ['Calories per hour', `${num(total / (secs / 3600), 0)} kcal`, 'clock'],
          ['Same distance, flat, no pack', `${num(baseTotal, 0)} kcal`, 'walk'],
          ['Intensity', `${num(mets, 1)} METs · ${intensity(mets)}`, 'activity'],
        ],
        range: { title: 'Average intensity on the MET scale', min: 1, max: 12, value: mets, fmt: n => `${num(n, 1)} MET${n === 1 ? '' : 's'}`, bands: [['Below moderate', 1, 3], ['Moderate', 3, 6], ['Vigorous', 6, 12]] },
        insight: `A ${num(v.miles, 1)}-mile hike with ${num(v.gain, 0)} ft of climbing${v.pack ? ` and a ${num(v.pack, 0)} ${v.wunit} pack` : ''} at ${num(mph, 1)} mph works out to about ${num(total, 0)} calories over ${fmtDur(secs / 60)} of moving time. Climbing costs far more than descending, so most of the extra energy comes on the way up. This is a gross estimate that includes the energy you burn at rest.`,
        note: mph < 2.5 ? 'The equation was built from walking at about 2.5 to 4.0 mph, so treat slower paces as rougher estimates.' : '',
      };
    },

    'bmi': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your weight.';
      let inches = null, cm = null;
      if (v.hunit === 'ft') {
        if (!(v.feet >= 3 && v.feet <= 8)) errors.feet = 'Enter feet from 3 to 8.';
        else if (v.inches != null && !(v.inches >= 0 && v.inches < 12)) errors.inches = 'Enter inches from 0 to 11.';
        else inches = v.feet * 12 + (v.inches || 0);
      } else if (!(v.height > 0)) errors.height = 'Enter your height.';
      else if (v.hunit === 'cm') cm = v.height; else inches = v.height;
      if (Object.keys(errors).length) return { errors };
      const m = cm != null ? cm / 100 : inches * 0.0254;
      const kg = C.toKg(v.weight, v.wunit);
      const b = C.bmi(kg, m);
      if (b < 8 || b > 120) return { errors: { [v.hunit === 'ft' ? 'feet' : 'height']: 'Check your height and weight units.' } };
      const show = x => (v.wunit === 'kg' ? `${num(x, 1)} kg` : `${num(x / C.LB, 0)} lb`);
      const hText = cm != null ? `${num(cm, 0)} cm` : `${Math.floor(inches / 12)} ft ${num(inches % 12, 1).replace(/\.0$/, '')} in`;
      if (v.agegroup === 'young') {
        return {
          hero: { icon: 'scale', value: num(b, 1), label: 'BMI (adult categories do not apply under 20)' },
          rows: [['BMI', num(b, 1)], ['Category', 'Use BMI-for-age percentiles', 'activity']],
          insight: `Your BMI works out to ${num(b, 1)}, but for ages 2 to 19 the CDC interprets BMI as a percentile for age and sex, not with adult categories. Use the CDC Child and Teen BMI Calculator.`,
        };
      }
      const cat = C.bmiCategory(b);
      const lo = C.weightForBmi(18.5, m), hi = C.weightForBmi(24.9, m);
      const rows = [
        ['BMI', num(b, 1)],
        ['CDC adult category', cat, 'activity'],
        [`Healthy weight range at ${hText}`, `${show(lo)} to ${show(hi)}`, 'scale'],
      ];
      if (kg > hi) rows.push(['Change to reach the top of that range', `lose about ${show(kg - hi)}`, 'trending-down']);
      else if (kg < lo) rows.push(['Change to reach the bottom of that range', `gain about ${show(lo - kg)}`, 'trending-up']);
      if (v.asia === 'yes') {
        const pts = C.WHO_ASIA_POINTS; const above = pts.filter(p => b >= p);
        rows.push(['WHO action points for Asian populations', above.length ? `at or above ${above[above.length - 1]} (points: 23, 27.5, 32.5, 37.5)` : 'below the first point, 23', 'flag']);
      }
      return {
        hero: { icon: 'scale', value: num(b, 1), label: `BMI · ${cat.toLowerCase()}` },
        rows,
        range: { title: 'Where your BMI falls', min: 15, max: 45, value: Math.min(45, Math.max(15, b)), fmt: n => num(n, 1), bands: [['Under', 15, 18.5], ['Healthy', 18.5, 25], ['Over', 25, 30], ['Obesity', 30, 45]] },
        insight: `At ${show(kg)} and ${hText}, your BMI is ${num(b, 1)}, in the CDC's ${cat.toLowerCase()} category for adults. BMI is a screening tool; it doesn't measure body fat or health directly.`,
        note: 'For adults 20 and older. BMI can overestimate body fat in very muscular people.',
      };
    },

    'waist-height': v => {
      const errors = {};
      if (!(v.waist > 0)) errors.waist = 'Enter your waist measurement.';
      if (!(v.height > 0)) errors.height = 'Enter your height.';
      if (Object.keys(errors).length) return { errors };
      const r = v.waist / v.height;
      if (r < 0.2 || r > 1.2) return { errors: { waist: 'Check that waist and height use the same unit.' } };
      const band = r < 0.4 ? 'Below the NICE healthy band' : r < 0.5 ? 'Healthy' : r < 0.6 ? 'Increased health risk' : 'High health risk';
      const u = v.unit === 'cm' ? 'cm' : 'in';
      return {
        hero: { icon: 'ruler', value: num(r, 2), label: `waist-to-height ratio · ${band.toLowerCase()}` },
        rows: [
          ['Waist-to-height ratio', num(r, 2)],
          ['NICE band', band, 'activity'],
          ['Waist that keeps you under 0.5', `under ${num(v.height / 2, 1)} ${u}`, 'ruler-2'],
        ],
        range: { title: 'NICE waist-to-height bands', min: 0.3, max: 0.8, value: Math.min(0.8, Math.max(0.3, r)), fmt: n => num(n, 2), bands: [['Low', 0.3, 0.4], ['Healthy', 0.4, 0.5], ['Increased', 0.5, 0.6], ['High', 0.6, 0.8]] },
        insight: `Your waist is ${num(r * 100, 0)}% of your height. NICE suggests keeping your waist to less than half your height, a ratio under 0.5.`,
        note: r < 0.4 ? 'NICE does not set a risk band below 0.4. A very low ratio is not a target; discuss concerns with a clinician.' : '',
      };
    },

    'sunscreen': v => {
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your weight.';
      if (!(v.height > 0)) errors.height = 'Enter your height.';
      if (!(v.hours > 0)) errors.hours = 'Enter the hours you will be outdoors.';
      if (Object.keys(errors).length) return { errors };
      const kg = toKg(v.weight, v.wunit);
      const cm = v.hunit === 'cm' ? v.height : v.height * 2.54;
      const bsa = Math.sqrt(cm * kg / 3600);
      if (bsa < 0.3 || bsa > 3.5) return { errors: { height: 'Check your height and weight units.' } };
      const frac = Number(v.exposed);
      const grams = bsa * 10000 * frac * 2 / 1000;
      const apps = 1 + Math.floor(Math.max(0, v.hours - 0.01) / 2);
      const oz = grams / 29.5735;
      return {
        hero: { icon: 'sun', value: num(grams, 0), label: 'mL of sunscreen per application' },
        rows: [
          ['Per application', `${num(grams, 0)} mL (${num(oz, 2)} fl oz, about ${num(grams / 5, 1)} teaspoons)`],
          ['Body surface area', `${num(bsa, 2)} m²`, 'user'],
          ['Skin exposed', `${num(frac * 100, 0)}%`, 'percentage'],
          ['Applications for your time outside', `${apps}`, 'clock'],
          ['Total for the day', `${num(grams * apps, 0)} mL (${num(oz * apps, 1)} fl oz)`, 'bottle'],
        ],
        insight: `Covering ${num(frac * 100, 0)}% of your skin at the 2 mg/cm² used in SPF testing takes about ${num(grams, 0)} mL. The AAD says most adults need about 1 ounce, a shot glass full, to cover skin not covered by clothing.`,
        note: 'Apply about 15 minutes before going outside, and reapply every 2 hours and right after swimming or sweating (AAD).',
      };
    },

    'jet-lag': v => {
      const C = window.WSCore;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) return { errors: { date: 'Choose your arrival date.' } };
      if (v.from === v.to) return { errors: { to: 'Choose a destination in a different city.' } };
      let h;
      try { h = C.zoneShift(v.from, v.to, v.date); } catch { return { errors: { to: 'This browser could not read that time zone.' } }; }
      const bed = parseClock(v.bed), wake = parseClock(v.wake);
      if (bed === null || wake === null) return { errors: { bed: 'Enter your usual bedtime and wake time.' } };
      const name = z => (z.split('/').pop() || z).replace(/_/g, ' ');
      if (h === 0) return { hero: { icon: 'plane', value: '0 h', label: 'no time difference' }, rows: [['Time difference', 'None on this date']], insight: `${name(v.from)} and ${name(v.to)} are on the same clock time on this date, so there is no jet lag from time zones.` };
      const east = h > 0, abs = Math.abs(h);
      const J = C.jetDays(h, Math.round(v.preshift || 0));
      const dir = east ? 'earlier' : 'later', sign = east ? -1 : 1;
      const hh = x => `${Math.floor(x)} h${x % 1 ? ' 30 min' : ''}`;
      const rows = [
        ['Time difference', `${hh(abs)} (destination is ${hh(abs)} ${east ? 'ahead' : 'behind'})`],
        ['Body clock needs to shift', `${hh(abs)} ${dir}`, 'clock'],
        ['Average adjustment rate', `${num(J.rate, 1)} h per day ${east ? '(eastward)' : '(westward)'}`, 'gauge'],
      ];
      for (let k = J.pre; k >= 1; k--) {
        const s = (J.pre - k + 1) * 60 * sign;
        rows.push([`${k} day${k > 1 ? 's' : ''} before you fly`, `bed ${fmtClock(bed + s)}, wake ${fmtClock(wake + s)} (home time)`, 'moon-stars']);
      }
      let left = J.remaining;
      for (let d = 1; d <= Math.min(J.days, 10); d++) {
        left = Math.max(0, left - J.rate);
        rows.push([`Arrival day ${d}`, left > 0 ? `body clock about ${hh(Math.round(left * 2) / 2)} ${east ? 'behind' : 'ahead of'} local time` : 'roughly adjusted', 'calendar']);
      }
      rows.push(['Light tip', east ? 'Get bright morning light at your destination; it helps shift your clock earlier' : 'Get bright evening light at your destination; it helps shift your clock later', 'sun']);
      return {
        hero: { icon: 'plane', value: num(J.days, 0), label: `estimated ${J.days === 1 ? 'day' : 'days'} to adjust after arrival` },
        rows,
        insight: `On ${new Date(`${v.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}, ${name(v.to)} is ${hh(abs)} ${east ? 'ahead of' : 'behind'} ${name(v.from)}. Flying ${east ? 'east' : 'west'}, your body clock may take about ${J.days} ${J.days === 1 ? 'day' : 'days'} to adjust${J.pre ? ` after shifting ${J.pre} h before the trip` : ''}. Aim for your usual ${fmtClock(bed)} bedtime in local time from the first night.`,
        note: 'Averages from the CDC Yellow Book. Sleep on the flight, light exposure and age all change how quickly you adjust. For long trips, a travel health clinician can help with a personal plan.',
      };
    },

    'desk-height': v => {
      const errors = {};
      if (!(v.elbow > 0)) errors.elbow = 'Enter your elbow height.';
      if (Object.keys(errors).length) return { errors };
      const cm = v.unit === 'cm';
      const u = cm ? 'cm' : 'in';
      const toIn = x => (cm ? x / 2.54 : x);
      const fmt = x => `${num(x, 1)} ${u}`;
      const kb = v.kb >= 0 ? v.kb : 0;
      const surface = v.elbow - kb;
      const sit = v.mode !== 'stand';
      const [lo, hi] = sit ? [22, 30] : [36, 46.5];
      const kbIn = toIn(v.elbow);
      const rows = [
        ['Keyboard home row', `${fmt(v.elbow)} (your elbow height)`],
        ['Desk or keyboard-tray surface', fmt(surface), 'desk'],
      ];
      if (v.eye > 0) rows.push(['Top line of the screen', `at or slightly below ${fmt(v.eye)}`, 'eye']);
      rows.push(['Screen distance', cm ? '50 to 100 cm from your eyes' : '20 to 40 in from your eyes', 'ruler']);
      let note = '';
      if (kbIn < lo || kbIn > hi) note = `Your keyboard height is outside OSHA's ${sit ? 'seated' : 'standing'} adjustment range of ${lo} to ${hi} inches. Check your measurement, or plan on a keyboard tray${sit ? ', a chair adjustment or a footrest' : ''}.`;
      else if (sit) note = 'If your desk is fixed and too high, raise your chair to reach the right elbow height and use a footrest so your feet stay supported (OSHA).';
      return {
        hero: { icon: 'desk', value: num(surface, 1), label: `${u} desk surface height` },
        rows,
        insight: `With your elbows at ${fmt(v.elbow)} and a ${fmt(kb)} keyboard, a work surface at about ${fmt(surface)} puts the keys at elbow height, as OSHA recommends.`,
        note,
      };
    },

    'bmr': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.age >= 18 && v.age <= 100)) errors.age = 'Enter an age from 18 to 100.';
      if (!(v.weight > 0)) errors.weight = 'Enter your weight.';
      if (!(v.height > 0)) errors.height = 'Enter your height.';
      if (Object.keys(errors).length) return { errors };
      const kg = C.toKg(v.weight, v.wunit), cm = C.toCm(v.height, v.hunit);
      if (kg < 25 || kg > 350 || cm < 100 || cm > 250) return { errors: { height: 'Check your height and weight units.' } };
      const bmr = C.mifflin({ sex: v.sex, kg, cm, age: v.age });
      return {
        hero: { icon: 'flame', value: num(bmr, 0), label: 'calories a day at rest (BMR)' },
        rows: [
          ['Basal metabolic rate', `${num(bmr, 0)} kcal/day`],
          ['Per hour', `${num(bmr / 24, 0)} kcal`, 'clock'],
          ['Equation', `Mifflin-St Jeor, ${v.sex === 'male' ? 'male' : 'female'} version`, 'activity'],
        ],
        insight: `Your body uses an estimated ${num(bmr, 0)} calories a day just to keep you alive at rest. Your total daily needs are higher once you add movement, which the TDEE Calculator estimates.`,
        note: v.age < 19 || v.age > 78 ? 'The equation was developed from adults aged 19 to 78, so treat results outside that range as rougher estimates.' : '',
      };
    },

    'tdee': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.age >= 18 && v.age <= 100)) errors.age = 'Enter an age from 18 to 100.';
      if (!(v.weight > 0)) errors.weight = 'Enter your weight.';
      if (!(v.height > 0)) errors.height = 'Enter your height.';
      if (Object.keys(errors).length) return { errors };
      const kg = C.toKg(v.weight, v.wunit), cm = C.toCm(v.height, v.hunit);
      if (kg < 25 || kg > 350 || cm < 100 || cm > 250) return { errors: { height: 'Check your height and weight units.' } };
      const bmr = C.mifflin({ sex: v.sex, kg, cm, age: v.age });
      const t = C.tdee(bmr, v.level);
      return {
        hero: { icon: 'activity', value: num(t.typical, 0), label: 'estimated calories a day (TDEE)' },
        rows: [
          ['Estimated TDEE', `${num(t.typical, 0)} kcal/day`],
          ['Range for this activity level', `${num(t.lo, 0)} to ${num(t.hi, 0)} kcal/day`, 'activity'],
          ['BMR (at rest)', `${num(bmr, 0)} kcal/day`, 'flame'],
          ['Activity multiplier', `${num(t.pal.typical, 2)} (band ${num(t.pal.lo, 2)} to ${num(t.pal.hi, 2)})`, 'walk'],
        ],
        insight: `At a ${t.pal.label.toLowerCase()} lifestyle, you burn an estimated ${num(t.typical, 0)} calories a day. The FAO band for this level runs from ${num(t.lo, 0)} to ${num(t.hi, 0)}, which shows how much activity estimates can vary.`,
        note: v.age < 19 || v.age > 78 ? 'The BMR equation was developed from adults aged 19 to 78, so treat results outside that range as rougher estimates.' : '',
      };
    },

    'calorie-deficit': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.maint >= 800 && v.maint <= 10000)) errors.maint = 'Enter maintenance calories between 800 and 10,000.';
      const d = v.deficit === 'custom' ? v.custom : Number(v.deficit);
      if (v.deficit === 'custom' && !(v.custom >= 0)) errors.custom = 'Enter a deficit of 0 or more.';
      if (Object.keys(errors).length) return { errors };
      if (d >= v.maint) return { errors: { custom: 'The deficit must be smaller than your maintenance calories.' } };
      const target = C.deficitTarget(v.maint, d);
      const note = target <= 800
        ? 'A target of about 800 calories a day or less counts as a very low-calorie diet, which NIDDK describes as supervised by a health care professional. Talk to a clinician before eating this little.'
        : 'This is arithmetic, not a prediction. Real weight change depends on many factors, and the CDC notes that gradual loss of about 1 to 2 pounds a week is more likely to last.';
      return {
        hero: { icon: 'scale', value: num(target, 0), label: 'calories a day target' },
        rows: [
          ['Target intake', `${num(target, 0)} kcal/day`],
          ['Daily deficit', `${num(d, 0)} kcal`, 'trending-down'],
          ['Weekly deficit', `${num(d * 7, 0)} kcal`, 'calendar'],
          ['Maintenance', `${num(v.maint, 0)} kcal/day`, 'flame'],
        ],
        insight: `Eating about ${num(target, 0)} calories a day would put you ${num(d, 0)} calories below your estimated maintenance of ${num(v.maint, 0)}.`,
        note,
      };
    },

    'macro': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.kcal >= 500 && v.kcal <= 10000)) errors.kcal = 'Enter daily calories between 500 and 10,000.';
      let pct;
      if (v.preset === 'custom') {
        ['p', 'c', 'f'].forEach(k => { if (!(v[k] >= 0 && v[k] <= 100)) errors[k] = 'Enter a percentage from 0 to 100.'; });
        pct = { protein: v.p, carbs: v.c, fat: v.f };
        if (!Object.keys(errors).length && Math.abs(v.p + v.c + v.f - 100) > 0.01) errors.f = `Your percentages add up to ${num(v.p + v.c + v.f, 1)}%. Adjust them to total 100%.`;
      } else {
        const [p, c, f] = String(v.preset).split('-').map(Number);
        pct = { protein: p, carbs: c, fat: f };
      }
      if (Object.keys(errors).length) return { errors };
      const g = C.macros(v.kcal, pct);
      const out = (k, lo, hi) => pct[k] < lo || pct[k] > hi;
      const flags = [out('protein', 10, 35) && 'protein', out('carbs', 45, 65) && 'carbohydrate', out('fat', 20, 35) && 'fat'].filter(Boolean);
      return {
        hero: { icon: 'activity', value: `${num(g.protein, 0)} / ${num(g.carbs, 0)} / ${num(g.fat, 0)}`, label: 'grams of protein / carbs / fat a day' },
        rows: [
          ['Protein', `${num(g.protein, 0)} g (${num(pct.protein, 0)}%, ${num(g.protein * 4, 0)} kcal)`, 'barbell'],
          ['Carbohydrate', `${num(g.carbs, 0)} g (${num(pct.carbs, 0)}%, ${num(g.carbs * 4, 0)} kcal)`, 'activity'],
          ['Fat', `${num(g.fat, 0)} g (${num(pct.fat, 0)}%, ${num(g.fat * 9, 0)} kcal)`, 'droplet'],
        ],
        insight: `${num(v.kcal, 0)} calories split ${num(pct.protein, 0)}/${num(pct.carbs, 0)}/${num(pct.fat, 0)} works out to ${num(g.protein, 0)} g protein, ${num(g.carbs, 0)} g carbohydrate and ${num(g.fat, 0)} g fat a day.`,
        note: flags.length ? `Your ${flags.join(' and ')} share is outside the adult Acceptable Macronutrient Distribution Range (protein 10 to 35%, carbohydrate 45 to 65%, fat 20 to 35%).` : '',
      };
    },

    'protein': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      if (Object.keys(errors).length) return { errors };
      const kg = C.toKg(v.weight, v.wunit);
      if (kg < 25 || kg > 350) return { errors: { weight: 'Check your weight and unit.' } };
      const r = C.protein(kg, v.scenario);
      const range = r.lo === r.hi ? `${num(r.lo, 0)} g` : `${num(r.lo, 0)} to ${num(r.hi, 0)} g`;
      const rda = C.protein(kg, 'rda').lo;
      return {
        hero: { icon: 'barbell', value: range.replace(' g', ''), label: 'grams of protein a day' },
        rows: [
          ['Daily protein', range],
          ['Scenario', `${r.s.label} (${r.s.lo === r.s.hi ? num(r.s.lo, 1) : `${num(r.s.lo, 1)} to ${num(r.s.hi, 1)}`} g/kg)`, 'activity'],
          ['Your weight', `${num(kg, 1)} kg`, 'scale'],
          ['Adult RDA for comparison', `${num(rda, 0)} g`, 'user'],
        ],
        insight: v.scenario === 'rda'
          ? `The RDA works out to about ${num(rda, 0)} g of protein a day at your weight. That's the amount that meets the needs of nearly all healthy adults.`
          : `For most people who exercise, the ISSN suggests ${range} of protein a day at your weight, compared with ${num(rda, 0)} g for the general RDA.`,
        note: 'People with kidney disease or other medical conditions should ask a clinician before raising their protein intake.',
      };
    },

    'vo2-max': v => {
      const C = window.WSCore;
      if (!(v.distance > 0)) return { errors: { distance: 'Enter the distance you covered.' } };
      const m = v.dunit === 'mi' ? v.distance * C.MI : v.dunit === 'km' ? v.distance * 1000 : v.distance;
      if (m < 800 || m > 5500) return { errors: { distance: 'Enter a 12-minute distance between about 0.5 and 3.4 miles (800 to 5,500 m). Check the unit.' } };
      const vo2 = C.cooper(m);
      return {
        hero: { icon: 'heartbeat', value: num(vo2, 1), label: 'estimated VO2 max (mL/kg/min)' },
        rows: [
          ['Estimated VO2 max', `${num(vo2, 1)} mL/kg/min`],
          ['Distance in 12 minutes', `${num(m, 0)} m (${num(m / C.MI, 2)} mi)`, 'route'],
          ['Average pace', `${fmtDur(12 / (m / C.MI))} per mile`, 'stopwatch'],
        ],
        insight: `Covering ${num(m / C.MI, 2)} miles in 12 minutes gives an estimated VO2 max of ${num(vo2, 1)} mL/kg/min with the Cooper formula. Lab treadmill tests measure it directly.`,
        note: 'For context, the FRIEND registry reports measured treadmill averages of 38.8 mL/kg/min for men and 27.9 for women aged 40 to 49. A field estimate and a lab test are not directly comparable.',
      };
    },

    'weight-loss-percentage': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.start > 0)) errors.start = 'Enter a starting weight above zero.';
      if (!(v.current > 0)) errors.current = 'Enter a current weight above zero.';
      if (Object.keys(errors).length) return { errors };
      if (v.current > v.start * 3 || v.current < v.start / 3) return { errors: { current: 'Check both weights use the same unit.' } };
      const pc = C.pctChange(v.start, v.current);
      const diff = v.start - v.current;
      const u = v.wunit;
      const word = diff > 0 ? 'lost' : diff < 0 ? 'gained' : 'no change';
      return {
        hero: { icon: 'scale', value: `${num(Math.abs(pc), 1)}%`, label: diff > 0 ? 'of starting weight lost' : diff < 0 ? 'gained from starting weight' : 'change from starting weight' },
        rows: [
          ['Percent change', `${pc > 0 ? '+' : ''}${num(pc, 2)}%`],
          [diff >= 0 ? 'Weight lost' : 'Weight gained', `${num(Math.abs(diff), 1)} ${u}`, 'scale'],
          ['Starting weight', `${num(v.start, 1)} ${u}`, 'flag'],
          ['Current weight', `${num(v.current, 1)} ${u}`, 'activity'],
        ],
        insight: diff === 0 ? 'Your current weight matches your starting weight.' : `Going from ${num(v.start, 1)} to ${num(v.current, 1)} ${u} is a ${num(Math.abs(pc), 1)}% ${diff > 0 ? 'decrease' : 'increase'}, or ${num(Math.abs(diff), 1)} ${u} ${word}.`,
      };
    },

    'marathon-pace': v => raceCalc(v, 'marathon'),
    'half-marathon-pace': v => raceCalc(v, 'half'),

    'treadmill-calories': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      if (!(v.mph > 0 && v.mph <= 15)) errors.mph = 'Enter a speed from 0.5 to 15 mph.';
      if (!(v.grade >= 0 && v.grade <= 15)) errors.grade = 'Enter an incline from 0% to 15%.';
      if (!(v.minutes > 0)) errors.minutes = 'Enter a duration greater than zero.';
      if (Object.keys(errors).length) return { errors };
      const kg = C.toKg(v.weight, v.wunit);
      const spd = C.mphToMpm(v.mph), g = v.grade / 100;
      const run = v.mode === 'run';
      const vo2 = run ? C.acsmRun(spd, g) : C.acsmWalk(spd, g);
      const gross = C.kcalPerMin(vo2, kg) * v.minutes;
      const net = C.kcalPerMin(vo2 - 3.5, kg) * v.minutes;
      const mets = vo2 / 3.5;
      let note = '';
      if (!run && (v.mph < 1.9 || v.mph > 3.7)) note = 'The ACSM walking equation is most accurate at about 1.9 to 3.7 mph, so treat this result as rougher.';
      if (run && v.mph < 4) note = 'At this speed most people walk. Switch to Walking unless you are truly jogging.';
      return {
        hero: { icon: 'flame', value: num(gross, 0), label: 'estimated calories burned' },
        rows: [
          ['Gross calories', `${num(gross, 0)} kcal`],
          ['Net calories (above resting)', `${num(net, 0)} kcal`, 'activity'],
          ['Calories per hour', `${num(gross / v.minutes * 60, 0)} kcal`, 'clock'],
          ['Intensity', `${num(mets, 1)} METs · ${intensity(mets)}`, 'gauge'],
          ['Pace', `${fmtDur(60 / v.mph)} per mile`, 'stopwatch'],
        ],
        range: { title: 'Intensity on the MET scale', min: 1, max: 14, value: Math.min(14, mets), fmt: n => `${num(n, 1)} METs`, bands: [['Below moderate', 1, 3], ['Moderate', 3, 6], ['Vigorous', 6, 14]] },
        insight: `${run ? 'Running' : 'Walking'} at ${num(v.mph, 1)} mph${v.grade ? ` on a ${num(v.grade, 1)}% incline` : ''} for ${num(v.minutes, 0)} minutes burns about ${num(gross, 0)} calories in total, or ${num(net, 0)} above what you'd burn at rest.`,
        note,
      };
    },

    'lean-body-mass': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      if (!(v.bf >= 0 && v.bf < 100)) errors.bf = 'Enter a body fat percentage from 0 to 99.';
      if (Object.keys(errors).length) return { errors };
      if (v.bf < 2 || v.bf > 70) return { errors: { bf: 'Check this value: body fat is rarely below 2% or above 70%.' } };
      const r = C.leanMass(v.weight, v.bf);
      const u = v.wunit, other = u === 'lb' ? 'kg' : 'lb';
      const conv = x => (u === 'lb' ? x * C.LB : x / C.LB);
      return {
        hero: { icon: 'scale', value: `${num(r.lean, 1)} ${u}`, label: 'estimated lean body mass' },
        rows: [
          ['Lean body mass', `${num(r.lean, 1)} ${u} (${num(conv(r.lean), 1)} ${other})`],
          ['Fat mass', `${num(r.fat, 1)} ${u} (${num(conv(r.fat), 1)} ${other})`, 'activity'],
          ['Lean share of body weight', `${num(100 - v.bf, 1)}%`, 'gauge'],
        ],
        insight: `At ${num(v.weight, 1)} ${u} and ${num(v.bf, 1)}% body fat, about ${num(r.lean, 1)} ${u} is lean mass and ${num(r.fat, 1)} ${u} is fat.`,
        note: 'Lean mass is not the same as muscle. It also includes bone, organs and water.',
      };
    },

    'waist-hip': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.waist > 0)) errors.waist = 'Enter your waist measurement.';
      if (!(v.hip > 0)) errors.hip = 'Enter your hip measurement.';
      if (Object.keys(errors).length) return { errors };
      const r = C.whr(v.waist, v.hip);
      if (r < 0.5 || r > 1.5) return { errors: { waist: 'Check that waist and hips use the same unit.' } };
      const cut = C.WHR_CUT[v.sex === 'male' ? 'male' : 'female'];
      const high = r >= cut;
      const u = v.unit === 'cm' ? 'cm' : 'in';
      return {
        hero: { icon: 'ruler', value: num(r, 2), label: high ? 'at or above the WHO cut-off' : 'below the WHO cut-off' },
        rows: [
          ['Waist-to-hip ratio', num(r, 2)],
          [`WHO cut-off (${v.sex === 'male' ? 'men' : 'women'})`, num(cut, 2), 'flag'],
          ['Waist at the cut-off for your hips', `${num(v.hip * cut, 1)} ${u}`, 'ruler-2'],
        ],
        range: { title: 'Waist-to-hip ratio vs the WHO cut-off', min: 0.6, max: 1.2, value: Math.min(1.2, Math.max(0.6, r)), fmt: n => num(n, 2), bands: [['Below cut-off', 0.6, cut], ['At or above', cut, 1.2]] },
        insight: high
          ? `A ratio of ${num(r, 2)} is at or above the WHO cut-off of ${num(cut, 2)}, which WHO links to a substantially increased risk of metabolic complications.`
          : `A ratio of ${num(r, 2)} is below the WHO cut-off of ${num(cut, 2)} for ${v.sex === 'male' ? 'men' : 'women'}.`,
      };
    },

    'navy-body-fat': v => {
      const C = window.WSCore;
      const errors = {};
      for (const k of ['height', 'neck', 'waist']) if (!(v[k] > 0)) errors[k] = 'Enter this measurement.';
      const female = v.sex === 'female';
      if (female && !(v.hip > 0)) errors.hip = 'Enter your hip measurement.';
      if (Object.keys(errors).length) return { errors };
      const f = v.unit === 'cm' ? 1 / 2.54 : 1;
      const m = { sex: v.sex, height: v.height * f, neck: v.neck * f, waist: v.waist * f, hip: (v.hip || 0) * f };
      if (m.height < 48 || m.height > 90) return { errors: { height: 'Check your height and unit.' } };
      if (!female && m.waist <= m.neck) return { errors: { waist: 'Waist must be larger than neck for this equation.' } };
      const bf = C.navyBF(m);
      if (!(bf > 2 && bf < 65)) return { errors: { waist: 'These measurements give an implausible result. Recheck each one and the unit.' } };
      return {
        hero: { icon: 'activity', value: `${num(bf, 1)}%`, label: 'estimated body fat (Navy method)' },
        rows: [
          ['Estimated body fat', `${num(bf, 1)}%`],
          ['Equation', female ? 'Navy female (waist + hip − neck)' : 'Navy male (waist − neck)', 'flag'],
          ['Measurements used', `height ${num(m.height, 1)} in, neck ${num(m.neck, 1)} in, waist ${num(m.waist, 1)} in${female ? `, hips ${num(m.hip, 1)} in` : ''}`, 'ruler-2'],
        ],
        insight: `The Navy circumference equation estimates your body fat at about ${num(bf, 1)}%. Enter it in the Lean Body Mass Calculator to split your weight into lean and fat mass.`,
        note: 'Tape estimates can differ from DEXA by several percentage points. Re-measure with the same method to track change.',
      };
    },

    'caffeine-intake': v => {
      const C = window.WSCore;
      const keys = ['coffee', 'blackTea', 'greenTea', 'soda', 'energy'];
      const s = {};
      for (const k of keys) s[k] = v[k] > 0 ? v[k] : 0;
      const extra = v.extra > 0 ? v.extra : 0;
      if (keys.every(k => !s[k]) && !extra) return { errors: { coffee: 'Add at least one drink or a label amount.' } };
      const r = C.caffeine(s, extra);
      const names = { coffee: 'Brewed coffee', blackTea: 'Black tea', greenTea: 'Green tea', soda: 'Caffeinated soda', energy: 'Energy drink' };
      const mg = (a, b) => (a === b ? `${num(a, 0)} mg` : `${num(a, 0)} to ${num(b, 0)} mg`);
      const rows = keys.filter(k => s[k]).map(k => [`${names[k]} × ${num(s[k], 1)}`, mg(C.CAFFEINE_12OZ[k][0] * s[k], C.CAFFEINE_12OZ[k][1] * s[k]), 'bolt']);
      if (extra) rows.push(['From labels', `${num(extra, 0)} mg`, 'activity']);
      const over = r.hi > 400;
      return {
        hero: { icon: 'bolt', value: r.lo === r.hi ? `${num(r.lo, 0)} mg` : `${num(r.lo, 0)}–${num(r.hi, 0)} mg`, label: 'estimated caffeine today' },
        rows: [['Estimated total', mg(r.lo, r.hi)], ...rows, ['FDA reference for most adults', '400 mg a day', 'flag']],
        range: { title: 'Upper estimate vs the FDA’s 400 mg reference', min: 0, max: 800, value: Math.min(800, r.hi), fmt: n => `${num(n, 0)} mg`, bands: [['Under 400 mg', 0, 400], ['Over 400 mg', 400, 800]] },
        insight: over
          ? `Your drinks add up to ${mg(r.lo, r.hi)}. The upper end is above the 400 mg a day the FDA cites for most adults.`
          : `Your drinks add up to ${mg(r.lo, r.hi)}, within the 400 mg a day the FDA cites for most adults.`,
        note: 'Brewed coffee varies most. Check labels where you can and enter exact amounts under Other.',
      };
    },

    'walking-time': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.distance > 0)) errors.distance = 'Enter a distance greater than zero.';
      if (!(v.speed > 0)) errors.speed = 'Enter a walking speed greater than zero.';
      if (Object.keys(errors).length) return { errors };
      const mi = v.dunit === 'km' ? v.distance / 1.609344 : v.distance;
      const brk = v.breaks > 0 ? v.breaks : 0;
      const t = C.walkMinutes(mi, v.speed, brk);
      const at = s => fmtDur(C.walkMinutes(mi, s, brk));
      return {
        hero: { icon: 'clock', value: fmtDur(t), label: 'estimated walking time' },
        rows: [
          ['Total time', fmtDur(t)],
          ['Moving time', fmtDur(t - brk), 'walk'],
          ['Pace', `${fmtDur(60 / v.speed)} per mile (${fmtDur(60 / (v.speed * 1.609344))} per km)`, 'stopwatch'],
          ['At 2.5 mph (CDC brisk threshold)', at(2.5), 'gauge'],
          ['At 3.5 mph', at(3.5), 'gauge'],
        ],
        insight: `Walking ${num(v.distance, 1)} ${v.dunit === 'km' ? 'km' : 'miles'} at ${num(v.speed, 1)} mph takes about ${fmtDur(t - brk)}${brk ? `, or ${fmtDur(t)} with ${num(brk, 0)} minutes of breaks` : ''}.`,
      };
    },

    'menstrual-cycle': v => {
      const C = window.WSCore;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.last || '')) return { errors: { last: 'Choose the first day of your last period.' } };
      if (!(v.cycle >= 15 && v.cycle <= 90)) return { errors: { cycle: 'Enter a cycle length from 15 to 90 days.' } };
      const vr = v.variation > 0 ? Math.min(20, v.variation) : 0;
      const t = new Date(); const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      const ago = C.daysBetween(v.last, today);
      if (ago < 0) return { errors: { last: 'This date is in the future. Choose the first day of your most recent period.' } };
      if (ago > 365) return { errors: { last: 'Choose a date within the last year.' } };
      // Skip predictions already in the past so the first one shown is the next upcoming period.
      const skip = Math.max(0, Math.floor((ago - 1) / v.cycle));
      const all = C.periodDates(v.last, v.cycle, vr, skip + 3).slice(skip);
      const f = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      const fs = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const next = all[0]; const until = C.daysBetween(today, next.date);
      const outside = v.cycle < C.FIGO_CYCLE.lo || v.cycle > C.FIGO_CYCLE.hi;
      return {
        hero: { icon: 'calendar', value: f(next.date), label: until === 0 ? 'estimated next period: today' : `estimated next period, in ${until} day${until === 1 ? '' : 's'}` },
        rows: all.map((p, i) => [i === 0 ? 'Next period' : `Period ${i + 1}`, vr ? `${f(p.date)} (${fs(p.earliest)} to ${fs(p.latest)})` : f(p.date), 'calendar']),
        insight: `With a ${num(v.cycle, 0)}-day cycle, your next period would start around ${f(next.date)}${vr ? `, give or take ${num(vr, 0)} days` : ''}.`,
        note: outside ? `FIGO describes regular cycles as 24 to 38 days. A ${num(v.cycle, 0)}-day cycle is outside that range; consider mentioning it to a clinician.` : 'Calendar estimate only. It does not show fertile days and is not birth control.',
      };
    },

    'fiber': v => {
      const C = window.WSCore;
      const sex = v.sex === 'male' ? 'male' : 'female';
      const ai = C.FIBER_AI[sex][v.age === '51+' ? '51+' : '19-50'];
      const rows = [['Adequate Intake', `${ai} g a day`]];
      let ins = `The Adequate Intake for ${sex === 'male' ? 'men' : 'women'} aged ${v.age === '51+' ? '51 and over' : '19 to 50'} is ${ai} g of fiber a day.`;
      if (v.kcal != null) {
        if (!(v.kcal >= 800 && v.kcal <= 6000)) return { errors: { kcal: 'Enter daily calories from 800 to 6,000, or leave blank.' } };
        const g = C.fiberByKcal(v.kcal);
        rows.push([`At ${num(v.kcal, 0)} calories (14 g per 1,000)`, `${num(g, 0)} g a day`, 'flame']);
        ins += ` Scaled to ${num(v.kcal, 0)} calories, the same 14 g per 1,000 basis gives about ${num(g, 0)} g.`;
      }
      rows.push(['Per meal, over 3 meals', `about ${num(ai / 3, 0)} g`, 'salad']);
      return { hero: { icon: 'salad', value: `${ai} g`, label: 'reference daily fiber (Adequate Intake)' }, rows, insight: ins, note: 'Increase fiber gradually and drink enough fluid to avoid bloating.' };
    },

    'caffeine-half-life': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.dose > 0)) errors.dose = 'Enter a caffeine dose in mg.';
      if (!(v.hours >= 0)) errors.hours = 'Enter the hours since you had it.';
      if (!(v.half >= 1 && v.half <= 15)) errors.half = 'Enter a half-life from 1 to 15 hours.';
      if (Object.keys(errors).length) return { errors };
      const left = C.remaining(v.dose, v.hours, v.half);
      const toLevel = target => v.half * Math.log2(v.dose / target);
      const tl = [2, 4, 8, 12].map(h => [`After ${h} hours`, `${num(C.remaining(v.dose, h, v.half), 0)} mg`, 'clock']);
      return {
        hero: { icon: 'bolt', value: `${num(left, 0)} mg`, label: `estimated caffeine left after ${num(v.hours, 1)} hours` },
        rows: [
          ['Remaining now', `${num(left, 0)} mg (${num(left / v.dose * 100, 0)}% of the dose)`],
          ...tl,
          ['Time until a quarter is left', `${num(toLevel(v.dose / 4), 1)} hours`, 'gauge'],
        ],
        insight: `With a ${num(v.half, 1)}-hour half-life, ${num(v.dose, 0)} mg of caffeine falls to about ${num(left, 0)} mg after ${num(v.hours, 1)} hours.`,
        note: 'Half-life varies widely between people. Try 3 and 7 hours to see the range.',
      };
    },

    'swim-pace': v => {
      const C = window.WSCore;
      const mins = parseDur(v.time);
      const errors = {};
      if (!(v.distance > 0)) errors.distance = 'Enter the distance you swam.';
      if (!(mins > 0)) errors.time = 'Enter your time as mm:ss or h:mm:ss.';
      if (Object.keys(errors).length) return { errors };
      const sec = mins * 60;
      const pm = C.per100(sec, v.distance, v.dunit, 'm'), py = C.per100(sec, v.distance, v.dunit, 'yd');
      if (pm < 40 || pm > 600) return { errors: { time: 'Check the time and distance: that pace is outside the usual range.' } };
      const poolM = { '25yd': 25 * C.YD, '25m': 25, '50m': 50 }[v.pool] || 25 * C.YD;
      const lengths = C.toMeters(v.distance, v.dunit) / poolM;
      const fs = s => fmtDur(s / 60);
      return {
        hero: { icon: 'stopwatch', value: fs(v.dunit === 'yd' ? py : pm), label: `per 100 ${v.dunit === 'yd' ? 'yards' : 'meters'}` },
        rows: [
          ['Pace per 100 m', fs(pm)],
          ['Pace per 100 yd', fs(py), 'stopwatch'],
          ['Pool lengths', `${num(lengths, lengths % 1 ? 1 : 0)} lengths of a ${v.pool.replace('yd', ' yd').replace('m', ' m')} pool`, 'ruler'],
          ['Projected 400 m', fs(pm * 4), 'route'],
          ['Projected 1,500 m', fs(pm * 15), 'route'],
        ],
        insight: `${num(v.distance, 0)} ${v.dunit === 'yd' ? 'yards' : 'meters'} in ${fmtDur(mins)} is a pace of ${fs(pm)} per 100 m, or ${fs(py)} per 100 yards.`,
        note: lengths % 1 ? 'The distance is not a whole number of lengths for this pool.' : '',
      };
    },

    'rucking-calories': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      if (!(v.load >= 0)) errors.load = 'Enter your pack weight, or 0.';
      if (!(v.mph >= 1 && v.mph <= 4.5)) errors.mph = 'Enter a walking speed from 1 to 4.5 mph.';
      if (!(v.grade >= 0 && v.grade <= 20)) errors.grade = 'Enter an uphill grade from 0% to 20%.';
      if (!(v.minutes > 0)) errors.minutes = 'Enter a duration.';
      if (Object.keys(errors).length) return { errors };
      const W = C.toKg(v.weight, v.wunit), L = C.toKg(v.load, v.wunit);
      if (L > W * 0.6) return { errors: { load: 'That pack is over 60% of your body weight. Check the numbers.' } };
      const V = C.mphToMpm(v.mph) / 60;
      const eta = Number(v.terrain) || 1;
      const watts = C.pandolf({ W, L, V, G: v.grade || 0, eta });
      const noPack = C.pandolf({ W, L: 0, V, G: v.grade || 0, eta });
      const kcal = C.wattsToKcalPerHour(watts) * v.minutes / 60;
      const kcal0 = C.wattsToKcalPerHour(noPack) * v.minutes / 60;
      return {
        hero: { icon: 'flame', value: num(kcal, 0), label: 'estimated calories' },
        rows: [
          ['Estimated calories', `${num(kcal, 0)} kcal`],
          ['Same walk without the pack', `${num(kcal0, 0)} kcal`, 'walk'],
          ['Extra from the pack', `${num(kcal - kcal0, 0)} kcal`, 'bottle'],
          ['Calories per hour', `${num(C.wattsToKcalPerHour(watts), 0)} kcal`, 'clock'],
          ['Pack as share of body weight', `${num(L / W * 100, 0)}%`, 'scale'],
        ],
        insight: `Rucking ${num(v.minutes, 0)} minutes at ${num(v.mph, 1)} mph with a ${num(v.load, 0)} ${v.wunit} pack burns an estimated ${num(kcal, 0)} calories, about ${num(kcal - kcal0, 0)} more than the same walk without it.`,
        note: 'A 2021 field study found this equation overpredicted loaded outdoor walking by about 13%, so treat the result as an upper-leaning estimate.',
      };
    },

    'net-carb': v => {
      const C = window.WSCore;
      const us = v.label !== 'eu';
      const errors = {};
      if (!(v.total >= 0) || v.total === null) errors.total = 'Enter the carbohydrate grams from the label.';
      if (us && v.fiber != null && v.fiber < 0) errors.fiber = 'Fiber cannot be negative.';
      if (Object.keys(errors).length) return { errors };
      const fiber = us ? (v.fiber || 0) : 0, poly = v.polyols || 0, sub = v.subpoly !== 'no';
      if (us && fiber + (sub ? poly : 0) > v.total + 0.5) return { errors: { fiber: 'On a US label, fiber and sugar alcohols are part of total carbohydrate, so they cannot exceed it. Check the figures.' } };
      const r = C.netCarbs({ total: v.total, fiber, polyols: poly, label: us ? 'us' : 'eu', subtractPolyols: sub });
      const rows = [['Net carbs', `${num(r.net, 1)} g`], [us ? 'Total carbohydrate' : 'Carbohydrate', `${num(v.total, 1)} g`, 'salad']];
      if (us) rows.push(['Minus dietary fiber', `${num(fiber, 1)} g`, 'salad']);
      if (poly) rows.push([sub ? 'Minus sugar alcohols' : 'Sugar alcohols (not subtracted)', `${num(poly, 1)} g`, 'activity']);
      return {
        hero: { icon: 'salad', value: `${num(r.net, 1)} g`, label: 'net carbs per serving' },
        rows,
        insight: us
          ? `${num(v.total, 1)} g total carbohydrate minus ${num(fiber, 1)} g fiber${sub && poly ? ` and ${num(poly, 1)} g sugar alcohols` : ''} leaves ${num(r.net, 1)} g net carbs.`
          : `On an EU or UK label, fiber is already excluded from carbohydrate, so ${num(v.total, 1)} g${sub && poly ? ` minus ${num(poly, 1)} g polyols` : ''} leaves ${num(r.net, 1)} g net carbs.`,
        note: r.raw < 0 ? 'The figures would give a negative result, so it is shown as 0. Check the label.' : 'Net carbs is not a legal label term, so brands calculate it in different ways.',
      };
    },

    'mets': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.met >= 1 && v.met <= 25)) errors.met = 'Enter a MET value from 1 to 25.';
      if (!(v.minutes > 0)) errors.minutes = 'Enter a duration.';
      if (Object.keys(errors).length) return { errors };
      const mm = C.metMinutes(v.met, v.minutes), band = C.metBand(v.met);
      const rows = [['MET-minutes', num(mm, 0)], ['Intensity', band[0].toUpperCase() + band.slice(1), 'gauge']];
      let ins = `${num(v.minutes, 0)} minutes at ${num(v.met, 1)} METs is ${num(mm, 0)} MET-minutes of ${band}-intensity activity.`;
      if (v.weight > 0) {
        const kg = C.toKg(v.weight, v.wunit), kcal = C.metKcal(v.met, kg, v.minutes);
        rows.push(['Estimated calories', `${num(kcal, 0)} kcal`, 'flame']);
        ins += ` At ${num(v.weight, 0)} ${v.wunit}, that is about ${num(kcal, 0)} calories.`;
      }
      return {
        hero: { icon: 'gauge', value: num(mm, 0), label: `MET-minutes · ${band} intensity` },
        rows,
        range: { title: 'Intensity by MET value', min: 1, max: 12, value: Math.min(12, v.met), fmt: n => `${num(n, 1)} METs`, bands: [['Light', 1, 3], ['Moderate', 3, 6], ['Vigorous', 6, 12]] },
        insight: ins,
      };
    },

    'intermittent-fasting': v => {
      const C = window.WSCore;
      const st = parseClock(v.start);
      if (st === null) return { errors: { start: 'Enter the time your fast starts.' } };
      const h = v.plan === 'custom' ? v.hours : Number(v.plan);
      if (!(h >= 1 && h <= 72)) return { errors: { hours: 'Enter fasting hours from 1 to 72.' } };
      const end = C.addClock(st, h * 60);
      const day = d => (d === 0 ? 'same day' : d === 1 ? 'next day' : `${d} days later`);
      const rows = [['Fast ends', `${fmtClock(end.min)} (${day(end.dayOffset)})`], ['Fasting length', `${num(h, 1)} hours`, 'clock']];
      let ins = `Starting at ${fmtClock(st)}, a ${num(h, 1)}-hour fast ends at ${fmtClock(end.min)} ${end.dayOffset > 1 ? day(end.dayOffset) : `the ${day(end.dayOffset)}`}.`;
      if (h < 24) {
        const w = 24 - h;
        rows.push(['Eating window', `${fmtClock(end.min)} to ${fmtClock(st)} (${num(w, 1)} hours)`, 'clock']);
        ins += ` On a daily schedule, your eating window runs ${fmtClock(end.min)} to ${fmtClock(st)}.`;
      }
      return {
        hero: { icon: 'clock', value: fmtClock(end.min), label: `fast ends, ${day(end.dayOffset)}` },
        rows, insight: ins,
        note: h > 24 ? 'Fasts longer than a day should be discussed with a clinician first.' : 'Not suitable for everyone. Check with a doctor if you are pregnant, take diabetes medicines or have had an eating disorder.',
      };
    },

    'hiking-time': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.distance > 0)) errors.distance = 'Enter the trail distance.';
      if (!(v.ascent >= 0) || v.ascent === null) errors.ascent = 'Enter the total elevation gain, or 0.';
      if (Object.keys(errors).length) return { errors };
      const imp = v.units !== 'metric';
      const km = imp ? v.distance * 1.609344 : v.distance, m = imp ? v.ascent * 0.3048 : v.ascent;
      const base = Number(v.pace) || 5, brk = v.breaks > 0 ? v.breaks : 0;
      const flat = km / base * 60, climb = m / 600 * 60, total = flat + climb + brk;
      return {
        hero: { icon: 'clock', value: fmtDur(total), label: 'estimated hiking time' },
        rows: [
          ['Total time', fmtDur(total)],
          ['Walking the distance', fmtDur(flat), 'route'],
          ['Added for the climb', fmtDur(climb), 'trending-up'],
          ['Breaks', fmtDur(brk), 'clock'],
        ],
        insight: `By Naismith’s rule, ${num(v.distance, 1)} ${imp ? 'miles' : 'km'} with ${num(v.ascent, 0)} ${imp ? 'feet' : 'm'} of climbing takes about ${fmtDur(flat + climb)} of walking${brk ? `, or ${fmtDur(total)} with breaks` : ''}.`,
        note: 'Naismith’s rule adds no time for steep descents. Allow extra time on rough or steep ground.',
      };
    },

    'heart-rate-recovery': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.peak >= 60 && v.peak <= 230)) errors.peak = 'Enter a peak heart rate from 60 to 230 bpm.';
      if (!(v.after >= 40 && v.after <= 230)) errors.after = 'Enter your heart rate one minute after stopping.';
      if (Object.keys(errors).length) return { errors };
      const r = C.hrr(v.peak, v.after);
      if (r < 0) return { errors: { after: 'Your one-minute heart rate is higher than your peak. Check the readings.' } };
      const low = r <= C.HRR_ABNORMAL;
      return {
        hero: { icon: 'heartbeat', value: `${num(r, 0)} bpm`, label: 'heart rate recovery in 1 minute' },
        rows: [
          ['Heart rate recovery', `${num(r, 0)} bpm`],
          ['Cut-off in Cole et al. 1999', '12 bpm or less defined as abnormal', 'flag'],
          ['Drop as a share of peak', `${num(r / v.peak * 100, 0)}%`, 'gauge'],
        ],
        range: { title: 'One-minute recovery vs the 12 bpm research cut-off', min: 0, max: 60, value: Math.min(60, r), fmt: n => `${num(n, 0)} bpm`, bands: [['12 or less', 0, 12.5], ['Above 12', 12.5, 60]] },
        insight: low
          ? `Your heart rate dropped ${num(r, 0)} bpm in the first minute. In the 1999 NEJM study, a drop of 12 bpm or less was defined as abnormal. Consider discussing it with a clinician, especially if this is repeatable.`
          : `Your heart rate dropped ${num(r, 0)} bpm in the first minute, above the 12 bpm cut-off used in the 1999 NEJM study.`,
        note: 'Readings depend on how hard you worked and whether you kept moving. Measure the same way each time.',
      };
    },

    'recipe-nutrition': v => {
      const C = window.WSCore;
      let items = [];
      try { items = JSON.parse(v.items || '[]'); } catch { items = []; }
      if (!items.length) return { empty: true };
      if (!(v.servings >= 1)) return { errors: { servings: 'Enter at least 1 serving.' } };
      const r = C.recipeTotals(items, v.servings);
      const L = ['Calories', 'Protein', 'Fat', 'Carbohydrate', 'Fiber', 'Sugars', 'Saturated fat', 'Sodium'];
      const U = ['kcal', 'g', 'g', 'g', 'g', 'g', 'g', 'mg'];
      const fmt = (i, x) => `${num(x, i === 0 || i === 7 ? 0 : 1)} ${U[i]}${r.missing[i] ? '*' : ''}`;
      const rows = L.map((l, i) => [`${l} per serving`, `${fmt(i, r.perServing[i])} (recipe ${fmt(i, r.total[i])})`, i ? 'salad' : undefined]);
      rows.push(['Recipe weight', `${num(r.grams, 0)} g, about ${num(r.grams / v.servings, 0)} g per serving`, 'scale']);
      const miss = r.missing.some(Boolean);
      return {
        hero: { icon: 'salad', value: num(r.perServing[0], 0), label: `calories per serving · ${num(v.servings, 0)} servings` },
        rows,
        insight: `This recipe has about ${num(r.total[0], 0)} calories in total, or ${num(r.perServing[0], 0)} per serving, with ${num(r.perServing[1], 1)} g protein, ${num(r.perServing[3], 1)} g carbohydrate and ${num(r.perServing[2], 1)} g fat per serving.`,
        note: miss ? '* USDA has no value for this nutrient in at least one ingredient, so that total is incomplete.' : 'Values are for ingredients as entered, raw or cooked as described in each USDA entry.',
      };
    },

    'sleep-efficiency': v => {
      const C = window.WSCore;
      const b = parseClock(v.bed), u = parseClock(v.up);
      if (b === null || u === null) return { errors: { bed: 'Enter the time you got into and out of bed.' } };
      let tib = (u - b + 1440) % 1440;
      if (tib < 60) return { errors: { up: 'Check the times: that is under an hour in bed.' } };
      const awake = (v.latency || 0) + (v.waso || 0) + (v.early || 0);
      if (awake >= tib) return { errors: { waso: 'Time awake is longer than your time in bed.' } };
      const tst = tib - awake, se = C.sleepEfficiency(tst, tib), N = C.NSF_SLEEP;
      const ok = (x, good) => good ? 'meets the NSF marker' : 'outside the NSF marker';
      const rows = [
        ['Time in bed', fmtH(tib), 'bed'],
        ['Time asleep', fmtH(tst), 'zzz'],
        ['Time awake in bed', fmtH(awake), 'hourglass'],
        ['Fell asleep in', `${v.latency || 0} min (${ok(0, (v.latency || 0) <= N.latency)} of 30 min or less)`, 'hourglass'],
        ['Awake after first falling asleep', `${v.waso || 0} min (${ok(0, (v.waso || 0) <= N.waso)} of 20 min or less)`, 'zzz'],
      ];
      if (v.wakings !== undefined) rows.push(['Awakenings over 5 min', `${v.wakings} (${ok(0, v.wakings <= N.awakenings)} of 1 or fewer)`, 'list-check']);
      return {
        hero: { icon: 'bed', value: `${num(se, 1)}%`, label: 'sleep efficiency' },
        rows,
        range: { title: 'Sleep efficiency', min: 50, max: 100, value: Math.max(50, se), fmt: n => `${num(n, 0)}%`, bands: [['Below 85%', 50, 85], ['85% or higher', 85, 100]] },
        insight: `You slept ${fmtH(tst)} of ${fmtH(tib)} in bed, a sleep efficiency of ${num(se, 1)}%. The National Sleep Foundation's expert panel treats 85% or higher as a marker of good sleep quality for most adults.`,
        note: se < 85 ? 'A lower number for one night is common. Track a week or two before reading much into it.' : '',
      };
    },

    'swimming-laps': v => {
      const C = window.WSCore;
      const per = Number(v.lap) || 1;
      let poolM, poolLabel;
      if (v.pool === 'custom') {
        if (!(v.custom > 0)) return { errors: { custom: 'Enter your pool length.' } };
        poolM = v.custom * ({ m: 1, yd: C.YD, ft: 0.3048 }[v.cunit] || 1);
        poolLabel = `${num(v.custom, 1)} ${v.cunit}`;
      } else { poolM = { '25yd': 25 * C.YD, '25m': 25, '50m': 50 }[v.pool]; poolLabel = v.pool.replace(/(yd|m)$/, ' $1'); }
      const lapWord = per === 2 ? 'laps (there and back)' : 'laps (one length each)';
      if (v.mode === 'count') {
        if (!(v.count > 0)) return { errors: { count: 'Enter the lengths you swam.' } };
        const d = v.count * poolM;
        return {
          hero: { icon: 'route', value: `${num(d, 0)} m`, label: `${num(v.count, 0)} lengths of a ${poolLabel} pool` },
          rows: [['Meters', num(d, 1)], ['Yards', num(d / C.YD, 1), 'flag'], ['Miles', num(d / 1609.344, 3), 'route'], ['Kilometers', num(d / 1000, 3), 'route'], [`Laps, ${per === 2 ? 'there and back' : 'one length each'}`, num(v.count / per, 1), 'list-check']],
          insight: `${num(v.count, 0)} lengths of a ${poolLabel} pool is ${num(d, 0)} meters, or ${num(d / C.YD, 0)} yards.`,
        };
      }
      if (!(v.distance > 0)) return { errors: { distance: 'Enter the distance you want to swim.' } };
      const dM = v.distance * ({ mi: 1609.344, km: 1000, m: 1, yd: C.YD }[v.dunit] || 1);
      const L = C.poolLengths(dM, poolM), laps = L / per;
      const unitName = { mi: v.distance === 1 ? 'mile' : 'miles', km: 'km', m: 'meters', yd: 'yards' }[v.dunit];
      return {
        hero: { icon: 'list-check', value: num(L, 1), label: `lengths of a ${poolLabel} pool` },
        rows: [['Lengths', num(L, 1), 'ruler'], [`Laps, ${per === 2 ? 'there and back' : 'one length each'}`, num(laps, 1), 'list-check'], ['Whole lengths to cover it', num(Math.ceil(L - 1e-9), 0), 'flag'], ['Distance in meters', num(dM, 1), 'route'], ['Distance in yards', num(dM / C.YD, 1), 'route']],
        insight: `${num(v.distance, 2)} ${unitName} is ${num(L, 1)} lengths of a ${poolLabel} pool, or ${num(laps, 1)} ${lapWord}.`,
        note: L % 1 > 1e-9 ? `Not a whole number of lengths. Swim ${Math.ceil(L - 1e-9)} lengths to cover the full distance.` : '',
      };
    },

    'ftp': v => {
      const C = window.WSCore;
      if (!(v.watts >= 50)) return { errors: { watts: 'Enter your 20-minute average power in watts.' } };
      const ftp = C.ftpFrom20(v.watts, v.level || 'classic');
      const rows = [['20-minute power', `${num(v.watts, 0)} W`, 'bolt'], ['Factor used', `${num(C.FTP_FACTORS[v.level || 'classic'] * 100, 0)}%`, 'gauge']];
      let wkg;
      if (v.weight > 0) { const kg = v.wunit === 'kg' ? v.weight : v.weight * C.LB; wkg = ftp / kg; rows.push(['FTP per kilogram', `${num(wkg, 2)} W/kg`, 'scale']); }
      ['recreational', 'trained', 'classic', 'professional'].forEach(k => { if (k !== (v.level || 'classic')) rows.push([`At ${num(C.FTP_FACTORS[k] * 100, 0)}%`, `${num(C.ftpFrom20(v.watts, k), 0)} W`, 'chart-bar']); });
      return {
        hero: { icon: 'bolt', value: `${num(ftp, 0)} W`, label: 'estimated FTP' },
        rows,
        insight: `A 20-minute average of ${num(v.watts, 0)} W gives an estimated FTP of ${num(ftp, 0)} W${wkg ? `, or ${num(wkg, 2)} W/kg` : ''}. Use it to set your power zones.`,
      };
    },

    'power-zones': v => {
      const C = window.WSCore;
      if (!(v.ftp >= 50)) return { errors: { ftp: 'Enter your FTP in watts.' } };
      const w = p => Math.round(v.ftp * p / 100);
      const rows = C.COGGAN_ZONES.map(([z, name, lo, hi]) => [`Zone ${z}: ${name}`, lo === null && hi === null ? 'Maximal sprints' : lo === null ? `Under ${w(hi)} W (≤${hi}%)` : hi === null ? `${w(lo)} W and up (≥${lo}%)` : `${w(lo)}–${w(hi)} W (${lo}–${hi}%)`, 'gauge']);
      return {
        hero: { icon: 'gauge', value: `${w(56)}–${w(75)} W`, label: 'Zone 2 endurance' },
        rows,
        insight: `With an FTP of ${num(v.ftp, 0)} W, endurance riding (zone 2) is ${w(56)}–${w(75)} W and threshold work (zone 4) is ${w(91)}–${w(105)} W.`,
        note: 'Coggan lists zone 1 as up to 55% and zone 6 from 121%. Watts are rounded to the nearest whole number.',
      };
    },

    'microneedling-cost': v => {
      const C = window.WSCore;
      if (!(v.sessions > 0)) return { errors: { sessions: 'Enter the number of sessions.' } };
      if (!(v.price > 0)) return { errors: { price: 'Enter the price per session.' } };
      const per = v.price + (v.addon || 0);
      const c = C.treatmentCost({ units: v.sessions, perUnit: per, flat: v.aftercare || 0, taxPct: v.tax || 0 });
      const up = (v.upkeep || 0) * per * (1 + (v.tax || 0) / 100);
      const rows = [
        ['Sessions', `${num(v.sessions, 0)} × ${money(per)} = ${money(v.sessions * per)}`, 'calendar'],
        ['Aftercare', money(v.aftercare || 0), 'bottle'],
        ['Subtotal', money(c.subtotal), 'receipt'],
        ['Tax', money(c.tax), 'percentage'],
        ['Average per session', money(c.total / v.sessions), 'currency-dollar'],
      ];
      if (v.upkeep > 0) rows.push([`Maintenance, ${v.upkeep} a year`, money(up), 'calendar-week']);
      return {
        hero: { icon: 'sparkles', value: money(c.total), label: `for ${num(v.sessions, 0)} session${v.sessions === 1 ? '' : 's'}` },
        rows,
        insight: `Your plan comes to ${money(c.total)}${v.upkeep > 0 ? `, plus ${money(up)} a year for maintenance` : ''}. Ask whether the quote includes numbing, aftercare and follow-up visits.`,
        note: 'The FDA advises asking whether a new needle cartridge is used for each patient and each session.',
      };
    },

    'safe-listening': v => {
      const C = window.WSCore;
      if (!(v.db >= 60 && v.db <= 110)) return { errors: { db: 'Enter a sound level from 60 to 110 dB.' } };
      const mode = v.mode === 'child' ? 'child' : 'adult';
      const safe = C.safeListenHours(v.db, mode);
      const fmtH = h => h >= 20 ? `${num(h, 0)} h` : h >= 1 ? `${num(h, 1)} h` : `${num(h * 60, 0)} min`;
      const rows = [['Safe listening per week', fmtH(safe), 'clock'], ['Per day, spread over 7 days', fmtH(safe / 7), 'calendar']];
      let dose;
      if (v.hours > 0) { dose = v.hours / safe * 100; rows.push(['Your weekly dose', `${num(dose, 0)}%`, 'percentage']); }
      const ref = C.WHO_LISTEN[mode];
      [ref, ref + 3, ref + 6, ref + 10].forEach(L => { if (L !== v.db) rows.push([`At ${L} dB`, fmtH(C.safeListenHours(L, mode)), 'gauge']); });
      return {
        hero: { icon: 'clock', value: fmtH(safe), label: 'safe listening per week' },
        rows,
        insight: `At ${num(v.db, 0)} dB, the WHO ${mode === 'child' ? 'children' : 'adult'} limit allows about ${fmtH(safe)} a week.${dose !== undefined ? ` Listening ${num(v.hours, 1)} hours uses ${num(dose, 0)}% of that${dose > 100 ? ', so turning it down by 3 dB halves your dose' : ''}.` : ''}`,
        note: 'Every 3 dB increase halves the safe time. WHO also advises keeping device volume below 60%.',
      };
    },

    'weighted-vest': v => {
      const C = window.WSCore;
      const errors = {};
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      if (!(v.pct >= 1 && v.pct <= 20)) errors.pct = 'Enter a vest share from 1% to 20%.';
      if (!(v.mph >= 1 && v.mph <= 4.5)) errors.mph = 'Enter a walking speed from 1 to 4.5 mph.';
      if (!(v.grade >= 0 && v.grade <= 15)) errors.grade = 'Enter an incline from 0% to 15%.';
      if (!(v.minutes > 0)) errors.minutes = 'Enter a duration.';
      if (Object.keys(errors).length) return { errors };
      const vest = v.weight * v.pct / 100;
      const W = C.toKg(v.weight, v.wunit), L = W * v.pct / 100;
      const V = C.mphToMpm(v.mph) / 60;
      const kcal = C.wattsToKcalPerHour(C.pandolf({ W, L, V, G: v.grade || 0 })) * v.minutes / 60;
      const kcal0 = C.wattsToKcalPerHour(C.pandolf({ W, L: 0, V, G: v.grade || 0 })) * v.minutes / 60;
      const u = v.wunit;
      return {
        hero: { icon: 'weight', value: `${num(vest, 1)} ${u}`, label: `vest at ${num(v.pct, 0)}% of body weight` },
        rows: [
          ['5% of body weight', `${num(v.weight * 0.05, 1)} ${u}`, 'scale'],
          ['10% of body weight', `${num(v.weight * 0.10, 1)} ${u}`, 'scale'],
          ['15% of body weight', `${num(v.weight * 0.15, 1)} ${u}`, 'scale'],
          ['Calories with the vest', `${num(kcal, 0)} kcal`, 'flame'],
          ['Same walk without it', `${num(kcal0, 0)} kcal`, 'walk'],
          ['Extra from the vest', `${num(kcal - kcal0, 0)} kcal (${num((kcal / kcal0 - 1) * 100, 0)}%)`, 'trending-up'],
        ],
        insight: `A ${num(v.pct, 0)}% vest is ${num(vest, 1)} ${u}. Over ${num(v.minutes, 0)} minutes at ${num(v.mph, 1)} mph it adds an estimated ${num(kcal - kcal0, 0)} calories. In the ACE study, a vest of about 15% raised energy cost by about 12% at 2.5 mph on flat ground.`,
        note: 'A 2021 field study found the Pandolf equation overpredicted loaded outdoor walking by about 13%, so treat totals as estimates.',
      };
    },

    'botox-cost': v => {
      const C = window.WSCore;
      const unit = v.pricing !== 'area';
      if (unit && !(v.units > 0)) return { errors: { units: 'Enter the units in your quote.' } };
      if (unit && !(v.perUnit > 0)) return { errors: { perUnit: 'Enter the price per unit.' } };
      if (!unit && !(v.flat > 0)) return { errors: { flat: 'Enter the area price.' } };
      const c = C.treatmentCost({ units: unit ? v.units : 0, perUnit: unit ? v.perUnit : 0, flat: unit ? 0 : v.flat, fees: v.fees || 0, taxPct: v.tax || 0 });
      const n = v.perYear || 1;
      const rows = [];
      if (unit) rows.push(['Product', `${num(v.units, 0)} units × ${money(v.perUnit)} = ${money(v.units * v.perUnit)}`, 'receipt']);
      else rows.push(['Area price', money(v.flat), 'receipt']);
      rows.push(['Fees', money(v.fees || 0), 'plus'], ['Subtotal', money(c.subtotal), 'receipt'], ['Tax', money(c.tax), 'percentage'], [`Yearly, ${n} treatment${n === 1 ? '' : 's'}`, money(c.total * n), 'calendar']);
      return {
        hero: { icon: 'receipt', value: money(c.total), label: 'per treatment' },
        rows,
        insight: `Your quote comes to ${money(c.total)} per treatment, or ${money(c.total * n)} a year at ${n} treatment${n === 1 ? '' : 's'}.`,
        note: 'Units are not interchangeable between Botox, Dysport, Xeomin and other brands, so compare quotes for the same product.',
      };
    },

    'steps-to-miles': v => {
      const errors = {};
      if (!(v.steps > 0)) errors.steps = 'Enter a step count greater than zero.';
      const stepIn = strideInches(v, errors);
      if (Object.keys(errors).length) return { errors };
      const miles = v.steps * stepIn / 63360;
      return {
        hero: { icon: 'map-route', value: num(miles, 2), label: `miles from ${num(v.steps, 0)} steps` },
        rows: [
          ['Miles', num(miles, 2)],
          ['Kilometers', num(miles * KM_PER_MI, 2), 'map-pin'],
          ['Step length', `${num(stepIn, 1)} in (${num(stepIn * 2.54, 1)} cm)`, 'ruler'],
          ['Steps per mile', num(63360 / stepIn, 0), 'walk'],
          ['Steps per kilometer', num(100000 / (stepIn * 2.54), 0), 'flag'],
        ],
        route: { distance: miles, unit: 'mi' },
        insight: `Based on a step length of ${num(stepIn, 1)} inches, ${num(v.steps, 0)} steps is about ${num(miles, 2)} miles. Measuring your own step length over a known distance gives a closer figure than a height-based estimate.`,
      };
    },

    'running-pace': v => {
      const errors = {};
      const mins = parseDur(v.time);
      if (!(v.distance > 0)) errors.distance = 'Enter a distance greater than zero.';
      if (!(mins > 0)) errors.time = 'Enter your time as h:mm:ss or mm:ss.';
      if (Object.keys(errors).length) return { errors };
      const miles = v.dunit === 'km' ? v.distance / KM_PER_MI : v.distance;
      const perMile = mins / miles;
      const perKm = perMile / KM_PER_MI;
      const races = [['5K', 5 / KM_PER_MI], ['10K', 10 / KM_PER_MI], ['Half marathon', 13.1094], ['Marathon', 26.2188]];
      const unitMiles = v.dunit === 'km' ? 1 / KM_PER_MI : 1;
      const count = Math.min(Math.floor(v.distance), 12);
      const splits = Array.from({ length: count }, (_, i) => [`${v.dunit === 'km' ? 'Km' : 'Mile'} ${i + 1}`, fmtDur(perMile * unitMiles * (i + 1)), i === count - 1 ? 'flag' : 'run']);
      return {
        hero: { icon: 'stopwatch', value: `${fmtDur(perMile)} /mi`, label: `${fmtDur(perKm)} per kilometer` },
        rows: [
          ['Pace per mile', fmtDur(perMile)],
          ['Pace per kilometer', fmtDur(perKm), 'stopwatch'],
          ['Speed', `${num(60 / perMile, 2)} mph · ${num(60 / perKm, 2)} km/h`, 'gauge'],
          ...races.map(([name, mi]) => [`${name} at this pace`, fmtDur(perMile * mi), 'flag']),
        ],
        timeline: splits.length > 1 ? { title: 'Cumulative splits at an even pace', items: splits } : null,
        insight: `Holding ${fmtDur(perMile)} per mile, a 5K would take ${fmtDur(perMile * races[0][1])}. Race times at this pace are arithmetic, not predictions: longer races usually run slower.`,
      };
    },

    'one-rep-max': v => {
      const errors = {};
      if (!(v.lift > 0)) errors.lift = 'Enter the weight you lifted.';
      if (!(v.reps >= 1)) errors.reps = 'Enter at least one rep.';
      else if (v.reps > 15) errors.reps = 'Use a set of 15 reps or fewer; estimates become unreliable at higher reps.';
      if (Object.keys(errors).length) return { errors };
      const w = v.lift, r = Math.round(v.reps), u = v.wunit;
      const f = { epley: w * (1 + r / 30), brzycki: w * 36 / (37 - r) };
      if (r === 1) { f.epley = w; f.brzycki = w; }
      f.average = (f.epley + f.brzycki) / 2;
      const max = f[v.formula] ?? f.average;
      const names = { average: 'Average of Epley and Brzycki', epley: 'Epley', brzycki: 'Brzycki' };
      return {
        hero: { icon: 'barbell', value: `${num(max, 0)} ${u}`, label: `estimated 1RM (${names[v.formula] || names.average})` },
        rows: [
          ['Estimated 1RM', `${num(max, 0)} ${u}`],
          ['Epley', `${num(f.epley, 0)} ${u}`, 'chart-bar'],
          ['Brzycki', `${num(f.brzycki, 0)} ${u}`, 'chart-bar'],
        ],
        bars: { title: 'Training percentage ladder', highlight: 'first', items: [100, 90, 80, 70, 60, 50].map(p => [`${p}%`, max * p / 100, `${num(max * p / 100, 0)} ${u}`]) },
        insight: `Your estimated one-rep max is ${num(max, 0)} ${u}. An 80% training load is about ${num(max * 0.8, 0)} ${u}.${r > 10 ? ' Sets above 10 reps make every equation less accurate.' : ''}`,
      };
    },

    'water-intake': v => {
      const total = WATER_AI[v.group] ?? WATER_AI.women;
      const drinks = total * 0.8;
      const L = n => `${num(n, 1)} L`;
      return {
        hero: { icon: 'droplet', value: L(total), label: 'total daily water reference, from drinks and food' },
        rows: [
          ['Total water reference', `${L(total)} a day`],
          ['About 80% from drinks', `${L(drinks)} (${num(drinks * OZ_PER_L, 0)} oz, about ${num(drinks * OZ_PER_L / 8, 0)} cups)`, 'bottle'],
          ['About 20% from food', L(total - drinks), 'salad'],
          ['Exercise today', v.exercise ? `${num(v.exercise, 1)} h: add fluid to replace sweat` : 'None entered', 'activity'],
        ],
        fill: { title: 'Daily total, split by source', parts: [['Drinks', drinks], ['Food', total - drinks]], max: 4.5, fmt: L },
        insight: 'This is a population reference intake from the National Academies, not a personal prescription. Most healthy people meet their needs by drinking to thirst and with meals; heat and exercise raise them.',
        note: v.climate === 'hot' ? 'Hot or humid weather raises sweat losses. If you have a heart or kidney condition or have been told to limit fluids, follow your clinician\'s advice.' : '',
      };
    },

    'sleep-cycle': v => {
      const errors = {};
      const t = parseClock(v.clock);
      if (t === null) errors.clock = 'Choose a time.';
      if (!(v.latency >= 0 && v.latency <= 90)) errors.latency = 'Enter 0 to 90 minutes.';
      if (Object.keys(errors).length) return { errors };
      const cycles = [6, 5, 4, 3];
      const wake = v.mode === 'wake';
      const opts = cycles.map(c => [c, wake ? t - v.latency - c * 90 : t + v.latency + c * 90]);
      const best = opts[1];
      return {
        hero: { icon: wake ? 'moon-stars' : 'sunrise', value: fmtClock(opts[0][1]), label: wake ? `bedtime for 6 cycles (9 hours of sleep), or ${fmtClock(best[1])} for 5 cycles` : `wake time after 6 cycles, or ${fmtClock(best[1])} after 5 cycles` },
        rows: opts.map(([c, m]) => [`${c} cycles (${num(c * 1.5, 1)} hours asleep)`, `${wake ? 'Go to bed' : 'Wake'} at ${fmtClock(m)}`, wake ? 'bed' : 'alarm']),
        timeline: { title: wake ? `Bedtimes for a ${fmtClock(t)} wake-up` : `Wake times after a ${fmtClock(t)} bedtime`, items: (wake ? opts : [...opts].reverse()).map(([c, m]) => [fmtClock(m), `${c} cycles · ${num(c * 1.5, 1)} h`, c >= 5 ? 'moon-stars' : 'clock', c === 5]) },
        insight: 'These times assume cycles of about 90 minutes plus the time you take to fall asleep. Real cycles vary in length through the night and between people, so treat them as a guide.',
      };
    },

    'steps-to-calories': v => {
      const errors = {};
      if (!(v.steps > 0)) errors.steps = 'Enter a step count greater than zero.';
      if (!(v.weight > 0)) errors.weight = 'Enter your body weight.';
      const stepIn = strideInches(v, errors);
      if (Object.keys(errors).length) return { errors };
      const kg = toKg(v.weight, v.wunit);
      const miles = v.steps * stepIn / 63360;
      const at = mph => walkKcalMin(kg, mph, 0) * (miles / mph * 60);
      const mph = Number(v.pace);
      const kcal = at(mph);
      return {
        hero: { icon: 'flame', value: num(kcal, 0), label: `estimated calories from ${num(v.steps, 0)} steps` },
        rows: [
          ['Estimated calories', `${num(kcal, 0)} kcal`],
          ['Distance', `${num(miles, 2)} mi (${num(miles * KM_PER_MI, 2)} km)`, 'route'],
          ['Walking time', fmtDur(miles / mph * 60), 'clock'],
          ['Calories per 1,000 steps', num(kcal / v.steps * 1000, 0), 'walk'],
        ],
        bars: { title: 'Same steps at different paces', highlight: 'none', items: [2, 2.5, 3, 3.5].map(s => [`${s} mph`, at(s), `${num(at(s), 0)} kcal`]) },
        insight: `Walking ${num(v.steps, 0)} steps at ${num(mph, 1)} mph burns roughly ${num(kcal, 0)} calories in total, including resting energy. Because the estimate includes resting energy, slower walks show slightly more calories for the same distance.`,
      };
    },

    'heart-rate-zones': v => {
      const errors = {};
      if (!(v.age >= 15 && v.age <= 90)) errors.age = 'Enter an age from 15 to 90.';
      if (v.resting !== null && !(v.resting >= 30 && v.resting <= 110)) errors.resting = 'Enter a resting heart rate from 30 to 110 bpm, or leave it blank.';
      if (Object.keys(errors).length) return { errors };
      const max = v.formula === 'tanaka' ? 208 - 0.7 * v.age : 220 - v.age;
      const rest = v.resting;
      const bpm = p => Math.round(rest ? rest + (max - rest) * p : max * p);
      const zones = [[1, 0.5, 0.6, 'Very light: warm-ups and recovery'], [2, 0.6, 0.7, 'Light: easy, conversational effort'], [3, 0.7, 0.8, 'Moderate: steady aerobic work'], [4, 0.8, 0.9, 'Hard: tempo and threshold efforts'], [5, 0.9, 1, 'Maximum: short, all-out intervals']];
      return {
        hero: { icon: 'heartbeat', value: `${num(max, 0)} bpm`, label: `estimated maximum heart rate (${v.formula === 'tanaka' ? '208 − 0.7 × age' : '220 − age'})` },
        rows: [
          ['Estimated max heart rate', `${num(max, 0)} bpm`],
          ...zones.map(([z, a, b]) => [`Zone ${z} (${a * 100}–${b * 100}%)`, `${bpm(a)}–${bpm(b)} bpm`, 'heart', 'copy-only']),
        ],
        zones: { title: rest ? 'Five training zones (heart rate reserve method)' : 'Five training zones', items: zones.map(([z, a, b, d]) => [`Zone ${z}`, `${bpm(a)}–${bpm(b)} bpm`, d, b]) },
        insight: `Age-based formulas estimate an average maximum for people your age; your own maximum can be noticeably higher or lower. ${rest ? 'Zones use your resting heart rate (heart rate reserve).' : 'Add a resting heart rate under Advanced options to personalize the zones.'}`,
      };
    },

    'sleep-debt': v => {
      const errors = {};
      if (!(v.target >= 4 && v.target <= 12)) errors.target = 'Enter a nightly target from 4 to 12 hours.';
      const nights = DAYS.map(d => v[`n${d}`]);
      DAYS.forEach((d, i) => { if (!(nights[i] >= 0 && nights[i] <= 16)) errors[`n${d}`] = 'Enter 0 to 16 hours.'; });
      if (Object.keys(errors).length) return { errors };
      const debt = nights.reduce((sum, h) => sum + Math.max(0, v.target - h), 0);
      const net = nights.reduce((sum, h) => sum + (v.target - h), 0);
      const avg = nights.reduce((a, b) => a + b, 0) / 7;
      const short = nights.filter(h => h < v.target).length;
      return {
        hero: { icon: 'moon', value: `${num(debt, 1)} h`, label: 'sleep debt this week' },
        rows: [
          ['Sleep debt', `${num(debt, 1)} hours`],
          ['Average sleep', `${fmtDur(avg * 60).replace(/:00$/, '')} a night (${num(avg, 1)} h)`, 'bed'],
          ['Nights under target', `${short} of 7`, 'calendar-week'],
          ['Net after longer nights', net > 0 ? `${num(net, 1)} hours short` : `${num(-net, 1)} hours over target`, 'battery-2'],
        ],
        bars: { title: `Each night against your ${num(v.target, 1)}-hour target`, highlight: 'none', max: Math.max(v.target, ...nights), target: v.target, items: DAYS.map((d, i) => [d, nights[i], `${num(nights[i], 1)} h`]) },
        insight: debt ? `You slept ${num(debt, 1)} hours less than your target this week. Regular sleep timing matters as well as total hours, so aim to close the gap gradually rather than with one long lie-in.` : 'You met your target every night this week.',
      };
    },

  };

  const ICONS = [
    [/^distance|miles|kilomet/i, 'route'], [/pace|speed/i, 'gauge'], [/calorie|kcal/i, 'flame'],
    [/lowest/i, 'trophy'], [/break-even/i, 'scale'], [/difference|compared/i, 'arrows-diff'], [/percent|rate$/i, 'percentage'],
    [/saving/i, 'discount'], [/credit/i, 'coins'], [/per class/i, 'ticket'], [/kwh|session/i, 'bolt'], [/travel/i, 'plane'],
    [/accommodation/i, 'home'], [/extras/i, 'sparkles'], [/per day/i, 'calendar'], [/per (participant|traveler|eligible|completion)/i, 'user'],
    [/total/i, 'wallet'], [/year|annual/i, 'calendar-week'], [/month/i, 'calendar'], [/fee/i, 'receipt'],
  ];
  const icon = (name, cls = 'ti') => `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#ti-${name}"></use></svg>`;
  const iconFor = label => (ICONS.find(([re]) => re.test(label)) || [0, 'chart-bar'])[1];
  const fmtBar = (unit, n) => (unit === 'count' ? num(n, 0) : money(n));

  const renderBars = bars => {
    if (!bars || bars.items.length < 2) return '';
    const vals = bars.items.map(([, n]) => n);
    const max = bars.max || Math.max(...vals, 0) || 1;
    const low = Math.min(...vals);
    const mark = bars.highlight === 'first' ? 0 : bars.highlight === 'none' || bars.unit === 'count' ? -1 : vals.indexOf(low);
    const target = bars.target ? `<span class="calc-bar-target" style="--t:${bars.target / max * 100}%" aria-hidden="true"></span>` : '';
    return `<figure class="calc-bars"><figcaption>${icon('chart-bar')} ${bars.title}</figcaption>${bars.items.map(([label, n, shown], i) => {
      const top = i === mark;
      const under = bars.target && n < bars.target;
      return `<div class="calc-bar${top ? ' is-best' : ''}${under ? ' is-under' : ''}"><span class="calc-bar-label">${label}${top && bars.highlight !== 'first' ? ` ${icon('trophy')}` : ''}</span><span class="calc-bar-track">${target}<span class="calc-bar-fill" style="--w:${Math.max(n / max * 100, n ? 3 : 0)}%"></span></span><span class="calc-bar-val">${shown ?? fmtBar(bars.unit, n)}</span></div>`;
    }).join('')}</figure>`;
  };

  // Marker on a horizontal scale, with optional labelled bands.
  const renderRange = r => {
    if (!r) return '';
    const pos = n => Math.min(100, Math.max(0, (n - r.min) / (r.max - r.min) * 100));
    return `<figure class="calc-range-viz"><figcaption>${icon('gauge')} ${r.title}</figcaption><div class="calc-scale">${(r.bands || []).map(([label, a, b], i) => `<span class="calc-band b${i}" style="left:${pos(a)}%;width:${pos(b) - pos(a)}%"><span>${label}</span></span>`).join('')}<span class="calc-marker" style="--p:${pos(r.value)}%"><span>${r.fmt(r.value)}</span></span></div><div class="calc-scale-ends"><span>${r.fmt(r.min)}</span><span>${r.fmt(r.max)}</span></div></figure>`;
  };

  // Route line from start to finish with a tick at each whole mile.
  const renderRoute = r => {
    if (!r) return '';
    const total = Math.max(1, Math.ceil(r.distance));
    const ticks = Array.from({ length: Math.min(total, 20) - 1 }, (_, i) => `<span class="calc-tick" style="left:${(i + 1) / total * 100}%"></span>`).join('');
    return `<figure class="calc-route"><figcaption>${icon('route')} Your distance</figcaption><div class="calc-route-line">${icon('walk', 'ti calc-route-start')}<span class="calc-route-track">${ticks}<span class="calc-route-fill" style="--w:${r.distance / total * 100}%"></span></span>${icon('flag', 'ti calc-route-end')}</div><div class="calc-scale-ends"><span>0 ${r.unit}</span><span>${num(r.distance, 2)} ${r.unit}</span></div></figure>`;
  };

  const renderTimeline = t => {
    if (!t) return '';
    return `<figure class="calc-timeline"><figcaption>${icon('clock')} ${t.title}</figcaption><ol>${t.items.map(([time, label, ic, on]) => `<li${on ? ' class="is-on"' : ''}>${icon(ic || 'clock')}<strong>${time}</strong><span>${label}</span></li>`).join('')}</ol></figure>`;
  };

  const renderZones = z => {
    if (!z) return '';
    return `<figure class="calc-zones"><figcaption>${icon('heartbeat')} ${z.title}</figcaption>${z.items.map(([name, range, desc, top], i) => `<div class="calc-zone z${i + 1}"><span class="calc-zone-bar" style="--w:${top * 100}%"><strong>${name}</strong><span>${range}</span></span><small>${desc}</small></div>`).join('')}</figure>`;
  };

  // Stacked fill, e.g. water from drinks and food.
  const renderFill = f => {
    if (!f) return '';
    return `<figure class="calc-fill"><figcaption>${icon('droplet')} ${f.title}</figcaption><div class="calc-fill-track">${f.parts.map(([label, n], i) => `<span class="calc-fill-part p${i}" style="--w:${n / f.max * 100}%" title="${label}: ${f.fmt(n)}"></span>`).join('')}</div><div class="calc-fill-key">${f.parts.map(([label, n], i) => `<span><i class="p${i}"></i>${label} ${f.fmt(n)}</span>`).join('')}</div></figure>`;
  };

  // Count-up animation for numeric headline figures; skipped for reduced motion.
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const countUp = el => {
    const text = el.textContent;
    const m = text.match(/^(\$?)([\d,]+(?:\.\d+)?)(.*)$/);
    if (!m || reduce) return;
    const target = Number(m[2].replace(/,/g, ''));
    const digits = (m[2].split('.')[1] || '').length;
    const start = performance.now();
    const step = t => {
      const k = Math.min((t - start) / 600, 1);
      el.textContent = `${m[1]}${(target * (1 - (1 - k) ** 3)).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${m[3]}`;
      if (k < 1) requestAnimationFrame(step); else el.textContent = text;
    };
    requestAnimationFrame(step);
  };


  // Recipe ingredient widget. Food data is a same-origin static file (USDA SR Legacy, public domain);
  // searches and recipes never leave the browser.
  let foodDb = null;
  const loadFoods = src => (foodDb ||= fetch(src).then(r => { if (!r.ok) throw new Error('data'); return r.json(); }));
  const EXAMPLE = [[173904, '1 cup'], [171267, '1 cup'], [173944, '1 small (6" to 6-7/8" long)'], [172470, '2 tbsp'], [169640, '1 tbsp']];
  const recipeWidget = (box, form) => {
    const q = box.querySelector('.recipe-search'), list = box.querySelector('.recipe-suggest'), rows = box.querySelector('.recipe-rows');
    const hidden = box.querySelector('input[type=hidden]');
    const items = [];
    const sync = () => { hidden.value = JSON.stringify(items.map(it => ({ id: it.f[0], name: it.f[1], grams: it.grams, per100: it.f[3] }))); form.dispatchEvent(new Event('input', { bubbles: true })); };
    const gramsOf = it => it.unit === 'g' ? it.qty : it.unit === 'oz' ? it.qty * window.WSCore.OZ : it.qty * it.f[4][Number(it.unit)][1];
    const render = () => {
      rows.innerHTML = '';
      items.forEach((it, i) => {
        const li = document.createElement('li'); li.className = 'recipe-row';
        const opts = [['g', 'grams'], ['oz', 'ounces'], ...it.f[4].map((p, j) => [String(j), `× ${p[0]} (${p[1]} g)`])];
        li.innerHTML = `<span class="recipe-name"></span><span class="recipe-qty"><input type="number" min="0" step="any" inputmode="decimal" aria-label="Amount"><select aria-label="Unit"></select></span><button type="button" class="recipe-del" aria-label="Remove">×</button>`;
        li.querySelector('.recipe-name').textContent = it.f[1];
        const n = li.querySelector('input'), sel = li.querySelector('select');
        opts.forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.append(o); });
        n.value = it.qty; sel.value = it.unit;
        const upd = () => { it.qty = Number(n.value) || 0; it.unit = sel.value; it.grams = gramsOf(it); sync(); };
        n.addEventListener('input', e => { e.stopPropagation(); upd(); });
        sel.addEventListener('change', e => { e.stopPropagation(); upd(); });
        li.querySelector('.recipe-del').addEventListener('click', () => { items.splice(i, 1); render(); sync(); });
        rows.append(li);
      });
    };
    const add = (f, unitLabel) => {
      const j = unitLabel ? f[4].findIndex(p => p[0] === unitLabel) : (f[4].length ? 0 : -1);
      const it = j >= 0 ? { f, qty: 1, unit: String(j) } : { f, qty: 100, unit: 'g' };
      it.grams = gramsOf(it); items.push(it); render(); sync();
    };
    const search = async () => {
      const words = q.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
      if (!words.length) { list.hidden = true; q.setAttribute('aria-expanded', 'false'); return; }
      let db;
      try { db = await loadFoods(box.dataset.src); } catch { box.querySelector('.calc-error').textContent = 'The food list could not load. Check your connection and try again.'; return; }
      const hits = db.foods.filter(f => { const d = f[1].toLowerCase(); return words.every(w => d.includes(w)); })
        .sort((a, b) => (b[1].toLowerCase().startsWith(words[0]) - a[1].toLowerCase().startsWith(words[0])) || a[1].length - b[1].length).slice(0, 12);
      list.innerHTML = '';
      hits.forEach(f => { const li = document.createElement('li'); li.role = 'option'; li.tabIndex = -1; li.textContent = f[1]; li.addEventListener('mousedown', e => { e.preventDefault(); add(f); q.value = ''; list.hidden = true; }); li.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(f); q.value = ''; list.hidden = true; q.focus(); } else if (e.key === 'ArrowDown') li.nextElementSibling?.focus(); else if (e.key === 'ArrowUp') (li.previousElementSibling || q).focus(); }); list.append(li); });
      if (!hits.length) { const li = document.createElement('li'); li.className = 'recipe-none'; li.textContent = 'No USDA match. Try a simpler word, such as "oats" or "chicken breast".'; list.append(li); }
      list.hidden = false; q.setAttribute('aria-expanded', 'true');
    };
    let t;
    q.addEventListener('input', e => { e.stopPropagation(); clearTimeout(t); t = setTimeout(search, 120); });
    q.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('[role=option]')?.focus(); } if (e.key === 'Enter') e.preventDefault(); });
    q.addEventListener('blur', () => setTimeout(() => { if (!list.contains(document.activeElement)) list.hidden = true; }, 150));
    const loadExample = async () => {
      let db; try { db = await loadFoods(box.dataset.src); } catch { box.querySelector('.calc-error').textContent = 'The food list could not load. Check your connection and try again.'; return; }
      const by = new Map(db.foods.map(f => [f[0], f]));
      items.length = 0; EXAMPLE.forEach(([id, u]) => by.has(id) && add(by.get(id), u));
      form.elements.servings.value = 2; form.dispatchEvent(new Event('input', { bubbles: true }));
    };
    loadExample();
    box.querySelector('.recipe-example').addEventListener('click', loadExample);
    form.addEventListener('reset', () => { items.length = 0; setTimeout(() => { render(); sync(); }, 0); });
  };

  // Numbers become numbers (blank is null); radios, selects and text stay strings.
  const read = form => {
    const v = {};
    [...form.elements].forEach(el => {
      if (!el.name || el.type === 'range') return;
      if (el.type === 'radio') { if (el.checked) v[el.name] = el.value; return; }
      v[el.name] = el.type === 'number' ? (el.value.trim() === '' ? null : Number(el.value)) : el.value;
    });
    return v;
  };

  // Fields shown only for one choice, e.g. data-show-if="method=measured".
  const toggleFields = (root, v) => root.querySelectorAll('[data-show-if]').forEach(el => {
    const [name, value] = el.dataset.showIf.split('=');
    el.hidden = !value.split('|').includes(String(v[name]));
  });

  const run = root => {
    const form = root.querySelector('form');
    const out = root.querySelector('.calc-results');
    root.querySelectorAll('.calc-error').forEach(e => { e.textContent = ''; });
    root.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
    const values = read(form);
    toggleFields(root, values);
    const result = calcs[root.dataset.calc](values, form);
    if (result.empty) {
      out.innerHTML = root.dataset.emptyHtml || out.innerHTML;
      root.dataset.copy = '';
      return;
    }
    if (result.errors) {
      Object.entries(result.errors).forEach(([name, message]) => {
        const err = root.querySelector(`#${root.dataset.calc}-${name}-err`);
        if (err) err.innerHTML = `${icon('alert-circle')} ${message}`;
        const field = form.elements[name];
        if (field && field.setAttribute) field.setAttribute('aria-invalid', 'true');
      });
      out.innerHTML = `<div class="calc-empty is-error">${icon('alert-circle', 'ti calc-empty-icon')}<p>Check the highlighted fields to see your estimate.</p></div>`;
      root.dataset.copy = '';
      return;
    }
    const heroRow = result.rows.find(r => r[2] === true) || result.rows[0];
    const hero = result.hero || { icon: iconFor(heroRow[0]), value: heroRow[1], label: heroRow[0] };
    const rest = result.rows.filter(r => r !== (result.hero ? result.rows[0] : heroRow));
    const copy = result.rows.map(([k, val]) => `${k}: ${val}`).join('\n');
    const changed = root.dataset.copy !== copy;
    out.innerHTML = `<div class="calc-hero">${icon(hero.icon, 'ti calc-hero-icon')}<div><span class="calc-hero-val">${hero.value}</span><span class="calc-hero-label">${hero.label}</span></div></div>
      ${result.insight ? `<p class="calc-insight">${icon('bulb')}<span>${result.insight}</span></p>` : ''}
      ${renderBars(result.bars)}${renderRange(result.range)}${renderRoute(result.route)}${renderTimeline(result.timeline)}${renderZones(result.zones)}${renderFill(result.fill)}
      <dl class="calc-tiles">${rest.filter(r => r[3] !== 'copy-only').map(([k, val, ic]) => `<div class="calc-tile">${icon(typeof ic === 'string' ? ic : iconFor(k))}<dt>${k}</dt><dd>${val}</dd></div>`).join('')}</dl>${result.note ? `<p class="calc-note">${icon('info-circle')} ${result.note}</p>` : ''}`;
    const grow = () => out.querySelectorAll('.calc-bar-fill, .calc-route-fill, .calc-zone-bar, .calc-fill-part').forEach(b => b.classList.add('is-in'));
    if (changed) { countUp(out.querySelector('.calc-hero-val')); requestAnimationFrame(grow); } else grow();
    root.dataset.copy = copy;
  };

  document.querySelectorAll('[data-calc]').forEach(root => {
    const form = root.querySelector('form');
    const btn = root.querySelector('.calc-btn');
    form.addEventListener('submit', e => {
      e.preventDefault();
      run(root);
      btn.classList.add('is-done');
      setTimeout(() => btn.classList.remove('is-done'), 900);
    });
    form.addEventListener('change', () => run(root));
    // Live updates while typing or dragging; sliders and number boxes stay in sync.
    let timer;
    form.addEventListener('input', e => {
      const t = e.target;
      if (t.classList.contains('calc-range')) form.elements[t.dataset.for].value = t.value;
      else if (t.name) { const r = form.querySelector(`.calc-range[data-for="${t.name}"]`); if (r && t.value !== '') r.value = t.value; }
      clearTimeout(timer);
      timer = setTimeout(() => run(root), 150);
    });
    // Steppers nudge the number box by its step, within its min and max.
    root.querySelectorAll('.calc-step').forEach(b => b.addEventListener('click', () => {
      const input = b.parentElement.querySelector('input[type=number]');
      const step = Number(input.step) || 1;
      let next = (Number(input.value) || 0) + step * Number(b.dataset.step);
      if (input.min !== '') next = Math.max(Number(input.min), next);
      if (input.max !== '') next = Math.min(Number(input.max), next);
      input.value = Number(next.toFixed(4));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    root.dataset.emptyHtml = root.querySelector('.calc-results').innerHTML;
    root.querySelectorAll('[data-recipe]').forEach(box => recipeWidget(box, form));
    // Fill relative example dates (local calendar day) when empty.
    const fillDates = () => form.querySelectorAll('input[type=date][data-offset]').forEach(d => {
      if (d.value) return;
      const t = new Date(); t.setDate(t.getDate() + Number(d.dataset.offset));
      d.value = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    });
    fillDates();
    form.addEventListener('reset', () => setTimeout(() => {
      fillDates();
      form.querySelectorAll('.calc-range').forEach(r => { r.value = form.elements[r.dataset.for].value || r.min; });
      run(root);
    }, 0));
    root.querySelector('[data-copy]').addEventListener('click', async () => {
      const status = root.querySelector('.calc-status');
      try {
        await navigator.clipboard.writeText(`${root.querySelector('.calc-title').textContent}\n${root.dataset.copy || ''}`);
        status.textContent = 'Copied';
      } catch {
        status.textContent = 'Copy is not available in this browser';
      }
      setTimeout(() => { status.textContent = ''; }, 2500);
    });
    run(root);
  });
})();
