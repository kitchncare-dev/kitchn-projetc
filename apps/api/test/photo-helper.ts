import sharp from 'sharp';

/** Vraie petite image : l'API décode et réécrit chaque photo reçue (ADR 0028), une signature seule est refusée. */
function png(background: string): Promise<Buffer> {
  return sharp({
    create: { width: 32, height: 24, channels: 3, background },
  })
    .png()
    .toBuffer();
}

export const PNG = await png('#b4532a');
/** Autre contenu, même format. */
export const OTHER_PNG = await png('#1c1a17');
