# syntax=docker/dockerfile:1

# ---- deps: install once, cached on package*.json alone ----
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
# `prepare` runs scripts/install-hooks.sh, which needs git; it ends in `|| true`
# so it no-ops here, but skip lifecycle scripts anyway to keep the layer clean.
RUN npm ci --ignore-scripts

# ---- builder ----
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# next.config.mjs evaluates rewrites() at BUILD time and bakes the result into
# dist/routes-manifest.json — setting API_ORIGIN on the running container has no
# effect. It must be supplied here. Only compose sets it (http://api:4000): in ECS
# the ALB routes /api/* straight to the API, so the rewrite is never hit there.
ARG API_ORIGIN=http://localhost:4000
ENV API_ORIGIN=${API_ORIGIN}
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- runner ----
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
ARG BUILD_SHA=unknown
ENV BUILD_SHA=${BUILD_SHA}

# `output: standalone` ships its own pruned node_modules, so the full tree is
# never copied. Paths follow distDir ('dist'), not the default '.next'.
COPY --from=builder /app/dist/standalone ./
COPY --from=builder /app/dist/static ./dist/static
# public/ carries the downloadable course template — omit it and that 404s.
COPY --from=builder /app/public ./public

RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 3000
# 127.0.0.1, not localhost: HOSTNAME=0.0.0.0 binds IPv4 only, while `localhost`
# resolves to [::1] in this image — the check would fail while the app is fine.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/login || exit 1

CMD ["node", "server.js"]
