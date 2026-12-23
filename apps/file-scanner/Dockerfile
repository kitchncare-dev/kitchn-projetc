# Image du service Cloud Run file-scanner et du job file-scanner-signatures (ADR 0028).
# Construction : docker build -t file-scanner apps/file-scanner

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
# ca-certificates : téléchargement des signatures en HTTPS par freshclam
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates clamav-daemon clamav-freshclam \
  && rm -rf /var/lib/apt/lists/* /var/lib/clamav/*
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY clamav ./clamav
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
