// Justificatifs : formats et taille acceptés par l'API (ADR 0008). Contrôle de confort : l'API reste juge.
export const DOCUMENT_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf";
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
