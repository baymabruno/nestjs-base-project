import { periodDays } from './ingestion-run.schemas.js';

describe('periodDays', () => {
  it('reads days, and hours rounded up to days', () => {
    expect(periodDays('3d')).toBe(3);
    expect(periodDays('14d')).toBe(14);
    expect(periodDays('36h')).toBe(2);
    expect(periodDays('1h')).toBe(1);
    expect(periodDays('336h')).toBe(14);
  });

  it('rejects other formats and more than 14 days', () => {
    expect(periodDays('15d')).toBeNull();
    expect(periodDays('337h')).toBeNull();
    expect(periodDays('0d')).toBeNull();
    expect(periodDays('3x')).toBeNull();
    expect(periodDays('d')).toBeNull();
  });
});
