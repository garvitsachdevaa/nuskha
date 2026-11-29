import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// Local dev: load the repo-root .env (if any) so one .env serves web + worker + prisma.
// Node's built-in loader never overrides variables that are already set, so Docker's env still wins,
// and a missing .env is fine (zero-.env rule). (Next's own loadEnvConfig caches its first directory,
// apps/web, so it can't be used to load a second one.)
const rootEnv = path.resolve(process.cwd(), '../..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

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
