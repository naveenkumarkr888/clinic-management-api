FROM node:24-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./

# Only used by "docker compose run --rm tests".
FROM base AS tests
RUN npm ci
COPY . .
CMD ["npm", "test"]

FROM base AS api
ENV NODE_ENV=production
RUN npm ci --omit=dev
COPY src ./src
COPY database ./database
COPY swagger.yaml ./
# Uploads live outside the app folder, so a volume can be mounted here.
ENV UPLOAD_DIR=/data/uploads
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s \
  CMD wget -qO /dev/null "http://127.0.0.1:${PORT:-3000}/health" || exit 1
CMD ["node", "src/server.js"]
