import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PaginationQueryDto, toPage } from './pagination.js';

function validate(query: Record<string, string>) {
  const dto = plainToInstance(PaginationQueryDto, query);
  return { dto, errors: validateSync(dto) };
}

describe('Pagination', () => {
  it('applique les valeurs par défaut', () => {
    expect(toPage({})).toEqual({ take: 20, skip: 0 });
  });

  it('convertit les paramètres de requête en nombres', () => {
    const { dto, errors } = validate({ limit: '50', offset: '10' });
    expect(errors).toHaveLength(0);
    expect(toPage(dto)).toEqual({ take: 50, skip: 10 });
  });

  it('refuse une limite au-delà de 100 ou un décalage négatif', () => {
    expect(validate({ limit: '101' }).errors).toHaveLength(1);
    expect(validate({ offset: '-1' }).errors).toHaveLength(1);
  });
});
