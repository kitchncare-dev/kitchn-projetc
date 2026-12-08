import "server-only";

import QRCode from "qrcode";

// QR code du second facteur (A01), calculé côté serveur : seul le tracé (un carré par module sombre) part au
// navigateur, qui le dessine en SVG avec les couleurs du thème. Aucun service externe.

export type QrPath = { size: number; path: string };

export function qrPath(text: string): QrPath {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const parts: string[] = [];
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++)
      if (modules.data[row * modules.size + col]) parts.push(`M${col} ${row}h1v1h-1z`);
  return { size: modules.size, path: parts.join("") };
}
