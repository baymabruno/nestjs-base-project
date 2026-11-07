import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { Env } from '../../config/env.validation.js';
import {
  symggInfoSchema,
  weaponSpecSchema,
  type SymggInfo,
  type WeaponSpec,
} from './symgg.schemas.js';

export interface SymggData {
  info: SymggInfo;
  weapons: WeaponSpec[];
}

/**
 * Reads the Sym.gg data of the weapons (SYMGG_DATA_URL), a JSON file updated
 * by Sym.gg at each patch of the game. A weapon that does not follow the
 * expected format is skipped (and logged), so one change does not stop the
 * others.
 */
@Injectable()
export class SymggClient {
  private readonly logger = new Logger(SymggClient.name);
  private readonly url: string;

  constructor(
    private readonly http: HttpService,
    config: ConfigService<Env, true>,
  ) {
    this.url = config.get('SYMGG_DATA_URL', { infer: true });
  }

  async getData(): Promise<SymggData> {
    const response = await this.http.axiosRef.get<unknown>(this.url);
    const { info, ...entries } = z
      .object({ info: symggInfoSchema })
      .catchall(z.unknown())
      .parse(response.data);

    const weapons: WeaponSpec[] = [];
    for (const [key, value] of Object.entries(entries)) {
      const weapon = weaponSpecSchema.safeParse(value);
      if (weapon.success) weapons.push(weapon.data);
      else this.logger.warn(`Sym.gg weapon ${key} skipped: unexpected format`);
    }
    return { info, weapons };
  }
}
