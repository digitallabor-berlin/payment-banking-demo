# syntax=docker/dockerfile:1

# One image, all four apps (bank, merchant, ardav, landlord). See
# docs/superpowers/specs/2026-08-06-kubernetes-deployment-design.md
#
# Build from the REPO ROOT as context: a pnpm workspace build needs the root
# manifests and the packages/ sources.
#   podman build -t payment-demo:dev .

# ---- build ---------------------------------------------------------------
FROM node:22-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /repo

# better-sqlite3 compiles a native addon.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

# The install runs AFTER the sources are in place, deliberately -- there is no
# separate `deps` stage. `.npmrc` sets node-linker=hoisted, so third-party
# packages hoist to the root node_modules, but the @demo/* workspace links live
# ONLY in apps/<app>/node_modules (verified: node_modules/@demo does not exist;
# apps/bank/node_modules/@demo/{ui,foundry-client} are symlinks into packages/).
# A deps stage copying just /repo/node_modules drops those links and
# `next build` then cannot resolve @demo/ui. Letting pnpm run over the real
# tree creates every link itself. No cache is lost that matters: the in-cluster
# build Job clones fresh every time, so a deps layer would never hit.
COPY . .
RUN pnpm install --frozen-lockfile

# `next build` must not require real secrets, but env.ts validates at import
# time. These placeholders never reach the runtime stage.
#
# EVERY no-default variable in ANY app's env.ts must be listed here.
# `**/.env.local` is dockerignored, so this block is the only thing satisfying
# them during the build — and the failure is remote from its cause: page-data
# collection imports env.ts transitively, so a missing entry surfaces as
# `Failed to collect configuration for /success` with the real reason buried in
# `[cause]`, not as an env error at the top of the log.
ENV FOUNDRY_ADMIN_KEY=build-only \
    BANK_API_KEY=build-only \
    FOUNDRY_WEBHOOK_SECRET=build-only \
    MERCHANT_PAYEE_ID=build-only \
    SESSION_SECRET=build-only-secret-0123456789012345678901234567890123
RUN pnpm --filter @demo/bank run build \
  && pnpm --filter @demo/merchant run build \
  && pnpm --filter @demo/ardav run build \
  && pnpm --filter @demo/landlord run build

# ---- runtime -------------------------------------------------------------
FROM node:22-slim AS runtime
ENV NODE_ENV=production
# Next's standalone server binds to $HOSTNAME when set. Container runtimes set
# HOSTNAME to the container/pod name, which is not a bindable interface -- pin
# it to 0.0.0.0 so the server is reachable from off-pod (kubelet probes).
ENV HOSTNAME=0.0.0.0
WORKDIR /app

# The standalone trees, side by side, each copied verbatim into its own prefix.
# NOT merged into a shared /app: each carries its own root-level node_modules
# produced by Next's independent dependency trace, and COPY resolves an overlap
# last-writer-wins per file -- a subtly missing traced file would surface as a
# runtime MODULE_NOT_FOUND on a rarely-hit route, not as a build failure.
COPY --from=build /repo/apps/bank/.next/standalone      /app/bank/
COPY --from=build /repo/apps/bank/.next/static          /app/bank/apps/bank/.next/static
COPY --from=build /repo/apps/bank/drizzle               /app/bank/apps/bank/drizzle
# The bank serves the card artwork from public/. `next build`'s standalone
# output does NOT include public/ -- it must be copied explicitly, or the card
# face silently degrades to the flat --color-primary background behind it.
COPY --from=build /repo/apps/bank/public                 /app/bank/apps/bank/public

COPY --from=build /repo/apps/merchant/.next/standalone   /app/merchant/
COPY --from=build /repo/apps/merchant/.next/static       /app/merchant/apps/merchant/.next/static
COPY --from=build /repo/apps/merchant/drizzle            /app/merchant/apps/merchant/drizzle
# The merchant serves product imagery from public/. The per-app Dockerfiles this
# replaces never copied it, so every product image 404'd in a container.
COPY --from=build /repo/apps/merchant/public             /app/merchant/apps/merchant/public

# ardav has no database, so there is no drizzle/ to copy.
COPY --from=build /repo/apps/ardav/.next/standalone      /app/ardav/
COPY --from=build /repo/apps/ardav/.next/static          /app/ardav/apps/ardav/.next/static
COPY --from=build /repo/apps/ardav/public                /app/ardav/apps/ardav/public

# landlord has no database and no public/ directory, so it copies neither.
COPY --from=build /repo/apps/landlord/.next/standalone   /app/landlord/
COPY --from=build /repo/apps/landlord/.next/static       /app/landlord/apps/landlord/.next/static

COPY docker-entrypoint.sh /app/docker-entrypoint.sh

# `USER 1000` numerically, not `USER node`: with a NAME the kubelet cannot prove
# the user is non-root and rejects `runAsNonRoot: true` with
# CreateContainerConfigError. 1000 is `node` in node:22-slim.
RUN chmod +x /app/docker-entrypoint.sh \
  && mkdir -p /data \
  && chown 1000:1000 /data
USER 1000

VOLUME ["/data"]
# bank 3001, merchant 3000, ardav 3002, landlord 3003. Documentation only; the manifest sets PORT.
EXPOSE 3000 3001 3002 3003

# bank and merchant run migrations AND seeding at boot via src/instrumentation.ts,
# so there is no migrate/seed step here.
ENTRYPOINT ["/app/docker-entrypoint.sh"]