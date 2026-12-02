import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, Matches, MaxLength } from 'class-validator';

export class MemberDto {
  @ApiProperty({ format: 'uuid' }) user_id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
  @ApiProperty({ format: 'uuid' }) role_id!: string;
  @ApiProperty({ example: 'CUSTOMER_MANAGER' }) role!: string;
  @ApiProperty() member_since!: string;
}

export class PaginatedMembersDto {
  @ApiProperty({ type: [MemberDto] }) items!: MemberDto[];
  @ApiProperty() total!: number;
}

const ROLE_CODE = /^[A-Z][A-Z_]{1,99}$/;

export class ChangeMemberRoleDto {
  @ApiProperty({
    example: 'CUSTOMER_MANAGER',
    description:
      'Code du rôle d’organisation (CUSTOMER_* ou TECHNICIAN_* selon le type)',
  })
  @Matches(ROLE_CODE, { message: 'role doit être un code de rôle' })
  role!: string;
}

export class InviteMemberDto {
  @ApiProperty({ example: 'paul@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    example: 'CUSTOMER_EMPLOYEE',
    description: 'Code du rôle d’organisation',
  })
  @Matches(ROLE_CODE, { message: 'role doit être un code de rôle' })
  role!: string;
}

export class InvitationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organization_id!: string;
  @ApiProperty() organization_name!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ example: 'CUSTOMER_EMPLOYEE' }) role!: string;
  @ApiProperty({ enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED'] })
  status!: string;
  @ApiProperty() expires_at!: string;
  @ApiProperty() created_at!: string;
}
