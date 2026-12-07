import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { type DataSource } from 'typeorm';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('throws ServiceUnavailableException when DataSource is missing or uninitialized', async () => {
    const withoutDs = new HealthService(undefined);
    await expect(withoutDs.check()).rejects.toBeInstanceOf(ServiceUnavailableException);

    const uninitializedDs = new HealthService({ isInitialized: false } as DataSource);
    await expect(uninitializedDs.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('returns status ok and database up when SELECT 1 succeeds', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const service = new HealthService({ isInitialized: true, query } as unknown as DataSource);

    const result = await service.check();
    expect(query).toHaveBeenCalledWith('SELECT 1');
    expect(result.status).toBe('ok');
    expect(result.database).toBe('up');
    expect(typeof result.timestamp).toBe('string');
  });

  it('throws ServiceUnavailableException when SELECT 1 fails', async () => {
    const query = jest.fn().mockRejectedValue(new Error('connection refused'));
    const service = new HealthService({ isInitialized: true, query } as unknown as DataSource);

    await expect(service.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(errorSpy).toHaveBeenCalled();
  });
});
