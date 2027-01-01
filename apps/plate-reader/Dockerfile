# Image du service Cloud Run plate-reader (ADR 0030) : PaddleOCR-VL servi par llama-server, et un petit serveur Node.
# Construction : docker build -t plate-reader apps/plate-reader
# Essai sans carte graphique, image bien plus légère : ajouter --build-arg ENGINE=cpu

# Moteur figé (MIT) : même version, avec ou sans CUDA
ARG ENGINE=cuda
FROM ghcr.io/ggml-org/llama.cpp:server-cuda-b13849@sha256:da5e0495c64d7cf7c6ddded775d7c69c68c48c0ae1b2f6ced6235aa3446ad85e AS engine-cuda
FROM ghcr.io/ggml-org/llama.cpp:server-b13849@sha256:70418097fb0c345b461a32359a2ac0273e7bf455180037ee4ebc0952dbe220c2 AS engine-cpu

# Modèle figé (Apache 2.0) : révision et empreinte vérifiées à la construction, rien n'est téléchargé au démarrage
FROM scratch AS models
ADD --chmod=644 --checksum=sha256:01583c92c074f87c87b6b79f40097848fdc79c752eb312dd77dfed4af61414ac https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.8-GGUF/resolve/160d75aebaf1c56c6bd3b8b195e14d2a2b9b52a2/PaddleOCR-VL-1.8-GGUF.gguf /model.gguf
ADD --chmod=644 --checksum=sha256:7562bdda11508e21e988791409a01b2e65a7e7dd97d8ecd5baec475ec76ab567 https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.8-GGUF/resolve/160d75aebaf1c56c6bd3b8b195e14d2a2b9b52a2/PaddleOCR-VL-1.8-GGUF-mmproj.gguf /mmproj.gguf

FROM node:24-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM engine-${ENGINE}
COPY --from=models / /models/
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /src/package.json /srv/
COPY --from=build /src/dist /srv/dist
ENV NODE_ENV=production PORT=8080
WORKDIR /srv
USER 65534:65534
EXPOSE 8080
HEALTHCHECK NONE
ENTRYPOINT ["node"]
CMD ["dist/main.js"]
