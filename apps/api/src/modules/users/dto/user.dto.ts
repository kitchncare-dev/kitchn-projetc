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
}
