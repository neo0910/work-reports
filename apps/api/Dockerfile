FROM oven/bun:1.5.0

WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
COPY packages/core/package.json packages/core/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/cli/package.json apps/cli/package.json
COPY apps/web/package.json apps/web/package.json

RUN bun install --frozen-lockfile --production

COPY packages/core packages/core
COPY apps/api apps/api

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

USER bun

CMD ["bun", "apps/api/src/server.ts"]
