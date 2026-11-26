# GIR API — workspace monorepo, npm
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY packages/core/package.json ./packages/core/package.json
RUN npm ci
COPY . .
RUN npm run build -w @gir/core && npm run build -w @gir/api

FROM node:22-alpine AS runner
WORKDIR /app
RUN apk add --no-cache dumb-init
RUN addgroup -g 1001 -S gir && adduser -S -G gir -u 1001 gir
COPY --from=builder --chown=gir:gir /app/node_modules ./node_modules
COPY --from=builder --chown=gir:gir /app/package.json ./package.json
COPY --from=builder --chown=gir:gir /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=gir:gir /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=gir:gir /app/packages/core/dist ./packages/core/dist
COPY --from=builder --chown=gir:gir /app/packages/core/package.json ./packages/core/package.json

# Force bind to all interfaces on the Render port; Render sets PORT (default 8787).
ENV HOST=0.0.0.0
ENV PORT=8787
ENV NODE_ENV=production

USER gir
EXPOSE 8787
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "apps/api/dist/server.js"]
