import {
  CancelledBy,
  CareLevel,
  ERROR_CODES,
  LightRequirement,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSize,
  ProductType,
  ReviewStatus,
  ReviewTag,
  SoilType,
} from '../types/api';
import { ApiError } from './api-client';

const vndFormatter = new Intl.NumberFormat('vi-VN');
const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
});

export function formatVnd(amount: number): string {
  return `${vndFormatter.format(amount)} ₫`;
}

export function formatDateTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeFormatter.format(date);
}

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  [ProductType.PLANT]: 'Cây cảnh',
  [ProductType.POT]: 'Chậu cây',
  [ProductType.SOIL_FERTILIZER]: 'Đất & Phân bón',
  [ProductType.MEDICINE]: 'Thuốc & Chăm sóc',
};

export const PRODUCT_SIZE_LABELS: Record<ProductSize, string> = {
  [ProductSize.SMALL]: 'Nhỏ (Để bàn)',
  [ProductSize.MEDIUM]: 'Vừa',
  [ProductSize.LARGE]: 'Lớn (Đặt sàn)',
};

export const LIGHT_LABELS: Record<LightRequirement, string> = {
  [LightRequirement.LOW_LIGHT]: 'Ít sáng (Trong nhà)',
  [LightRequirement.MEDIUM_LIGHT]: 'Ánh sáng tán xạ',
  [LightRequirement.BRIGHT_LIGHT]: 'Nhiều nắng / Cửa sổ',
};

export const CARE_LEVEL_LABELS: Record<CareLevel, string> = {
  [CareLevel.EASY]: 'Dễ chăm sóc',
  [CareLevel.MEDIUM]: 'Trung bình',
  [CareLevel.HARD]: 'Cần kinh nghiệm',
};

export const SOIL_TYPE_LABELS: Record<SoilType, string> = {
  [SoilType.STANDARD]: 'Đất tiêu chuẩn',
  [SoilType.WELL_DRAINING]: 'Đất thoát nước tốt',
  [SoilType.MOISTURE_RETAINING]: 'Đất giữ ẩm',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  [PaymentMethod.COD]: 'Thanh toán khi nhận hàng (COD)',
  [PaymentMethod.VNPAY]: 'Thanh toán VNPay',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'Chờ xử lý',
  [OrderStatus.CONFIRMED]: 'Đã xác nhận',
  [OrderStatus.SHIPPING]: 'Đang giao hàng',
  [OrderStatus.DELIVERED]: 'Đã giao hàng',
  [OrderStatus.CANCELLED]: 'Đã hủy',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  [PaymentStatus.UNPAID]: 'Chưa thanh toán',
  [PaymentStatus.PAID]: 'Đã thanh toán',
  [PaymentStatus.FAILED]: 'Thanh toán thất bại',
  [PaymentStatus.EXPIRED]: 'Quá hạn thanh toán',
  [PaymentStatus.REFUND_PENDING]: 'Chờ hoàn tiền',
  [PaymentStatus.REFUNDED]: 'Đã hoàn tiền',
};

export const CANCELLED_BY_LABELS: Record<CancelledBy, string> = {
  [CancelledBy.CUSTOMER]: 'Khách hàng',
  [CancelledBy.ADMIN]: 'Quản trị viên',
  [CancelledBy.SYSTEM]: 'Hệ thống',
};

export const REVIEW_TAG_LABELS: Record<ReviewTag, string> = {
  [ReviewTag.PACKAGING_SAFE]: 'Đóng gói an toàn',
  [ReviewTag.HEALTHY_ROOTS]: 'Rễ khỏe mạnh',
  [ReviewTag.MATCHES_PHOTO]: 'Đúng như hình',
  [ReviewTag.FAST_DELIVERY]: 'Giao hàng nhanh',
};

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  [ReviewStatus.VISIBLE]: 'Hiển thị',
  [ReviewStatus.HIDDEN]: 'Đã ẩn',
};

export const ERROR_CODE_MESSAGES: Record<string, string> = {
  [ERROR_CODES.VALIDATION_ERROR]: 'Dữ liệu nhập vào chưa hợp lệ.',
  [ERROR_CODES.UNAUTHORIZED]: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.',
  [ERROR_CODES.FORBIDDEN]: 'Bạn không có quyền thực hiện thao tác này.',
  [ERROR_CODES.NOT_FOUND]: 'Không tìm thấy tài nguyên yêu cầu.',
  [ERROR_CODES.TOO_MANY_REQUESTS]: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
  [ERROR_CODES.INTERNAL_SERVER_ERROR]: 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.',

  [ERROR_CODES.EMAIL_ALREADY_EXISTS]: 'Email này đã được đăng ký tài khoản.',
  [ERROR_CODES.INVALID_CREDENTIALS]: 'Email hoặc mật khẩu không chính xác.',
  [ERROR_CODES.INVALID_REFRESH_TOKEN]: 'Phiên làm việc không hợp lệ. Vui lòng đăng nhập lại.',
  [ERROR_CODES.TOKEN_REUSE_DETECTED]: 'Phát hiện phiên bất thường, hệ thống đã đăng xuất để bảo vệ tài khoản.',
  [ERROR_CODES.GOOGLE_EMAIL_NOT_VERIFIED]: 'Tài khoản Google này chưa xác minh email.',
  [ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT]: 'Email này đã liên kết với một tài khoản Google khác.',
  [ERROR_CODES.INVALID_VERIFY_TOKEN]: 'Liên kết hoặc mã xác thực email không hợp lệ hoặc đã hết hạn.',

  [ERROR_CODES.CATEGORY_IN_USE]: 'Không thể xóa danh mục đang có sản phẩm sử dụng.',
  [ERROR_CODES.CATEGORY_SLUG_EXISTS]: 'Tên/đường dẫn danh mục này đã tồn tại.',
  [ERROR_CODES.STOCK_WOULD_BE_NEGATIVE]: 'Số lượng điều chỉnh làm tồn kho bị âm.',

  [ERROR_CODES.INVALID_IMAGE_KEY]: 'Mã ảnh sản phẩm không hợp lệ hoặc tệp ảnh không tồn tại.',
  [ERROR_CODES.INVALID_FILE_TYPE]: 'Định dạng tệp không hỗ trợ (chỉ nhận JPEG, PNG, WebP).',
  [ERROR_CODES.FILE_TOO_LARGE]: 'Dung lượng ảnh vượt quá giới hạn 5MB.',

  [ERROR_CODES.DUPLICATE_ORDER_ITEM]: 'Đơn hàng có sản phẩm bị trùng lặp.',
  [ERROR_CODES.PRODUCT_NOT_AVAILABLE]: 'Sản phẩm hiện không còn kinh doanh hoặc đã bị ẩn.',
  [ERROR_CODES.INSUFFICIENT_STOCK]: 'Tồn kho sản phẩm không đủ cho số lượng đặt.',
  [ERROR_CODES.INVALID_ORDER_TRANSITION]: 'Không thể chuyển trạng thái đơn hàng từ trạng thái hiện tại.',
  [ERROR_CODES.TOO_MANY_PENDING_PAYMENTS]: 'Bạn đang có tối đa 2 đơn VNPay chờ thanh toán. Vui lòng hoàn tất hoặc hủy bớt.',

  [ERROR_CODES.POINTS_NOT_ENOUGH]: 'Số dư Green Points của bạn không đủ.',
  [ERROR_CODES.POINTS_EXCEED_LIMIT]: 'Số điểm sử dụng vượt quá hạn mức cho phép của đơn hàng.',

  [ERROR_CODES.ORDER_ITEM_NOT_FOUND]: 'Không tìm thấy sản phẩm trong đơn hàng của bạn.',
  [ERROR_CODES.ORDER_NOT_DELIVERED]: 'Chỉ có thể đánh giá sản phẩm sau khi đơn hàng đã giao thành công.',
  [ERROR_CODES.REVIEW_ALREADY_EXISTS]: 'Bạn đã đánh giá sản phẩm này trong đơn hàng rồi.',

  [ERROR_CODES.AGENT_SCOPE_DENIED]: 'Agent Token không có quyền (scope) thực hiện thao tác này.',
  [ERROR_CODES.AGENT_TOKEN_LIMIT_REACHED]: 'Bạn đã đạt giới hạn tối đa 5 Agent Token đang hoạt động.',
  [ERROR_CODES.EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER]: 'Vui lòng xác thực email trước khi tạo Agent Token có quyền đặt đơn (order).',
  [ERROR_CODES.AGENT_PAYMENT_METHOD_NOT_ALLOWED]: 'Agent chỉ được phép đặt đơn COD, không hỗ trợ VNPay trực tiếp.',
  [ERROR_CODES.AGENT_POINTS_NOT_ALLOWED]: 'Agent Token này không được phép sử dụng Green Points.',
  [ERROR_CODES.AGENT_ORDER_AMOUNT_EXCEEDED]: 'Giá trị đơn hàng vượt quá hạn mức cho phép của Agent Token.',
  [ERROR_CODES.AGENT_DAILY_ORDER_LIMIT_EXCEEDED]: 'Agent Token đã đạt giới hạn số đơn hàng trong ngày.',
  [ERROR_CODES.AGENT_ORDER_CANCEL_FORBIDDEN]: 'Agent chỉ có thể hủy đơn hàng do chính token đó tạo.',
  [ERROR_CODES.DUPLICATE_PLAN_ITEM]: 'Kế hoạch mua sắm có sản phẩm bị trùng lặp.',
  [ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT]: 'Chỉ có thể chỉnh sửa hoặc nạp kế hoạch đang ở trạng thái DRAFT.',
  [ERROR_CODES.CARE_PLAN_PLANT_ONLY]: 'Chỉ có thể tạo lịch chăm sóc cho sản phẩm thuộc loại cây cảnh (PLANT).',
};

export function getApiErrorMessage(err: unknown, fallback = 'Đã có lỗi xảy ra'): string {
  if (err instanceof ApiError) {
    if (err.errorCode === ERROR_CODES.VALIDATION_ERROR && Array.isArray(err.details) && err.details.length > 0) {
      return err.details.map((d) => `${d.field}: ${d.message}`).join(' • ');
    }
    return ERROR_CODE_MESSAGES[err.errorCode] || err.message || fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
