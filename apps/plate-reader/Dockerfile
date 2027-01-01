# Image du service Cloud Run plate-reader (ADR 0030) : PP-OCRv6 dans un petit serveur Node, sans carte graphique.
# Construction : docker build -t plate-reader apps/plate-reader

# Modèles figés (Apache 2.0) : révision et empreinte vérifiées à la construction, rien n'est téléchargé au démarrage
FROM scratch AS models
ADD --chmod=644 --checksum=sha256:d73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx/resolve/28fe5895c24fd108c19eb3e8479f4ab385fbfc62/inference.onnx /det.onnx
ADD --chmod=644 --checksum=sha256:5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634 https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/inference.onnx /rec.onnx
ADD --chmod=644 --checksum=sha256:ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1 https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/inference.yml /rec.yml

FROM node:24-slim AS build
WORKDIR /src
COPY package.json package-lock.json .npmrc ./
# Sans les scripts d'installation : onnxruntime-node y téléchargerait de quoi se servir d'une carte graphique
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts \
  && rm -rf node_modules/onnxruntime-node/bin/napi-v6/darwin node_modules/onnxruntime-node/bin/napi-v6/win32

FROM node:24-slim
COPY --from=models / /models/
COPY --from=build /src/package.json /srv/
COPY --from=build /src/node_modules /srv/node_modules
COPY --from=build /src/dist /srv/dist
ENV NODE_ENV=production PORT=8080
WORKDIR /srv
USER 65534:65534
EXPOSE 8080
HEALTHCHECK NONE
CMD ["node", "dist/main.js"]
