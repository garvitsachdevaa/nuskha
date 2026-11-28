import path from 'node:path';
import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';

// Local dev: load the repo-root .env (if any) so one .env serves web + worker + prisma.
// Docker passes env vars directly; missing .env is fine (zero-.env rule).
loadEnvConfig(path.resolve(process.cwd(), '../..'));

const nextConfig: NextConfig = {
  transpilePackages: [
    '@nuskha/contracts', '@nuskha/providers', '@nuskha/agents',
    '@nuskha/clinical', '@nuskha/domain', '@nuskha/i18n', '@nuskha/db',
  ],
  // Dev's D1 spawns the ffmpeg binary; it must not be bundled (see overall.md troubleshooting).
  serverExternalPackages: ['ffmpeg-static'],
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
