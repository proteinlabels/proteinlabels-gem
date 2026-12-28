import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

export const maxDuration = 60;

// 1. Relevance Filter: exclude non-protein staples, baby food, oils, spices, etc.
const IRRELEVANT_KEYWORDS = [
  'babyfood', 'baby food', 'infant', 'toddler', 'formula',
  'spice', 'seasoning', 'salt,', 'pepper,', 'vinegar', 'mustard', 'ketchup',
  'sauce', 'gravy', 'dressing', 'syrup', 'candy', 'frosting', 'chewing gum',
  'soda', 'carbonated', 'alcohol', 'wine', 'beer', 'liquor', 'oil,', 'lard',
  'shortening', 'baking powder', 'yeast', 'extract', 'water,', 'juice'
];

function isRelevantFood(description: string, category?: string): boolean {
  const text = `${description} ${category || ''}`.toLowerCase();
  return !IRRELEVANT_KEYWORDS.some((kw) => text.includes(kw));
}

// 2. Display Name Cleaner: preserves raw_name untouched, creates scannable title
function titleCase(str: string): string {
  return str
    .toLowerCase()
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function toDisplayName(raw: string): string {
  const cleaned = raw
    .replace(
      /\b(raw|cooked|roasted|baked|broiled|grilled|braised|steamed|boiled|fresh|frozen|canned|unenriched|enriched|separable lean only|separable lean and fat|meat only|skinless|boneless|trimmed to 0" fat|trimmed to 1\/8" fat|all grades|choice|select|usda|commercial|grade a)\b/gi,
      ''
    )
    .replace(/\s*,\s*,+/g, ',')
    .replace(/,\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const primary = parts[0];
    const detail = parts.slice(1).join(' ');
    return titleCase(`${detail} ${primary}`.replace(/\s{2,}/g, ' ').trim());
  }

  return titleCase(cleaned || raw);
}

function toSlug(name: string, fdcId: number): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
  return `${base}-${fdcId}`;
}

function getNutrient(nutrients: any[], numbers: string[]): number | null {
  const match = nutrients.find((n) => {
    const num = String(n?.nutrient?.number ?? n?.nutrientNumber ?? '');
    return numbers.includes(num);
  });
  const val = match?.amount ?? match?.value;
  if (typeof val !== 'number' || Number.isNaN(val)) return null;
  return val;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limit = Math.min(Number(searchParams.get('limit') || 50), 200);
  const offset = Number(searchParams.get('offset') || 0);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: 'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY' },
      { status: 500 }
    );
  }

  const filePath = path.join(
    process.cwd(),
    'data',
    'FoodData_Central_foundation_food_json_2026-10-29.json'
  );

  if (!fs.existsSync(filePath)) {
    return NextResponse.json(
      { error: `JSON file not found at ${filePath}` },
      { status: 404 }
    );
  }

  const rawText = fs.readFileSync(filePath, 'utf-8');
  if (!rawText || rawText.trim().length < 100) {
    return NextResponse.json(
      { error: 'File is empty or too short', bytes: rawText.length, preview: rawText.slice(0, 200) },
      { status: 400 }
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch (err: any) {
    return NextResponse.json(
      {
        error: 'JSON.parse failed',
        message: err?.message,
        bytes: rawText.length,
        startsWith: rawText.slice(0, 100),
        endsWith: rawText.slice(-100),
      },
      { status: 400 }
    );
  }
  const allFoods: any[] = parsed.FoundationFoods || parsed.foods || [];
  const batch = allFoods.slice(offset, offset + limit);

  const supabase = createClient(supabaseUrl, serviceKey);

  const stats = {
    totalInFile: allFoods.length,
    batchProcessed: batch.length,
    offset,
    inserted: 0,
    skippedIrrelevant: 0,
    skippedIncomplete: 0,
    errors: [] as string[],
    sample: [] as any[],
  };

  for (const food of batch) {
    const rawName: string = food.description || '';
    const category: string = food.foodCategory?.description || food.foodCategory || '';

    if (!isRelevantFood(rawName, category)) {
      stats.skippedIrrelevant++;
      continue;
    }

    const nutrients = food.foodNutrients || [];
    const calories = getNutrient(nutrients, ['208', '957', '958']);
    const proteinG = getNutrient(nutrients, ['203']);
    const fatG = getNutrient(nutrients, ['204']) ?? 0;
    const carbsG = getNutrient(nutrients, ['205']) ?? 0;

    if (calories === null || calories <= 0 || proteinG === null || proteinG < 1) {
      stats.skippedIncomplete++;
      continue;
    }

    const displayName = toDisplayName(rawName);
    const slug = toSlug(displayName, food.fdcId);
    const proteinDensityPct = Number((((proteinG * 4) / calories) * 100).toFixed(2));
    const caloriesPer25g = Math.round((calories / proteinG) * 25);

    const { data: product, error: prodErr } = await supabase
      .from('products')
      .upsert(
        {
          slug,
          product_name: displayName,
          raw_name: rawName,
          brand_name: 'USDA Whole Food',
          product_type: 'WHOLE_FOOD',
          source_type: 'USDA_FOUNDATION_JSON',
          source_id: String(food.fdcId),
          is_published: true,
        },
        { onConflict: 'slug' }
      )
      .select('id')
      .single();

    if (prodErr || !product) {
      stats.errors.push(`${rawName}: ${prodErr?.message || 'Product upsert failed'}`);
      continue;
    }

    const { data: version, error: verErr } = await supabase
      .from('product_versions')
      .insert({
        product_id: product.id,
        serving_size_label: '100 g',
        serving_size_g: 100,
        calories_kcal: Math.round(calories),
        protein_g: Number(proteinG.toFixed(1)),
        total_fat_g: Number(fatG.toFixed(1)),
        total_carb_g: Number(carbsG.toFixed(1)),
        protein_density_pct: proteinDensityPct,
        calories_per_25g_protein: caloriesPer25g,
        dv_protein_declared: false,
      })
      .select('id')
      .single();

    if (verErr || !version) {
      stats.errors.push(`${rawName} (version): ${verErr?.message || 'Version insert failed'}`);
      continue;
    }

    await supabase
      .from('products')
      .update({ current_version_id: version.id })
      .eq('id', product.id);

    stats.inserted++;
    if (stats.sample.length < 5) {
      stats.sample.push({ displayName, rawName, proteinG, calories, proteinDensityPct });
    }
  }

  return NextResponse.json({ status: 'ok', ...stats });
}
