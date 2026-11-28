import { defineConfig } from 'prisma/config';

// Zero-.env rule: the Prisma CLI (migrate, studio) falls back to the local docker DB,
// matching the fallback in src/index.ts. Docker sets DATABASE_URL itself.
process.env.DATABASE_URL ??= 'postgresql://nuskha:nuskha@localhost:5432/nuskha';

export default defineConfig({
  schema: 'prisma/schema.prisma',
});
