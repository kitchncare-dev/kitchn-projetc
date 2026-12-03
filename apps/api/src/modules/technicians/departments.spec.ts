import {
  departmentFromPostalCode,
  isMetropolitanDepartment,
  METROPOLITAN_DEPARTMENTS,
} from './departments.js';

describe('départements de métropole', () => {
  it('96 départements, Corse comprise, sans 20 ni outre-mer', () => {
    expect(METROPOLITAN_DEPARTMENTS).toHaveLength(96);
    expect(isMetropolitanDepartment('01')).toBe(true);
    expect(isMetropolitanDepartment('2A')).toBe(true);
    expect(isMetropolitanDepartment('95')).toBe(true);
    expect(isMetropolitanDepartment('20')).toBe(false);
    expect(isMetropolitanDepartment('971')).toBe(false);
    expect(isMetropolitanDepartment('1')).toBe(false);
  });

  it('déduit le département du code postal', () => {
    expect(departmentFromPostalCode('75011')).toBe('75');
    expect(departmentFromPostalCode('01000')).toBe('01');
    expect(departmentFromPostalCode('20000')).toBe('2A');
    expect(departmentFromPostalCode('20169')).toBe('2A');
    expect(departmentFromPostalCode('20200')).toBe('2B');
    expect(departmentFromPostalCode('20600')).toBe('2B');
  });

  it('refuse l’outre-mer, Monaco et les codes invalides', () => {
    expect(departmentFromPostalCode('97400')).toBeNull();
    expect(departmentFromPostalCode('98000')).toBeNull();
    expect(departmentFromPostalCode('00100')).toBeNull();
    expect(departmentFromPostalCode('7501')).toBeNull();
    expect(departmentFromPostalCode('ABCDE')).toBeNull();
  });
});
