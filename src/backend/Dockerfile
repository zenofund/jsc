FROM node:22-slim AS build

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build && npm run build:worker && npm prune --omit=dev

FROM node:22-slim

ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/scripts/db-migrate.js ./scripts/db-migrate.js
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/database/migrations ./database/migrations
COPY --from=build /app/database/schema-full.sql ./database/schema-full.sql

CMD ["node", "dist/main.js"]
