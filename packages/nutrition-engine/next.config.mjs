/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingIncludes: {
    '/api/ingest/foundation-json': ['./data/**/*'],
  },
};

export default nextConfig;
