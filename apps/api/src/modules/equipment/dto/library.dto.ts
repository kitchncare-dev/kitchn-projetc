import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class LibraryNameDto {
  @ApiProperty({ example: 'Cuisine', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name!: string;
}

export class LibraryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organization_id!: string;
  @ApiProperty({ format: 'uuid' }) establishment_id!: string;
  @ApiProperty() establishment_name!: string;
  @ApiProperty({ example: 'Cuisine' }) name!: string;
  @ApiProperty({ description: 'Équipements non archivés' })
  equipment_count!: number;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}
