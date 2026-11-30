import path from 'node:path';
import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';

// Local dev: load the repo-root .env (if any) so one .env serves web + worker + prisma.
// Docker passes env vars directly; missing .env is fine (zero-.env rule).
// forceReload: Next has already loaded (and cached) apps/web's env by now; without it this call
// returns that cache and the root .env is silently ignored, so every key reads as "not set".
loadEnvConfig(path.resolve(process.cwd(), '../..'), undefined, undefined, true);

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
