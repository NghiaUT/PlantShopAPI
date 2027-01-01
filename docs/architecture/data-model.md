# Data Model — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../requirements/functional-requirements.md) | [non-functional-requirements.md](../requirements/non-functional-requirements.md) | [business-rules.md](../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [architecture.md](./architecture.md) | [api-specification.md](./api-specification.md) | [technical-decisions.md](./technical-decisions.md)
> **Mục đích:** Đặc tả chi tiết mô hình dữ liệu PostgreSQL & TypeORM (16 bảng qua các migration P1, P2, hậu M3 và P4, toàn bộ Enum, ràng buộc khóa ngoại, CHECK constraint, index và dữ liệu seed idempotent).

---

## 1. Quy ước CSDL & Cấu hình TypeORM

- **Hệ quản trị:** PostgreSQL 16.
- **Chiến lược đặt tên:** Bắt buộc dùng `SnakeNamingStrategy` trong TypeORM để đồng nhất tên cột `snake_case` trong PostgreSQL với property `camelCase` trong TypeScript.
- **Quản lý Schema:** Luôn đặt `synchronize: false`. Mọi thay đổi schema thực hiện 100% qua TypeORM Migrations theo đúng thứ tự:
  1. **Migration P1 (`InitPhase1Schema`):** Tạo toàn bộ 7 bảng P1 (`users`, `refresh_tokens`, `categories`, `products`, `product_images`, `orders`, `order_items`), bao gồm sẵn các cột phục vụ P2–P3 ở trạng thái `nullable` hoặc có giá trị `default`.
  2. **Migration P2 (`AddPhase2Tables`):** Tạo riêng 3 bảng P2 (`reviews`, `wishlists`, `notifications`).
  3. **Migration hậu M3 (`AddEmailVerifyTokenIndex`):** Bổ sung partial B-Tree index `idx_users_email_verify_token_hash`.
  4. **Migration P4a (`AddAgentOrderPlacedNotificationEnum`):** Chạy `ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS 'AGENT_ORDER_PLACED'` với `public readonly transaction = false` (`ADR-019`).
  5. **Migration P4b (`AddPhase4AgentNativeTables`):** Thêm cột `orders.created_by_agent_token_id` + partial index và tạo 6 bảng mới Phase 4 (`agent_tokens`, `agent_audit_logs`, `shopping_plans`, `shopping_plan_items`, `care_plans`, `care_logs`).
- **Cột chuẩn trên mọi bảng:**
  - `id`: `uuid` (Primary Key, sinh tự động).
  - `created_at`: `timestamptz` (UTC).
  - `updated_at`: `timestamptz` (UTC).
  - *Ghi chú:* `Asia/Ho_Chi_Minh` (`GMT+7`) dùng khi format tham số gửi VNPay, khi hiển thị, và cho ngày lịch nghiệp vụ ở Phase 4 (`CareScheduleService`, đếm số đơn/ngày của PAT — xem `NFR-019`, `ADR-016`).
- **Tiền tệ (VND — số nguyên):**
  - Đơn giá (`products.price`, `order_items.unit_price`): `integer` (`CHECK > 0`).
  - Tổng tiền đơn hàng (`orders.subtotal`, `shipping_fee`, `discount_amount`, `total_amount`) và hạn mức/ngân sách Phase 4 (`agent_tokens.max_order_subtotal`, `shopping_plans.budget_vnd`): `bigint` kèm TypeORM column transformer chuyển sang `number` (`NFR-012`).

---

## 2. Sơ đồ quan hệ thực thể (ERD)

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "has"
    users ||--o{ orders : "places"
    users ||--o{ reviews : "writes"
    users ||--o{ wishlists : "saves"
    users ||--o{ notifications : "receives"
    users ||--o{ agent_tokens : "issues (P4)"
    users ||--o{ agent_audit_logs : "owns (P4)"
    users ||--o{ shopping_plans : "owns (P4)"
    users ||--o{ care_plans : "tracks (P4)"

    categories ||--o{ products : "contains (RESTRICT)"

    products ||--o{ product_images : "has (CASCADE)"
    products ||--o{ order_items : "referenced in (RESTRICT)"
    products ||--o{ reviews : "receives"
    products ||--o{ wishlists : "listed in"
    products ||--o{ shopping_plan_items : "planned in (RESTRICT)"
    products ||--o{ care_plans : "template for (RESTRICT)"

    agent_tokens ||--o{ orders : "creates COD (SET NULL)"
    agent_tokens ||--o{ agent_audit_logs : "generates (SET NULL)"

    shopping_plans ||--o{ shopping_plan_items : "contains (CASCADE)"
    shopping_plans |o--o| orders : "converts to (SET NULL)"

    orders ||--o{ order_items : "contains"
    order_items ||--o| reviews : "reviewed once (UNIQUE)"
    order_items ||--o{ care_plans : "source for (SET NULL)"

    care_plans ||--o{ care_logs : "records (CASCADE)"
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
| `NotificationType` | `BACK_IN_STOCK`, **P4:** `AGENT_ORDER_PLACED` | `notifications.type` (mở rộng qua migration `AddAgentOrderPlacedNotificationEnum`) |
| `AgentScope` *(P4, TS enum trên `text[]`)* | `read`, `plan`, `order` | `agent_tokens.scopes` (`text[]`, validate theo enum TS & CHECK DB) |
| `ShoppingPlanStatus` *(P4)* | `DRAFT`, `CONVERTED`, `ARCHIVED` | `shopping_plans.status` |
| `CareActionType` *(P4)* | `WATER`, `FERTILIZE`, `PRUNE`, `MIST`, `NOTE` | `care_logs.action_type` |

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
| `created_by_agent_token_id` *(P4)* | `createdByAgentTokenId` | `uuid` | Yes | `null` | FK → `agent_tokens.id` (`ON DELETE SET NULL`), thêm ở `AddPhase4AgentNativeTables` |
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
| `type` | `type` | `enum (NotificationType)` | No | `'BACK_IN_STOCK'` | `BACK_IN_STOCK` \| **P4:** `AGENT_ORDER_PLACED` |
| `title` | `title` | `varchar(200)` | No | — | Tiêu đề thông báo |
| `message` | `message` | `varchar(500)` | No | — | Nội dung thông báo |
| `metadata` | `metadata` | `jsonb` | No | `'{}'` | `{ "productId": "<uuid>" }` hoặc P4 `{ "orderId", "tokenId", "tokenName", "totalAmount" }` |
| `is_read` | `isRead` | `boolean` | No | `false` | Trạng thái đã đọc |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

---

### 4.3. Nhóm bảng Phase 4 (`AddAgentOrderPlacedNotificationEnum` & `AddPhase4AgentNativeTables`)

#### Bảng 11: `agent_tokens`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` (`ON DELETE CASCADE`), chỉ `CUSTOMER` |
| `name` | `name` | `varchar(100)` | No | — | Tên gợi nhớ trên Agent Hub |
| `token_prefix` | `tokenPrefix` | `varchar(16)` | No | — | Tiền tố hiển thị (vd `ps_pat_9a1b2c3d`) |
| `token_hash` | `tokenHash` | `varchar(64)` | No | — | `SHA-256` hex, `UNIQUE`, `select: false` |
| `scopes` | `scopes` | `text[]` | No | — | `CHECK (cardinality(scopes) >= 1 AND scopes <@ ARRAY['read','plan','order']::text[])` |
| `allow_use_points` | `allowUsePoints` | `boolean` | No | `false` | Chỉ được `true` khi `scopes` chứa `'order'` |
| `max_orders_per_day` | `maxOrdersPerDay` | `integer` | Yes | `null` | `CHECK (max_orders_per_day IS NULL OR max_orders_per_day >= 1)` |
| `max_order_subtotal` | `maxOrderSubtotal` | `bigint` | Yes | `null` | Transformer `number`, `CHECK (max_order_subtotal IS NULL OR max_order_subtotal >= 1000)` |
| `shipping_receiver_name` | `shippingReceiverName` | `varchar(100)` | Yes | `null` | Bắt buộc khi có scope `order` |
| `shipping_phone` | `shippingPhone` | `varchar(20)` | Yes | `null` | Regex VN, bắt buộc khi có scope `order` |
| `shipping_address` | `shippingAddress` | `varchar(500)` | Yes | `null` | Bắt buộc khi có scope `order` |
| `expires_at` | `expiresAt` | `timestamptz` | No | — | `created_at + 7|30|90 ngày` |
| `last_used_at` | `lastUsedAt` | `timestamptz` | Yes | `null` | Cập nhật khi dùng PAT hợp lệ |
| `revoked_at` | `revokedAt` | `timestamptz` | Yes | `null` | Thu hồi tức thì qua `DELETE /agent-tokens/:id` |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 12: `agent_audit_logs`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` (`ON DELETE CASCADE`) |
| `token_id` | `tokenId` | `uuid` | Yes | `null` | FK → `agent_tokens.id` (`ON DELETE SET NULL`) |
| `token_prefix` | `tokenPrefix` | `varchar(16)` | No | — | Snapshot prefix hiển thị khi token bị xóa |
| `mcp_tool` | `mcpTool` | `varchar(100)` | Yes | `null` | Giá trị sanitize từ header `X-MCP-Tool` |
| `method` | `method` | `varchar(10)` | No | — | HTTP method (`POST`, `PATCH`, `DELETE`, hoặc `GET` khi lỗi `401`/`403`/`429`) |
| `path` | `path` | `varchar(255)` | No | — | Đường dẫn REST |
| `status_code` | `statusCode` | `integer` | No | — | HTTP status trả về |
| `error_code` | `errorCode` | `varchar(64)` | Yes | `null` | Mã lỗi `AppException` nếu thất bại |
| `resource_type` | `resourceType` | `varchar(50)` | Yes | `null` | vd `order`, `shopping_plan`, `care_plan`, `wishlist` |
| `resource_id` | `resourceId` | `uuid` | Yes | `null` | ID tài nguyên liên quan (nếu có) |
| `summary` | `summary` | `varchar(300)` | Yes | `null` | Tóm tắt ngắn hiển thị trên Agent Hub |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 13: `shopping_plans`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` (`ON DELETE CASCADE`) |
| `title` | `title` | `varchar(150)` | No | — | Tiêu đề kế hoạch (vd "Combo ban công thiếu sáng") |
| `space_profile` | `spaceProfile` | `jsonb` | Yes | `null` | Ngữ cảnh không gian `{ lightRequirement?, hasPets?, wateringIntervalDays?, roomNote? }` |
| `budget_vnd` | `budgetVnd` | `bigint` | Yes | `null` | Transformer `number`, `CHECK (budget_vnd IS NULL OR budget_vnd > 0)` |
| `status` | `status` | `enum (ShoppingPlanStatus)` | No | `'DRAFT'` | `DRAFT` \| `CONVERTED` \| `ARCHIVED` |
| `converted_order_id` | `convertedOrderId` | `uuid` | Yes | `null` | `UNIQUE`, FK → `orders.id` (`ON DELETE SET NULL`) |
| `notes` | `notes` | `varchar(1000)` | Yes | `null` | Ghi chú tổng quan của Agent |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 14: `shopping_plan_items`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `plan_id` | `planId` | `uuid` | No | — | FK → `shopping_plans.id` (`ON DELETE CASCADE`) |
| `product_id` | `productId` | `uuid` | No | — | FK → `products.id` (`ON DELETE RESTRICT`) |
| `quantity` | `quantity` | `integer` | No | — | `CHECK (quantity >= 1 AND quantity <= 99)` |
| `rationale` | `rationale` | `varchar(500)` | Yes | `null` | Lý do Agent chọn món này |
| `warnings` | `warnings` | `jsonb` | No | `'[]'` | Mảng cảnh báo (`string[]`) |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |
| **Composite Unique** | — | — | — | — | `UNIQUE (plan_id, product_id)` |

#### Bảng 15: `care_plans`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `user_id` | `userId` | `uuid` | No | — | FK → `users.id` (`ON DELETE CASCADE`) |
| `product_id` | `productId` | `uuid` | No | — | FK → `products.id` (`ON DELETE RESTRICT`), bắt buộc `PLANT` lúc tạo |
| `order_item_id` | `orderItemId` | `uuid` | Yes | `null` | FK → `order_items.id` (`ON DELETE SET NULL`), nếu tạo từ đơn `DELIVERED` |
| `nickname` | `nickname` | `varchar(120)` | No | — | Biệt danh cây (mặc định tên sản phẩm) |
| `light_note` | `lightNote` | `varchar(200)` | Yes | `null` | Ghi chú vị trí/ánh sáng (mặc định từ `lightRequirement`) |
| `watering_interval_days` | `wateringIntervalDays` | `integer` | No | — | `CHECK (watering_interval_days >= 1 AND watering_interval_days <= 30)` |
| `care_tips` | `careTips` | `jsonb` | No | `'[]'` | Snapshot hướng dẫn chăm sóc (`string[]`) |
| `last_watered_at` | `lastWateredAt` | `timestamptz` | Yes | `null` | UTC; dùng tính động hạn tưới `GMT+7` qua `CareScheduleService` (`ADR-016`) |
| `is_active` | `isActive` | `boolean` | No | `true` | Cho phép tạm dừng theo dõi |
| `created_at` | `createdAt` | `timestamptz` | No | `NOW()` | UTC |
| `updated_at` | `updatedAt` | `timestamptz` | No | `NOW()` | UTC |

#### Bảng 16: `care_logs`
| Cột (`snake_case`) | Property (`camelCase`) | Kiểu PostgreSQL | Null | Default | Ràng buộc & Ghi chú |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `care_plan_id` | `carePlanId` | `uuid` | No | — | FK → `care_plans.id` (`ON DELETE CASCADE`) |
| `action_type` | `actionType` | `enum (CareActionType)` | No | — | `WATER` \| `FERTILIZE` \| `PRUNE` \| `MIST` \| `NOTE` |
| `note` | `note` | `varchar(500)` | Yes | `null` | Ghi chú lần chăm sóc |
| `performed_at` | `performedAt` | `timestamptz` | No | `NOW()` | Thời điểm thực hiện (UTC) |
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
| `users` *(Hậu M3)* | `(email_verify_token_hash)` `WHERE email_verify_token_hash IS NOT NULL` | Partial B-Tree | Tra cứu nhanh token xác thực email (`AddEmailVerifyTokenIndex`) |
| `orders` *(P4)* | `(created_by_agent_token_id, created_at)` `WHERE created_by_agent_token_id IS NOT NULL` | Partial Composite B-Tree | Đếm nhanh số đơn/ngày (`GMT+7`) của từng Agent PAT |
| `agent_tokens` *(P4)* | `(user_id, revoked_at, expires_at)` | Composite B-Tree | Kiểm tra giới hạn 5 token active & danh sách token của user |
| `agent_audit_logs` *(P4)* | `(user_id, created_at DESC)` | Composite B-Tree | Phân trang nhật ký thao tác Agent trên Agent Hub |
| `shopping_plans` *(P4)* | `(user_id, status, updated_at DESC)` | Composite B-Tree | Lọc và sắp xếp kế hoạch mua sắm của user |
| `care_plans` *(P4)* | `(user_id, is_active, last_watered_at)` | Composite B-Tree | Truy vấn danh sách cây đang chăm sóc & lọc cây đến hạn |
| `care_logs` *(P4)* | `(care_plan_id, performed_at DESC)` | Composite B-Tree | Lịch sử check-in gần nhất của từng cây |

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
