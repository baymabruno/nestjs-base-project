import { redactUrl } from './redact-url.js';

describe('redactUrl', () => {
  it('hides the token of the query', () => {
    expect(redactUrl('/api/v1/ingestion/run?token=abc123&minutes=15')).toBe(
      '/api/v1/ingestion/run?token=***&minutes=15',
    );
    expect(redactUrl('/run?minutes=15&TOKEN=abc')).toBe(
      '/run?minutes=15&TOKEN=***',
    );
  });

  it('keeps the other URLs as they are', () => {
    expect(redactUrl('/api/v1/meta/heroes?minMatches=1')).toBe(
      '/api/v1/meta/heroes?minMatches=1',
    );
  });
});
