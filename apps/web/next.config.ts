import type { NextConfig } from 'next';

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
