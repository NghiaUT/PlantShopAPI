import { HttpStatus } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { ERROR_CODES } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';
import { User } from '../../users/entities/user.entity';

async function addUserGreenPoints(
  manager: EntityManager,
  userId: string,
  points: number,
): Promise<void> {
  if (points <= 0) {
    return;
  }

  const result = await manager
    .getRepository(User)
    .createQueryBuilder()
    .update(User)
    .set({
      greenPoints: () => '"green_points" + :points',
    })
    .where('id = :userId', { userId })
    .setParameter('points', points)
    .execute();

  if (result.affected !== 1) {
    throw new AppException({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: ERROR_CODES.NOT_FOUND,
      message: `Không tìm thấy người dùng #${userId}`,
    });
  }
}

/**
 * Hoàn 100% `usedPoints` về `users.green_points` trong cùng transaction (`T-301`, `FR-018`, `FR-019`, `FR-021`, `FR-023`, `BR-007`).
 */
export async function refundOrderUsedPoints(
  manager: EntityManager,
  userId: string,
  usedPoints: number,
): Promise<void> {
  await addUserGreenPoints(manager, userId, usedPoints);
}

/**
 * Cộng `earnedPoints` vào `users.green_points` đúng 1 lần khi đơn hoàn tất `DELIVERED` (`T-301`, `FR-019`, `BR-006`, `IT-03`).
 */
export async function awardOrderEarnedPoints(
  manager: EntityManager,
  userId: string,
  earnedPoints: number,
): Promise<void> {
  await addUserGreenPoints(manager, userId, earnedPoints);
}
