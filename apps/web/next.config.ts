import type { NextConfig } from "next";

// Protections appliquées par le navigateur sur toutes les réponses (docs/architecture/securite.md).
// - scripts : ceux du site seulement ; « unsafe-inline » reste nécessaire à Next.js (pages préparées à l'avance,
//   donc sans jeton unique par réponse) et au script du thème ;
// - images, vidéos et envois directs : liens signés du stockage ; carte : tiles.openfreemap.org ;
// - aucun autre site ne peut afficher Kitchn dans un cadre (détournement de clic).
const STORAGE = "https://storage.googleapis.com https://*.storage.googleapis.com";
const MAP = "https://tiles.openfreemap.org";
const dev = process.env.NODE_ENV === "development";
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${STORAGE} ${MAP}`,
  `media-src 'self' blob: ${STORAGE}`,
  "font-src 'self' data:",
  `connect-src 'self' blob: ${STORAGE} ${MAP}${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  {
    key: "Permissions-Policy",
    value: "geolocation=(self), camera=(self), microphone=(self), payment=(), usb=(), serial=(), bluetooth=()",
  },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Lecteur de codes des plaques (ADR 0030) : seul ce worker peut exécuter du WebAssembly, et rien d'autre
      {
        source: "/vendor/zxing/worker.js",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
          },
        ],
      },
    ];
  },
    experimental: {
    agentFeedback: true,
    // Hors ligne (ADR 0013) : navigations et actions serveur gardées en attente, hook useOffline.
    useOffline: true,
    // Justificatifs des techniciens : 10 Mo au plus côté API (ADR 0008), plus l'enveloppe multipart.
    serverActions: {
      bodySizeLimit: "11mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
