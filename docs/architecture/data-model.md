# Data Model — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../../requirements/functional-requirements.md) | [non-functional-requirements.md](../../requirements/non-functional-requirements.md) | [business-rules.md](../../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [architecture.md](./architecture.md) | [api-specification.md](./api-specification.md) | [technical-decisions.md](./technical-decisions.md)
> **Mục đích:** Đặc tả chi tiết mô hình dữ liệu PostgreSQL & TypeORM (10 bảng qua 2 migration P1 & P2, toàn bộ Enum, ràng buộc khóa ngoại, CHECK constraint, index và dữ liệu seed idempotent).

---

## 1. Quy ước CSDL & Cấu hình TypeORM

- **Hệ quản trị:** PostgreSQL.
- **Chiến lược đặt tên:** Bắt buộc dùng `SnakeNamingStrategy` trong TypeORM để đồng nhất tên cột `snake_case` trong PostgreSQL với property `camelCase` trong TypeScript.
- **Quản lý Schema:** Luôn đặt `synchronize: false`. Mọi thay đổi schema thực hiện 100% qua TypeORM Migrations.
  - **Migration P1 (`InitPhase1Schema`):** Tạo toàn bộ 7 bảng P1 (`users`, `refresh_tokens`, `categories`, `products`, `product_images`, `orders`, `order_items`), bao gồm sẵn các cột phục vụ P2–P3 ở trạng thái `nullable` hoặc có giá trị `default`.
  - **Migration P2 (`AddPhase2Tables`):** Tạo riêng 3 bảng P2 (`reviews`, `wishlists`, `notifications`).
- **Cột chuẩn trên mọi bảng:**
  - `id`: `uuid` (Primary Key, sinh tự động).
  - `created_at`: `timestamptz` (UTC).
  - `updated_at`: `timestamptz` (UTC).
  - *Ghi chú:* `Asia/Ho_Chi_Minh` (`GMT+7`) chỉ dùng khi format tham số gửi VNPay và khi hiển thị (`NFR-012`).
- **Tiền tệ (VND — số nguyên):**
  - Đơn giá (`products.price`, `order_items.unit_price`): `integer` (`CHECK > 0`).
  - Tổng tiền đơn hàng (`orders.subtotal`, `shipping_fee`, `discount_amount`, `total_amount`): `bigint` kèm TypeORM column transformer chuyển sang `number` (`NFR-012`).

---

## 2. Sơ đồ quan hệ thực thể (ERD)

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "has"
    users ||--o{ orders : "places"
    users ||--o{ reviews : "writes"
    users ||--o{ wishlists : "saves"
    users ||--o{ notifications : "receives"

    categories ||--o{ products : "contains (RESTRICT)"

    products ||--o{ product_images : "has (CASCADE)"
    products ||--o{ order_items : "referenced in (RESTRICT)"
    products ||--o{ reviews : "receives"
    products ||--o{ wishlists : "listed in"

    orders ||--o{ order_items : "contains"
    order_items ||--o| reviews : "reviewed once (UNIQUE)"
```

---

## 3. Danh sách Enum chuẩn

| Tên Enum | Giá trị hợp lệ | Phạm vi sử dụng |
| :--- | :--- | :--- |
| `UserRole` | `CUSTOMER`, `ADMIN` | `users.role` |
| `ProductType` | `PLANT`, `POT`, `SOIL_FERTILIZER`, `MEDICINE` | `products.product_type`, `order_items.product_type` |
| `ProductSize` | `SMALL`, `MEDIUM`, `LARGE` | `products.size`, `order_items.size` |
| `LightRequirement` | `LOW_LIGHT`, `MEDIUM_LIGHT`, `BRIGHT_LIGHT` | `products.light_requirement` |
| `CareLevel` | `EASY`, `MEDIUM`, `HARD` | `products.care_level` |
| `SoilType` | `STANDARD`, `WELL_DRAINING`, `MOISTURE_RETAINING` | `products.soil_type` |
| `PaymentMethod` | `COD`, `VNPAY` | `orders.payment_method` |
| `OrderStatus` | `PENDING`, `CONFIRMED`, `SHIPPING`, `DELIVERED`, `CANCELLED` | `orders.order_status` |
| `PaymentStatus` | `UNPAID`, `PAID`, `FAILED`, `EXPIRED`, `REFUND_PENDING`, `REFUNDED` | `orders.payment_status` |
| `CancelledBy` | `CUSTOMER`, `ADMIN`, `SYSTEM` | `orders.cancelled_by` |
| `ReviewTag` | `PACKAGING_SAFE`, `HEALTHY_ROOTS`, `MATCHES_PHOTO`, `FAST_DELIVERY` | `reviews.tags` (`jsonb` array) |
| `ReviewStatus` | `VISIBLE`, `HIDDEN` | `reviews.status` |
| `NotificationType` | `BACK_IN_STOCK` | `notifications.type` |

---

## 4. Đặc tả chi tiết từng bảng (Tables Specification)

### 4.1. Nhóm bảng Phase 1 (`InitPhase1Schema`)

#### Bảng 1: `users`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `email` | `email` | `varchar(255)` | No | — | `UNIQUE`, luôn lưu `trim` + lowercase |
| `password_hash` | `passwordHash` | `varchar(255)` | Yes | `null` | `select: false`; `null` với tài khoản OAuth |
| `full_name` | `fullName` | `varchar(100)` | No | — | 2–100 ký tự |
| `role` | `role` | `enum (UserRole)` | No | `'CUSTOMER'` | `CUSTOMER` \| `ADMIN` |
| `green_points` | `greenPoints` | `integer` | No | `0` | `CHECK (green_points >= 0)` (dùng ở P3) |
| `is_email_verified` | `isEmailVerified` | `boolean` | No | `false` | Dùng ở P3 |
| `email_verify_token_hash` | `emailVerifyTokenHash` | `varchar(255)` | Yes | `null` | P3 (`select: false`) |
| `email_verify_expires_at` | `emailVerifyExpiresAt` | `timestamptz` | Yes | `null` | P3, hạn 24h |
| `google_id` | `googleId` | `varchar(255)` | Yes | `null` | `UNIQUE`, P3 |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 2: `refresh_tokens`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` (`ON DELETE CASCADE`) |
| `token_hash` | `tokenHash` | `varchar(64)` | No | — | `SHA-256` hex, `UNIQUE` |
| `expires_at` | `expiresAt` | `timestamptz` | No | — | Hạn 1 ngày tính từ lúc cấp/refresh |
| `revoked_at` | `revokedAt` | `timestamptz` | Yes | `null` | Đánh dấu token đã rotate (reuse detection) |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 3: `categories`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `name` | `name` | `varchar(100)` | No | — | Tên danh mục |
| `slug` | `slug` | `varchar(120)` | No | — | `UNIQUE`, tự sinh kebab-case bỏ dấu |
| `is_active` | `isActive` | `boolean` | No | `true` | `false` ẩn toàn bộ sản phẩm thuộc danh mục |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 4: `products`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `category_id` | `categoryId` | `uuid` | No | — | FK → `categories.id` (`ON DELETE RESTRICT`) |
| `name` | `name` | `varchar(200)` | No | — | Tên sản phẩm |
| `scientific_name` | `scientificName` | `varchar(200)` | Yes | `null` | Chỉ dùng cho `PLANT` (tùy chọn) |
| `description` | `description` | `text` | No | — | Mô tả chi tiết |
| `search_text` | `searchText` | `text` | No | — | `name + ' ' + scientific_name` lowercase, bỏ dấu, `đ -> d` |
| `product_type` | `productType` | `enum (ProductType)` | No | — | Không đổi được sau khi tạo |
| `price` | `price` | `integer` | No | — | `CHECK (price > 0)`, trần `50.000.000` VND |
| `stock` | `stock` | `integer` | No | `0` | `CHECK (stock >= 0)`, tạo mới luôn `0` |
| `is_active` | `isActive` | `boolean` | No | `true` | Ẩn sản phẩm bằng `false` |
| `size` | `size` | `enum (ProductSize)` | Yes | `null` | Bắt buộc: `PLANT`, `POT` |
| `soil_type` | `soilType` | `enum (SoilType)` | Yes | `null` | Bắt buộc: `PLANT`, `SOIL_FERTILIZER` |
| `light_requirement` | `lightRequirement` | `enum (LightRequirement)` | Yes | `null` | Bắt buộc: `PLANT` |
| `watering_interval_days` | `wateringIntervalDays` | `integer` | Yes | `null` | Bắt buộc: `PLANT` (1–30) |
| `care_level` | `careLevel` | `enum (CareLevel)` | Yes | `null` | Bắt buộc: `PLANT` |
| `is_pet_friendly` | `isPetFriendly` | `boolean` | Yes | `null` | Bắt buộc: `PLANT` |
| `toxicity_note` | `toxicityNote` | `varchar(500)` | Yes | `null` | Tùy chọn: `PLANT`, `MEDICINE` |
| `care_tips` | `careTips` | `jsonb` | Yes | `null` | Bắt buộc: `PLANT` (`string[]`, 0–20 mục) |
| `avg_rating` | `avgRating` | `double precision` | No | `0` | Aggregate từ review `VISIBLE`, làm tròn 2 chữ số |
| `rating_count` | `ratingCount` | `integer` | No | `0` | Số lượng review `VISIBLE` |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 5: `product_images`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `product_id` | `productId` | `uuid` | No | — | FK → `products.id` (`ON DELETE CASCADE`) |
| `key` | `key` | `varchar(255)` | No | — | Đường dẫn tương đối `products/<uuid>.<ext>` |
| `sort_order` | `sortOrder` | `integer` | No | `0` | Thứ tự hiển thị (nhỏ nhất là thumbnail) |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |
| **Composite Unique** | — | — | — | — | `UNIQUE (product_id, key)` |

#### Bảng 6: `orders`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK (không tạo `order_code` riêng) |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` |
| `receiver_name` | `receiverName` | `varchar(100)` | No | — | Tên người nhận |
| `phone` | `phone` | `varchar(20)` | No | — | Regex VN `^(0\|\+84)(3\|5\|7\|8\|9)\d{8}$` |
| `address` | `address` | `varchar(500)` | No | — | Địa chỉ giao hàng |
| `payment_method` | `paymentMethod` | `enum (PaymentMethod)` | No | `'COD'` | `COD` \| `VNPAY` (P2) |
| `order_status` | `orderStatus` | `enum (OrderStatus)` | No | `'PENDING'` | `PENDING`..`CANCELLED` |
| `payment_status` | `paymentStatus` | `enum (PaymentStatus)` | No | `'UNPAID'` | `UNPAID`..`REFUNDED` |
| `subtotal` | `subtotal` | `bigint` | No | — | Transformer `number` |
| `shipping_fee` | `shippingFee` | `bigint` | No | — | Transformer `number` |
| `used_points` | `usedPoints` | `integer` | No | `0` | P3 |
| `discount_amount` | `discountAmount` | `bigint` | No | `0` | Transformer `number`, P3 |
| `earned_points` | `earnedPoints` | `integer` | No | `0` | P3 |
| `total_amount` | `totalAmount` | `bigint` | No | — | Transformer `number` |
| `is_points_awarded` | `isPointsAwarded` | `boolean` | No | `false` | Guard chống cộng điểm trùng |
| `cancel_reason` | `cancelReason` | `varchar(500)` | Yes | `null` | Bắt buộc với Admin, tự ghi với System |
| `cancelled_by` | `cancelledBy` | `enum (CancelledBy)` | Yes | `null` | `CUSTOMER` \| `ADMIN` \| `SYSTEM` |
| `vnp_txn_ref` | `vnpTxnRef` | `varchar(32)` | Yes | `null` | `UNIQUE`, `order.id` bỏ dấu gạch nối (P2) |
| `vnp_transaction_no` | `vnpTransactionNo` | `varchar(50)` | Yes | `null` | Mã giao dịch VNPay từ IPN (P2) |
| `vnp_pay_date` | `vnpPayDate` | `varchar(20)` | Yes | `null` | Thời gian thanh toán VNPay từ IPN (P2) |
| `payment_expires_at` | `paymentExpiresAt` | `timestamptz` | Yes | `null` | `created_at + 15 phút` cho `VNPAY`; `null` cho `COD` |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 7: `order_items`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `order_id` | `orderId` | `uuid` | No | — | FK → `orders.id` (`ON DELETE CASCADE`) |
| `product_id` | `productId` | `uuid` | No | — | FK → `products.id` (`ON DELETE RESTRICT`) |
| `product_name` | `productName` | `varchar(200)` | No | — | Snapshot tên sản phẩm lúc đặt |
| `product_type` | `productType` | `enum (ProductType)` | No | — | Snapshot loại sản phẩm lúc đặt |
| `size` | `size` | `enum (ProductSize)` | Yes | `null` | Snapshot kích cỡ lúc đặt |
| `unit_price` | `unitPrice` | `integer` | No | — | Snapshot đơn giá lúc đặt |
| `quantity` | `quantity` | `integer` | No | — | `CHECK (quantity > 0)` (1–99) |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

---

### 4.2. Nhóm bảng Phase 2 (`AddPhase2Tables`)

#### Bảng 8: `reviews`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` |
| `product_id` | `productId` | `uuid` | No | — | FK → `products.id` |
| `order_item_id` | `orderItemId` | `uuid` | No | — | FK → `order_items.id`, `UNIQUE` |
| `rating` | `rating` | `integer` | No | — | `CHECK (rating >= 1 AND rating <= 5)` |
| `comment` | `comment` | `varchar(1000)` | Yes | `null` | Tối đa 1000 ký tự |
| `tags` | `tags` | `jsonb` | No | `'[]'` | Mảng 0–4 phần tử không trùng thuộc `ReviewTag` |
| `status` | `status` | `enum (ReviewStatus)` | No | `'VISIBLE'` | `VISIBLE` \| `HIDDEN` |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 9: `wishlists`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` (`ON DELETE CASCADE`) |
| `product_id` | `productId` | `uuid` | No | — | FK → `products.id` (`ON DELETE CASCADE`) |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |
| **Composite Unique** | — | — | — | — | `UNIQUE (user_id, product_id)` |

#### Bảng 10: `notifications`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` (`ON DELETE CASCADE`) |
| `type` | `type` | `enum (NotificationType)` | No | `'BACK_IN_STOCK'` | `BACK_IN_STOCK` |
| `title` | `title` | `varchar(200)` | No | — | Tiêu đề thông báo |
| `message` | `message` | `varchar(500)` | No | — | Nội dung thông báo |
| `metadata` | `metadata` | `jsonb` | No | `'{}'` | Chứa `{ "productId": "<uuid>" }` |
| `is_read` | `isRead` | `boolean` | No | `false` | Trạng thái đã đọc |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

---

## 5. Chiến lược Indexing

| Bảng | Index | Loại | Mục đích |
| :--- | :--- | :--- | :--- |
| `orders` | `(payment_method, order_status, payment_status, payment_expires_at)` | Composite B-Tree | **Bắt buộc** cho `VnpayOrderExpiryJob` (cron chạy mỗi 5 phút) |
| `orders` | `(user_id, created_at DESC)` | Composite B-Tree | Lịch sử đơn hàng cá nhân (`GET /orders`) |
| `products` | `(category_id)` | B-Tree | Lọc theo danh mục & kiểm tra `ON DELETE RESTRICT` |
| `products` | `(product_type, is_active)` | Composite B-Tree | Lọc danh sách sản phẩm & thuật toán gợi ý (`US-10`, `US-12`) |
| `refresh_tokens` | `(user_id)` | B-Tree | Thu hồi toàn bộ phiên khi phát hiện reuse |
| `refresh_tokens` | `(expires_at)` | B-Tree | Hỗ trợ cron dọn token quá hạn 7 ngày |
| `reviews` | `(product_id, status, created_at DESC)` | Composite B-Tree | Truy vấn review `VISIBLE` phân trang & tính lại rating |
| `notifications` | `(user_id, created_at DESC)` | Composite B-Tree | Danh sách thông báo của user |

---

## 6. Chiến lược Seed Data Idempotent (`npm run seed` / `AUTO_SEED=true`)

- **Cơ chế idempotent:** Upsert theo khóa tự nhiên (`email` cho `users`, `slug` cho `categories`, định danh/slug hoặc tên cố định cho `products`, ID cố định cho các đơn hàng mẫu) — chạy lại nhiều lần không nhân đôi bản ghi.
- **Dữ liệu bắt buộc phải có (`NFR-015`):**
  1. `1` tài khoản `ADMIN` và `2` tài khoản `CUSTOMER` (tài khoản & mật khẩu mẫu ghi trong `README.md`).
  2. `4–5` danh mục (`categories`).
  3. `20–30` sản phẩm `PLANT` đủ tổ hợp `lightRequirement`, `wateringIntervalDays`, `isPetFriendly`, `toxicityNote` để test `US-10`.
  4. `6–10` sản phẩm `POT` và `SOIL_FERTILIZER` phủ đủ `size` và `soilType` để test `US-12`.
  5. Ảnh mẫu copy từ `src/database/seeds/assets/` vào `${UPLOAD_DIR}/products/` và gắn vào `product_images`.
  6. Vài đơn hàng ở trạng thái `DELIVERED` thuộc về `CUSTOMER` thứ nhất để test `US-13` (tạo đánh giá).
