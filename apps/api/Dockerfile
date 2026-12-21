# Image de l'API NestJS, utilisée par les services Cloud Run my-api et my-api-worker, et par les Jobs my-api-migrate
# et my-api-video.
# Construction : docker build -t api apps/api

# --- Étape 1 : dépendances, client Prisma, compilation ---
FROM node:24-slim AS build
WORKDIR /app
# OpenSSL : requis par le moteur de migration de Prisma
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV SCARF_ANALYTICS=false PRISMA_HIDE_UPDATE_MESSAGE=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# --- Étape 2 : image d'exécution ---
FROM node:24-slim
WORKDIR /app
# ffmpeg : conversion des vidéos par le job my-api-video (APP_PROCESS=video, ADR 0026)
RUN apt-get update && apt-get install -y --no-install-recommends openssl ffmpeg && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=8080 SCARF_ANALYTICS=false PRISMA_HIDE_UPDATE_MESSAGE=1 NPM_CONFIG_UPDATE_NOTIFIER=false
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Migrations : lancées par le Job (commande « node scripts/migrate.mjs »)
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./
COPY --from=build /app/scripts ./scripts
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
