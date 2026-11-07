import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Env } from '../../config/env.validation.js';
import { Battlefield6RunService } from './collection-run.service.js';
import { Battlefield6Scheduler } from './collection.scheduler.js';

describe('Battlefield6Scheduler', () => {
  let registry: SchedulerRegistry;
  let run: ReturnType<typeof vi.fn>;
  let scheduler: Battlefield6Scheduler;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    registry = new SchedulerRegistry();
    run = vi.fn().mockResolvedValue({ ok: true, errors: {} });
    scheduler = new Battlefield6Scheduler(
      { run } as unknown as Battlefield6RunService,
      registry,
      new ConfigService({ BF6_INTERVAL_MINUTES: 60 }) as ConfigService<
        Env,
        true
      >,
    );
  });

  afterEach(() => {
    for (const name of registry.getIntervals()) registry.deleteInterval(name);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs at start and every BF6_INTERVAL_MINUTES', async () => {
    scheduler.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);

    expect(registry.getIntervals()).toEqual(['battlefield-6']);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('skips quietly while another run holds the lock', async () => {
    run.mockRejectedValueOnce(new ConflictException());

    await scheduler.run();

    expect(Logger.prototype.error).not.toHaveBeenCalled();
  });

  it('logs a failed run without stopping', async () => {
    run.mockRejectedValueOnce(new Error('GameTools down'));

    await scheduler.run();
    await scheduler.run();

    expect(Logger.prototype.error).toHaveBeenCalledWith(
      'Battlefield 6 collection failed: GameTools down',
    );
    expect(run).toHaveBeenCalledTimes(2);
  });
});
