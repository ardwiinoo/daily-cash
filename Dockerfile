# syntax=docker/dockerfile:1
# Kas Harian: image aplikasi (target "runner") dan image migrasi (target "migrate").
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- dependensi (semua, termasuk dev) ----
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# ---- build ----
FROM deps AS build
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npx prisma generate
COPY . .
RUN npm run build

# ---- migrasi (dijalankan sekali sebelum versi baru melayani lalu lintas) ----
FROM deps AS migrate
COPY prisma ./prisma
COPY prisma.config.ts ./
# Unduh engine migrasi saat build (butuh tulis), lalu serahkan ke user non-root.
RUN node node_modules/prisma/build/index.js -v && chown -R node:node /app
USER node
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

# ---- aplikasi ----
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3003 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3003
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
