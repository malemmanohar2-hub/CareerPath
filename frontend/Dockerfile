# syntax=docker/dockerfile:1
#
# CampusHire web image: the React SPA served by Caddy (HTTPS + reverse proxy to the backend).
#
# IMPORTANT: this image is built with the REPO ROOT as the build context, because it needs both
# frontend/ and deploy/Caddyfile. In docker-compose.yml that is:
#     build:
#       context: .
#       dockerfile: frontend/Dockerfile
# Manual build, from the repo root:   docker build -f frontend/Dockerfile -t campushire-web .
# (the ignore rules for this context live in ./.dockerignore)

# ---------- Stage 1: build the SPA ----------
FROM node:20-alpine AS build
WORKDIR /app/frontend

# Install dependencies first so this layer is cached until package*.json changes.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# The index.html has one inline theme script; allow exactly that script in the CSP by hash
# and write the final Caddyfile (see deploy/csp-hash.mjs).
COPY deploy/ /app/deploy/
RUN node /app/deploy/csp-hash.mjs dist/index.html /app/deploy/Caddyfile /app/Caddyfile.final

# ---------- Stage 2: Caddy ----------
FROM caddy:2-alpine

COPY --from=build /app/frontend/dist /srv
COPY --from=build /app/Caddyfile.final /etc/caddy/Caddyfile

# Fail the image build (instead of the first start) if the Caddyfile has a syntax error.
RUN SITE_ADDRESS=localhost caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

EXPOSE 80 443 443/udp
# The official caddy image already runs: caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
