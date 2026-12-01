import { ApiProperty } from '@nestjs/swagger';
import { UserDto } from '../../users/dto/user.dto.js';

/** Jetons d'une session. Le BFF (Next.js) les range dans des cookies HttpOnly, jamais côté navigateur. */
export class TokensDto {
  @ApiProperty() access_token!: string;
  @ApiProperty() refresh_token!: string;
  @ApiProperty({ example: 'Bearer' }) token_type!: 'Bearer';
  @ApiProperty({
    example: 600,
    description: 'Durée de validité de l’access token, en secondes',
  })
  expires_in!: number;
  @ApiProperty({ format: 'uuid', description: 'Identifiant de la session' })
  session_id!: string;
}

export class AuthResponseDto extends TokensDto {
  @ApiProperty({ type: UserDto }) user!: UserDto;
}

export class SessionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ nullable: true, type: String }) device_name!: string | null;
  @ApiProperty({ enum: ['WEB', 'IOS', 'ANDROID'] }) device_type!: string;
  @ApiProperty({ nullable: true, type: String }) user_agent!: string | null;
  @ApiProperty() started_at!: string;
  @ApiProperty() last_used_at!: string;
  @ApiProperty() expires_at!: string;
  @ApiProperty({ description: 'Session de la requête en cours' })
  current!: boolean;
}
