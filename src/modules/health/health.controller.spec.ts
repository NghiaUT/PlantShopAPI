import { ServiceUnavailableException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { HealthController } from './health.controller';
import { HealthService, HealthCheckResult } from './health.service';

describe('HealthController', () => {
  const healthResult: HealthCheckResult = {
    status: 'ok',
    database: 'up',
    timestamp: '2026-12-15T00:00:00.000Z',
  };

  function createController(check: jest.Mock): HealthController {
    return new HealthController({ check } as unknown as HealthService);
  }

  it('nên khai báo route `health` ở cấp class để `GET /health` bypass prefix `/api/v1` (T-103)', () => {
    expect(Reflect.getMetadata(PATH_METADATA, HealthController)).toBe('health');
    expect(
      Object.getOwnPropertyDescriptor(HealthController.prototype, 'getHealth')?.value,
    ).toBeInstanceOf(Function);
  });

  it('nên gắn `@Public()` để healthcheck không bị `JwtAuthGuard` chặn (401)', () => {
    const descriptor = Object.getOwnPropertyDescriptor(HealthController.prototype, 'getHealth');

    expect(Reflect.getMetadata(IS_PUBLIC_KEY, descriptor?.value as object)).toBe(true);
  });

  it('nên trả nguyên kết quả của `HealthService.check()` khi DB sống', async () => {
    const check = jest.fn().mockResolvedValue(healthResult);

    await expect(createController(check).getHealth()).resolves.toBe(healthResult);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith();
  });

  it('nên ném `503` khi `HealthService.check()` thất bại (DB mất kết nối)', async () => {
    const check = jest
      .fn()
      .mockRejectedValue(new ServiceUnavailableException('Database unavailable'));

    await expect(createController(check).getHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(check).toHaveBeenCalledTimes(1);
  });
});
