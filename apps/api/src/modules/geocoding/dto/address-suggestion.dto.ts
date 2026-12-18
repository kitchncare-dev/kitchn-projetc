import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import type { AddressSuggestion } from '../geocoder.js';

export class AddressSuggestionQueryDto {
  @ApiProperty({
    description: 'Texte saisi (3 à 200 caractères)',
    example: '10 rue de rivoli',
  })
  @IsString()
  @Length(3, 200)
  q!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 5, default: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  limit?: number;
}

export class AddressSuggestionDto {
  @ApiProperty({ example: '10 Rue de Rivoli 75004 Paris' }) label!: string;
  @ApiProperty({ example: '10 Rue de Rivoli' }) address_line1!: string;
  @ApiProperty({ example: '75004' }) postal_code!: string;
  @ApiProperty({ example: 'Paris' }) city!: string;
  @ApiProperty({ example: 'FR' }) country_code!: string;
  @ApiProperty() latitude!: number;
  @ApiProperty() longitude!: number;

  static from(s: AddressSuggestion): AddressSuggestionDto {
    return {
      label: s.label,
      address_line1: s.addressLine1,
      postal_code: s.postalCode,
      city: s.city,
      country_code: 'FR',
      latitude: s.latitude,
      longitude: s.longitude,
    };
  }
}

export class AddressSuggestionsDto {
  @ApiProperty({ type: [AddressSuggestionDto] })
  items!: AddressSuggestionDto[];
}
