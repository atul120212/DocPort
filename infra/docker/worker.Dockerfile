FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/
RUN pnpm install --filter @adf/shared --filter @adf/worker --no-frozen-lockfile

COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker
RUN pnpm --filter @adf/shared build && pnpm --filter @adf/worker build

CMD ["node", "apps/worker/dist/main.js"]
