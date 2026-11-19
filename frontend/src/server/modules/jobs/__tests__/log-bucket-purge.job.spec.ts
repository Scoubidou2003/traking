import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { ConfigService } from '@/server/config';
import { LogBucketPurgeJob } from '@/server/modules/jobs/log-bucket-purge.job';
import { LoggerService } from '@/server/logging/logger';
import { STORAGE_PROVIDER } from '@/server/modules/storage/storage.types';

describe('LogBucketPurgeJob', () => {
  let module: TestingModule;
  let job: LogBucketPurgeJob;

  const mockStorage = { list: jest.fn(), remove: jest.fn() };
  const mockLogger = { log: jest.fn(), error: jest.fn() };
  const mockConfig = { get: jest.fn((_k: string, def?: unknown) => def) };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        LogBucketPurgeJob,
        { provide: ConfigService, useValue: mockConfig },
        { provide: LoggerService, useValue: mockLogger },
        { provide: STORAGE_PROVIDER, useValue: mockStorage },
      ],
    }).compile();
    job = module.get<LogBucketPurgeJob>(LogBucketPurgeJob);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  it('removes only objects older than the retention window', async () => {
    const old = new Date(Date.now() - 400 * 86400_000);
    const fresh = new Date();
    // Both archive prefixes are queried; return old+fresh for the first, empty for the second.
    mockStorage.list
      .mockResolvedValueOnce([
        { key: 'archives/logs/old.gz', size: 1, lastModified: old },
        { key: 'archives/logs/fresh.gz', size: 1, lastModified: fresh },
      ])
      .mockResolvedValueOnce([]);

    await job.run();

    expect(mockStorage.remove).toHaveBeenCalledTimes(1);
    expect(mockStorage.remove).toHaveBeenCalledWith('archives/logs/old.gz');
  });

  it('skips objects with no lastModified', async () => {
    mockStorage.list.mockResolvedValue([{ key: 'archives/logs/x.gz', size: 1 }]);
    await job.run();
    expect(mockStorage.remove).not.toHaveBeenCalled();
  });
});
