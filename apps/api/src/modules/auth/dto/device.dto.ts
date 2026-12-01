import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';

export const DEVICE_TYPES = ['WEB', 'IOS', 'ANDROID'] as const;
export type DeviceTypeValue = (typeof DEVICE_TYPES)[number];

/** Appareil à l'origine de la session (affiché dans la liste des sessions). */
export class DeviceDto {
  @ApiPropertyOptional({ maxLength: 100, example: 'Chrome sur Mac' })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;

  @ApiPropertyOptional({ enum: DEVICE_TYPES, default: 'WEB' })
  @IsOptional()
  @IsIn(DEVICE_TYPES)
  type?: DeviceTypeValue;
}
