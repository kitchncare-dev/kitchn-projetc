import { MEDIA_STATUSES } from '../../files/dto/video.dto.js';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { MAX_MESSAGE_LENGTH } from '../message-rules.js';

export const MESSAGE_SIDES = ['CUSTOMER', 'TECHNICIAN'] as const;

const emptyToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

// ---------------------------------------------------------------------------
// Entrées
// ---------------------------------------------------------------------------

/**
 * Nouveau message : texte (JSON ou champ « body » d'un envoi multipart), photo (champ « file »), ou les deux.
 */
export class SendMessageDto {
  @ApiPropertyOptional({
    maxLength: MAX_MESSAGE_LENGTH,
    nullable: true,
    type: String,
    example: 'Le code du portail est 4821, entrée côté cour.',
    description: 'Texte du message ; facultatif avec une photo',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(MAX_MESSAGE_LENGTH)
  body?: string | null;
}

/** Lecture de la conversation : entière, ou seulement ce qui suit un message déjà lu. */
export class ConversationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Dernier message déjà reçu : seuls les messages arrivés depuis sont renvoyés, avec quelques-uns déjà connus (à fusionner par identifiant). Message inconnu : conversation entière',
  })
  @IsOptional()
  @IsUUID()
  after?: string;
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class UnreadMessagesDto {
  @ApiProperty({
    description:
      'Messages de l’autre côté reçus après la dernière lecture de la personne connectée',
  })
  unread_count!: number;
}

export class MessagePhotoDto {
  @ApiProperty() original_name!: string;
  @ApiProperty() mime_type!: string;
  @ApiProperty() size_bytes!: number;
  /** Média effacé à l'échéance de sa rétention (ADR 0025) : le téléchargement répond 410 `media_expired` */
  @ApiProperty() expired!: boolean;
  /** État du média (ADR 0026) : une vidéo passe par PENDING et PROCESSING avant READY, ou FAILED */
  @ApiProperty({ enum: MEDIA_STATUSES })
  status!: (typeof MEDIA_STATUSES)[number];
  /** Durée d'une vidéo convertie, en millisecondes */
  @ApiProperty({ nullable: true, type: Number }) duration_ms!: number | null;
  /** Image d'aperçu disponible (`download?variant=poster`) */
  @ApiProperty() has_poster!: boolean;
}

export class MessageDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) assignment_id!: string;
  @ApiProperty({
    enum: MESSAGE_SIDES,
    description: 'Côté de l’auteur : organisation cliente ou technicien',
  })
  author_side!: string;
  @ApiProperty({ description: 'Prénom de l’auteur, figé à l’envoi' })
  author_first_name!: string;
  @ApiProperty({ description: 'Écrit par l’utilisateur connecté' })
  mine!: boolean;
  @ApiProperty({ nullable: true, type: String }) body!: string | null;
  @ApiProperty({ nullable: true, type: MessagePhotoDto })
  photo!: MessagePhotoDto | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'Message en attente, vu de son auteur seul : il pourrait poursuivre un numéro de téléphone. Il part à cette heure (même identifiant), ou jamais si un message suivant complète le numéro. Null : message envoyé',
  })
  held_until!: string | null;
}

export class ConversationDto {
  @ApiProperty({
    description:
      'Ouverte de l’acceptation par le technicien jusqu’à la clôture (ou son désistement) : lecture seule ensuite',
  })
  open!: boolean;
  @ApiProperty({
    type: [String],
    example: ['send_message'],
    description:
      'send_message : écrire (conversation ouverte, permission message.send)',
  })
  allowed_actions!: string[];
  @ApiProperty({
    type: [MessageDto],
    description:
      'Messages les plus récents (300 au plus), du plus ancien au plus récent ; avec « after », ceux arrivés depuis',
  })
  items!: MessageDto[];
  @ApiProperty({
    type: [MessageDto],
    description:
      'Messages en attente de la personne connectée (held_until), toujours tous',
  })
  held!: MessageDto[];
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Messages retirés avant d’avoir été lus (morceaux d’un numéro de téléphone) : à enlever de l’écran',
  })
  withdrawn!: string[];
  @ApiProperty({ description: 'Nombre total de messages de la conversation' })
  total!: number;
  @ApiProperty({
    description:
      'Messages de l’autre côté reçus après la dernière lecture de la personne connectée (POST …/messages/read)',
  })
  unread_count!: number;
}
