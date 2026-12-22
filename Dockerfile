FROM node:24-bookworm-slim AS frontend
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY client/index.html client/vite.config.js ./
COPY client/src ./src
COPY client/public ./public
COPY shared ../shared
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/*.js ./
COPY shared ../shared
COPY --from=frontend /app/client/dist ../client/dist
ENV NODE_ENV=production DB_PATH=/data/krikbuzz.sqlite
RUN mkdir -p /data
CMD ["node", "index.js"]
