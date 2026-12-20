FROM node:20-alpine

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm@9

# Copy workspace files
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY packages/game-sdk/package.json ./packages/game-sdk/package.json
COPY packages/games/bingo-engine/package.json ./packages/games/bingo-engine/package.json

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Build shared packages
RUN pnpm run build:packages

# Build API
RUN pnpm --filter @bingo/api build

# Generate Prisma client
RUN pnpm prisma:generate

EXPOSE 4000

CMD ["node", "dist/src/main.js"]
