import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The domain package ships TypeScript source, shared with the API.
  transpilePackages: ['@windscreen/domain'],
  // The bus network is read from the GTFS feed at the repository root at run time.
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  outputFileTracingIncludes: { '/**': ['../../data/gtfs/*.txt'] },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
