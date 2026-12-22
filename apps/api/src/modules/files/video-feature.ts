import type { VideoConfig } from './video-config.js';

/** Configuration des vidéos résolue au démarrage (ADR 0026) ; null = fonction indisponible. */
export class VideoFeature {
  constructor(readonly config: VideoConfig | null) {}
}
