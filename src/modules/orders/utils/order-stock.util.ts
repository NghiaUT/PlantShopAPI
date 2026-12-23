import { HttpStatus } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { ERROR_CODES } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';
import { Product } from '../../products/entities/product.entity';
import { OrderItem } from '../entities/order-item.entity';

/**
 * Sắp xếp danh sách item theo `productId` tăng dần để tránh deadlock khi khóa/cập nhật nhiều dòng sản phẩm (`ADR-006`).
 */
export function sortOrderItemsByProductId<T extends { productId: string }>(
  items: readonly T[] | undefined,
): T[] {
  return [...(items ?? [])].sort((a, b) =>
    a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0,
  );
}

/**
 * Hoàn tồn kho nguyên tử cho một dòng sản phẩm trong transaction.
 */
export async function restoreOrderItemStock(
  manager: EntityManager,
  item: Pick<OrderItem, 'productId' | 'quantity'>,
): Promise<void> {
  const result = await manager
    .getRepository(Product)
    .createQueryBuilder()
    .update(Product)
    .set({
      stock: () => '"stock" + :qty',
    })
    .where('id = :id', { id: item.productId })
    .setParameter('qty', item.quantity)
    .execute();

  if (result.affected !== 1) {
    throw new AppException({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: ERROR_CODES.NOT_FOUND,
      message: `Không tìm thấy sản phẩm #${item.productId}`,
    });
  }
}

/**
 * Hoàn tồn kho theo thứ tự `productId` tăng dần trong transaction.
 * Lưu ý `BR-017`: TUYỆT ĐỐI KHÔNG phát sự kiện `product.restocked`.
 */
export async function restoreOrderItemsStock(
  manager: EntityManager,
  items: readonly Pick<OrderItem, 'productId' | 'quantity'>[] | undefined,
): Promise<void> {
  const sortedItems = sortOrderItemsByProductId(items);
  for (const item of sortedItems) {
    await restoreOrderItemStock(manager, item);
  }
}
