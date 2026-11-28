FROM node:22-bookworm-slim AS app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# pnpm 11 needs Node >= 22.13. Install the exact version pinned in package.json "packageManager".
RUN npm install -g pnpm@11.4.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
# Prisma client generation is added in G3, once the schema exists:
# RUN pnpm --filter @nuskha/db exec prisma generate
RUN pnpm --filter @nuskha/web build
ENV NODE_ENV=production
