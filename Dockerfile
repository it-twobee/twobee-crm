# syntax=docker/dockerfile:1
FROM node:22-alpine AS base

# --- deps: installa solo le dipendenze ---
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- builder: compila l'app ---
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Le NEXT_PUBLIC_* vengono inglobate nel bundle a BUILD TIME:
# in Coolify vanno marcate come "Build Variable".
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_SITE_URL
# vuota in produzione; `test` nella copia di test (docs/ambiente-test.md)
ARG NEXT_PUBLIC_AMBIENTE
# Serve a build-time: alcune route (asana, invite, admin) creano il client
# service-role a livello di modulo, valutato durante `next build` (collect page data).
# Resta confinato al builder stage: non finisce nell'immagine runner nè nel bundle.
ARG SUPABASE_SERVICE_ROLE_KEY
# §407 — quale commit sta girando. `.dockerignore` esclude `.git`, quindi qui
# dentro non c'è niente da interrogare: lo SHA può solo arrivare da fuori, e
# `next.config.mjs` lo cattura a build time. Coolify espone il commit con uno
# di questi due nomi a seconda della versione; senza, `/api/version` risponde
# «sconosciuto» proprio nel momento in cui serve, cioè dopo un push.
ARG COOLIFY_GIT_COMMIT
ARG SOURCE_COMMIT
ENV NEXT_TELEMETRY_DISABLED=1
# Cache di Next fra un deploy e l'altro: senza, ogni push ricompila tutto da zero.
# Serve BuildKit (Coolify lo usa); il mount non finisce nell'immagine.
RUN --mount=type=cache,target=/app/.next/cache npm run build

# --- runner: immagine finale snella ---
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
