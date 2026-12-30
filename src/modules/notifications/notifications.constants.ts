/**
 * Các hằng số giới hạn cột & nội dung mặc định cho `NotificationsModule`
 * (`T-205`, `US-11`, `FR-028`, `BR-016`, `docs/architecture/data-model.md` §4.2).
 */
export const NOTIFICATION_TITLE_MAX_LENGTH = 200;
export const NOTIFICATION_MESSAGE_MAX_LENGTH = 500;

/**
 * Tiêu đề mặc định cho thông báo có hàng trở lại (`type = BACK_IN_STOCK`).
 */
export const BACK_IN_STOCK_NOTIFICATION_TITLE = 'Sản phẩm bạn yêu thích đã có hàng trở lại';

/**
 * Tiêu đề mặc định cho thông báo Agent đặt đơn COD (`type = AGENT_ORDER_PLACED`, `T-412`, `FR-033`, `BR-034`).
 */
export const AGENT_ORDER_PLACED_NOTIFICATION_TITLE = 'Trợ lý AI vừa đặt một đơn hàng COD';
