import { createClient } from '@supabase/supabase-js';

export const revalidate = 60; // Refresh cached data every 60 seconds

type ProductRow = {
  id: string;
  slug: string;
  brand_name: string;
  product_name: string;
  category: string;
  current_version: {
    serving_household_text: string | null;
    calories_kcal: number;
    protein_g: number;
    protein_density_clamped_pct: number;
    flag_protein_dv_declared: boolean;
    detected_protein_sources: string[] | null;
    detected_sweeteners: string[] | null;
  } | null;
};

export default async function HomePage() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return (
      <main style={{ maxWidth: 960, margin: '48px auto', padding: '0 20px' }}>
        <h1 style={{ fontSize: 28, marginBottom: 8 }}>ProteinLabels.com</h1>
        <p style={{ color: '#4b5563' }}>
          Almost live! Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in your Vercel Project
          Settings → Environment Variables, then redeploy.
        </p>
      </main>
    );
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey);

  const { data, error } = await supabase
    .from('products')
    .select(
      `
      id,
      slug,
      brand_name,
      product_name,
      category,
      current_version:product_versions!products_current_version_id_fkey (
        serving_household_text,
        calories_kcal,
        protein_g,
        protein_density_clamped_pct,
        flag_protein_dv_declared,
        detected_protein_sources,
        detected_sweeteners
      )
    `
    )
    .eq('is_published', true);

  const rows = (data ?? []) as unknown as ProductRow[];

  return (
    <main style={{ maxWidth: 960, margin: '48px auto', padding: '0 20px' }}>
      <header style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 32, margin: '0 0 8px' }}>ProteinLabels.com</h1>
        <p style={{ color: '#4b5563', margin: 0 }}>
          Objective, formulaic protein comparison across whole foods, packaged
          CPG goods, and dietary supplements.
        </p>
      </header>

      {error && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            backgroundColor: '#fef2f2',
            color: '#991b1b',
            marginBottom: 24,
          }}
        >
          Database error: {error.message}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 16,
        }}
      >
        {rows.map((product) => {
          const v = product.current_version;
          const calPer25g =
            v && v.protein_g > 0
              ? Math.round((v.calories_kcal * 25) / v.protein_g)
              : null;

          return (
            <div
              key={product.id}
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e5e7eb',
                borderRadius: 12,
                padding: 20,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  color: '#2563eb',
                  marginBottom: 4,
                }}
              >
                {product.category.replace('_', ' ')}
              </div>
              <h2 style={{ fontSize: 18, margin: '0 0 4px' }}>
                {product.product_name}
              </h2>
              <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 16 }}>
                {product.brand_name}
              </div>

              {v && (
                <div style={{ fontSize: 14, lineHeight: 1.7 }}>
                  <div>
                    <strong>Serving:</strong> {v.serving_household_text ?? '—'}
                  </div>
                  <div>
                    <strong>Protein / Cal:</strong> {v.protein_g}g /{' '}
                    {v.calories_kcal} Calories
                  </div>
                  <div>
                    <strong>Protein Density:</strong>{' '}
                    {v.protein_density_clamped_pct}%
                  </div>
                  <div>
                    <strong>Calories per 25g Protein:</strong>{' '}
                    {calPer25g !== null ? `${calPer25g}` : '—'}
                  </div>
                  <div>
                    <strong>%DV Declared:</strong>{' '}
                    {v.flag_protein_dv_declared ? 'Yes' : 'Not declared'}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </main>
  );
}
