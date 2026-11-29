import { describe, expect, it } from 'vitest';
import { parseSessionsQuery } from '@/lib/sessions-query';
import { decodeParam, taskHref, withQuery } from '@/lib/urls';

describe('parseSessionsQuery', () => {
  it('applies defaults and ignores invalid values', () => {
    expect(parseSessionsQuery({ page: 'abc', from: 'nope', sort: 'weird' })).toEqual({ page: 1, pageSize: 25, sort: 'recent_activity' });
  });
  it('parses filters and date bounds', () => {
    expect(parseSessionsQuery({ q: 'x', project: 'p', sort: 'total_tokens', page: '3', from: '2026-11-01', to: '2026-11-02' })).toEqual({
      page: 3, pageSize: 25, sort: 'total_tokens', search: 'x', project: 'p', from: '2026-11-01T00:00:00.000Z', to: '2026-11-02T23:59:59.999Z',
    });
  });
});

describe('urls', () => {
  it('builds and decodes task links', () => {
    expect(taskHref('claude-code:abc', 2)).toBe('/sessions/claude-code%3Aabc/tasks/2');
    expect(decodeParam('claude-code%3Aabc')).toBe('claude-code:abc');
    expect(withQuery('/sessions', { q: 'a b', page: undefined })).toBe('/sessions?q=a+b');
  });
});
