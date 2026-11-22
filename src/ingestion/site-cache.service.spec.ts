import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.validation.js';
import { SiteCacheService } from './site-cache.service.js';

const TOKEN = 'ingestion-token-0123456789abcdef0123';

const createService = (settings: Partial<Env>) =>
  new SiteCacheService(new ConfigService(settings) as ConfigService<Env, true>);

describe('SiteCacheService', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(new Response(null));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks the website to clear its cache, with the token', async () => {
    const result = await createService({
      SITE_URL: ['https://site.example.com'],
      INGESTION_TOKEN: TOKEN,
    }).clear();

    expect(result).toBe('cleared');
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://site.example.com/api/revalidate'),
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN}` },
      }),
    );
  });

  it('does nothing without the address of the website', async () => {
    expect(await createService({ INGESTION_TOKEN: TOKEN }).clear()).toBe(
      'disabled',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does nothing without the token', async () => {
    expect(
      await createService({ SITE_URL: ['https://site.example.com'] }).clear(),
    ).toBe('disabled');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not fail when the website refuses or is down', async () => {
    const service = createService({
      SITE_URL: ['https://site.example.com'],
      INGESTION_TOKEN: TOKEN,
    });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(service.clear()).resolves.toBe('failed');

    fetchMock.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));
    await expect(service.clear()).resolves.toBe('failed');
  });

  it('clears every website of the list: a site per game', async () => {
    const service = createService({
      SITE_URL: ['https://dota.example.com', 'https://bf.example.com'],
      INGESTION_TOKEN: TOKEN,
    });

    await expect(service.clear()).resolves.toBe('cleared');
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://dota.example.com/api/revalidate'),
      expect.anything(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://bf.example.com/api/revalidate'),
      expect.anything(),
    );

    // one website down: failed, the other one still cleared
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(service.clear()).resolves.toBe('failed');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
