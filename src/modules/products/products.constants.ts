/**
 * Các hằng số giới hạn nghiệp vụ cho `ProductsModule` (`T-110`, `FR-015`, `BR-002`, `BR-009`).
 */
export const PRODUCT_PRICE_MIN = 1_000;
export const PRODUCT_PRICE_MAX = 50_000_000;
export const PRODUCT_IMAGES_MIN = 1;
export const PRODUCT_IMAGES_MAX = 10;
export const WATERING_INTERVAL_MIN = 1;
export const WATERING_INTERVAL_MAX = 30;
export const CARE_TIPS_MAX_ITEMS = 20;
export const PRODUCT_NAME_MAX_LENGTH = 200;
export const SCIENTIFIC_NAME_MAX_LENGTH = 200;
export const TOXICITY_NOTE_MAX_LENGTH = 500;
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 5_000;
export const CARE_TIP_MAX_LENGTH = 200;
export const RECOMMENDED_ACCESSORIES_LIMIT = 4;
export const RECOMMENDED_PLANTS_LIMIT = 10;
export const DEFAULT_PET_WARNING_MESSAGE = 'Không an toàn cho thú cưng';
export const LARGEST_DELTA_THRESHOLD = 1_000_000;

/**
 * Các tùy chọn sắp xếp danh sách sản phẩm công khai (`T-111`, `FR-012`).
 */
export enum ProductSortOption {
  NEWEST = 'newest',
  PRICE_ASC = 'price_asc',
  PRICE_DESC = 'price_desc',
  RATING_DESC = 'rating_desc',
}
