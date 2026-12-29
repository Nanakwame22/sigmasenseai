import { expect, test } from 'vitest';
import { parseReadings, parseDate, parseNumber } from './readingsCsv';

test('invalid dates cannot roll over into a later month', () => {
  expect(parseDate('2025-02-29', 'iso')).toBeNull();
  expect(parseDate('2024-02-29', 'iso')?.getDate()).toBe(29);
  expect(parseDate('2026-04-31T14:00:00Z', 'iso')).toBeNull();
  expect(parseDate('2026', 'iso')).toBeNull();
  expect(parseDate('12/09/2025 09:77', 'mdy')).toBeNull();
});

test('preserves zero and valid grouped numbers, rejects ambiguous numeric fields', () => {
  expect(parseNumber('0')).toBe(0);
  expect(parseNumber('($1,200.40)')).toBe(-1200.4);
  expect(parseNumber('1,2')).toBeNull();
  expect(parseNumber('1 2')).toBeNull();
});

test('matches repeated timestamps before chunking and rejects conflicting readings', () => {
  const header = 'Date,Metric,Value,Unit\n';
  const row = '2025-01-01,Wait,32,min\n';
  const result = parseReadings(header + row.repeat(5001));
  if ('error' in result) throw new Error(result.error);
  expect(result.rows).toHaveLength(1);
  expect(parseReadings(header + row + '2025-01-01,wait,40,min')).toHaveProperty('error');
});

test('bad headers and broken quoting block preview', () => {
  for (const csv of ['Date,A,a\n2025-01-01,1,2', 'Date,A\n2025-01-01,"3', 'Date,A\n2025-01-01,1,000']) {
    expect(parseReadings(csv)).toHaveProperty('error');
  }
});
