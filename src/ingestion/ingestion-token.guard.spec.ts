import {
  ExecutionContext,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.validation.js';
import { IngestionTokenGuard } from './ingestion-token.guard.js';

const TOKEN = 'a'.repeat(32);

const contextWith = (authorization?: string, query: object = {}) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization }, query }),
    }),
  }) as ExecutionContext;

const guardWith = (token?: string) =>
  new IngestionTokenGuard(
    new ConfigService({ INGESTION_TOKEN: token }) as ConfigService<Env, true>,
  );

describe('IngestionTokenGuard', () => {
  it('accepts the configured token', () => {
    expect(guardWith(TOKEN).canActivate(contextWith(`Bearer ${TOKEN}`))).toBe(
      true,
    );
  });

  it.each([
    ['no header', undefined],
    ['another token', `Bearer ${'b'.repeat(32)}`],
    ['another scheme', `Basic ${TOKEN}`],
    ['a shorter token', 'Bearer aaa'],
  ])('rejects %s', (_, header) => {
    expect(() => guardWith(TOKEN).canActivate(contextWith(header))).toThrow(
      UnauthorizedException,
    );
  });

  it('does not accept the token in the query', () => {
    expect(() =>
      guardWith(TOKEN).canActivate(contextWith(undefined, { token: TOKEN })),
    ).toThrow(UnauthorizedException);
  });

  it('hides the route when no token is configured', () => {
    expect(() =>
      guardWith(undefined).canActivate(contextWith(`Bearer ${TOKEN}`)),
    ).toThrow(NotFoundException);
  });
});
