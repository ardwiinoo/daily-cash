# syntax=docker/dockerfile:1
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3003
# Patch OS packages and drop npm/npx/yarn: nothing here runs them, and the npm bundled in the base
# image carries its own copy of node-tar that scanners flag. Less in the image, less to patch.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn-* \
 /usr/local/bin/yarn /usr/local/bin/yarnpkg
# Files are owned by the numeric UID (not a group), so they stay readable if the GID differs.
COPY --from=build --chown=10001 /app/.next/standalone ./
COPY --from=build --chown=10001 /app/.next/static ./.next/static
COPY --from=build --chown=10001 /app/public ./public
USER 10001:10001
EXPOSE 3003
CMD ["node", "server.js"]

# Migration image: Prisma CLI + migrations only (no app code). Run by the server before the swap.
# The install is derived from the exact prisma version (and overrides) in package.json so the
# CLI version always matches the repo, without pulling Next, React, or test tooling.
FROM node:24-alpine AS migrate-deps
WORKDIR /m
COPY package.json /src/package.json
RUN node -e "const p=require('/src/package.json');require('fs').writeFileSync('package.json',JSON.stringify({private:true,dependencies:{prisma:p.devDependencies.prisma},overrides:p.overrides}))" \
 && npm install --omit=dev --no-audit --no-fund

FROM node:24-alpine AS migrate
WORKDIR /app
ENV NODE_ENV=production
# Patch OS packages and drop npm/npx/yarn: nothing here runs them, and the npm bundled in the base
# image carries its own copy of node-tar that scanners flag. Less in the image, less to patch.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn-* \
 /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=migrate-deps --chown=10001 /m/node_modules ./node_modules
COPY --chown=10001 prisma ./prisma
COPY --chown=10001 prisma.config.ts ./
USER 10001:10001
# Credentials come only from the migration env file the server mounts (never from the app env).
CMD ["node", "--env-file=/run/secrets/migrate.env", "node_modules/prisma/build/index.js", "migrate", "deploy"]
