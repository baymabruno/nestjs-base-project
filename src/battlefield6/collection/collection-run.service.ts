import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.validation.js';
import { Bf6PlayerSource } from '../../generated/prisma/client.js';
import { IngestionRunner } from '../../ingestion/ingestion-runner.js';
import { IngestionRunQuery } from '../../ingestion/ingestion.schemas.js';
import { JobStateService } from '../../ingestion/job-state.service.js';
import { SiteCacheService } from '../../ingestion/site-cache.service.js';
import {
  MetaAggregationService,
  RETENTION_MS,
} from '../stats/meta-aggregation.service.js';
import type {
  Battlefield6Run,
  PlayersImport,
  PlayersImportResult,
} from './collection.schemas.js';
import { DiscoveryService } from './discovery.service.js';
import { PlayersService } from './players.service.js';
import { platformOf } from './refresh-policy.js';
import { SeasonsService } from './seasons.service.js';
import { WeaponSpecsService } from './weapon-specs.service.js';

export const BF6_LOCK = 'battlefield-6';
// the lock outlives the longest run, so it never expires while one runs
const LOCK_MARGIN_MS = 2 * 60 * 1000;
// time kept at the end of a run for the meta and the cleanup
const FINISH_MS = 30 * 1000;

/**
 * One collection run of Battlefield 6, for a scheduler that calls
 * GET /api/v1/battlefield-6/ingestion/run (docs/BATTLEFIELD-6.md):
 * 1. the weapon attributes (Sym.gg) and the seasons;
 * 2. discovery: the owners of the Portal servers;
 * 3. until BF6_MAX_SECONDS, side by side and sharing the request
 *    slots: the names of the seed list and then the refresh queue (by tier);
 *    the prefix scan of the EA directory, at its own pace;
 * 4. the meta of the windows (24 h and 7 days) and the cleanup.
 * A failed step is reported and the run goes on.
 */
@Injectable()
export class Battlefield6RunService implements IngestionRunner {
  readonly game = 'battlefield-6';
  readonly lock = BF6_LOCK;
  private readonly logger = new Logger(Battlefield6RunService.name);
  private readonly maxMs: number;
  private readonly playersPerRun: number;
  private readonly seedNamesPerRun: number;
  private readonly discoverOwners: boolean;
  private readonly dictionaryScan: boolean;

  constructor(
    private readonly specs: WeaponSpecsService,
    private readonly seasons: SeasonsService,
    private readonly players: PlayersService,
    private readonly discovery: DiscoveryService,
    private readonly meta: MetaAggregationService,
    private readonly jobs: JobStateService,
    private readonly siteCache: SiteCacheService,
    config: ConfigService<Env, true>,
  ) {
    this.maxMs = config.get('BF6_MAX_SECONDS', { infer: true }) * 1000;
    this.playersPerRun = config.get('BF6_PLAYERS_PER_RUN', { infer: true });
    this.seedNamesPerRun = config.get('BF6_SEED_NAMES_PER_RUN', {
      infer: true,
    });
    this.discoverOwners = config.get('BF6_DISCOVER_SERVER_OWNERS', {
      infer: true,
    });
    this.dictionaryScan = config.get('BF6_DICTIONARY_SCAN', { infer: true });
  }

  // the minutes of the query are for the quota of Dota 2: no quota here
  async run(
    _query: IngestionRunQuery,
    now = new Date(),
  ): Promise<Battlefield6Run> {
    const started = Date.now();
    const locked = await this.jobs.tryLock(
      BF6_LOCK,
      this.maxMs + LOCK_MARGIN_MS,
      now,
    );
    if (!locked) {
      throw new ConflictException('A collection run is already in progress');
    }

    const errors: Record<string, string> = {};
    const step = async <T>(
      name: string,
      job: () => Promise<T>,
    ): Promise<T | null> => {
      try {
        return await job();
      } catch (error) {
        errors[name] = (error as Error).message;
        this.logger.error(`${name} failed: ${errors[name]}`);
        return null;
      }
    };
    const deadline = started + Math.max(this.maxMs - FINISH_MS, 0);

    try {
      const specs = await step('specs', () => this.specs.sync(now));
      // without the list, the season stored by the last run
      const season =
        (await step('season', () => this.seasons.sync())) ??
        (await this.seasons.current());
      const serverOwners = this.discoverOwners
        ? await step('serverOwners', () =>
            this.discovery.sweepServerOwners(now),
          )
        : null;

      // the refresh queue (after the seed names) and the prefix scan, side
      // by side: they share the request slots of the limiter
      const refreshQueue = async () => {
        const names = await step('seedNames', () =>
          this.discovery.lookUpNames(
            { limit: this.seedNamesPerRun, deadline },
            now,
          ),
        );
        const refresh = await step('refresh', () =>
          this.players.refreshDue({ limit: this.playersPerRun, deadline }, now),
        );
        return { names, refresh };
      };
      const [{ names, refresh }, prefixes] = await Promise.all([
        refreshQueue(),
        this.dictionaryScan
          ? step('prefixScan', () => this.discovery.scanPrefixes(deadline, now))
          : Promise.resolve(null),
      ]);

      // the meta up to the end of the checks
      const end = new Date(now.getTime() + (Date.now() - started));
      const meta = season
        ? await step('meta', () => this.meta.refresh(season.startedAt, end))
        : null;
      const deleted = await step('cleanup', () =>
        this.players.deleteSnapshotsBefore(
          new Date(end.getTime() - RETENTION_MS),
        ),
      );
      const queues = await step('queues', async () => ({
        players: await this.players.countByTier(),
        discovery: await this.discovery.pending(),
      }));
      await this.siteCache.clear();

      const result: Battlefield6Run = {
        ok: Object.keys(errors).length === 0,
        startedAt: now.toISOString(),
        durationMs: Date.now() - started,
        specs,
        season: season?.name ?? null,
        serverOwners,
        seedNames: names && {
          lookups: names.tasks,
          players: names.players,
          notFound: names.notFound,
        },
        prefixScan: prefixes && {
          searches: prefixes.tasks,
          players: prefixes.players,
          throttled: prefixes.throttled,
        },
        refresh,
        meta,
        deleted,
        queues,
        errors,
      };
      this.logger.log(
        `Collection run: ${refresh?.checked ?? '-'} checked (${refresh?.active ?? '-'} active), ${prefixes?.players ?? '-'} found by prefix, ${serverOwners ?? '-'} server owners in ${result.durationMs}ms`,
      );
      // GET /api/v1/battlefield-6/ingestion/status shows it
      await this.jobs.saveResult(BF6_LOCK, result);
      return result;
    } finally {
      await this.jobs.unlock(BF6_LOCK);
    }
  }

  /**
   * The seed list, queued for the next runs: the ids go to the refresh queue
   * at once, the names (looked up one by one) and the prefixes (searched in
   * the EA directory) to the discovery queue
   */
  async importPlayers(
    { ids, names, platform, prefixes }: PlayersImport,
    now = new Date(),
  ): Promise<PlayersImportResult> {
    const playerPlatform = platformOf(platform);
    return {
      players: await this.players.enqueue(
        ids.map(({ id, nucleusId }) => ({
          id,
          nucleusId,
          platform: playerPlatform,
        })),
        Bf6PlayerSource.SEED,
        now,
      ),
      names: await this.discovery.addNames(names, playerPlatform, now),
      prefixes: await this.discovery.addPrefixes(prefixes, now),
    };
  }
}
