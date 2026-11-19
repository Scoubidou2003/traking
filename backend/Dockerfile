# Build Stage
FROM node:22.22.1 AS build
WORKDIR /app

# Copy package files first for better Docker layer caching
COPY package*.json ./
# `npm ci` installs exactly what package-lock.json pins, so the image ships the
# versions this repo was audited and tested with. `npm install` here resolved
# fresh versions on every build (and the lockfile was not even in the context).
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --legacy-peer-deps && npm install --os=linux --cpu=x64 sharp

# Copy all source files and configuration
COPY . .

# Generate Prisma client (must be done before build)
RUN npx prisma generate

# Build the NestJS application
RUN npm run build

# Preprod Stage
FROM node:22.22.1 AS preprod
WORKDIR /app

# Copy package files and node_modules
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules

# Copy build output
COPY --from=build /app/dist ./dist


# TEMPORAIRE: Installer handlebars explicitement avant le prune
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm install handlebars --save

# Remove development dependencies (but keep handlebars)
RUN npm prune --omit=dev

# Debug: Vérifier que handlebars est présent
RUN echo "=== Handlebars check ===" && \
    npm list handlebars || echo "handlebars not found" && \
    ls -la node_modules/ | grep handlebars || echo "no handlebars folder"

# Production Stage
FROM gcr.io/distroless/nodejs20
WORKDIR /app

# Copy all necessary files from preprod
COPY --from=preprod /app/package*.json ./
COPY --from=preprod /app/node_modules ./node_modules
# Email templates ride along inside dist — nest-cli.json copies
# modules/email/templates/** as build assets. There is no top-level mail/ dir.
COPY --from=preprod /app/dist ./dist

EXPOSE 3000

# Liveness only — the one failure a restart can actually fix. Pointing this at
# /health or /health/ready would restart a healthy process over a dependency
# outage a restart cannot repair.
#
# Exec form with the absolute node path: distroless has no shell, so the
# default CMD-SHELL form would never run. 127.0.0.1 rather than localhost:
# on a dual-stack container localhost can resolve to ::1 while the app listens
# on IPv4 only, and the check then fails against a perfectly healthy process.
# --start-period must exceed the real boot time, migrations included.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:3000/api/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# Start the application 
USER nonroot

CMD ["dist/main.js"]
