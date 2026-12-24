import { ApiProperty } from '@nestjs/swagger';
import type { User } from '../../../generated/prisma/client.js';

/** Profil renvoyé par l'API : jamais le hachage du mot de passe ni les champs internes. */
export class UserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'marie@example.com' }) email!: string;
  @ApiProperty() email_verified!: boolean;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) status!: string;
  @ApiProperty() created_at!: string;
  @ApiProperty({
    description:
      'Mot de passe provisoire (compte créé par une société) : seul le changement de mot de passe est permis',
  })
  provisional_account!: boolean;

  static from(user: User): UserDto {
    return {
      id: user.id,
      email: user.email,
      email_verified: user.emailVerifiedAt !== null,
      first_name: user.firstName,
      last_name: user.lastName,
      phone: user.phone,
      status: user.status,
      created_at: user.createdAt.toISOString(),
      provisional_account: user.mustChangePassword,
    };
  }
}

/** Profil de l'utilisateur connecté, avec les documents légaux en vigueur qu'il doit encore accepter. */
export class MeDto extends UserDto {
  @ApiProperty({
    type: [String],
    description: 'Documents légaux en vigueur non encore acceptés',
  })
  pending_legal_document_ids!: string[];
  @ApiProperty({
    description:
      'Photo de profil déposée, du compte ou du dossier technicien (lien : GET /v1/me/photo)',
  })
  has_photo!: boolean;
}

/** Lien temporaire vers la photo de profil. */
export class PhotoLinkDto {
  @ApiProperty() url!: string;
  @ApiProperty() expires_at!: string;
}
