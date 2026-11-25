# Multi-stage Dockerfile for GIR API
# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm

# Copy package files
COPY package.json pnpm-lock.yaml ./

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source
COPY . .

# Build TypeScript
RUN pnpm run build

# Production stage
FROM node:22-alpine AS runner

WORKDIR /app

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create non-root user
RUN addgroup -g 1001 -S gir && adduser -S -G gir -u 1001 gir

# Copy built application
COPY --from=builder --chown=gir:gir /app/dist ./dist
COPY --from=builder --chown=gir:gir /app/node_modules ./node_modules
COPY --from=builder --chown=gir:gir /app/package.json ./package.json

# Switch to non-root user
USER gir

EXPOSE 8787

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/server.js"]