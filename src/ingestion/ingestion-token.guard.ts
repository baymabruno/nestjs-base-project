import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { Env } from '../config/env.validation.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Accepts only the requests with "Authorization: Bearer <INGESTION_TOKEN>".
 * Without INGESTION_TOKEN the route does not exist (404).
 */
@Injectable()
export class IngestionTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(context: ExecutionContext): boolean {
    const token = this.config.get('INGESTION_TOKEN', { infer: true });
    if (!token) throw new NotFoundException();

    const header = context.switchToHttp().getRequest<Request>()
      .headers.authorization;
    const [scheme, value] = header?.split(' ') ?? [];
    // compares digests: same length and constant time
    if (
      scheme !== 'Bearer' ||
      !value ||
      !timingSafeEqual(digest(value), digest(token))
    ) {
      throw new UnauthorizedException('Invalid ingestion token');
    }
    return true;
  }
}
