import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

/** Paramètres de pagination (docs/architecture/api.md) : limit (défaut 20, max 100) et offset. */
export class PaginationQueryDto {
  @ApiPropertyOptional({
    default: DEFAULT_LIMIT,
    minimum: 1,
    maximum: MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export interface Page {
  take: number;
  skip: number;
}

export function toPage(query: PaginationQueryDto): Page {
  return { take: query.limit ?? DEFAULT_LIMIT, skip: query.offset ?? 0 };
}

/** Réponse paginée : { items, total }. */
export interface Paginated<T> {
  items: T[];
  total: number;
}
