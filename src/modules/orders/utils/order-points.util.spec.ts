import { HttpStatus } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ERROR_CODES } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';
import { User } from '../../users/entities/user.entity';
import { awardOrderEarnedPoints, refundOrderUsedPoints } from './order-points.util';

async function expectAppError(
  fn: () => Promise<unknown>,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

interface MockPointsQueryBuilder {
  update: jest.Mock;
  set: jest.Mock;
  where: jest.Mock;
  setParameter: jest.Mock;
  execute: jest.Mock;
}

function createMockEntityManager(executeResult: { affected?: number } = { affected: 1 }): {
  manager: EntityManager;
  getRepository: jest.Mock;
  createQueryBuilder: jest.Mock;
  qb: MockPointsQueryBuilder;
} {
  const qb: MockPointsQueryBuilder = {
    update: jest.fn(),
    set: jest.fn(),
    where: jest.fn(),
    setParameter: jest.fn(),
    execute: jest.fn().mockResolvedValue(executeResult),
  };

  qb.update.mockReturnValue(qb);
  qb.set.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  qb.setParameter.mockReturnValue(qb);

  const createQueryBuilder = jest.fn().mockReturnValue(qb);
  const getRepository = jest.fn().mockReturnValue({ createQueryBuilder });
  const manager = { getRepository } as unknown as EntityManager;

  return { manager, getRepository, createQueryBuilder, qb };
}

/**
 * Unit Tests cho helper `order-points.util.ts` (`T-304`, `T-301`, `BR-006`, `BR-007`).
 */
describe('order-points.util (T-304, T-301)', () => {
  const userId = '10000000-0000-4000-8000-000000000002';

  describe('refundOrderUsedPoints', () => {
    it.each([0, -1, -50])(
      'nên bỏ qua không truy vấn DB khi usedPoints = %i (<= 0)',
      async (usedPoints) => {
        const { manager, getRepository } = createMockEntityManager();

        await expect(refundOrderUsedPoints(manager, userId, usedPoints)).resolves.toBeUndefined();
        expect(getRepository).not.toHaveBeenCalled();
      },
    );

    it('nên cộng hoàn usedPoints nguyên tử vào users.green_points khi affected === 1 (BR-007)', async () => {
      const { manager, getRepository, createQueryBuilder, qb } = createMockEntityManager({
        affected: 1,
      });

      await expect(refundOrderUsedPoints(manager, userId, 50)).resolves.toBeUndefined();

      expect(getRepository).toHaveBeenCalledWith(User);
      expect(createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(qb.update).toHaveBeenCalledWith(User);
      expect(qb.set).toHaveBeenCalledTimes(1);

      const [setArg] = qb.set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(typeof setArg.greenPoints).toBe('function');
      expect(setArg.greenPoints()).toBe('"green_points" + :points');

      expect(qb.where).toHaveBeenCalledWith('id = :userId', { userId });
      expect(qb.setParameter).toHaveBeenCalledWith('points', 50);
      expect(qb.execute).toHaveBeenCalledTimes(1);
    });

    it.each([0, undefined])(
      'nên ném 404 NOT_FOUND khi user không tồn tại (affected = %s)',
      async (affected) => {
        const { manager } = createMockEntityManager({ affected });

        const err = await expectAppError(
          () => refundOrderUsedPoints(manager, userId, 25),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
        );
        expect(err.message).toContain(userId);
      },
    );
  });

  describe('awardOrderEarnedPoints', () => {
    it.each([0, -1, -23])(
      'nên bỏ qua không truy vấn DB khi earnedPoints = %i (<= 0)',
      async (earnedPoints) => {
        const { manager, getRepository } = createMockEntityManager();

        await expect(
          awardOrderEarnedPoints(manager, userId, earnedPoints),
        ).resolves.toBeUndefined();
        expect(getRepository).not.toHaveBeenCalled();
      },
    );

    it('nên cộng earnedPoints nguyên tử vào users.green_points khi affected === 1 (BR-006)', async () => {
      const { manager, getRepository, createQueryBuilder, qb } = createMockEntityManager({
        affected: 1,
      });

      await expect(awardOrderEarnedPoints(manager, userId, 23)).resolves.toBeUndefined();

      expect(getRepository).toHaveBeenCalledWith(User);
      expect(createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(qb.update).toHaveBeenCalledWith(User);
      expect(qb.set).toHaveBeenCalledTimes(1);

      const [setArg] = qb.set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(typeof setArg.greenPoints).toBe('function');
      expect(setArg.greenPoints()).toBe('"green_points" + :points');

      expect(qb.where).toHaveBeenCalledWith('id = :userId', { userId });
      expect(qb.setParameter).toHaveBeenCalledWith('points', 23);
      expect(qb.execute).toHaveBeenCalledTimes(1);
    });

    it.each([0, undefined])(
      'nên ném 404 NOT_FOUND khi user không tồn tại (affected = %s)',
      async (affected) => {
        const { manager } = createMockEntityManager({ affected });

        const err = await expectAppError(
          () => awardOrderEarnedPoints(manager, userId, 23),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
        );
        expect(err.message).toContain(userId);
      },
    );
  });
});
