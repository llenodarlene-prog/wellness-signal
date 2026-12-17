// MCP calculators (mcp/calculators.php) must give the same numbers as the website's
// formulas (assets/js/calc-core.js) on the same inputs. Run: node tests/mcp-calculators.test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = { globalThis: {} };
vm.runInNewContext(readFileSync('assets/js/calc-core.js', 'utf8'), ctx);
const C = ctx.WSCore || ctx.globalThis.WSCore;

const php = (id, o) => JSON.parse(execFileSync('php', ['-r', `$c = require 'mcp/calculators.php'; $in = json_decode(stream_get_contents(STDIN), true); try { echo json_encode(($c[$in['id']]['run'])($in['o'])); } catch (Throwable $e) { echo json_encode(['error' => $e->getMessage()]); }`], { input: JSON.stringify({ id, o }), encoding: 'utf8' }));
let n = 0;
const near = (a, b, label) => { n++; if (!(a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)))) throw new Error(`${label}: PHP ${a} != JS ${b}`); };
const same = (a, b, label) => { n++; if (a !== b) throw new Error(`${label}: PHP ${a} != JS ${b}`); };
const rejects = (id, o) => { n++; if (!php(id, o).error) throw new Error(`${id} should reject ${JSON.stringify(o)}`); };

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
// Every calculator id in calculators.php is a real calculator on the site.
const ids = JSON.parse(execFileSync('php', ['-r', `echo json_encode(array_keys(require 'mcp/calculators.php'));`], { encoding: 'utf8' }));
const { readdirSync } = await import('node:fs');
const siteCalcs = new Set(readdirSync('content/tools').map(f => (readFileSync(`content/tools/${f}`, 'utf8').match(/^calc: (.+)$/m) || [])[1]));
for (const id of ids) { n++; if (!siteCalcs.has(id)) throw new Error(`calculators.php has ${id}, which is not a site calculator`); }
console.log(`MCP calculator tests passed (${ids.length} calculators, ${n} checks).`);
