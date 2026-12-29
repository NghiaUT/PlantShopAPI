/**
 * Các hằng số validation & trạng thái khả dụng cho `ShoppingPlansModule`
 * (`T-405`, `FR-031`, `BR-032`, `ADR-018`, `data-model.md` §4.3 Bảng 13–14).
 */

export const SHOPPING_PLAN_TITLE_MAX_LENGTH = 150;
export const SHOPPING_PLAN_NOTES_MAX_LENGTH = 1000;
export const SHOPPING_PLAN_ROOM_NOTE_MAX_LENGTH = 500;
export const SHOPPING_PLAN_ITEMS_MIN = 1;
export const SHOPPING_PLAN_ITEMS_MAX = 20;
export const SHOPPING_PLAN_ITEM_QUANTITY_MIN = 1;
export const SHOPPING_PLAN_ITEM_QUANTITY_MAX = 99;
export const SHOPPING_PLAN_ITEM_RATIONALE_MAX_LENGTH = 500;
export const SHOPPING_PLAN_ITEM_WARNINGS_MAX = 20;
export const SHOPPING_PLAN_ITEM_WARNING_MAX_LENGTH = 300;
export const SHOPPING_PLAN_BUDGET_MIN = 1;
export const SHOPPING_PLAN_WATERING_INTERVAL_MIN = 1;
export const SHOPPING_PLAN_WATERING_INTERVAL_MAX = 30;
export const DEFAULT_FRONTEND_BASE_URL = 'http://localhost:5173';

/**
 * Trạng thái khả dụng từng dòng sản phẩm khi gọi `GET /api/v1/shopping-plans/:id/checkout-preview`
 * (`FR-031`, `BR-032`, `api-specification.md` §2.12 #51).
 */
export enum ShoppingPlanItemAvailabilityStatus {
  OK = 'OK',
  INSUFFICIENT_STOCK = 'INSUFFICIENT_STOCK',
  NOT_AVAILABLE = 'NOT_AVAILABLE',
}
