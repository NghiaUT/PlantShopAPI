/**
 * Hằng số tên sự kiện và kiểu payload chuẩn cho sự kiện nội bộ `product.restocked`
 * (`T-205`, `US-11`, `FR-028`, `BR-016`, `BR-017`, `ADR-010`, `docs/architecture/architecture.md` §5.2).
 *
 * Lưu ý kiến trúc:
 * - Đặt trong `src/common/events/` để tách rời `ProductsModule` (bên phát) và `NotificationsModule` (bên lắng nghe),
 *   tránh phụ thuộc vòng giữa các domain module.
 * - Chỉ phát từ `ProductsService.adjustStock()` **sau khi transaction cập nhật kho đã commit**
 *   khi `oldStock === 0 && newStock > 0` và sản phẩm đang khả dụng (`BR-001`, `BR-016`).
 * - Tuyệt đối KHÔNG phát khi hoàn kho do hủy đơn (`BR-017`).
 */
export const PRODUCT_RESTOCKED_EVENT = 'product.restocked';

export interface ProductRestockedEvent {
  productId: string;
  productName: string;
}
