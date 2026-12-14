import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';
import * as bcrypt from 'bcryptjs';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  ProductType,
  SoilType,
  UserRole,
} from '../src/common/enums/database.enums';
import { sha256Hex } from '../src/common/utils/crypto.util';

/**
 * Script dev sinh dữ liệu mẫu trong PostgreSQL (đến hết module Products, chưa có Orders).
 * - Chạy seed (idempotent upsert): npx ts-node scripts/dev-sample-data.ts
 * - Dọn dữ liệu mẫu:              npx ts-node scripts/dev-sample-data.ts --clean
 */

export interface DevSampleUser {
  id: string;
  email: string;
  passwordHash: string | null;
  fullName: string;
  role: UserRole;
  greenPoints: number;
  isEmailVerified: boolean;
  emailVerifyTokenHash: string | null;
  emailVerifyExpiresAt: Date | null;
  googleId: string | null;
}

export interface DevSampleCategory {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface DevSampleProduct {
  id: string;
  categoryId: string;
  name: string;
  scientificName: string | null;
  description: string;
  searchText: string;
  productType: ProductType;
  price: number;
  stock: number;
  isActive: boolean;
  size: ProductSize | null;
  soilType: SoilType | null;
  lightRequirement: LightRequirement | null;
  wateringIntervalDays: number | null;
  careLevel: CareLevel | null;
  isPetFriendly: boolean | null;
  toxicityNote: string | null;
  careTips: string[] | null;
  avgRating: number;
  ratingCount: number;
}

export interface DevSampleProductImage {
  id: string;
  productId: string;
  key: string;
  sortOrder: number;
}

const DUMMY_BCRYPT_HASH = bcrypt.hashSync('PlantShop@123', 10);

function makeUuid(prefix: string, index: number): string {
  return `${prefix}-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function normalizeSearchText(...parts: Array<string | null | undefined>): string {
  return parts
    .filter((p): p is string => Boolean(p))
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// 1. USERS (4 bản ghi)
// ============================================================================
export const DEV_SAMPLE_USERS: readonly DevSampleUser[] = [
  {
    id: makeUuid('10000000', 1),
    email: 'dev.admin@plantshop.local',
    passwordHash: DUMMY_BCRYPT_HASH,
    fullName: 'Dev Admin PlantShop',
    role: UserRole.ADMIN,
    greenPoints: 0,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
  },
  {
    id: makeUuid('10000000', 2),
    email: 'dev.customer1@plantshop.local',
    passwordHash: DUMMY_BCRYPT_HASH,
    fullName: 'Nguyen Van An',
    role: UserRole.CUSTOMER,
    greenPoints: 120,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
  },
  {
    id: makeUuid('10000000', 3),
    email: 'dev.customer2@plantshop.local',
    passwordHash: DUMMY_BCRYPT_HASH,
    fullName: 'Tran Thi Binh',
    role: UserRole.CUSTOMER,
    greenPoints: 0,
    isEmailVerified: false,
    emailVerifyTokenHash: sha256Hex('dev-sample-verify-token-customer2'),
    emailVerifyExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    googleId: null,
  },
  {
    id: makeUuid('10000000', 4),
    email: 'dev.oauth@plantshop.local',
    passwordHash: null,
    fullName: 'Le Minh Chau',
    role: UserRole.CUSTOMER,
    greenPoints: 50,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: 'dev-google-sub-0004',
  },
];

// ============================================================================
// 2. CATEGORIES (8 bản ghi)
// ============================================================================
const CAT = {
  DESK_PLANT: makeUuid('20000000', 1),
  INDOOR_PLANT: makeUuid('20000000', 2),
  BALCONY_PLANT: makeUuid('20000000', 3),
  CERAMIC_POT: makeUuid('20000000', 4),
  TERRACOTTA_PLASTIC_POT: makeUuid('20000000', 5),
  MEDICINE: makeUuid('20000000', 6),
  FERTILIZER_SOIL: makeUuid('20000000', 7),
  ARCHIVED: makeUuid('20000000', 8),
} as const;

export const DEV_SAMPLE_CATEGORIES: readonly DevSampleCategory[] = [
  { id: CAT.DESK_PLANT, name: 'Cây để bàn', slug: 'cay-de-ban', isActive: true },
  { id: CAT.INDOOR_PLANT, name: 'Cây nội thất', slug: 'cay-noi-that', isActive: true },
  { id: CAT.BALCONY_PLANT, name: 'Cây ban công & sân vườn', slug: 'cay-ban-cong', isActive: true },
  { id: CAT.CERAMIC_POT, name: 'Chậu gốm sứ', slug: 'chau-gom-su', isActive: true },
  {
    id: CAT.TERRACOTTA_PLASTIC_POT,
    name: 'Chậu đất nung & nhựa',
    slug: 'chau-dat-nung-nhua',
    isActive: true,
  },
  {
    id: CAT.MEDICINE,
    name: 'Thuốc bảo vệ thực vật',
    slug: 'thuoc-bao-ve-thuc-vat',
    isActive: true,
  },
  {
    id: CAT.FERTILIZER_SOIL,
    name: 'Phân bón & đất trồng',
    slug: 'phan-bon-dat-trong',
    isActive: true,
  },
  { id: CAT.ARCHIVED, name: 'Danh mục tạm ẩn', slug: 'danh-muc-tam-an', isActive: false },
];

// ============================================================================
// 3. PRODUCTS (30 cây + 20 chậu + 20 thuốc + 20 phân bón = 90 sản phẩm)
// ============================================================================
type PlantSeed = [
  name: string,
  scientificName: string,
  categoryId: string,
  price: number,
  size: ProductSize,
  soilType: SoilType,
  light: LightRequirement,
  wateringDays: number,
  careLevel: CareLevel,
  petFriendly: boolean,
];

const PLANT_SEEDS: readonly PlantSeed[] = [
  [
    'Trầu Bà Xanh',
    'Epipremnum aureum',
    CAT.DESK_PLANT,
    85000,
    ProductSize.SMALL,
    SoilType.STANDARD,
    LightRequirement.LOW_LIGHT,
    4,
    CareLevel.EASY,
    false,
  ],
  [
    'Trầu Bà Cẩm Thạch',
    'Epipremnum aureum Marble Queen',
    CAT.DESK_PLANT,
    110000,
    ProductSize.SMALL,
    SoilType.STANDARD,
    LightRequirement.MEDIUM_LIGHT,
    4,
    CareLevel.EASY,
    false,
  ],
  [
    'Trầu Bà Đế Vương Đỏ',
    'Philodendron Imperial Red',
    CAT.INDOOR_PLANT,
    240000,
    ProductSize.MEDIUM,
    SoilType.WELL_DRAINING,
    LightRequirement.MEDIUM_LIGHT,
    5,
    CareLevel.EASY,
    false,
  ],
  [
    'Lưỡi Hổ Thái Mini',
    'Dracaena trifasciata Hahnii',
    CAT.DESK_PLANT,
    95000,
    ProductSize.SMALL,
    SoilType.WELL_DRAINING,
    LightRequirement.LOW_LIGHT,
    10,
    CareLevel.EASY,
    false,
  ],
  [
    'Lưỡi Hổ Viền Vàng',
    'Dracaena trifasciata Laurentii',
    CAT.INDOOR_PLANT,
    220000,
    ProductSize.MEDIUM,
    SoilType.WELL_DRAINING,
    LightRequirement.LOW_LIGHT,
    10,
    CareLevel.EASY,
    false,
  ],
  [
    'Kim Tiền',
    'Zamioculcas zamiifolia',
    CAT.INDOOR_PLANT,
    260000,
    ProductSize.MEDIUM,
    SoilType.WELL_DRAINING,
    LightRequirement.LOW_LIGHT,
    12,
    CareLevel.EASY,
    false,
  ],
  [
    'Kim Ngân Bính 3 Thân',
    'Pachira aquatica',
    CAT.INDOOR_PLANT,
    320000,
    ProductSize.MEDIUM,
    SoilType.WELL_DRAINING,
    LightRequirement.MEDIUM_LIGHT,
    7,
    CareLevel.EASY,
    true,
  ],
  [
    'Lan Ý',
    'Spathiphyllum wallisii',
    CAT.DESK_PLANT,
    145000,
    ProductSize.SMALL,
    SoilType.MOISTURE_RETAINING,
    LightRequirement.LOW_LIGHT,
    3,
    CareLevel.EASY,
    false,
  ],
  [
    'Trúc Nhật Vàng',
    'Dracaena surculosa',
    CAT.INDOOR_PLANT,
    195000,
    ProductSize.MEDIUM,
    SoilType.STANDARD,
    LightRequirement.MEDIUM_LIGHT,
    4,
    CareLevel.EASY,
    false,
  ],
  [
    'Cau Tiểu Trâm',
    'Chamaedorea elegans',
    CAT.DESK_PLANT,
    115000,
    ProductSize.SMALL,
    SoilType.MOISTURE_RETAINING,
    LightRequirement.LOW_LIGHT,
    3,
    CareLevel.EASY,
    true,
  ],
  [
    'Dương Xỉ Boston',
    'Nephrolepis exaltata',
    CAT.INDOOR_PLANT,
    155000,
    ProductSize.MEDIUM,
    SoilType.MOISTURE_RETAINING,
    LightRequirement.MEDIUM_LIGHT,
    2,
    CareLevel.MEDIUM,
    true,
  ],
  [
    'Thường Xuân Xanh',
    'Hedera helix',
    CAT.DESK_PLANT,
    90000,
    ProductSize.SMALL,
    SoilType.STANDARD,
    LightRequirement.MEDIUM_LIGHT,
    3,
    CareLevel.MEDIUM,
    false,
  ],
  [
    'Monstera Deliciosa',
    'Monstera deliciosa',
    CAT.INDOOR_PLANT,
    480000,
    ProductSize.LARGE,
    SoilType.WELL_DRAINING,
    LightRequirement.MEDIUM_LIGHT,
    5,
    CareLevel.MEDIUM,
    false,
  ],
  [
    'Monstera Adansonii',
    'Monstera adansonii',
    CAT.DESK_PLANT,
    165000,
    ProductSize.SMALL,
    SoilType.WELL_DRAINING,
    LightRequirement.MEDIUM_LIGHT,
    4,
    CareLevel.MEDIUM,
    false,
  ],
  [
    'Bàng Singapore',
    'Ficus lyrata',
    CAT.INDOOR_PLANT,
    550000,
    ProductSize.LARGE,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    6,
    CareLevel.MEDIUM,
    false,
  ],
  [
    'Đa Búp Đỏ',
    'Ficus elastica Burgundy',
    CAT.INDOOR_PLANT,
    340000,
    ProductSize.LARGE,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    6,
    CareLevel.EASY,
    false,
  ],
  [
    'Cây Hạnh Phúc',
    'Radermachera sinica',
    CAT.INDOOR_PLANT,
    620000,
    ProductSize.LARGE,
    SoilType.STANDARD,
    LightRequirement.BRIGHT_LIGHT,
    4,
    CareLevel.MEDIUM,
    true,
  ],
  [
    'Ngọc Ngân',
    'Aglaonema commutatum',
    CAT.DESK_PLANT,
    130000,
    ProductSize.SMALL,
    SoilType.STANDARD,
    LightRequirement.LOW_LIGHT,
    4,
    CareLevel.EASY,
    false,
  ],
  [
    'Vạn Lộc Đỏ',
    'Aglaonema rotundum',
    CAT.DESK_PLANT,
    150000,
    ProductSize.SMALL,
    SoilType.STANDARD,
    LightRequirement.LOW_LIGHT,
    4,
    CareLevel.EASY,
    false,
  ],
  [
    'Phú Quý',
    'Aglaonema Siam Aurora',
    CAT.DESK_PLANT,
    140000,
    ProductSize.SMALL,
    SoilType.STANDARD,
    LightRequirement.LOW_LIGHT,
    4,
    CareLevel.EASY,
    false,
  ],
  [
    'Đuôi Công Tím',
    'Goeppertia makoyana',
    CAT.INDOOR_PLANT,
    210000,
    ProductSize.MEDIUM,
    SoilType.MOISTURE_RETAINING,
    LightRequirement.LOW_LIGHT,
    3,
    CareLevel.HARD,
    true,
  ],
  [
    'Đuôi Công Sọc Hồng',
    'Calathea ornata',
    CAT.INDOOR_PLANT,
    230000,
    ProductSize.MEDIUM,
    SoilType.MOISTURE_RETAINING,
    LightRequirement.LOW_LIGHT,
    3,
    CareLevel.HARD,
    true,
  ],
  [
    'Sen Đá Nâu',
    'Echeveria Black Prince',
    CAT.DESK_PLANT,
    65000,
    ProductSize.SMALL,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    10,
    CareLevel.MEDIUM,
    true,
  ],
  [
    'Sen Đá Kim Cương',
    'Haworthia cooperi',
    CAT.DESK_PLANT,
    80000,
    ProductSize.SMALL,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    10,
    CareLevel.EASY,
    true,
  ],
  [
    'Xương Rồng Tai Thỏ',
    'Opuntia microdasys',
    CAT.BALCONY_PLANT,
    75000,
    ProductSize.SMALL,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    14,
    CareLevel.EASY,
    false,
  ],
  [
    'Hương Thảo',
    'Salvia rosmarinus',
    CAT.BALCONY_PLANT,
    120000,
    ProductSize.SMALL,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    2,
    CareLevel.MEDIUM,
    true,
  ],
  [
    'Oải Hương Pháp',
    'Lavandula angustifolia',
    CAT.BALCONY_PLANT,
    175000,
    ProductSize.MEDIUM,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    3,
    CareLevel.HARD,
    false,
  ],
  [
    'Hoa Giấy Mỹ',
    'Bougainvillea spectabilis',
    CAT.BALCONY_PLANT,
    390000,
    ProductSize.LARGE,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    2,
    CareLevel.EASY,
    true,
  ],
  [
    'Hoa Hồng Ngoại Juliet',
    'Rosa Juliet',
    CAT.BALCONY_PLANT,
    280000,
    ProductSize.MEDIUM,
    SoilType.STANDARD,
    LightRequirement.BRIGHT_LIGHT,
    2,
    CareLevel.HARD,
    true,
  ],
  [
    'Chanh Vàng Mỹ',
    'Citrus limon',
    CAT.BALCONY_PLANT,
    450000,
    ProductSize.LARGE,
    SoilType.WELL_DRAINING,
    LightRequirement.BRIGHT_LIGHT,
    3,
    CareLevel.MEDIUM,
    false,
  ],
];

type PotSeed = [name: string, categoryId: string, price: number, size: ProductSize];

const POT_SEEDS: readonly PotSeed[] = [
  ['Chậu Gốm Sứ Trắng Trơn 12cm', CAT.CERAMIC_POT, 65000, ProductSize.SMALL],
  ['Chậu Gốm Sứ Men Rạn 15cm', CAT.CERAMIC_POT, 95000, ProductSize.SMALL],
  ['Chậu Gốm Sứ Sọc Gân 18cm', CAT.CERAMIC_POT, 135000, ProductSize.MEDIUM],
  ['Chậu Gốm Sứ Kèm Đĩa Lót 20cm', CAT.CERAMIC_POT, 165000, ProductSize.MEDIUM],
  ['Chậu Gốm Bát Tràng Men Xanh Ngọc', CAT.CERAMIC_POT, 220000, ProductSize.MEDIUM],
  ['Chậu Gốm Trụ Cao Nội Thất 28cm', CAT.CERAMIC_POT, 340000, ProductSize.LARGE],
  ['Chậu Gốm Sứ Hình Mèo Mini', CAT.CERAMIC_POT, 75000, ProductSize.SMALL],
  ['Chậu Gốm Sứ Vuông Bo Góc 16cm', CAT.CERAMIC_POT, 115000, ProductSize.SMALL],
  ['Chậu Gốm Men Mờ Nordic 22cm', CAT.CERAMIC_POT, 210000, ProductSize.MEDIUM],
  ['Chậu Gốm Đá Mài Trắng 30cm', CAT.CERAMIC_POT, 380000, ProductSize.LARGE],
  ['Chậu Đất Nung Cổ Điển 12cm', CAT.TERRACOTTA_PLASTIC_POT, 35000, ProductSize.SMALL],
  ['Chậu Đất Nung Cổ Điển 18cm', CAT.TERRACOTTA_PLASTIC_POT, 55000, ProductSize.MEDIUM],
  ['Chậu Đất Nung Dáng Bầu 24cm', CAT.TERRACOTTA_PLASTIC_POT, 95000, ProductSize.LARGE],
  ['Chậu Đất Nung Thấp Trồng Sen Đá', CAT.TERRACOTTA_PLASTIC_POT, 45000, ProductSize.SMALL],
  ['Chậu Nhựa Tự Tưới Thông Minh 15cm', CAT.TERRACOTTA_PLASTIC_POT, 85000, ProductSize.SMALL],
  ['Chậu Nhựa Tự Tưới Thông Minh 22cm', CAT.TERRACOTTA_PLASTIC_POT, 145000, ProductSize.MEDIUM],
  ['Chậu Nhựa Giả Gốm Trắng 25cm', CAT.TERRACOTTA_PLASTIC_POT, 90000, ProductSize.MEDIUM],
  ['Chậu Nhựa Treo Ban Công Kèm Móc', CAT.TERRACOTTA_PLASTIC_POT, 60000, ProductSize.SMALL],
  ['Chậu Xi Măng Đá Mài Trụ Tròn 32cm', CAT.TERRACOTTA_PLASTIC_POT, 310000, ProductSize.LARGE],
  ['Chậu Xi Măng Đá Mài Vuông 35cm', CAT.TERRACOTTA_PLASTIC_POT, 360000, ProductSize.LARGE],
];

type MedicineSeed = [name: string, price: number, description: string];

const MEDICINE_SEEDS: readonly MedicineSeed[] = [
  [
    'Dầu Neem Nguyên Chất Ép Lạnh 100ml',
    95000,
    'Chế phẩm sinh học phòng trừ rệp sáp, nhện đỏ, bọ trĩ an toàn cho cây nội thất.',
  ],
  [
    'Thuốc Trị Rệp Sáp Sinh Học Bio-Neem 250ml',
    120000,
    'Xịt trực tiếp lên lá và thân giúp làm sạch rệp sáp, rầy mềm.',
  ],
  [
    'Thuốc Trừ Nấm Ridomil Gold 68WG 100g',
    85000,
    'Đặc trị thối rễ, thối thân, sương mai trên cây cảnh và hoa hồng.',
  ],
  [
    'Thuốc Nấm Antracol 70WP 100g',
    70000,
    'Phòng và trị đốm lá, thán thư, bổ sung vi lượng kẽm giúp xanh lá.',
  ],
  [
    'Chế Phẩm Nấm Đối Kháng Trichoderma 500g',
    65000,
    'Bảo vệ bộ rễ, ngăn ngừa nấm Fusarium gây héo rũ.',
  ],
  [
    'Thuốc Trị Nhện Đỏ Ortus 5SC 100ml',
    110000,
    'Đặc trị nhện đỏ gây vàng lá, rụng lá trên hoa hồng và cây ban công.',
  ],
  [
    'Thuốc Trị Bọ Trĩ Radiant 60SC 50ml',
    135000,
    'Diệt nhanh bọ trĩ gây xoăn đọt non, hiệu lực kéo dài.',
  ],
  [
    'Keo Liền Sẹo Mỹ Tiến 100g',
    45000,
    'Bảo vệ vết cắt tỉa cành, chống thấm nước và xâm nhập nấm bệnh.',
  ],
  [
    'Thuốc Kích Rễ N3M 100g',
    40000,
    'Kích thích ra rễ nhanh cho cây giâm cành, chiết cành và cây mới sang chậu.',
  ],
  ['Thuốc Kích Rễ B1 Thái Lan 100ml', 55000, 'Giảm sốc nhiệt khi chuyển chậu, phục hồi rễ yếu.'],
  [
    'Dung Dịch Nano Bạc Sát Khuẩn 250ml',
    90000,
    'Khử trùng đất, dụng cụ cắt tỉa và vết thối nhũn do vi khuẩn.',
  ],
  [
    'Thuốc Trị Thối Nhũn Physan 20SL 100ml',
    105000,
    'Sát khuẩn phổ rộng trị thối nhũn lá, nấm mốc trên lan và sen đá.',
  ],
  [
    'Bẫy Dính Vàng Bắt Ruồi Nấm (Bộ 20 Miếng)',
    50000,
    'Bắt ruồi nấm đất, bọ phấn trắng không dùng hóa chất.',
  ],
  ['Thuốc Trị Ốc Sên Sinh Học 200g', 60000, 'Diệt ốc sên ăn lá non, an toàn cho đất trồng.'],
  [
    'Chế Phẩm Diệt Kiến & Sâu Đất Regent 50g',
    75000,
    'Trừ sâu đất, kiến làm tổ trong chậu cây ngoài trời.',
  ],
  [
    'Thuốc Trị Phấn Trắng Anvil 5SC 100ml',
    80000,
    'Đặc trị bệnh phấn trắng, rỉ sắt trên hoa hồng và cây thân gỗ.',
  ],
  [
    'Dung Dịch Rửa Lá Bóng Khỏe Leaf Shine 250ml',
    88000,
    'Làm sạch bụi bẩn, hạn chế sâu bệnh bám trên bề mặt lá.',
  ],
  [
    'Thuốc Dưỡng Hoa Lâu Tàn Atonik 100ml',
    65000,
    'Chất điều hòa sinh trưởng giúp bật chồi, phục hồi cây suy yếu.',
  ],
  [
    'Chế Phẩm Xua Đuổi Côn Trùng Tinh Dầu Sả Chanh 250ml',
    78000,
    'Hương thơm tự nhiên xua đuổi muỗi và côn trùng quanh chậu cây.',
  ],
  [
    'Thuốc Trị Nấm Mốc Trắng Đất Trồng Copper Zinc 100g',
    72000,
    'Xử lý nấm mốc bề mặt giá thể và phòng cháy bìa lá.',
  ],
];

type FertilizerSeed = [name: string, price: number, soilType: SoilType | null, description: string];

const FERTILIZER_SEEDS: readonly FertilizerSeed[] = [
  [
    'Đất Trộn Kiểng Lá Cao Cấp 5L',
    85000,
    SoilType.WELL_DRAINING,
    'Phối trộn vỏ thông, đá Perlite, xơ dừa xử lý và phân trùn quế tơi xốp.',
  ],
  [
    'Đất Trộn Sen Đá & Xương Rồng 2L',
    55000,
    SoilType.WELL_DRAINING,
    'Giàu đá Pumice, Perlite, Akadama giúp thoát nước cực nhanh chống úng.',
  ],
  [
    'Đất Sạch Tribat Đa Dụng 10dm3',
    45000,
    SoilType.STANDARD,
    'Đất hữu cơ giàu mùn phù hợp trồng cây để bàn và cây ban công.',
  ],
  [
    'Giá Thể Giữ Ẩm Cho Dương Xỉ & Đuôi Công 5L',
    75000,
    SoilType.MOISTURE_RETAINING,
    'Bổ sung rêu Sphagnum và mụn dừa giữ ẩm ổn định cho cây ưa ẩm.',
  ],
  [
    'Đá Perlite Trân Châu 5L',
    60000,
    SoilType.WELL_DRAINING,
    'Đá núi lửa nhẹ giúp tăng độ thoáng khí cho rễ cây.',
  ],
  [
    'Đá Pumice Bọt Biển Size 3-6mm 2kg',
    65000,
    SoilType.WELL_DRAINING,
    'Trộn giá thể hoặc rải mặt chậu giúp rễ khỏe, hạn chế nấm.',
  ],
  [
    'Vỏ Thông Orchiata Đã Xử Lý 2L',
    90000,
    SoilType.WELL_DRAINING,
    'Vỏ thông cao cấp bền mục, lý tưởng cho Monstera và Philodendron.',
  ],
  [
    'Phân Trùn Quế Nguyên Chất 2kg',
    50000,
    SoilType.STANDARD,
    'Phân hữu cơ lành tính, không gây nóng rễ, cải tạo đất lâu dài.',
  ],
  [
    'Phân Tan Chậm Osmocote 14-14-14 250g',
    95000,
    null,
    'Cung cấp dinh dưỡng cân đối liên tục trong 3-4 tháng.',
  ],
  [
    'Phân Tan Chậm Rynan Thông Minh 150g',
    70000,
    null,
    'Hạt phân phủ polymer giải phóng dinh dưỡng theo nhiệt độ.',
  ],
  [
    'Phân Bón Lá NPK 20-20-20 + TE 100g',
    45000,
    null,
    'Giúp cây phát triển toàn diện thân, lá, rễ và mầm hoa.',
  ],
  [
    'Phân Bón Lá NPK 30-10-10 Kích Chồi 100g',
    45000,
    null,
    'Hàm lượng đạm cao giúp cây kiểng lá ra lá mới xanh bóng.',
  ],
  [
    'Phân Bón Kích Hoa NPK 6-30-30 100g',
    50000,
    null,
    'Tăng tỷ lệ phân hóa mầm hoa cho hoa hồng, lan ý và hoa giấy.',
  ],
  [
    'Phân Bón Hữu Cơ Dịch Chuối Humic 500ml',
    85000,
    null,
    'Giàu kali tự nhiên và axit humic giúp rễ mập, hoa bền màu.',
  ],
  [
    'Phân Bón Đậu Tương Ủ Vi Sinh 500ml',
    80000,
    null,
    'Bổ sung đạm hữu cơ và amino acid cho hoa hồng và cây ăn trái.',
  ],
  [
    'Phân Dê Hữu Cơ Đã Xử Lý 2kg',
    55000,
    null,
    'Hạt khô không mùi, tan chậm, rất tốt cho hoa hồng và cây ban công.',
  ],
  [
    'Phân Dơi Nguyên Chất 500g',
    110000,
    null,
    'Giàu lân tự nhiên giúp kích rễ và dưỡng nụ hoa cực mạnh.',
  ],
  [
    'Phân Bón Thủy Canh Hydro-Greens 500ml',
    95000,
    null,
    'Dinh dưỡng chuyên dụng cho cây trồng nước như Trầu Bà, Lan Ý.',
  ],
  [
    'Viên Nén Xơ Dừa Ươm Hạt (Túi 20 Viên)',
    35000,
    SoilType.MOISTURE_RETAINING,
    'Tiện lợi cho gieo hạt và giâm cành, giữ ẩm tốt.',
  ],
  [
    'Đất Nung Sỏi Nhẹ LECA Lót Đáy Chậu 2L',
    60000,
    SoilType.WELL_DRAINING,
    'Lót đáy chậu tăng khả năng thoát nước hoặc dùng trồng bán thủy canh.',
  ],
];

function buildProducts(): DevSampleProduct[] {
  const products: DevSampleProduct[] = [];
  let seq = 1;

  // 30 Plants
  PLANT_SEEDS.forEach((seed, idx) => {
    const [
      name,
      scientificName,
      categoryId,
      price,
      size,
      soilType,
      lightRequirement,
      wateringIntervalDays,
      careLevel,
      isPetFriendly,
    ] = seed;

    const stock = idx === 28 ? 0 : 10 + (idx % 15) * 3; // 1 cây hết hàng để test edge case
    const isActive = idx !== 29; // 1 cây ẩn để test filter isActive

    products.push({
      id: makeUuid('30000000', seq++),
      categoryId,
      name,
      scientificName,
      description: `${name} (${scientificName}) phù hợp trang trí không gian sống, đã thuần dưỡng khỏe mạnh trước khi giao.`,
      searchText: normalizeSearchText(name, scientificName, 'cay canh'),
      productType: ProductType.PLANT,
      price,
      stock,
      isActive,
      size,
      soilType,
      lightRequirement,
      wateringIntervalDays,
      careLevel,
      isPetFriendly,
      toxicityNote: isPetFriendly
        ? null
        : 'Nhựa cây có thể gây kích ứng nhẹ nếu thú cưng nhai phải; nên đặt ngoài tầm với của chó mèo.',
      careTips: [
        `Tưới khoảng ${wateringIntervalDays} ngày/lần khi bề mặt đất se khô.`,
        `Đặt cây ở vị trí có ánh sáng mức ${lightRequirement}.`,
        'Lau bụi lá định kỳ 1 lần/tuần để cây quang hợp tốt.',
      ],
      avgRating: Number((4.1 + (idx % 9) * 0.1).toFixed(1)),
      ratingCount: 5 + idx * 2,
    });
  });

  // 20 Pots
  POT_SEEDS.forEach((seed, idx) => {
    const [name, categoryId, price, size] = seed;
    products.push({
      id: makeUuid('30000000', seq++),
      categoryId,
      name,
      scientificName: null,
      description: `${name} thiết kế tối giản, có lỗ thoát nước tiêu chuẩn giúp hạn chế úng rễ.`,
      searchText: normalizeSearchText(name, 'chau trong cay'),
      productType: ProductType.POT,
      price,
      stock: idx === 18 ? 0 : 15 + (idx % 10) * 4,
      isActive: idx !== 19,
      size,
      soilType: null,
      lightRequirement: null,
      wateringIntervalDays: null,
      careLevel: null,
      isPetFriendly: null,
      toxicityNote: null,
      careTips: null,
      avgRating: Number((4.2 + (idx % 8) * 0.1).toFixed(1)),
      ratingCount: 3 + idx,
    });
  });

  // 20 Medicines
  MEDICINE_SEEDS.forEach((seed, idx) => {
    const [name, price, description] = seed;
    products.push({
      id: makeUuid('30000000', seq++),
      categoryId: CAT.MEDICINE,
      name,
      scientificName: null,
      description,
      searchText: normalizeSearchText(name, description, 'thuoc bao ve thuc vat'),
      productType: ProductType.MEDICINE,
      price,
      stock: idx === 18 ? 0 : 20 + (idx % 8) * 5,
      isActive: idx !== 19,
      size: null,
      soilType: null,
      lightRequirement: null,
      wateringIntervalDays: null,
      careLevel: null,
      isPetFriendly: null,
      toxicityNote: null,
      careTips: null,
      avgRating: Number((4.3 + (idx % 7) * 0.1).toFixed(1)),
      ratingCount: 4 + idx,
    });
  });

  // 20 Fertilizers / Soils
  FERTILIZER_SEEDS.forEach((seed, idx) => {
    const [name, price, soilType, description] = seed;
    products.push({
      id: makeUuid('30000000', seq++),
      categoryId: CAT.FERTILIZER_SOIL,
      name,
      scientificName: null,
      description,
      searchText: normalizeSearchText(name, description, 'phan bon dat trong'),
      productType: ProductType.SOIL_FERTILIZER,
      price,
      stock: idx === 18 ? 0 : 25 + (idx % 10) * 5,
      isActive: idx !== 19,
      size: null,
      soilType,
      lightRequirement: null,
      wateringIntervalDays: null,
      careLevel: null,
      isPetFriendly: null,
      toxicityNote: null,
      careTips: null,
      avgRating: Number((4.2 + (idx % 8) * 0.1).toFixed(1)),
      ratingCount: 6 + idx,
    });
  });

  return products;
}

export const DEV_SAMPLE_PRODUCTS: readonly DevSampleProduct[] = buildProducts();

export const DEV_SAMPLE_PRODUCT_IMAGES: readonly DevSampleProductImage[] =
  DEV_SAMPLE_PRODUCTS.flatMap((product, idx) => {
    const base = idx * 2;
    const folder = product.productType.toLowerCase();
    return [
      {
        id: makeUuid('40000000', base + 1),
        productId: product.id,
        key: `seed/${folder}/${product.id}-main.jpg`,
        sortOrder: 0,
      },
      {
        id: makeUuid('40000000', base + 2),
        productId: product.id,
        key: `seed/${folder}/${product.id}-detail.jpg`,
        sortOrder: 1,
      },
    ];
  });

// ============================================================================
// 4. UPSERT & CLEAN HELPERS
// ============================================================================
async function upsertSampleUsers(client: Client): Promise<void> {
  const sql = `
    INSERT INTO "users" (
      "id", "email", "password_hash", "full_name", "role",
      "green_points", "is_email_verified", "email_verify_token_hash",
      "email_verify_expires_at", "google_id"
    )
    VALUES ($1, $2, $3, $4, $5::user_role_enum, $6, $7, $8, $9, $10)
    ON CONFLICT ("email") DO UPDATE SET
      "password_hash" = EXCLUDED."password_hash",
      "full_name" = EXCLUDED."full_name",
      "role" = EXCLUDED."role",
      "green_points" = EXCLUDED."green_points",
      "is_email_verified" = EXCLUDED."is_email_verified",
      "email_verify_token_hash" = EXCLUDED."email_verify_token_hash",
      "email_verify_expires_at" = EXCLUDED."email_verify_expires_at",
      "google_id" = EXCLUDED."google_id"
  `;

  for (const user of DEV_SAMPLE_USERS) {
    await client.query(sql, [
      user.id,
      user.email,
      user.passwordHash,
      user.fullName,
      user.role,
      user.greenPoints,
      user.isEmailVerified,
      user.emailVerifyTokenHash,
      user.emailVerifyExpiresAt,
      user.googleId,
    ]);
  }
}

async function upsertSampleCategories(client: Client): Promise<void> {
  const sql = `
    INSERT INTO "categories" ("id", "name", "slug", "is_active")
    VALUES ($1, $2, $3, $4)
    ON CONFLICT ("slug") DO UPDATE SET
      "name" = EXCLUDED."name",
      "is_active" = EXCLUDED."is_active"
  `;

  for (const cat of DEV_SAMPLE_CATEGORIES) {
    await client.query(sql, [cat.id, cat.name, cat.slug, cat.isActive]);
  }
}

async function upsertSampleProducts(client: Client): Promise<void> {
  const sql = `
    INSERT INTO "products" (
      "id", "category_id", "name", "scientific_name", "description",
      "search_text", "product_type", "price", "stock", "is_active",
      "size", "soil_type", "light_requirement", "watering_interval_days",
      "care_level", "is_pet_friendly", "toxicity_note", "care_tips",
      "avg_rating", "rating_count"
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7::product_type_enum, $8, $9, $10,
      $11::product_size_enum, $12::soil_type_enum, $13::light_requirement_enum, $14,
      $15::care_level_enum, $16, $17, $18::jsonb,
      $19, $20
    )
    ON CONFLICT ("id") DO UPDATE SET
      "category_id" = EXCLUDED."category_id",
      "name" = EXCLUDED."name",
      "scientific_name" = EXCLUDED."scientific_name",
      "description" = EXCLUDED."description",
      "search_text" = EXCLUDED."search_text",
      "product_type" = EXCLUDED."product_type",
      "price" = EXCLUDED."price",
      "stock" = EXCLUDED."stock",
      "is_active" = EXCLUDED."is_active",
      "size" = EXCLUDED."size",
      "soil_type" = EXCLUDED."soil_type",
      "light_requirement" = EXCLUDED."light_requirement",
      "watering_interval_days" = EXCLUDED."watering_interval_days",
      "care_level" = EXCLUDED."care_level",
      "is_pet_friendly" = EXCLUDED."is_pet_friendly",
      "toxicity_note" = EXCLUDED."toxicity_note",
      "care_tips" = EXCLUDED."care_tips",
      "avg_rating" = EXCLUDED."avg_rating",
      "rating_count" = EXCLUDED."rating_count"
  `;

  for (const p of DEV_SAMPLE_PRODUCTS) {
    await client.query(sql, [
      p.id,
      p.categoryId,
      p.name,
      p.scientificName,
      p.description,
      p.searchText,
      p.productType,
      p.price,
      p.stock,
      p.isActive,
      p.size,
      p.soilType,
      p.lightRequirement,
      p.wateringIntervalDays,
      p.careLevel,
      p.isPetFriendly,
      p.toxicityNote,
      p.careTips ? JSON.stringify(p.careTips) : null,
      p.avgRating,
      p.ratingCount,
    ]);
  }
}

async function upsertSampleProductImages(client: Client): Promise<void> {
  const sql = `
    INSERT INTO "product_images" ("id", "product_id", "key", "sort_order")
    VALUES ($1, $2, $3, $4)
    ON CONFLICT ("product_id", "key") DO UPDATE SET
      "sort_order" = EXCLUDED."sort_order"
  `;

  for (const img of DEV_SAMPLE_PRODUCT_IMAGES) {
    await client.query(sql, [img.id, img.productId, img.key, img.sortOrder]);
  }
}

async function cleanSampleData(client: Client): Promise<Record<string, number>> {
  const productIds = DEV_SAMPLE_PRODUCTS.map((p) => p.id);
  const categorySlugs = DEV_SAMPLE_CATEGORIES.map((c) => c.slug);
  const userEmails = DEV_SAMPLE_USERS.map((u) => u.email);
  const userIds = DEV_SAMPLE_USERS.map((u) => u.id);

  // Xóa theo thứ tự phụ thuộc FK: product_images -> products -> categories -> users
  const orderRes = await client.query('DELETE FROM "orders" WHERE "user_id" = ANY($1::uuid[])', [
    userIds,
  ]);
  const imgRes = await client.query(
    'DELETE FROM "product_images" WHERE "product_id" = ANY($1::uuid[])',
    [productIds],
  );
  const prodRes = await client.query('DELETE FROM "products" WHERE "id" = ANY($1::uuid[])', [
    productIds,
  ]);
  const catRes = await client.query('DELETE FROM "categories" WHERE "slug" = ANY($1::varchar[])', [
    categorySlugs,
  ]);
  const userRes = await client.query('DELETE FROM "users" WHERE "email" = ANY($1::varchar[])', [
    userEmails,
  ]);

  return {
    productImages: imgRes.rowCount ?? 0,
    products: prodRes.rowCount ?? 0,
    categories: catRes.rowCount ?? 0,
    users: userRes.rowCount ?? 0,
    orders: orderRes.rowCount ?? 0,
  };
}

// ============================================================================
// 5. MAIN
// ============================================================================
async function run(): Promise<void> {
  loadEnv();

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('Lỗi: Thiếu biến môi trường DATABASE_URL trong .env hoặc shell.');
    process.exit(1);
  }

  const isClean = process.argv.includes('--clean');
  const client = new Client({ connectionString: databaseUrl });

  try {
    await client.connect();
    await client.query('BEGIN');

    if (isClean) {
      const deleted = await cleanSampleData(client);
      await client.query('COMMIT');
      console.log('Đã xóa dữ liệu mẫu dev:');
      console.table(deleted);
      return;
    }

    await upsertSampleUsers(client);
    await upsertSampleCategories(client);
    await upsertSampleProducts(client);
    await upsertSampleProductImages(client);
    await client.query('COMMIT');

    const countByType = DEV_SAMPLE_PRODUCTS.reduce<Record<string, number>>((acc, p) => {
      acc[p.productType] = (acc[p.productType] ?? 0) + 1;
      return acc;
    }, {});

    console.log('Đã upsert thành công dữ liệu mẫu dev (đến hết module Products):');
    console.table({
      users: DEV_SAMPLE_USERS.length,
      categories: DEV_SAMPLE_CATEGORIES.length,
      productsTotal: DEV_SAMPLE_PRODUCTS.length,
      ...countByType,
      productImages: DEV_SAMPLE_PRODUCT_IMAGES.length,
    });
  } catch (error: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Lỗi khi chạy dev-sample-data: ${message}`);
    console.error(
      'Gợi ý: Đảm bảo PostgreSQL đang chạy (docker compose up -d postgres) và đã chạy migration (npm.cmd run build; npm.cmd run migration:run).',
    );
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => undefined);
  }
}

void run();
