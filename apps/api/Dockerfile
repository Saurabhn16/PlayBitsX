# syntax=docker/dockerfile:1
# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS base
RUN apk add --no-cache openssl && corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
COPY packages/game-sdk/package.json packages/game-sdk/
RUN pnpm install --frozen-lockfile --filter "@bitlobby/api..."
COPY packages packages
COPY apps/api apps/api
RUN pnpm --filter @bitlobby/api build \
 && pnpm --filter @bitlobby/api deploy --prod /prod/api

FROM base AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /prod/api/node_modules ./node_modules
COPY --from=build /repo/apps/api/package.json /repo/apps/api/prisma.config.ts ./
COPY --from=build /repo/apps/api/prisma ./prisma
COPY --from=build /repo/apps/api/dist ./dist
RUN ./node_modules/.bin/prisma generate && chown -R node:node /app
USER node
EXPOSE 4000
# Apply pending migrations (non-destructive), then start.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/main.js"]
