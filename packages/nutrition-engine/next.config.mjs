/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingIncludes: {
    '/api/ingest/foundation-json': ['./FoodData_Central_foundation_food_json_2026-10-29.json'],
  },
};

export default nextConfig;
