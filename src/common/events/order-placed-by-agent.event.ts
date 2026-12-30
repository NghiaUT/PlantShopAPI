/**
 * Hằng số tên sự kiện và kiểu payload chuẩn cho sự kiện nội bộ `order.placed_by_agent`
 * (`T-412`, `US-24`, `FR-033`, `BR-034`, `NFR-013`, `ADR-019`, `docs/architecture/architecture.md` §5.2).
 *
 * Lưu ý kiến trúc:
 * - Đặt trong `src/common/events/` để tách rời `OrdersModule` (bên phát) và `NotificationsModule` (bên lắng nghe),
 *   tránh phụ thuộc vòng giữa các domain module.
 * - Chỉ phát từ `OrdersService.createCustomerOrder()` **sau khi transaction đặt đơn bởi Agent PAT đã commit**
 *   (`BR-034`).
 */
export const ORDER_PLACED_BY_AGENT_EVENT = 'order.placed_by_agent';

export interface OrderPlacedByAgentEvent {
  orderId: string;
  userId: string;
  tokenId: string;
  tokenName: string;
  totalAmount: number;
}
