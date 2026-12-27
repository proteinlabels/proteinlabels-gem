/**
 * ProteinLabels.com — Shared Formulaic Nutrition Engine (v1.0)
 * Pure TypeScript | Zero external dependencies
 * Mirrors Canonical Schema & Formula Spec v1.0 exactly so server-rendered
 * ingestion values and client-side sliders/calculators never drift.
 */

export type DensityTier =
  | 'Ultra-Lean Protein Source'
  | 'High Protein Density'
  | 'Moderate Protein Density'
  | 'Calorie-Dense / Low Protein Share';

export interface MacroInput {
  calories_kcal: number;
  protein_g: number;
  total_fat_g: number;
  total_carb_g: number;
  sugar_alcohols_g?: number;
  servings_per_container?: number | null;
}

export interface AtwaterAuditResult {
  expected_kcal: number;
  deviation_pct: number;
  is_exempt_low_calorie: boolean;
  is_quarantined: boolean;
  quarantine_reason: 'ATWATER_DEVIATION_EXCEEDS_20_PCT' | null;
}

export interface ProteinDensityResult {
  raw_pct: number;
  clamped_pct: number;
  fda_rounding_overage_flag: boolean;
  tier: DensityTier;
}

export interface NormalizedMacros {
  calories_kcal: number;
  protein_g: number;
  total_fat_g: number;
  total_carb_g: number;
  sugar_alcohols_g: number;
}

export interface UnitEconomicsResult {
  cost_per_serving: number;
  cost_per_25g_protein: number;
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * 1. Ingestion Atwater Sanity Gate
 * Expected kcal = (4P) + (4 * (TotalCarb - SugarAlcohols)) + (2 * SugarAlcohols) + (9F)
 * Quarantines items > 40 kcal when deviation exceeds 20%.
 */
export function evaluateAtwaterGate(input: MacroInput): AtwaterAuditResult {
  const sugarAlcohols = input.sugar_alcohols_g ?? 0;
  const netCarbsForEnergy = Math.max(0, input.total_carb_g - sugarAlcohols);

  const expectedKcal =
    4 * input.protein_g +
    4 * netCarbsForEnergy +
    2 * sugarAlcohols +
    9 * input.total_fat_g;

  const denominator = Math.max(input.calories_kcal, 1);
  const deviationPct = (Math.abs(input.calories_kcal - expectedKcal) / denominator) * 100;
  const isExempt = input.calories_kcal <= 40;
  const isQuarantined = !isExempt && deviationPct > 20;

  return {
    expected_kcal: round2(expectedKcal),
    deviation_pct: round2(deviationPct),
    is_exempt_low_calorie: isExempt,
    is_quarantined: isQuarantined,
    quarantine_reason: isQuarantined ? 'ATWATER_DEVIATION_EXCEEDS_20_PCT' : null,
  };
}

/**
 * 2. Protein Density (Caloric Share) & FDA Rounding Clamp
 * Clamps at 100.00% and sets fda_rounding_overage_flag if raw math > 100%.
 */
export function calculateProteinDensity(
  protein_g: number,
  calories_kcal: number
): ProteinDensityResult {
  if (calories_kcal <= 0) {
    return {
      raw_pct: 0,
      clamped_pct: 0,
      fda_rounding_overage_flag: false,
      tier: 'Calorie-Dense / Low Protein Share',
    };
  }

  const rawPct = ((protein_g * 4) / calories_kcal) * 100;
  const overageFlag = rawPct > 100;
  const clampedPct = overageFlag ? 100 : rawPct;

  let tier: DensityTier;
  if (clampedPct >= 70) {
    tier = 'Ultra-Lean Protein Source';
  } else if (clampedPct >= 50) {
    tier = 'High Protein Density';
  } else if (clampedPct >= 30) {
    tier = 'Moderate Protein Density';
  } else {
    tier = 'Calorie-Dense / Low Protein Share';
  }

  return {
    raw_pct: round2(rawPct),
    clamped_pct: round2(clampedPct),
    fda_rounding_overage_flag: overageFlag,
    tier,
  };
}

/**
 * 3. Cross-Category Scaling (Per 100 Calories & Per 25g Protein)
 * Returns null if the denominator is 0 to prevent Infinity/NaN in UI rendering.
 */
function scaleMacros(input: MacroInput, multiplier: number): NormalizedMacros {
  return {
    calories_kcal: round2(input.calories_kcal * multiplier),
    protein_g: round2(input.protein_g * multiplier),
    total_fat_g: round2(input.total_fat_g * multiplier),
    total_carb_g: round2(input.total_carb_g * multiplier),
    sugar_alcohols_g: round2((input.sugar_alcohols_g ?? 0) * multiplier),
  };
}

export function scalePer100Calories(input: MacroInput): NormalizedMacros | null {
  if (input.calories_kcal <= 0) return null;
  return scaleMacros(input, 100 / input.calories_kcal);
}

export function scalePerTargetProtein(
  input: MacroInput,
  targetProteinGrams: number = 25
): NormalizedMacros | null {
  if (input.protein_g <= 0 || targetProteinGrams <= 0) return null;
  return scaleMacros(input, targetProteinGrams / input.protein_g);
}

/**
 * 4. Session-Based "Enter Your Price" Calculator
 * Computes Cost per Serving and Cost per 25g Protein without backend storage.
 */
export function calculateUnitEconomics(
  userPackagePriceUsd: number,
  servingsPerContainer: number,
  proteinGramsPerServing: number
): UnitEconomicsResult | null {
  if (
    userPackagePriceUsd <= 0 ||
    servingsPerContainer <= 0 ||
    proteinGramsPerServing <= 0
  ) {
    return null;
  }

  const costPerServing = userPackagePriceUsd / servingsPerContainer;
  const costPer25gProtein = costPerServing * (25 / proteinGramsPerServing);

  return {
    cost_per_serving: round2(costPerServing),
    cost_per_25g_protein: round2(costPer25gProtein),
  };
}
