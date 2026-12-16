import { ApiProperty } from '@nestjs/swagger';
import { PublicProductListItemResponseDto } from '../../products/dto/product-response.dto';

/**
 * DTO phần tử trong danh sách yêu thích (`GET /api/v1/wishlists`, `T-204`, `FR-027`, `BR-001`, `BR-015`).
 *
 * Lưu ý:
 * - Bao gồm cả sản phẩm đã trở nên không khả dụng (`product.isActive = false` hoặc `category.isActive = false`)
 *   kèm cờ `isAvailable: false` để khách hàng biết và tự xóa.
 */
export class WishlistItemResponseDto {
  @ApiProperty({ format: 'uuid', description: 'UUID bản ghi wishlist' })
  id: string;

  @ApiProperty({ format: 'uuid', description: 'UUID sản phẩm' })
  productId: string;

  @ApiProperty({
    example: true,
    description:
      'Sản phẩm còn khả dụng hay không (`product.isActive && category.isActive`, BR-001 / BR-015)',
  })
  isAvailable: boolean;

  @ApiProperty({
    type: () => PublicProductListItemResponseDto,
    description: 'Thông tin tóm tắt sản phẩm (kèm thumbnailUrl)',
  })
  product: PublicProductListItemResponseDto;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Thời điểm thêm sản phẩm vào wishlist (UTC)',
  })
  createdAt: Date;
}

/**
 * DTO phản hồi khi thêm sản phẩm vào wishlist (`POST /api/v1/wishlists/:productId`, `200 OK`, `T-204`, `FR-027`).
 */
export class AddWishlistResponseDto {
  @ApiProperty({ example: true })
  added: boolean;

  @ApiProperty({ format: 'uuid' })
  productId: string;
}

/**
 * DTO phản hồi khi xóa sản phẩm khỏi wishlist (`DELETE /api/v1/wishlists/:productId`, `200 OK`, `T-204`, `FR-027`).
 */
export class RemoveWishlistResponseDto {
  @ApiProperty({ example: true })
  removed: boolean;

  @ApiProperty({ format: 'uuid' })
  productId: string;
}
