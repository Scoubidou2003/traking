import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { LogsService } from '@/server/modules/logs/logs.service';
import { STORAGE_PROVIDER } from '@/server/modules/storage/storage.types';
import { BadRequestException } from '@/server/http/exceptions';

describe('LogsService', () => {
  let module: TestingModule;
  let service: LogsService;

  const mockStorage = {
    list: jest.fn(),
    getDownloadUrl: jest.fn(),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [LogsService, { provide: STORAGE_PROVIDER, useValue: mockStorage }],
    }).compile();
    service = module.get<LogsService>(LogsService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  describe('listArchives', () => {
    it('lists application archives newest-first', async () => {
      mockStorage.list.mockResolvedValue([
        { key: 'archives/logs/a', size: 1, lastModified: new Date('2026-01-01') },
        { key: 'archives/logs/b', size: 1, lastModified: new Date('2026-02-01') },
      ]);

      const result = await service.listArchives('application');

      expect(mockStorage.list).toHaveBeenCalledWith('archives/logs/');
      expect(result.map((o) => o.key)).toEqual(['archives/logs/b', 'archives/logs/a']);
    });

    it('lists audit archives from the audit prefix', async () => {
      mockStorage.list.mockResolvedValue([]);
      await service.listArchives('audit');
      expect(mockStorage.list).toHaveBeenCalledWith('archives/audit-logs/');
    });
  });

  describe('getDownloadUrl', () => {
    it('presigns a valid archive key with a short TTL', async () => {
      mockStorage.getDownloadUrl.mockResolvedValue('https://signed');
      const url = await service.getDownloadUrl('archives/logs/2026-01-01.jsonl.gz');
      expect(url).toBe('https://signed');
      expect(mockStorage.getDownloadUrl).toHaveBeenCalledWith('archives/logs/2026-01-01.jsonl.gz', {
        expiresIn: 300,
      });
    });

    it('rejects a key outside the archive prefixes', async () => {
      await expect(service.getDownloadUrl('files/secret.txt')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(mockStorage.getDownloadUrl).not.toHaveBeenCalled();
    });
  });
});
