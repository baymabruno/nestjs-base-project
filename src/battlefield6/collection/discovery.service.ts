import { Injectable, Logger } from '@nestjs/common';
import {
  Bf6DiscoveryKind,
  Bf6Platform,
  Bf6PlayerSource,
  Bf6TaskStatus,
  type Bf6DiscoveryTask,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  GameToolsClient,
  GameToolsRateLimitError,
  MIN_SEARCH_TERM,
  NameSearchRateLimitError,
  SEARCH_PAGE_SIZE,
  type Platform,
} from '../gametools/gametools.client.js';
import { ALPHABET, DICTIONARY, MAX_TERM_LENGTH } from './dictionary.js';
import { PlayersService } from './players.service.js';
import { platformOf } from './refresh-policy.js';

const MINUTE_MS = 60 * 1000;
// a failed task waits 5, 10, 20... minutes; after this many tries it stops
const MAX_ATTEMPTS = 5;

const LOOKUP_PLATFORM: Record<Bf6Platform, Platform> = {
  PC: 'pc',
  PSN: 'psn',
  XBOX: 'xboxseries',
};

export interface DiscoveryResult {
  /** searches or lookups done */
  tasks: number;
  /** players new in the sample */
  players: number;
  /** EA refused the search: it waits BF6_SEARCH_COOLDOWN_MS */
  throttled: boolean;
}

/**
 * The discovery queue (bf6_discovery_tasks): lookups that only put new
 * players in the sample (bf6_players, tier NEW). Their weapons come with the
 * first check of the refresh queue. Three sources:
 * - the owners of the Portal servers online (every run);
 * - the prefix scan of the EA name directory (PREFIX tasks);
 * - the names of the seed list (NAME tasks), whose lookup brings the
 *   profile, stored as the first check.
 */
@Injectable()
export class DiscoveryService {
  private readonly logger = new Logger(DiscoveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gameTools: GameToolsClient,
    private readonly players: PlayersService,
  ) {}

  /** Adds the owners of the Portal servers online; returns how many were new */
  async sweepServerOwners(now = new Date()): Promise<number> {
    const { servers } = await this.gameTools.getServers();
    const owners = new Map(
      servers.flatMap(({ owner }) =>
        owner
          ? [
              [
                owner.personaId,
                {
                  id: owner.personaId,
                  nucleusId: owner.nucleusId,
                  platform: platformOf(owner.platform),
                },
              ] as const,
            ]
          : [],
      ),
    );
    return this.players.enqueue(
      [...owners.values()],
      Bf6PlayerSource.SERVER_OWNER,
      now,
    );
  }

  /** Queues terms of the prefix scan (4 letters or more); returns the new ones */
  async addPrefixes(terms: string[], now = new Date()): Promise<number> {
    const valid = [...new Set(terms.map((term) => term.toLowerCase()))].filter(
      (term) =>
        term.trim().length >= MIN_SEARCH_TERM && term.length <= MAX_TERM_LENGTH,
    );
    if (valid.length === 0) return 0;
    const { count } = await this.prisma.bf6DiscoveryTask.createMany({
      data: valid.map((term) => ({
        kind: Bf6DiscoveryKind.PREFIX,
        term,
        platform: Bf6Platform.PC,
        source: Bf6PlayerSource.DICTIONARY,
        nextAttemptAt: now,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  /**
   * Queues exact names: the seed list, or a search of the website that
   * GameTools could not answer. Returns the new ones.
   */
  async addNames(
    names: string[],
    platform: Bf6Platform,
    now = new Date(),
    source: Bf6PlayerSource = Bf6PlayerSource.SEED,
  ): Promise<number> {
    if (names.length === 0) return 0;
    const { count } = await this.prisma.bf6DiscoveryTask.createMany({
      data: names.map((term) => ({
        kind: Bf6DiscoveryKind.NAME,
        term,
        platform,
        source,
        nextAttemptAt: now,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  /**
   * Runs the prefix scan until the deadline (ms): each search waits its turn
   * (BF6_SEARCH_INTERVAL_MS), so this runs beside the refreshes. The first
   * run queues the dictionary. A full page opens the longer terms. Stops
   * when EA refuses a search.
   */
  async scanPrefixes(
    deadline: number,
    now = new Date(),
  ): Promise<DiscoveryResult> {
    const result: DiscoveryResult = { tasks: 0, players: 0, throttled: false };
    if (
      (await this.prisma.bf6DiscoveryTask.count({
        where: { kind: Bf6DiscoveryKind.PREFIX },
      })) === 0
    ) {
      await this.addPrefixes(DICTIONARY, now);
    }

    while (Date.now() < deadline) {
      const task = await this.nextTask(Bf6DiscoveryKind.PREFIX, now);
      if (!task) break;
      try {
        const names = await this.gameTools.searchNames(
          task.term,
          new Date(deadline),
        );
        // the next search slot comes after the deadline (a cooldown)
        if (names === null) break;
        const found = await this.players.enqueue(
          names.map((name) => ({
            id: name.personaId,
            nucleusId: name.nucleusId,
            platform: platformOf(name.platform),
            name: name.name,
          })),
          Bf6PlayerSource.DICTIONARY,
          now,
        );
        // a full page: more names start with the term
        if (
          names.length >= SEARCH_PAGE_SIZE &&
          task.term.length < MAX_TERM_LENGTH
        ) {
          await this.addPrefixes(
            [...ALPHABET].map((char) => task.term + char),
            now,
          );
        }
        await this.finish(task, found);
        result.tasks++;
        result.players += found;
      } catch (error) {
        if (error instanceof NameSearchRateLimitError) {
          result.throttled = true;
          break;
        }
        await this.fail(task, error as Error, now);
        if (error instanceof GameToolsRateLimitError) break;
      }
    }
    return result;
  }

  /**
   * Looks up the queued names (the seed list and the searches that failed),
   * up to limit or until the deadline: a player found enters the sample with
   * the first check and the source of the task
   */
  async lookUpNames(
    { limit, deadline }: { limit: number; deadline: number },
    now = new Date(),
  ): Promise<DiscoveryResult & { notFound: string[] }> {
    const result = {
      tasks: 0,
      players: 0,
      throttled: false,
      notFound: [] as string[],
    };
    while (result.tasks < limit && Date.now() < deadline) {
      const task = await this.nextTask(Bf6DiscoveryKind.NAME, now);
      if (!task) break;
      try {
        const found = await this.players.findByName(
          task.term,
          LOOKUP_PLATFORM[task.platform],
          task.source,
          now,
        );
        if (!found) result.notFound.push(task.term);
        const added = found?.isNew ? 1 : 0;
        await this.finish(task, added);
        result.tasks++;
        result.players += added;
      } catch (error) {
        await this.fail(task, error as Error, now);
        if (error instanceof GameToolsRateLimitError) {
          result.throttled = true;
          break;
        }
      }
    }
    return result;
  }

  /** Pending tasks of each kind: the size of the discovery queue */
  async pending(): Promise<Record<Bf6DiscoveryKind, number>> {
    const rows = await this.prisma.bf6DiscoveryTask.groupBy({
      by: ['kind'],
      where: { status: Bf6TaskStatus.PENDING },
      _count: { _all: true },
    });
    const counts = { PREFIX: 0, NAME: 0 };
    for (const row of rows) counts[row.kind] = row._count._all;
    return counts;
  }

  /** The oldest task due of the kind (the prefixes in breadth order) */
  private nextTask(kind: Bf6DiscoveryKind, now: Date) {
    return this.prisma.bf6DiscoveryTask.findFirst({
      where: {
        kind,
        status: Bf6TaskStatus.PENDING,
        nextAttemptAt: { lte: now },
      },
      orderBy: { id: 'asc' },
    });
  }

  private finish(task: Bf6DiscoveryTask, found: number) {
    return this.prisma.bf6DiscoveryTask.update({
      where: { id: task.id },
      data: {
        status: Bf6TaskStatus.DONE,
        attempts: { increment: 1 },
        found,
        doneAt: new Date(),
        lastError: null,
      },
    });
  }

  /** Tries again in 5, 10, 20... minutes; gives up after MAX_ATTEMPTS */
  private async fail(task: Bf6DiscoveryTask, error: Error, now: Date) {
    const attempts = task.attempts + 1;
    this.logger.warn(`Discovery "${task.term}" failed: ${error.message}`);
    await this.prisma.bf6DiscoveryTask.update({
      where: { id: task.id },
      data: {
        attempts,
        lastError: error.message.slice(0, 500),
        status:
          attempts >= MAX_ATTEMPTS
            ? Bf6TaskStatus.FAILED
            : Bf6TaskStatus.PENDING,
        nextAttemptAt: new Date(
          now.getTime() + 5 * MINUTE_MS * 2 ** (attempts - 1),
        ),
      },
    });
  }
}
