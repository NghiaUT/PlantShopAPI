import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  getMetadataArgsStorage,
  QueryFailedError,
  type DataSource,
  type EntityManager,
  type Repository,
} from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { AdminCategoriesController } from './admin-categories.controller';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { Category } from './entities/category.entity';

function mockTransaction(mockManager: EntityManager): jest.Mock {
  return jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> =>
    cb(mockManager),
  );
}

function createCategoriesService(
  repoOverrides: Partial<Record<keyof Repository<Category>, jest.Mock>> = {},
  dataSourceOverrides: { transaction?: jest.Mock } = {},
) {
  const dataSource = {
    transaction: dataSourceOverrides.transaction ?? jest.fn(),
  };
  const service = new CategoriesService(
    repoOverrides as unknown as Repository<Category>,
    dataSource as unknown as DataSource,
  );
  return { service, dataSource };
}

function createUpdateManager(repo: {
  findOne: jest.Mock;
  update?: jest.Mock;
  findOneByOrFail?: jest.Mock;
}): EntityManager {
  return {
    getRepository: jest.fn().mockReturnValue(repo),
  } as unknown as EntityManager;
}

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

function createMockCategory(overrides: Partial<Category> = {}): Category {
  const now = new Date('2026-12-10T02:00:00.000Z');
  return {
    id: '20000000-0000-4000-8000-000000000001',
    name: 'Cây Nội Thất',
    slug: 'cay-noi-that',
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createPgError(code: string, message = 'db error'): QueryFailedError {
  return new QueryFailedError('QUERY', [], Object.assign(new Error(message), { code }));
}

describe('CategoriesModule Metadata & DTOs (T-108)', () => {
  describe('Category entity metadata', () => {
    it('nên ánh xạ đúng các cột bảng categories (BR-008, data-model.md)', () => {
      const columns = getMetadataArgsStorage().columns.filter((c) => c.target === Category);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      expect(columnMap.get('name')?.options.type).toBe('varchar');
      expect(columnMap.get('name')?.options.length).toBe(100);

      expect(columnMap.get('slug')?.options.type).toBe('varchar');
      expect(columnMap.get('slug')?.options.length).toBe(120);
      expect(columnMap.get('slug')?.options.unique).toBe(true);

      expect(columnMap.get('isActive')?.options.type).toBe('boolean');
      expect(columnMap.get('isActive')?.options.default).toBe(true);

      expect(columnMap.has('createdAt')).toBe(true);
      expect(columnMap.has('updatedAt')).toBe(true);
      expect(columnMap.has('parentId')).toBe(false);
    });
  });

  describe('CreateCategoryDto validation', () => {
    it('nên trim name và hợp lệ khi isActive bị bỏ qua hoặc là boolean', () => {
      const dtoDefault = plainToInstance(CreateCategoryDto, { name: '  Cây Nội Thất  ' });
      expect(dtoDefault.name).toBe('Cây Nội Thất');
      expect(validateSync(dtoDefault)).toHaveLength(0);

      const dtoWithActive = plainToInstance(CreateCategoryDto, {
        name: 'Cây Cảnh',
        isActive: false,
      });
      expect(dtoWithActive.isActive).toBe(false);
      expect(validateSync(dtoWithActive)).toHaveLength(0);
    });

    it('nên báo lỗi khi name toàn khoảng trắng, thiếu, vượt 100 ký tự hoặc isActive không phải boolean', () => {
      const blankName = plainToInstance(CreateCategoryDto, { name: '   ' });
      expect(validateSync(blankName).length).toBeGreaterThan(0);

      const missingName = plainToInstance(CreateCategoryDto, {});
      expect(validateSync(missingName).length).toBeGreaterThan(0);

      const tooLongName = plainToInstance(CreateCategoryDto, { name: 'a'.repeat(101) });
      expect(validateSync(tooLongName).length).toBeGreaterThan(0);

      const invalidBoolean = plainToInstance(CreateCategoryDto, {
        name: 'Cây Nội Thất',
        isActive: 'true',
      });
      expect(validateSync(invalidBoolean).length).toBeGreaterThan(0);
    });
  });

  describe('UpdateCategoryDto validation', () => {
    it('nên hợp lệ với object rỗng, partial isActive hoặc name đã trim', () => {
      const emptyDto = plainToInstance(UpdateCategoryDto, {});
      expect(validateSync(emptyDto)).toHaveLength(0);

      const activeOnly = plainToInstance(UpdateCategoryDto, { isActive: false });
      expect(activeOnly.isActive).toBe(false);
      expect(validateSync(activeOnly)).toHaveLength(0);

      const nameDto = plainToInstance(UpdateCategoryDto, { name: '  Cây Mini  ' });
      expect(nameDto.name).toBe('Cây Mini');
      expect(validateSync(nameDto)).toHaveLength(0);
    });

    it('nên báo lỗi khi name toàn khoảng trắng, vượt 100 ký tự, isActive không phải boolean hoặc gửi null', () => {
      const blankName = plainToInstance(UpdateCategoryDto, { name: '   ' });
      expect(validateSync(blankName).length).toBeGreaterThan(0);

      const tooLongName = plainToInstance(UpdateCategoryDto, { name: 'a'.repeat(101) });
      expect(validateSync(tooLongName).length).toBeGreaterThan(0);

      const invalidBoolean = plainToInstance(UpdateCategoryDto, { isActive: 'false' });
      expect(validateSync(invalidBoolean).length).toBeGreaterThan(0);

      const nullName = plainToInstance(UpdateCategoryDto, { name: null });
      expect(validateSync(nullName).length).toBeGreaterThan(0);

      const nullIsActive = plainToInstance(UpdateCategoryDto, { isActive: null });
      expect(validateSync(nullIsActive).length).toBeGreaterThan(0);
    });
  });
});

describe('CategoriesService (T-108)', () => {
  describe('findAllActive', () => {
    it('nên chỉ trả về danh mục có isActive = true theo định dạng public DTO (FR-009)', async () => {
      const cat1 = createMockCategory({
        id: '20000000-0000-4000-8000-000000000001',
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
      });
      const cat2 = createMockCategory({
        id: '20000000-0000-4000-8000-000000000002',
        name: 'Sen Đá',
        slug: 'sen-da',
      });
      const find = jest.fn().mockResolvedValue([cat1, cat2]);
      const { service } = createCategoriesService({ find });

      const result = await service.findAllActive();

      expect(find).toHaveBeenCalledWith({
        where: { isActive: true },
        order: { name: 'ASC' },
      });
      expect(result).toEqual([
        { id: cat1.id, name: cat1.name, slug: cat1.slug, isActive: true },
        { id: cat2.id, name: cat2.name, slug: cat2.slug, isActive: true },
      ]);
      expect(result[0]).not.toHaveProperty('createdAt');
      expect(result[0]).not.toHaveProperty('updatedAt');
    });

    it('nên trả về mảng rỗng khi không có danh mục active', async () => {
      const find = jest.fn().mockResolvedValue([]);
      const { service } = createCategoriesService({ find });

      const result = await service.findAllActive();

      expect(result).toEqual([]);
    });
  });

  describe('findAllAdmin', () => {
    it('nên trả về toàn bộ danh mục bao gồm cả isActive = false (FR-010)', async () => {
      const activeCat = createMockCategory({ isActive: true });
      const hiddenCat = createMockCategory({
        id: '20000000-0000-4000-8000-000000000002',
        name: 'Danh Mục Ẩn',
        slug: 'danh-muc-an',
        isActive: false,
      });
      const find = jest.fn().mockResolvedValue([activeCat, hiddenCat]);
      const { service } = createCategoriesService({ find });

      const result = await service.findAllAdmin();

      expect(find).toHaveBeenCalledWith({ order: { createdAt: 'ASC' } });
      expect(result).toHaveLength(2);
      expect(result[1]).toEqual({
        id: hiddenCat.id,
        name: hiddenCat.name,
        slug: hiddenCat.slug,
        isActive: false,
        createdAt: hiddenCat.createdAt,
        updatedAt: hiddenCat.updatedAt,
      });
    });
  });

  describe('findById', () => {
    it('nên trả về entity Category khi tồn tại và null khi không tồn tại', async () => {
      const cat = createMockCategory();
      const findOne = jest.fn().mockResolvedValueOnce(cat).mockResolvedValueOnce(null);
      const { service } = createCategoriesService({ findOne });

      const found = await service.findById(cat.id);
      const missing = await service.findById('missing-id');

      expect(findOne).toHaveBeenNthCalledWith(1, { where: { id: cat.id } });
      expect(findOne).toHaveBeenNthCalledWith(2, { where: { id: 'missing-id' } });
      expect(found).toBe(cat);
      expect(missing).toBeNull();
    });
  });

  describe('create', () => {
    it('nên tạo danh mục với slug kebab-case bỏ dấu tiếng Việt và isActive mặc định true (FR-010, BR-008)', async () => {
      const createdEntity = createMockCategory({
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
        isActive: true,
      });
      const create = jest.fn().mockReturnValue(createdEntity);
      const save = jest.fn().mockResolvedValue(createdEntity);
      const { service } = createCategoriesService({ create, save });

      const result = await service.create({ name: 'Cây Nội Thất' });

      expect(create).toHaveBeenCalledWith({
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
        isActive: true,
      });
      expect(save).toHaveBeenCalledWith(createdEntity);
      expect(result).toEqual({
        id: createdEntity.id,
        name: createdEntity.name,
        slug: createdEntity.slug,
        isActive: true,
        createdAt: createdEntity.createdAt,
        updatedAt: createdEntity.updatedAt,
      });
    });

    it('nên tôn trọng giá trị isActive = false khi Admin truyền vào', async () => {
      const createdEntity = createMockCategory({
        name: 'Chậu Sứ',
        slug: 'chau-su',
        isActive: false,
      });
      const create = jest.fn().mockReturnValue(createdEntity);
      const save = jest.fn().mockResolvedValue(createdEntity);
      const { service } = createCategoriesService({ create, save });

      const result = await service.create({ name: 'Chậu Sứ', isActive: false });

      expect(create).toHaveBeenCalledWith({
        name: 'Chậu Sứ',
        slug: 'chau-su',
        isActive: false,
      });
      expect(result.isActive).toBe(false);
    });

    it('nên ném 400 VALIDATION_ERROR khi tên danh mục không sinh được slug hợp lệ', async () => {
      const create = jest.fn();
      const { service } = createCategoriesService({ create });

      await expectAppError(
        () => service.create({ name: '!!!@@@' }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
      expect(create).not.toHaveBeenCalled();
    });

    it('nên ném 409 CATEGORY_SLUG_EXISTS khi PostgreSQL trả mã lỗi 23505 (BR-008)', async () => {
      const createdEntity = createMockCategory();
      const create = jest.fn().mockReturnValue(createdEntity);
      const save = jest.fn().mockRejectedValueOnce(createPgError('23505', 'uq_categories_slug'));
      const { service } = createCategoriesService({ create, save });

      await expectAppError(
        () => service.create({ name: 'Cây Nội Thất' }),
        HttpStatus.CONFLICT,
        ERROR_CODES.CATEGORY_SLUG_EXISTS,
      );
    });

    it('nên ném lại lỗi gốc khi gặp lỗi DB khác ngoài 23505', async () => {
      const createdEntity = createMockCategory();
      const create = jest.fn().mockReturnValue(createdEntity);
      const save = jest.fn().mockRejectedValueOnce(new Error('db connection lost'));
      const { service } = createCategoriesService({ create, save });

      await expect(service.create({ name: 'Cây Nội Thất' })).rejects.toThrow('db connection lost');
    });
  });

  describe('update', () => {
    it('nên ném 404 NOT_FOUND khi danh mục không tồn tại', async () => {
      const findOne = jest.fn().mockResolvedValue(null);
      const manager = createUpdateManager({ findOne });
      const { service } = createCategoriesService({}, { transaction: mockTransaction(manager) });

      await expectAppError(
        () => service.update('20000000-0000-4000-8000-000000000099', { name: 'Mới' }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
      expect(findOne).toHaveBeenCalledWith({
        where: { id: '20000000-0000-4000-8000-000000000099' },
        lock: { mode: 'pessimistic_write' },
      });
    });

    it('nên tự sinh lại slug và chỉ update trường được gửi khi cập nhật name (FR-010, BR-008)', async () => {
      const existing = createMockCategory({ name: 'Cây Cũ', slug: 'cay-cu' });
      const updated = createMockCategory({ name: 'Cây Cảnh Mới', slug: 'cay-canh-moi' });
      const findOne = jest.fn().mockResolvedValue(existing);
      const update = jest.fn().mockResolvedValue({ affected: 1 });
      const findOneByOrFail = jest.fn().mockResolvedValue(updated);
      const manager = createUpdateManager({ findOne, update, findOneByOrFail });
      const { service } = createCategoriesService({}, { transaction: mockTransaction(manager) });

      const result = await service.update(existing.id, { name: 'Cây Cảnh Mới' });

      expect(findOne).toHaveBeenCalledWith({
        where: { id: existing.id },
        lock: { mode: 'pessimistic_write' },
      });
      expect(update).toHaveBeenCalledWith(existing.id, {
        name: 'Cây Cảnh Mới',
        slug: 'cay-canh-moi',
      });
      expect(findOneByOrFail).toHaveBeenCalledWith({ id: existing.id });
      expect(result.name).toBe('Cây Cảnh Mới');
      expect(result.slug).toBe('cay-canh-moi');
    });

    it('nên chỉ update isActive (không gửi name/slug) khi chỉ cập nhật isActive', async () => {
      const existing = createMockCategory({
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
        isActive: true,
      });
      const updated = createMockCategory({ ...existing, isActive: false });
      const findOne = jest.fn().mockResolvedValue(existing);
      const update = jest.fn().mockResolvedValue({ affected: 1 });
      const findOneByOrFail = jest.fn().mockResolvedValue(updated);
      const manager = createUpdateManager({ findOne, update, findOneByOrFail });
      const { service } = createCategoriesService({}, { transaction: mockTransaction(manager) });

      const result = await service.update(existing.id, { isActive: false });

      expect(update).toHaveBeenCalledWith(existing.id, { isActive: false });
      expect(result.isActive).toBe(false);
      expect(result.name).toBe('Cây Nội Thất');
      expect(result.slug).toBe('cay-noi-that');
    });

    it('nên bỏ qua update nhưng vẫn trả bản ghi hiện tại khi dto rỗng ({})', async () => {
      const existing = createMockCategory();
      const findOne = jest.fn().mockResolvedValue(existing);
      const update = jest.fn();
      const findOneByOrFail = jest.fn().mockResolvedValue(existing);
      const manager = createUpdateManager({ findOne, update, findOneByOrFail });
      const { service } = createCategoriesService({}, { transaction: mockTransaction(manager) });

      const result = await service.update(existing.id, {});

      expect(update).not.toHaveBeenCalled();
      expect(findOneByOrFail).toHaveBeenCalledWith({ id: existing.id });
      expect(result.id).toBe(existing.id);
    });

    it('nên ném 400 VALIDATION_ERROR khi name mới không sinh được slug hợp lệ', async () => {
      const existing = createMockCategory();
      const findOne = jest.fn().mockResolvedValue(existing);
      const update = jest.fn();
      const manager = createUpdateManager({ findOne, update });
      const { service } = createCategoriesService({}, { transaction: mockTransaction(manager) });

      await expectAppError(
        () => service.update(existing.id, { name: '###' }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
      expect(update).not.toHaveBeenCalled();
    });

    it('nên ném 409 CATEGORY_SLUG_EXISTS khi slug mới trùng danh mục khác (PG 23505)', async () => {
      const existing = createMockCategory();
      const findOne = jest.fn().mockResolvedValue(existing);
      const update = jest.fn().mockRejectedValueOnce(createPgError('23505', 'uq_categories_slug'));
      const manager = createUpdateManager({ findOne, update });
      const { service } = createCategoriesService({}, { transaction: mockTransaction(manager) });

      await expectAppError(
        () => service.update(existing.id, { name: 'Sen Đá' }),
        HttpStatus.CONFLICT,
        ERROR_CODES.CATEGORY_SLUG_EXISTS,
      );
    });

    it('nên ném lại lỗi gốc khi gặp lỗi DB khác ngoài 23505 lúc cập nhật', async () => {
      const existing = createMockCategory();
      const findOne = jest.fn().mockResolvedValue(existing);
      const update = jest.fn().mockRejectedValueOnce(new Error('write timeout'));
      const manager = createUpdateManager({ findOne, update });
      const { service } = createCategoriesService({}, { transaction: mockTransaction(manager) });

      await expect(service.update(existing.id, { isActive: false })).rejects.toThrow(
        'write timeout',
      );
    });
  });

  describe('remove', () => {
    it('nên xóa cứng thành công và trả { deleted: true } (FR-010)', async () => {
      const del = jest.fn().mockResolvedValue({ affected: 1 });
      const { service } = createCategoriesService({ delete: del });

      const result = await service.remove('20000000-0000-4000-8000-000000000001');

      expect(del).toHaveBeenCalledWith('20000000-0000-4000-8000-000000000001');
      expect(result).toEqual({ deleted: true });
    });

    it('nên ném 404 NOT_FOUND khi danh mục không tồn tại (affected === 0)', async () => {
      const del = jest.fn().mockResolvedValue({ affected: 0 });
      const { service } = createCategoriesService({ delete: del });

      await expectAppError(
        () => service.remove('20000000-0000-4000-8000-000000000099'),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it('nên ném 409 CATEGORY_IN_USE khi còn sản phẩm tham chiếu (PG 23503 ON DELETE RESTRICT, BR-008)', async () => {
      const del = jest.fn().mockRejectedValueOnce(createPgError('23503', 'fk_products_category'));
      const { service } = createCategoriesService({ delete: del });

      await expectAppError(
        () => service.remove('20000000-0000-4000-8000-000000000001'),
        HttpStatus.CONFLICT,
        ERROR_CODES.CATEGORY_IN_USE,
      );
    });

    it('nên ném lại lỗi gốc khi gặp lỗi DB khác ngoài 23503', async () => {
      const del = jest.fn().mockRejectedValueOnce(new Error('unexpected db failure'));
      const { service } = createCategoriesService({ delete: del });

      await expect(service.remove('20000000-0000-4000-8000-000000000001')).rejects.toThrow(
        'unexpected db failure',
      );
    });
  });

  describe('DTO mappers (toPublicDto & toAdminDto)', () => {
    it('nên chỉ whitelist đúng trường cho toPublicDto và toAdminDto', () => {
      const entity = createMockCategory();
      const { service } = createCategoriesService({});

      const publicDto = service.toPublicDto(entity);
      expect(publicDto).toEqual({
        id: entity.id,
        name: entity.name,
        slug: entity.slug,
        isActive: entity.isActive,
      });
      expect(publicDto).not.toHaveProperty('createdAt');
      expect(publicDto).not.toHaveProperty('updatedAt');

      const adminDto = service.toAdminDto(entity);
      expect(adminDto).toEqual({
        id: entity.id,
        name: entity.name,
        slug: entity.slug,
        isActive: entity.isActive,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
      });
    });
  });

  describe('Controllers metadata & delegation', () => {
    it('CategoriesController.findAllActive nên gắn @Public() và gọi CategoriesService.findAllActive', async () => {
      const descriptor = Object.getOwnPropertyDescriptor(
        CategoriesController.prototype,
        'findAllActive',
      );
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, descriptor?.value as object)).toBe(true);
      expect(Reflect.getMetadata(ROLES_KEY, descriptor?.value as object)).toBeUndefined();

      const expected = [{ id: '1', name: 'Cây Nội Thất', slug: 'cay-noi-that', isActive: true }];
      const categoriesService = { findAllActive: jest.fn().mockResolvedValue(expected) };
      const controller = new CategoriesController(
        categoriesService as unknown as CategoriesService,
      );

      const result = await controller.findAllActive();
      expect(categoriesService.findAllActive).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
    });

    it('AdminCategoriesController nên gắn @Roles(ADMIN) ở cấp class và ủy quyền đủ 4 endpoints', async () => {
      expect(Reflect.getMetadata(ROLES_KEY, AdminCategoriesController)).toEqual([UserRole.ADMIN]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, AdminCategoriesController)).toBeUndefined();

      const adminDto = {
        id: '20000000-0000-4000-8000-000000000001',
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
        isActive: true,
        createdAt: new Date('2026-12-10T02:00:00.000Z'),
        updatedAt: new Date('2026-12-10T02:00:00.000Z'),
      };
      const categoriesService = {
        findAllAdmin: jest.fn().mockResolvedValue([adminDto]),
        create: jest.fn().mockResolvedValue(adminDto),
        update: jest.fn().mockResolvedValue(adminDto),
        remove: jest.fn().mockResolvedValue({ deleted: true }),
      };
      const controller = new AdminCategoriesController(
        categoriesService as unknown as CategoriesService,
      );

      expect(await controller.findAll()).toEqual([adminDto]);
      expect(categoriesService.findAllAdmin).toHaveBeenCalledTimes(1);

      const createDto: CreateCategoryDto = { name: 'Cây Nội Thất', isActive: true };
      expect(await controller.create(createDto)).toBe(adminDto);
      expect(categoriesService.create).toHaveBeenCalledWith(createDto);

      const updateDto: UpdateCategoryDto = { isActive: false };
      expect(await controller.update(adminDto.id, updateDto)).toBe(adminDto);
      expect(categoriesService.update).toHaveBeenCalledWith(adminDto.id, updateDto);

      expect(await controller.remove(adminDto.id)).toEqual({ deleted: true });
      expect(categoriesService.remove).toHaveBeenCalledWith(adminDto.id);
    });
  });
});
