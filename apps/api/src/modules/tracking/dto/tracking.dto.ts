import { ApiProperty } from '@nestjs/swagger';
import { TRACKING_PACES, type TrackingPace } from '../tracking-rules.js';

/** État court d'une demande, relu par l'écran de suivi : il dit quand relire, jamais quoi décider. */
export class TrackingDto {
  @ApiProperty() status!: string;
  @ApiProperty({
    description:
      'Texte opaque : s’il change, l’écran de suivi est à relire (statut, actions, technicien, diagnostic, devis, intervention)',
  })
  fingerprint!: string;
  @ApiProperty({
    description:
      'Messages non lus du technicien pour la personne connectée (0 sans conversation)',
  })
  unread_count!: number;
  @ApiProperty({
    enum: TRACKING_PACES,
    description:
      'Rythme de relecture conseillé : SEARCH, ACTIVE, IDLE, ou FINAL (plus rien ne change)',
  })
  pace!: TrackingPace;
}
