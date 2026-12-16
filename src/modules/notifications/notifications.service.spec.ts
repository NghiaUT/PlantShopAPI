import 'reflect-metadata';
import { HttpStatus, Logger, RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { EVENT_LISTENER_METADATA } from '@nestjs/event-emitter';
import { plainToInstance } from 'class-transformer';
import { getMetadataArgsStorage, type Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { NotificationType, PG_ENUM_NAMES, UserRole } from '../../common/enums/database.enums';
import {
  PRODUCT_RESTOCKED_EVENT,
  type ProductRestockedEvent,
} from '../../common/events/product-restocked.event';
import { AppException } from '../../common/exceptions/app.exception';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { User } from '../users/entities/user.entity';
import { type Wishlist } from '../wishlists/entities/wishlist.entity';
import { Notification } from './entities/notification.entity';
import {
  BACK_IN_STOCK_NOTIFICATION_TITLE,
  NOTIFICATION_MESSAGE_MAX_LENGTH,
  NOTIFICATION_TITLE_MAX_LENGTH,
} from './notifications.constants';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

const USER_ID_1 = '10000000-0000-4000-8000-000000000001';
const USER_ID_2 = '10000000-0000-4000-8000-000000000002';
const PRODUCT_ID = '30000000-0000-4000-8000-000000000001';
const NOTIFICATION_ID_1 = '90000000-0000-4000-8000-000000000001';
const NOTIFICATION_ID_2 = '90000000-0000-4000-8000-000000000002';

const CREATED_AT_1 = new Date('2026-12-16T05:00:00.000Z');
const CREATED_AT_2 = new Date('2026-12-16T04:00:00.000Z');
const UPDATED_AT_READ = new Date('2026-12-16T06:00:00.000Z');

async function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

function createMockNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: NOTIFICATION_ID_1,
    userId: USER_ID_1,
    user: { id: USER_ID_1, fullName: 'Nguyễn Văn A' } as User,
    type: NotificationType.BACK_IN_STOCK,
    title: BACK_IN_STOCK_NOTIFICATION_TITLE,
    message: 'Sản phẩm Cây Trầu Bà Lá Xẻ đã có hàng trở lại.',
    metadata: { productId: PRODUCT_ID },
    isRead: false,
    createdAt: CREATED_AT_1,
    updatedAt: CREATED_AT_1,
    ...overrides,
  };
}

interface HarnessOptions {
  findAndCountResult?: [Notification[], number];
  foundNotification?: Notification | null;
  savedNotification?: Notification;
  wishlistRawRows?: Array<{ userId: string }>;
  wishlistQueryError?: unknown;
  insertError?: unknown;
}

function createServiceHarness(options: HarnessOptions = {}) {
  const findAndCount = jest.fn().mockResolvedValue(options.findAndCountResult ?? [[], 0]);
  const findOne = jest
    .fn()
    .mockResolvedValue(
      'foundNotification' in options ? options.foundNotification : createMockNotification(),
    );
  const save = jest
    .fn()
    .mockImplementation((entity: Notification) =>
      Promise.resolve(options.savedNotification ?? { ...entity, updatedAt: UPDATED_AT_READ }),
    );

  const insertExecute =
    'insertError' in options
      ? jest.fn().mockRejectedValue(options.insertError)
      : jest.fn().mockResolvedValue({ identifiers: [], generatedMaps: [], raw: [] });
  const insertValues = jest.fn<unknown, [Array<Partial<Notification>>]>().mockReturnThis();
  const insertQb = {
    insert: jest.fn().mockReturnThis(),
    into: jest.fn().mockReturnThis(),
    values: insertValues,
    execute: insertExecute,
  };
  const notificationCreateQueryBuilder = jest.fn().mockReturnValue(insertQb);

  const getRawMany =
    'wishlistQueryError' in options
      ? jest.fn().mockRejectedValue(options.wishlistQueryError)
      : jest.fn().mockResolvedValue(options.wishlistRawRows ?? []);
  const wishlistQb = {
    where: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    getRawMany,
  };
  const wishlistCreateQueryBuilder = jest.fn().mockReturnValue(wishlistQb);
  const wishlistDelete = jest.fn();

  const notificationRepository = {
    findAndCount,
    findOne,
    save,
    createQueryBuilder: notificationCreateQueryBuilder,
  } as unknown as Repository<Notification>;

  const wishlistRepository = {
    createQueryBuilder: wishlistCreateQueryBuilder,
    delete: wishlistDelete,
  } as unknown as Repository<Wishlist>;

  const service = new NotificationsService(notificationRepository, wishlistRepository);

  return {
    service,
    findAndCount,
    findOne,
    save,
    notificationCreateQueryBuilder,
    insertQb,
    insertExecute,
    wishlistCreateQueryBuilder,
    wishlistQb,
    getRawMany,
    wishlistDelete,
  };
}

describe('NotificationsModule (T-205)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Notification entity metadata & event contract', () => {
    it('nên ánh xạ đúng bảng notifications, PG enum notification_type_enum, default BACK_IN_STOCK/isRead=false/metadata={}, varchar(200)/varchar(500) và FK user_id ON DELETE CASCADE (data-model.md)', () => {
      const storage = getMetadataArgsStorage();

      const table = storage.tables.find((t) => t.target === Notification);
      expect(table?.name).toBe('notifications');

      const columns = storage.columns.filter((c) => c.target === Notification);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      expect(columnMap.get('id')?.options.primary).toBe(true);
      expect(columnMap.get('userId')?.options.type).toBe('uuid');

      expect(columnMap.get('type')?.options.type).toBe('enum');
      expect(columnMap.get('type')?.options.enum).toBe(NotificationType);
      expect(columnMap.get('type')?.options.enumName).toBe(PG_ENUM_NAMES.NOTIFICATION_TYPE);
      expect(columnMap.get('type')?.options.default).toBe(NotificationType.BACK_IN_STOCK);

      expect(columnMap.get('title')?.options.type).toBe('varchar');
      expect(columnMap.get('title')?.options.length).toBe(NOTIFICATION_TITLE_MAX_LENGTH);

      expect(columnMap.get('message')?.options.type).toBe('varchar');
      expect(columnMap.get('message')?.options.length).toBe(NOTIFICATION_MESSAGE_MAX_LENGTH);

      expect(columnMap.get('metadata')?.options.type).toBe('jsonb');
      const metadataDefault = columnMap.get('metadata')?.options.default as
        (() => string) | undefined;
      expect(typeof metadataDefault).toBe('function');
      expect(metadataDefault?.()).toBe("'{}'::jsonb");

      expect(columnMap.get('isRead')?.options.type).toBe('boolean');
      expect(columnMap.get('isRead')?.options.default).toBe(false);

      expect(columnMap.get('createdAt')?.options.type).toBe('timestamptz');
      expect(columnMap.get('updatedAt')?.options.type).toBe('timestamptz');

      const userRelation = storage.relations.find(
        (r) => r.target === Notification && r.propertyName === 'user',
      );
      expect(userRelation?.relationType).toBe('many-to-one');
      expect(userRelation?.options?.onDelete).toBe('CASCADE');
      const userRelationType = userRelation?.type as (() => unknown) | undefined;
      expect(typeof userRelationType === 'function' ? userRelationType() : null).toBe(User);

      const userJoinColumn = storage.joinColumns.find(
        (j) => j.target === Notification && j.propertyName === 'user',
      );
      expect(userJoinColumn?.name).toBe('user_id');
    });

    it('nên khai báo hằng số PRODUCT_RESTOCKED_EVENT và gắn @OnEvent bất đồng bộ trên NotificationsService.handleProductRestocked (ADR-010, architecture.md §5.2)', () => {
      expect(PRODUCT_RESTOCKED_EVENT).toBe('product.restocked');

      const handler = Object.getOwnPropertyDescriptor(
        NotificationsService.prototype,
        'handleProductRestocked',
      )?.value as object;
      const listenerMeta = Reflect.getMetadata(EVENT_LISTENER_METADATA, handler) as
        Array<{ event: unknown; options?: { async?: boolean } }> | undefined;

      expect(listenerMeta).toEqual([{ event: PRODUCT_RESTOCKED_EVENT, options: { async: true } }]);
    });
  });

  describe('NotificationsService.findAllByUser', () => {
    it('nên trả danh sách thông báo phân trang của đúng userId, sắp xếp createdAt DESC và tie-break id DESC (FR-028)', async () => {
      const notif1 = createMockNotification({
        id: NOTIFICATION_ID_1,
        createdAt: CREATED_AT_1,
        isRead: false,
      });
      const notif2 = createMockNotification({
        id: NOTIFICATION_ID_2,
        createdAt: CREATED_AT_2,
        isRead: true,
      });
      const { service, findAndCount } = createServiceHarness({
        findAndCountResult: [[notif1, notif2], 25],
      });
      const query = plainToInstance(PaginationQueryDto, { page: 2, limit: 10 });

      const result = await service.findAllByUser(USER_ID_1, query);

      expect(findAndCount).toHaveBeenCalledWith({
        where: { userId: USER_ID_1 },
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: 10,
        take: 10,
      });
      expect(result.data).toHaveLength(2);
      expect(result.data[0].id).toBe(NOTIFICATION_ID_1);
      expect(result.data[1].id).toBe(NOTIFICATION_ID_2);
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        totalItems: 25,
        totalPages: 3,
      });
    });

    it('nên trả danh sách rỗng kèm pagination meta hợp lệ khi khách hàng chưa có thông báo nào (FR-028)', async () => {
      const { service, findAndCount } = createServiceHarness({
        findAndCountResult: [[], 0],
      });
      const query = plainToInstance(PaginationQueryDto, {});

      const result = await service.findAllByUser(USER_ID_1, query);

      expect(findAndCount).toHaveBeenCalledWith({
        where: { userId: USER_ID_1 },
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: 0,
        take: 20,
      });
      expect(result).toEqual({
        data: [],
        meta: {
          page: 1,
          limit: 20,
          totalItems: 0,
          totalPages: 0,
        },
      });
    });

    it('nên ánh xạ đầy đủ NotificationResponseDto và không để lộ relation user hay userId (FR-028)', async () => {
      const notif = createMockNotification();
      const { service } = createServiceHarness({
        findAndCountResult: [[notif], 1],
      });

      const result = await service.findAllByUser(
        USER_ID_1,
        plainToInstance(PaginationQueryDto, {}),
      );
      const item = result.data[0];

      expect(item).toEqual({
        id: notif.id,
        type: NotificationType.BACK_IN_STOCK,
        title: notif.title,
        message: notif.message,
        metadata: { productId: PRODUCT_ID },
        isRead: false,
        createdAt: CREATED_AT_1,
        updatedAt: CREATED_AT_1,
      });
      expect('user' in item).toBe(false);
      expect('userId' in item).toBe(false);
    });
  });

  describe('NotificationsService.markAsRead', () => {
    it('nên đánh dấu isRead = true cho thông báo thuộc đúng userId và trả về NotificationResponseDto sau cập nhật (FR-028)', async () => {
      const unread = createMockNotification({ isRead: false });
      const { service, findOne, save } = createServiceHarness({
        foundNotification: unread,
      });

      const result = await service.markAsRead(USER_ID_1, NOTIFICATION_ID_1);

      expect(findOne).toHaveBeenCalledWith({
        where: { id: NOTIFICATION_ID_1, userId: USER_ID_1 },
      });
      expect(save).toHaveBeenCalledTimes(1);
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ id: NOTIFICATION_ID_1, isRead: true }),
      );
      expect(result).toEqual({
        id: NOTIFICATION_ID_1,
        type: NotificationType.BACK_IN_STOCK,
        title: unread.title,
        message: unread.message,
        metadata: { productId: PRODUCT_ID },
        isRead: true,
        createdAt: CREATED_AT_1,
        updatedAt: UPDATED_AT_READ,
      });
      expect('user' in result).toBe(false);
    });

    it('nên trả 200 idempotent mà không ghi DB thừa nếu thông báo đã ở trạng thái isRead = true (FR-028)', async () => {
      const alreadyRead = createMockNotification({
        isRead: true,
        updatedAt: UPDATED_AT_READ,
      });
      const { service, findOne, save } = createServiceHarness({
        foundNotification: alreadyRead,
      });

      const result = await service.markAsRead(USER_ID_1, NOTIFICATION_ID_1);

      expect(findOne).toHaveBeenCalledWith({
        where: { id: NOTIFICATION_ID_1, userId: USER_ID_1 },
      });
      expect(save).not.toHaveBeenCalled();
      expect(result.isRead).toBe(true);
      expect(result.updatedAt).toBe(UPDATED_AT_READ);
    });

    it('nên ném 404 NOT_FOUND khi thông báo không tồn tại (FR-028)', async () => {
      const { service, save } = createServiceHarness({ foundNotification: null });

      await expectAppError(
        () => service.markAsRead(USER_ID_1, NOTIFICATION_ID_1),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
      expect(save).not.toHaveBeenCalled();
    });

    it('nên ném 404 NOT_FOUND (không trả 403) khi customer truy cập thông báo thuộc user khác (FR-028, NFR-004, ADR-013, test-plan.md §4.1)', async () => {
      const { service, findOne, save } = createServiceHarness({ foundNotification: null });

      const appError = await expectAppError(
        () => service.markAsRead(USER_ID_2, NOTIFICATION_ID_1),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      expect(appError.getStatus()).not.toBe(HttpStatus.FORBIDDEN);
      expect(findOne).toHaveBeenCalledWith({
        where: { id: NOTIFICATION_ID_1, userId: USER_ID_2 },
      });
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe('NotificationsService.handleProductRestocked', () => {
    it('nên truy vấn toàn bộ userId trong wishlists theo productId, khử trùng, bulk-insert thông báo BACK_IN_STOCK kèm metadata { productId } và isRead = false, đồng thời giữ nguyên bản ghi wishlists (FR-028, BR-015, BR-016)', async () => {
      const {
        service,
        wishlistCreateQueryBuilder,
        wishlistQb,
        wishlistDelete,
        notificationCreateQueryBuilder,
        insertQb,
        insertExecute,
      } = createServiceHarness({
        wishlistRawRows: [{ userId: USER_ID_1 }, { userId: USER_ID_2 }, { userId: USER_ID_1 }],
      });
      const event: ProductRestockedEvent = {
        productId: PRODUCT_ID,
        productName: 'Cây Trầu Bà Lá Xẻ',
      };

      await service.handleProductRestocked(event);

      expect(wishlistCreateQueryBuilder).toHaveBeenCalledWith('wishlist');
      expect(wishlistQb.where).toHaveBeenCalledWith('wishlist.productId = :productId', {
        productId: PRODUCT_ID,
      });
      expect(wishlistQb.select).toHaveBeenCalledWith('wishlist.userId', 'userId');
      expect(wishlistDelete).not.toHaveBeenCalled();

      expect(notificationCreateQueryBuilder).toHaveBeenCalledTimes(1);
      expect(insertQb.insert).toHaveBeenCalledTimes(1);
      expect(insertQb.into).toHaveBeenCalledWith(Notification);
      expect(insertExecute).toHaveBeenCalledTimes(1);

      const insertedRows = insertQb.values.mock.calls[0]?.[0] ?? [];
      expect(insertedRows).toHaveLength(2);
      expect(insertedRows.map((row) => row.userId)).toEqual([USER_ID_1, USER_ID_2]);
      for (const row of insertedRows) {
        expect(row.type).toBe(NotificationType.BACK_IN_STOCK);
        expect(row.title).toBe(BACK_IN_STOCK_NOTIFICATION_TITLE);
        expect((row.title ?? '').length).toBeLessThanOrEqual(NOTIFICATION_TITLE_MAX_LENGTH);
        expect(row.message).toContain(event.productName);
        expect((row.message ?? '').length).toBeLessThanOrEqual(NOTIFICATION_MESSAGE_MAX_LENGTH);
        expect(row.metadata).toEqual({ productId: PRODUCT_ID });
        expect(row.isRead).toBe(false);
      }
    });

    it('nên bỏ qua không gọi INSERT khi không có user nào lưu sản phẩm trong wishlists (BR-016)', async () => {
      const { service, notificationCreateQueryBuilder, insertExecute } = createServiceHarness({
        wishlistRawRows: [],
      });

      await service.handleProductRestocked({
        productId: PRODUCT_ID,
        productName: 'Cây Lưỡi Hổ',
      });

      expect(notificationCreateQueryBuilder).not.toHaveBeenCalled();
      expect(insertExecute).not.toHaveBeenCalled();
    });

    it('nên tạo message chứa productName không vượt quá 500 ký tự khi productName đạt 200 ký tự và fallback an toàn nếu chuỗi vượt 500 ký tự (data-model.md §4.2)', async () => {
      const maxLengthProductName = 'A'.repeat(200);
      const harness200 = createServiceHarness({
        wishlistRawRows: [{ userId: USER_ID_1 }],
      });

      await harness200.service.handleProductRestocked({
        productId: PRODUCT_ID,
        productName: maxLengthProductName,
      });

      const rows200 = harness200.insertQb.values.mock.calls[0]?.[0] ?? [];
      expect(rows200[0]?.message).toContain(maxLengthProductName);
      expect((rows200[0]?.message ?? '').length).toBeLessThanOrEqual(
        NOTIFICATION_MESSAGE_MAX_LENGTH,
      );

      const overLimitProductName = 'B'.repeat(NOTIFICATION_MESSAGE_MAX_LENGTH + 50);
      const harnessOver = createServiceHarness({
        wishlistRawRows: [{ userId: USER_ID_1 }],
      });

      await harnessOver.service.handleProductRestocked({
        productId: PRODUCT_ID,
        productName: overLimitProductName,
      });

      const rowsOver = harnessOver.insertQb.values.mock.calls[0]?.[0] ?? [];
      expect((rowsOver[0]?.message ?? '').length).toBeGreaterThan(0);
      expect((rowsOver[0]?.message ?? '').length).toBeLessThanOrEqual(
        NOTIFICATION_MESSAGE_MAX_LENGTH,
      );
    });

    it('nên fail-safe khi truy vấn wishlists gặp lỗi: ghi log ERROR và resolve bình thường, không rethrow (FR-028, BR-016, NFR-013, ADR-010)', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const dbError = new Error('Wishlist query failed');
      const { service, notificationCreateQueryBuilder } = createServiceHarness({
        wishlistQueryError: dbError,
      });

      await expect(
        service.handleProductRestocked({
          productId: PRODUCT_ID,
          productName: 'Cây Sen Đá',
        }),
      ).resolves.toBeUndefined();

      expect(notificationCreateQueryBuilder).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.any(String), dbError.stack);
    });

    it('nên fail-safe khi bulk-insert notifications gặp lỗi (cả Error lẫn non-Error): ghi log ERROR và resolve bình thường, không rethrow (FR-028, BR-016, NFR-013, ADR-010)', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const insertErr = new Error('Insert notifications failed');
      const harnessError = createServiceHarness({
        wishlistRawRows: [{ userId: USER_ID_1 }],
        insertError: insertErr,
      });

      await expect(
        harnessError.service.handleProductRestocked({
          productId: PRODUCT_ID,
          productName: 'Cây Kim Tiền',
        }),
      ).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(expect.any(String), insertErr.stack);

      errorSpy.mockClear();

      const harnessStringError = createServiceHarness({
        wishlistRawRows: [{ userId: USER_ID_1 }],
        insertError: 'unexpected-non-error-failure',
      });

      await expect(
        harnessStringError.service.handleProductRestocked({
          productId: PRODUCT_ID,
          productName: 'Cây Kim Tiền',
        }),
      ).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(expect.any(String), 'unexpected-non-error-failure');
    });
  });

  describe('NotificationsController & auth metadata', () => {
    it('nên gắn @Roles(CUSTOMER) ở cấp class, route notifications, không gắn @Public() và không gắn ThrottlerGuard (FR-028, NFR-002, ADR-003)', () => {
      expect(Reflect.getMetadata(PATH_METADATA, NotificationsController)).toBe('notifications');
      expect(Reflect.getMetadata(ROLES_KEY, NotificationsController)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, NotificationsController)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, NotificationsController)).toBeUndefined();

      for (const methodName of ['findAll', 'markAsRead'] as const) {
        const handler = Object.getOwnPropertyDescriptor(
          NotificationsController.prototype,
          methodName,
        )?.value as object;
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      }
    });

    it('nên cấu hình đúng HTTP method/path và gắn AppParseUUIDPipe cho :id trên PATCH /notifications/:id/read (api-specification §2.10)', () => {
      const findAllHandler = Object.getOwnPropertyDescriptor(
        NotificationsController.prototype,
        'findAll',
      )?.value as object;
      expect(Reflect.getMetadata(METHOD_METADATA, findAllHandler)).toBe(RequestMethod.GET);
      expect(Reflect.getMetadata(PATH_METADATA, findAllHandler)).toBe('/');

      const markAsReadHandler = Object.getOwnPropertyDescriptor(
        NotificationsController.prototype,
        'markAsRead',
      )?.value as object;
      expect(Reflect.getMetadata(METHOD_METADATA, markAsReadHandler)).toBe(RequestMethod.PATCH);
      expect(Reflect.getMetadata(PATH_METADATA, markAsReadHandler)).toBe(':id/read');

      const routeArgs = Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        NotificationsController,
        'markAsRead',
      ) as Record<string, { data?: string; pipes?: unknown[] }>;
      const idArg = Object.values(routeArgs).find((arg) => arg.data === 'id');
      expect(idArg?.pipes).toContain(AppParseUUIDPipe);
    });

    it('nên ủy quyền đúng GET /notifications và PATCH /notifications/:id/read kèm currentUser.sub tới NotificationsService (FR-028)', async () => {
      const paginatedResponse = {
        data: [],
        meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
      };
      const readResponse = {
        id: NOTIFICATION_ID_1,
        type: NotificationType.BACK_IN_STOCK,
        title: BACK_IN_STOCK_NOTIFICATION_TITLE,
        message: 'Đã có hàng trở lại',
        metadata: { productId: PRODUCT_ID },
        isRead: true,
        createdAt: CREATED_AT_1,
        updatedAt: UPDATED_AT_READ,
      };
      const mockService = {
        findAllByUser: jest.fn().mockResolvedValue(paginatedResponse),
        markAsRead: jest.fn().mockResolvedValue(readResponse),
      };
      const controller = new NotificationsController(
        mockService as unknown as NotificationsService,
      );
      const currentUser: JwtUserPayload = {
        sub: USER_ID_1,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };
      const query = plainToInstance(PaginationQueryDto, { page: 2, limit: 15 });

      await expect(controller.findAll(currentUser, query)).resolves.toBe(paginatedResponse);
      expect(mockService.findAllByUser).toHaveBeenCalledWith(USER_ID_1, query);

      await expect(controller.markAsRead(currentUser, NOTIFICATION_ID_1)).resolves.toBe(
        readResponse,
      );
      expect(mockService.markAsRead).toHaveBeenCalledWith(USER_ID_1, NOTIFICATION_ID_1);
    });
  });
});
