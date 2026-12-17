<?php
// Wellness Signal calculators for the MCP server's run_calculator tool. Each entry mirrors the
// website version in assets/js/calc-core.js and assets/js/calculators.js (same formulas, same
// input limits); tests/mcp-calculators.test.mjs runs both on the same inputs and fails if any
// number differs. Inputs use metric units unless a label says otherwise.
declare(strict_types=1);

$bad = fn(string $m) => throw new InvalidArgumentException($m);
$mifflin = fn(array $o): float => 10 * $o['weight_kg'] + 6.25 * $o['height_cm'] - 5 * $o['age'] + ($o['sex'] === 'female' ? -161 : 5);
$PAL = ['sedentary' => [1.4, 1.69, 1.53], 'active' => [1.7, 1.99, 1.76], 'vigorous' => [2.0, 2.4, 2.25]];
$sex = ['choices' => ['female', 'male']];

return [
  'bmi' => [
    'name' => 'BMI Calculator', 'url' => '/bmi-calculator/',
    'summary' => 'adult BMI (ages 20+), CDC category and healthy weight range for a height',
    'inputs' => ['weight_kg' => [10, 400, 'weight kg'], 'height_cm' => [91, 244, 'height cm']],
    'run' => function (array $o) use ($bad): array {
      $m = $o['height_cm'] / 100; $b = $o['weight_kg'] / ($m * $m);
      if ($b < 8 || $b > 120) $bad('Check height and weight: BMI must be between 8 and 120.');
      $cat = $b < 18.5 ? 'Underweight' : ($b < 25 ? 'Healthy weight' : ($b < 30 ? 'Overweight' : ($b < 35 ? 'Obesity, class 1' : ($b < 40 ? 'Obesity, class 2' : 'Obesity, class 3'))));
      return ['bmi' => $b, 'category' => $cat, 'healthy_min_kg' => 18.5 * $m * $m, 'healthy_max_kg' => 24.9 * $m * $m];
    },
  ],
  'bmr' => [
    'name' => 'BMR Calculator', 'url' => '/bmr-calculator/',
    'summary' => 'basal metabolic rate in kcal/day (Mifflin-St Jeor)',
    'inputs' => ['sex' => [0, 0, 'female or male'] + $sex, 'age' => [18, 100, 'age years'], 'weight_kg' => [25, 350, 'weight kg'], 'height_cm' => [100, 250, 'height cm']],
    'run' => fn(array $o): array => ['bmr_kcal_day' => $mifflin($o), 'per_hour_kcal' => $mifflin($o) / 24],
  ],
  'tdee' => [
    'name' => 'TDEE Calculator', 'url' => '/tdee-calculator/',
    'summary' => 'total daily energy expenditure from BMR and FAO/WHO activity level',
    'inputs' => ['sex' => [0, 0, 'female or male'] + $sex, 'age' => [18, 100, 'age years'], 'weight_kg' => [25, 350, 'weight kg'], 'height_cm' => [100, 250, 'height cm'],
      'activity' => [0, 0, 'sedentary, active or vigorous', 'choices' => ['sedentary', 'active', 'vigorous']]],
    'run' => function (array $o) use ($mifflin, $PAL): array {
      $bmr = $mifflin($o); [$lo, $hi, $t] = $PAL[$o['activity']];
      return ['tdee_kcal_day' => $bmr * $t, 'range_low' => $bmr * $lo, 'range_high' => $bmr * $hi, 'bmr_kcal_day' => $bmr, 'activity_factor' => $t];
    },
  ],
  'calorie-deficit' => [
    'name' => 'Calorie Deficit Calculator', 'url' => '/calorie-deficit-calculator/',
    'summary' => 'daily calorie target from maintenance calories minus a deficit (arithmetic, not a weight-loss prediction)',
    'inputs' => ['maintenance_kcal' => [800, 10000, 'maintenance kcal/day'], 'deficit_kcal' => [0, 10000, 'daily deficit kcal']],
    'run' => function (array $o) use ($bad): array {
      if ($o['deficit_kcal'] >= $o['maintenance_kcal']) $bad('The deficit must be smaller than maintenance calories.');
      $t = $o['maintenance_kcal'] - $o['deficit_kcal'];
      return ['target_kcal_day' => $t, 'weekly_deficit_kcal' => $o['deficit_kcal'] * 7, 'very_low_calorie' => $t <= 800];
    },
  ],
  'macro' => [
    'name' => 'Macro Calculator', 'url' => '/macro-calculator/',
    'summary' => 'grams of protein, carbohydrate and fat from daily calories and percentages that total 100',
    'inputs' => ['kcal' => [500, 10000, 'daily kcal'], 'protein_pct' => [0, 100, 'protein %'], 'carbs_pct' => [0, 100, 'carbohydrate %'], 'fat_pct' => [0, 100, 'fat %']],
    'run' => function (array $o) use ($bad): array {
      if (abs($o['protein_pct'] + $o['carbs_pct'] + $o['fat_pct'] - 100) > 0.01) $bad('Percentages must total 100.');
      $p = $o['kcal'] * $o['protein_pct'] / 100 / 4; $c = $o['kcal'] * $o['carbs_pct'] / 100 / 4; $f = $o['kcal'] * $o['fat_pct'] / 100 / 9;
      $out = ($o['protein_pct'] < 10 || $o['protein_pct'] > 35) || ($o['carbs_pct'] < 45 || $o['carbs_pct'] > 65) || ($o['fat_pct'] < 20 || $o['fat_pct'] > 35);
      return ['protein_g' => $p, 'carbs_g' => $c, 'fat_g' => $f, 'outside_amdr' => $out];
    },
  ],
  'protein' => [
    'name' => 'Protein Calculator', 'url' => '/protein-calculator/',
    'summary' => 'daily protein in grams for the adult RDA (0.8 g/kg) or exercising adults (1.4 to 2.0 g/kg, ISSN)',
    'inputs' => ['weight_kg' => [25, 350, 'weight kg'], 'scenario' => [0, 0, 'rda or exercise', 'choices' => ['rda', 'exercise']]],
    'run' => function (array $o): array {
      [$lo, $hi] = $o['scenario'] === 'rda' ? [0.8, 0.8] : [1.4, 2.0];
      return ['protein_low_g' => $o['weight_kg'] * $lo, 'protein_high_g' => $o['weight_kg'] * $hi, 'rda_g' => $o['weight_kg'] * 0.8];
    },
  ],
  'lean-body-mass' => [
    'name' => 'Lean Body Mass Calculator', 'url' => '/lean-body-mass-calculator/',
    'summary' => 'lean and fat mass from body weight and a known body fat percentage',
    'inputs' => ['weight_kg' => [1, 400, 'weight kg'], 'body_fat_pct' => [2, 70, 'body fat %']],
    'run' => fn(array $o): array => ['lean_kg' => $o['weight_kg'] * (1 - $o['body_fat_pct'] / 100), 'fat_kg' => $o['weight_kg'] * $o['body_fat_pct'] / 100],
  ],
  'waist-hip' => [
    'name' => 'Waist-to-Hip Ratio Calculator', 'url' => '/waist-to-hip-ratio-calculator/',
    'summary' => 'waist-to-hip ratio and the WHO 2008 cut-off (0.90 men, 0.85 women)',
    'inputs' => ['sex' => [0, 0, 'female or male'] + $sex, 'waist' => [1, 500, 'waist (any unit)'], 'hip' => [1, 500, 'hip (same unit)']],
    'run' => function (array $o) use ($bad): array {
      $r = $o['waist'] / $o['hip']; if ($r < 0.5 || $r > 1.5) $bad('Check that waist and hips use the same unit.');
      $cut = $o['sex'] === 'male' ? 0.90 : 0.85;
      return ['ratio' => $r, 'who_cutoff' => $cut, 'substantially_increased_risk' => $r >= $cut];
    },
  ],
  'waist-height' => [
    'name' => 'Waist-to-Height Ratio Calculator', 'url' => '/waist-to-height-ratio-calculator/',
    'summary' => 'waist-to-height ratio and NICE band (healthy under 0.5)',
    'inputs' => ['waist' => [1, 500, 'waist (any unit)'], 'height' => [1, 500, 'height (same unit)']],
    'run' => function (array $o) use ($bad): array {
      $r = $o['waist'] / $o['height']; if ($r < 0.2 || $r > 1.2) $bad('Check that waist and height use the same unit.');
      $band = $r < 0.4 ? 'Below the NICE healthy band' : ($r < 0.5 ? 'Healthy' : ($r < 0.6 ? 'Increased health risk' : 'High health risk'));
      return ['ratio' => $r, 'nice_band' => $band, 'waist_for_0_5' => $o['height'] / 2];
    },
  ],
  'navy-body-fat' => [
    'name' => 'Navy Body Fat Calculator', 'url' => '/navy-body-fat-calculator/',
    'summary' => 'body fat % from US Navy circumference equations (Hodgdon & Beckett); hip required for women',
    'inputs' => ['sex' => [0, 0, 'female or male'] + $sex, 'height_cm' => [121.92, 228.6, 'height cm'], 'neck_cm' => [1, 200, 'neck cm'], 'waist_cm' => [1, 300, 'waist cm'], 'hip_cm' => [0, 300, 'hip cm (women)', 'default' => 0]],
    'run' => function (array $o) use ($bad): array {
      $in = fn($cm) => $cm / 2.54; $h = $in($o['height_cm']); $n = $in($o['neck_cm']); $w = $in($o['waist_cm']); $hp = $in($o['hip_cm'] ?? 0);
      if ($o['sex'] === 'female') {
        if (!($hp > 0)) $bad('hip_cm is required for women.');
        $x = $w + $hp - $n; if (!($x > 0)) $bad('waist + hip must exceed neck.');
        $bf = 163.205 * log10($x) - 97.684 * log10($h) - 78.387;
      } else {
        $x = $w - $n; if (!($x > 0)) $bad('Waist must be larger than neck for this equation.');
        $bf = 86.010 * log10($x) - 70.041 * log10($h) + 36.76;
      }
      if (!($bf > 2 && $bf < 65)) $bad('These measurements give an implausible result. Recheck each one.');
      return ['body_fat_pct' => $bf];
    },
  ],
  'weight-loss-percentage' => [
    'name' => 'Weight Loss Percentage Calculator', 'url' => '/weight-loss-percentage-calculator/',
    'summary' => 'percent change between a starting and current weight (same unit)',
    'inputs' => ['start' => [1, 1000, 'starting weight'], 'current' => [1, 1000, 'current weight (same unit)']],
    'run' => function (array $o) use ($bad): array {
      if ($o['current'] > $o['start'] * 3 || $o['current'] < $o['start'] / 3) $bad('Check both weights use the same unit.');
      return ['percent_change' => ($o['current'] - $o['start']) / $o['start'] * 100, 'amount_lost' => $o['start'] - $o['current']];
    },
  ],
  'fiber' => [
    'name' => 'Fiber Calculator', 'url' => '/fiber-calculator/',
    'summary' => 'adult fiber Adequate Intake and 14 g per 1,000 kcal target',
    'inputs' => ['sex' => [0, 0, 'female or male'] + $sex, 'age_group' => [0, 0, '19-50 or 51+', 'choices' => ['19-50', '51+']], 'kcal' => [800, 6000, 'daily kcal', 'default' => 2000]],
    'run' => function (array $o): array {
      $ai = ['female' => ['19-50' => 25, '51+' => 21], 'male' => ['19-50' => 38, '51+' => 30]][$o['sex']][$o['age_group']];
      return ['adequate_intake_g' => $ai, 'by_calories_g' => 14 * $o['kcal'] / 1000];
    },
  ],
];
