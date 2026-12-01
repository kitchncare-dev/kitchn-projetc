import { HttpException, HttpStatus } from '@nestjs/common';

/** Exception métier au format d'erreur unique { detail, code } (docs/architecture/api.md). */
export class ApiException extends HttpException {
  constructor(status: HttpStatus, detail: string, code: string) {
    super({ detail, code }, status);
  }
}

/** Code d'erreur PostgreSQL / Prisma pour une contrainte d'unicité violée. */
export const UNIQUE_VIOLATION = 'P2002';
