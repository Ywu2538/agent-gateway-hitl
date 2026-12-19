FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY server ./server
COPY web ./web

FROM node:22-alpine AS runtime
WORKDIR /app
USER node
COPY --from=builder /app ./
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server/index.mjs"]
