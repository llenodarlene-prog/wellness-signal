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

$pandolf = fn(float $W, float $L, float $V, float $G, float $eta): float => 1.5 * $W + 2.0 * ($W + $L) * ($L / $W) ** 2 + $eta * ($W + $L) * (1.5 * $V * $V + 0.35 * $V * $G);
$race = function (float $fin, float $D): array {
  $at = $D > 30000 ? [5000, 10000, 15000, 20000, 21097.5, 25000, 30000, 35000, 40000] : [5000, 10000, 15000, 20000];
  $splits = []; foreach ($at as $m) $splits[$m == 21097.5 ? 'halfway' : ($m / 1000) . 'k'] = $fin * $m / $D;
  return ['seconds_per_mile' => $fin / ($D / 1609.344), 'seconds_per_km' => $fin / ($D / 1000), 'speed_mph' => $D / 1609.344 / ($fin / 3600), 'split_seconds' => $splits];
};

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
  'vo2-max' => [
    'name' => 'VO2 Max Calculator', 'url' => '/vo2-max-calculator/',
    'summary' => 'estimated VO2 max (mL/kg/min) from the distance run in the 12-minute Cooper test',
    'inputs' => ['distance_m' => [800, 5500, 'meters covered in 12 minutes']],
    'run' => fn(array $o): array => ['vo2_max' => ($o['distance_m'] - 504.9) / 44.73, 'distance_mi' => $o['distance_m'] / 1609.344],
  ],
  'caffeine-intake' => [
    'name' => 'Caffeine Intake Calculator', 'url' => '/caffeine-intake-calculator/',
    'summary' => 'caffeine range in mg from 12 oz servings (USDA values) plus label amounts, against the FDA 400 mg reference',
    'inputs' => ['coffee' => [0, 50, '12 oz brewed coffee', 'default' => 0], 'black_tea' => [0, 50, '12 oz black tea', 'default' => 0], 'green_tea' => [0, 50, '12 oz green tea', 'default' => 0],
      'soda' => [0, 50, '12 oz caffeinated soda', 'default' => 0], 'energy' => [0, 50, '12 oz energy drink', 'default' => 0], 'extra_mg' => [0, 5000, 'mg from labels', 'default' => 0]],
    'run' => function (array $o) use ($bad): array {
      $mg = ['coffee' => [113, 247], 'black_tea' => [71, 71], 'green_tea' => [37, 37], 'soda' => [23, 83], 'energy' => [41, 246]];
      $lo = $hi = $o['extra_mg'];
      foreach ($mg as $k => [$a, $b]) { $lo += $a * $o[$k]; $hi += $b * $o[$k]; }
      if ($hi <= 0) $bad('Add at least one drink or a label amount.');
      return ['caffeine_low_mg' => $lo, 'caffeine_high_mg' => $hi, 'over_400_mg' => $hi > 400];
    },
  ],
  'caffeine-half-life' => [
    'name' => 'Caffeine Half-Life Calculator', 'url' => '/caffeine-half-life-calculator/',
    'summary' => 'caffeine left in the body after a number of hours, from the dose and a half-life (typically about 5 hours)',
    'inputs' => ['dose_mg' => [1, 5000, 'dose mg'], 'hours' => [0, 72, 'hours since'], 'half_life_h' => [1, 15, 'half-life hours', 'default' => 5]],
    'run' => fn(array $o): array => ['remaining_mg' => $o['dose_mg'] * 0.5 ** ($o['hours'] / $o['half_life_h']),
      'hours_to_50_mg' => $o['dose_mg'] > 50 ? $o['half_life_h'] * log($o['dose_mg'] / 50, 2) : 0],
  ],
  'walking-time' => [
    'name' => 'Walking Time Calculator', 'url' => '/walking-time-calculator/',
    'summary' => 'minutes to walk a distance at a given speed, plus break minutes',
    'inputs' => ['distance_km' => [0.01, 1000, 'distance km'], 'speed_kmh' => [0.5, 12, 'speed km/h', 'default' => 5], 'break_min' => [0, 1440, 'break minutes', 'default' => 0]],
    'run' => fn(array $o): array => ['minutes' => $o['distance_km'] / $o['speed_kmh'] * 60 + $o['break_min']],
  ],
  'swim-pace' => [
    'name' => 'Swim Pace Calculator', 'url' => '/swim-pace-calculator/',
    'summary' => 'swim pace per 100 m and per 100 yd from a time and distance',
    'inputs' => ['distance_m' => [1, 100000, 'distance meters'], 'time_seconds' => [1, 172800, 'time seconds']],
    'run' => function (array $o) use ($bad): array {
      $pm = $o['time_seconds'] / $o['distance_m'] * 100;
      if ($pm < 40 || $pm > 600) $bad('Check the time and distance: that pace is outside the usual range.');
      return ['seconds_per_100m' => $pm, 'seconds_per_100yd' => $o['time_seconds'] / ($o['distance_m'] / 0.9144) * 100];
    },
  ],
  'mets' => [
    'name' => 'METs Calculator', 'url' => '/mets-calculator/',
    'summary' => 'MET-minutes, intensity band and optional calories (MET x kg x hours)',
    'inputs' => ['met' => [1, 25, 'MET value'], 'minutes' => [0.1, 1440, 'minutes'], 'weight_kg' => [0, 400, 'weight kg (optional)', 'default' => 0]],
    'run' => function (array $o): array {
      $r = ['met_minutes' => $o['met'] * $o['minutes'], 'intensity' => $o['met'] < 3 ? 'light' : ($o['met'] < 6 ? 'moderate' : 'vigorous')];
      if ($o['weight_kg'] > 0) $r['kcal'] = $o['met'] * $o['weight_kg'] * $o['minutes'] / 60;
      return $r;
    },
  ],
  'hiking-time' => [
    'name' => 'Hiking Time Calculator', 'url' => '/hiking-time-calculator/',
    'summary' => "hiking time by Naismith's rule: distance at a base pace plus 1 hour per 600 m of ascent, plus breaks",
    'inputs' => ['distance_km' => [0.01, 500, 'distance km'], 'ascent_m' => [0, 20000, 'elevation gain m', 'default' => 0], 'pace_kmh' => [1, 8, 'base pace km/h', 'default' => 5], 'break_min' => [0, 1440, 'break minutes', 'default' => 0]],
    'run' => function (array $o): array {
      $flat = $o['distance_km'] / $o['pace_kmh'] * 60; $climb = $o['ascent_m'] / 600 * 60;
      return ['minutes' => $flat + $climb + $o['break_min'], 'flat_minutes' => $flat, 'climb_minutes' => $climb];
    },
  ],
  'heart-rate-recovery' => [
    'name' => 'Heart Rate Recovery Calculator', 'url' => '/heart-rate-recovery-calculator/',
    'summary' => 'one-minute heart rate recovery and whether it is at or under the 12 bpm research cut-off',
    'inputs' => ['peak_bpm' => [60, 230, 'peak bpm'], 'after_bpm' => [40, 230, 'bpm one minute after stopping']],
    'run' => function (array $o) use ($bad): array {
      $r = $o['peak_bpm'] - $o['after_bpm'];
      if ($r < 0) $bad('The one-minute heart rate is higher than the peak. Check the readings.');
      return ['recovery_bpm' => $r, 'at_or_below_12' => $r <= 12];
    },
  ],
  'sleep-efficiency' => [
    'name' => 'Sleep Efficiency Calculator', 'url' => '/sleep-efficiency-calculator/',
    'summary' => 'sleep efficiency % (time asleep / time in bed) against the NSF 85% marker',
    'inputs' => ['time_in_bed_min' => [60, 1440, 'minutes in bed'], 'latency_min' => [0, 1440, 'minutes to fall asleep', 'default' => 0],
      'waso_min' => [0, 1440, 'minutes awake after falling asleep', 'default' => 0], 'early_min' => [0, 1440, 'minutes awake before getting up', 'default' => 0]],
    'run' => function (array $o) use ($bad): array {
      $awake = $o['latency_min'] + $o['waso_min'] + $o['early_min'];
      if ($awake >= $o['time_in_bed_min']) $bad('Time awake is longer than time in bed.');
      $se = ($o['time_in_bed_min'] - $awake) / $o['time_in_bed_min'] * 100;
      return ['sleep_efficiency_pct' => $se, 'minutes_asleep' => $o['time_in_bed_min'] - $awake, 'meets_nsf_85' => $se >= 85];
    },
  ],
  'ftp' => [
    'name' => 'Cycling FTP Calculator', 'url' => '/ftp-calculator/',
    'summary' => 'functional threshold power from a 20-minute test (classic 95% or a level factor), optional W/kg',
    'inputs' => ['watts_20min' => [50, 2500, '20-minute average watts'], 'level' => [0, 0, 'level', 'choices' => ['classic', 'recreational', 'trained', 'wellTrained', 'professional'], 'default' => 'classic'],
      'weight_kg' => [0, 400, 'weight kg (optional)', 'default' => 0]],
    'run' => function (array $o): array {
      $f = ['classic' => 0.95, 'professional' => 0.96, 'wellTrained' => 0.95, 'trained' => 0.92, 'recreational' => 0.88][$o['level']];
      $r = ['ftp_watts' => $o['watts_20min'] * $f, 'factor' => $f];
      if ($o['weight_kg'] > 0) $r['watts_per_kg'] = $r['ftp_watts'] / $o['weight_kg'];
      return $r;
    },
  ],
  'safe-listening' => [
    'name' => 'Safe Listening Time Calculator', 'url' => '/safe-listening-calculator/',
    'summary' => 'weekly safe listening time at a sound level (WHO/ITU: 80 dB adults, 75 dB children for 40 h, halving every 3 dB)',
    'inputs' => ['db' => [60, 110, 'sound level dB'], 'mode' => [0, 0, 'adult or child', 'choices' => ['adult', 'child'], 'default' => 'adult'], 'hours_per_week' => [0, 168, 'listening hours a week (optional)', 'default' => 0]],
    'run' => function (array $o): array {
      $safe = 40 / 2 ** (($o['db'] - ($o['mode'] === 'child' ? 75 : 80)) / 3);
      $r = ['safe_hours_per_week' => $safe, 'safe_hours_per_day' => $safe / 7];
      if ($o['hours_per_week'] > 0) $r['weekly_dose_pct'] = $o['hours_per_week'] / $safe * 100;
      return $r;
    },
  ],
  'swimming-laps' => [
    'name' => 'Swimming Lap Calculator', 'url' => '/swimming-lap-calculator/',
    'summary' => 'pool lengths needed to swim a distance in a 25 yd, 25 m or 50 m pool',
    'inputs' => ['distance_m' => [1, 100000, 'distance meters'], 'pool' => [0, 0, 'pool', 'choices' => ['25yd', '25m', '50m']]],
    'run' => function (array $o): array {
      $L = $o['distance_m'] / ['25yd' => 25 * 0.9144, '25m' => 25, '50m' => 50][$o['pool']];
      return ['lengths' => $L, 'round_trips' => $L / 2];
    },
  ],
  'marathon-pace' => [
    'name' => 'Marathon Pace Calculator', 'url' => '/marathon-pace-calculator/',
    'summary' => 'even pace per mile and per km and 5K splits for a marathon goal time',
    'inputs' => ['finish_seconds' => [7200, 36000, 'goal time in seconds (2:00:00 to 10:00:00)']],
    'run' => fn(array $o): array => $race($o['finish_seconds'], 42195),
  ],
  'half-marathon-pace' => [
    'name' => 'Half Marathon Pace Calculator', 'url' => '/half-marathon-pace-calculator/',
    'summary' => 'even pace per mile and per km and 5K splits for a half marathon goal time',
    'inputs' => ['finish_seconds' => [3420, 18000, 'goal time in seconds (0:57:00 to 5:00:00)']],
    'run' => fn(array $o): array => $race($o['finish_seconds'], 21097.5),
  ],
  'running-pace' => [
    'name' => 'Running Pace Calculator', 'url' => '/running-pace-calculator/',
    'summary' => 'pace per km and per mile, speed, and 5K, 10K, half and full marathon times at that pace',
    'inputs' => ['distance_km' => [0.01, 1000, 'distance km'], 'time_seconds' => [1, 864000, 'time seconds']],
    'run' => function (array $o): array {
      $mi = $o['distance_km'] / 1.609344; $perMi = $o['time_seconds'] / $mi; $perKm = $perMi / 1.609344;
      return ['seconds_per_km' => $perKm, 'seconds_per_mile' => $perMi, 'speed_kmh' => 3600 / $perKm,
        'projected_seconds' => ['5k' => $perMi * 5 / 1.609344, '10k' => $perMi * 10 / 1.609344, 'half_marathon' => $perMi * 13.1094, 'marathon' => $perMi * 26.2188]];
    },
  ],
  'one-rep-max' => [
    'name' => '1 Rep Max Calculator', 'url' => '/one-rep-max-calculator/',
    'summary' => 'estimated one-rep max from a set of 1 to 15 reps (Epley, Brzycki, or their average); any weight unit',
    'inputs' => ['lift' => [0.1, 2000, 'weight lifted (any unit)'], 'reps' => [1, 15, 'reps', 'integer' => true], 'formula' => [0, 0, 'formula', 'choices' => ['average', 'epley', 'brzycki'], 'default' => 'average']],
    'run' => function (array $o): array {
      $w = $o['lift']; $r = $o['reps'];
      $e = $r == 1 ? $w : $w * (1 + $r / 30); $b = $r == 1 ? $w : $w * 36 / (37 - $r); $f = ['epley' => $e, 'brzycki' => $b, 'average' => ($e + $b) / 2];
      return ['one_rep_max' => $f[$o['formula']], 'epley' => $e, 'brzycki' => $b];
    },
  ],
  'heart-rate-zones' => [
    'name' => 'Heart Rate Zone Calculator', 'url' => '/heart-rate-zone-calculator/',
    'summary' => 'max heart rate (Tanaka 208 - 0.7 x age or 220 - age) and five zones; uses heart rate reserve when resting HR is given',
    'inputs' => ['age' => [15, 90, 'age years'], 'formula' => [0, 0, 'formula', 'choices' => ['tanaka', 'classic'], 'default' => 'tanaka'], 'resting_bpm' => [0, 110, 'resting bpm (optional, 30-110)', 'default' => 0]],
    'run' => function (array $o) use ($bad): array {
      $rest = $o['resting_bpm']; if ($rest > 0 && $rest < 30) $bad('Enter a resting heart rate from 30 to 110 bpm, or leave it out.');
      $max = $o['formula'] === 'tanaka' ? 208 - 0.7 * $o['age'] : 220 - $o['age'];
      $bpm = fn($p) => (int) round($rest ? $rest + ($max - $rest) * $p : $max * $p);
      $zones = []; foreach ([[1, 0.5, 0.6], [2, 0.6, 0.7], [3, 0.7, 0.8], [4, 0.8, 0.9], [5, 0.9, 1]] as [$z, $a, $b]) $zones["zone_$z"] = [$bpm($a), $bpm($b)];
      return ['max_hr_bpm' => $max, 'method' => $rest ? 'heart rate reserve' : 'percent of max', 'zones_bpm' => $zones];
    },
  ],
  'power-zones' => [
    'name' => 'Cycling Power Zone Calculator', 'url' => '/power-zone-calculator/',
    'summary' => 'Coggan seven power zones in watts from FTP',
    'inputs' => ['ftp_watts' => [50, 2500, 'FTP watts']],
    'run' => function (array $o): array {
      $w = fn($p) => (int) round($o['ftp_watts'] * $p / 100); $z = [];
      foreach ([[1, 'Active recovery', null, 55], [2, 'Endurance', 56, 75], [3, 'Tempo', 76, 90], [4, 'Lactate threshold', 91, 105], [5, 'VO2 max', 106, 120], [6, 'Anaerobic capacity', 121, null], [7, 'Neuromuscular power', null, null]] as [$n, $name, $lo, $hi])
        $z[] = ['zone' => $n, 'name' => $name, 'low_watts' => $lo === null ? null : $w($lo), 'high_watts' => $hi === null ? null : $w($hi)];
      return ['zones' => $z];
    },
  ],
  'steps-to-miles' => [
    'name' => 'Steps to Miles Calculator', 'url' => '/steps-to-miles-calculator/',
    'summary' => 'distance from steps using a measured step length, or about 41.4% of height',
    'inputs' => ['steps' => [1, 1000000, 'steps'], 'height_cm' => [0, 250, 'height cm (if no step length)', 'default' => 0], 'step_length_cm' => [0, 200, 'measured step length cm (optional)', 'default' => 0]],
    'run' => function (array $o) use ($bad): array {
      $in = $o['step_length_cm'] > 0 ? $o['step_length_cm'] / 2.54 : $o['height_cm'] / 2.54 * 0.414;
      if (!($in > 0)) $bad('Give height_cm or step_length_cm.');
      $mi = $o['steps'] * $in / 63360;
      return ['miles' => $mi, 'km' => $mi * 1.609344, 'step_length_cm' => $in * 2.54, 'steps_per_mile' => 63360 / $in, 'steps_per_km' => 100000 / ($in * 2.54)];
    },
  ],
  'net-carb' => [
    'name' => 'Net Carb Calculator', 'url' => '/net-carb-calculator/',
    'summary' => 'net carbs from a US label (total minus fiber) or EU/UK label (fiber already excluded), optionally minus sugar alcohols',
    'inputs' => ['label' => [0, 0, 'us or eu', 'choices' => ['us', 'eu'], 'default' => 'us'], 'carbs_g' => [0, 1000, 'carbohydrate g'], 'fiber_g' => [0, 1000, 'fiber g (US labels)', 'default' => 0],
      'polyols_g' => [0, 1000, 'sugar alcohols g', 'default' => 0], 'subtract_polyols' => [0, 0, 'yes or no', 'choices' => ['yes', 'no'], 'default' => 'yes']],
    'run' => function (array $o) use ($bad): array {
      $us = $o['label'] === 'us'; $fib = $us ? $o['fiber_g'] : 0; $sub = $o['subtract_polyols'] === 'yes';
      if ($us && $fib + ($sub ? $o['polyols_g'] : 0) > $o['carbs_g'] + 0.5) $bad('On a US label, fiber and sugar alcohols are part of total carbohydrate, so they cannot exceed it.');
      return ['net_carbs_g' => max(0, $o['carbs_g'] - $fib - ($sub ? $o['polyols_g'] : 0))];
    },
  ],
  'water-intake' => [
    'name' => 'Water Intake Calculator', 'url' => '/water-intake-calculator/',
    'summary' => 'National Academies total water Adequate Intake for adults 19+ (drinks and food), with the typical 80/20 split',
    'inputs' => ['group' => [0, 0, 'women or men', 'choices' => ['women', 'men']]],
    'run' => function (array $o): array {
      $t = ['women' => 2.7, 'men' => 3.7][$o['group']];
      return ['total_liters' => $t, 'from_drinks_liters' => $t * 0.8, 'from_food_liters' => $t * 0.2, 'from_drinks_oz' => $t * 0.8 * 33.814,
        'exercise_and_heat' => 'Needs rise with sweating; no fixed amount is added.'];
    },
  ],
  'weighted-vest' => [
    'name' => 'Weighted Vest Calculator', 'url' => '/weighted-vest-calculator/',
    'summary' => 'vest weight as a share of body weight and walking calories with and without it (Pandolf equation)',
    'inputs' => ['weight_kg' => [20, 400, 'body weight kg'], 'vest_pct' => [1, 20, 'vest % of body weight', 'default' => 10], 'speed_kmh' => [1.6, 7.24, 'speed km/h', 'default' => 4.8],
      'grade_pct' => [0, 15, 'incline %', 'default' => 0], 'minutes' => [1, 1440, 'minutes']],
    'run' => function (array $o) use ($pandolf): array {
      $W = $o['weight_kg']; $L = $W * $o['vest_pct'] / 100; $V = $o['speed_kmh'] / 3.6;
      $k = $pandolf($W, $L, $V, $o['grade_pct'], 1) * 3600 / 4184 * $o['minutes'] / 60; $k0 = $pandolf($W, 0, $V, $o['grade_pct'], 1) * 3600 / 4184 * $o['minutes'] / 60;
      return ['vest_kg' => $L, 'kcal_with_vest' => $k, 'kcal_without' => $k0, 'extra_kcal' => $k - $k0];
    },
  ],
  'rucking-calories' => [
    'name' => 'Rucking Calorie Calculator', 'url' => '/rucking-calorie-calculator/',
    'summary' => 'calories for walking with a pack (Pandolf equation), with and without the load; surface pavement (1.0) or grass (1.08)',
    'inputs' => ['weight_kg' => [20, 400, 'body weight kg'], 'load_kg' => [0, 240, 'pack kg'], 'speed_kmh' => [1.6, 7.24, 'speed km/h'], 'grade_pct' => [0, 20, 'uphill %', 'default' => 0],
      'surface' => [0, 0, 'pavement or grass', 'choices' => ['pavement', 'grass'], 'default' => 'pavement'], 'minutes' => [1, 1440, 'minutes']],
    'run' => function (array $o) use ($pandolf, $bad): array {
      $W = $o['weight_kg']; $L = $o['load_kg']; if ($L > $W * 0.6) $bad('That pack is over 60% of body weight. Check the numbers.');
      $V = $o['speed_kmh'] / 3.6; $eta = $o['surface'] === 'grass' ? 1.08 : 1;
      $h = $pandolf($W, $L, $V, $o['grade_pct'], $eta) * 3600 / 4184; $h0 = $pandolf($W, 0, $V, $o['grade_pct'], $eta) * 3600 / 4184;
      return ['kcal' => $h * $o['minutes'] / 60, 'kcal_without_pack' => $h0 * $o['minutes'] / 60, 'kcal_per_hour' => $h, 'pack_pct_of_body_weight' => $L / $W * 100];
    },
  ],
  'sleep-debt' => [
    'name' => 'Sleep Debt Calculator', 'url' => '/sleep-debt-calculator/',
    'summary' => 'weekly sleep debt: hours short of a nightly target, summed over seven nights',
    'inputs' => ['target_hours' => [4, 12, 'nightly target hours', 'default' => 8], 'mon' => [0, 16, 'hours Mon'], 'tue' => [0, 16, 'hours Tue'], 'wed' => [0, 16, 'hours Wed'],
      'thu' => [0, 16, 'hours Thu'], 'fri' => [0, 16, 'hours Fri'], 'sat' => [0, 16, 'hours Sat'], 'sun' => [0, 16, 'hours Sun']],
    'run' => function (array $o): array {
      $n = array_map(fn($d) => $o[$d], ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']); $t = $o['target_hours'];
      return ['sleep_debt_hours' => array_sum(array_map(fn($h) => max(0, $t - $h), $n)), 'net_hours_short' => 7 * $t - array_sum($n),
        'average_hours' => array_sum($n) / 7, 'nights_under_target' => count(array_filter($n, fn($h) => $h < $t))];
    },
  ],
];
