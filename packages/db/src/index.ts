import { PrismaClient } from '@prisma/client';

// Zero-.env rule: fall back to the local docker DB when DATABASE_URL is not set.
process.env.DATABASE_URL ??= 'postgresql://nuskha:nuskha@localhost:5432/nuskha';

const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') g.prisma = prisma;
export * from '@prisma/client';
