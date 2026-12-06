import type { NextConfig } from "next";


const nextConfig: NextConfig = {
  output: 'standalone',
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
