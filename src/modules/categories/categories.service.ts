import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  AdminCategoryResponseDto,
  CategoryResponseDto,
  DeleteCategoryResponseDto,
} from './dto/category-response.dto';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { Category } from './entities/category.entity';
import { slugifyVietnamese } from '../../common/utils/vietnamese-text.util';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import {
  isForeignKeyViolation,
  isUniqueKeyViolation,
} from '../../common/utils/postgres-errors.util';

/**
 * Service quản lý danh mục sản phẩm (`T-108`, `FR-009`, `FR-010`, `BR-008`).
 *
 * Lưu ý phạm vi (`BR-008`, Out-of-Scope V1):
 * - Danh mục là cấu trúc phẳng 1 cấp (không cha–con).
 * - `GET /categories` và `GET /admin/categories` KHÔNG phân trang (`FR 1.2`, `api-specification.md`).
 * - Export service này để `ProductsModule` (`T-110`) có thể kiểm tra `categoryId` tồn tại.
 */
@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Trả toàn bộ danh mục đang hoạt động (`isActive = true`), không phân trang (`FR-009`).
   */
  async findAllActive(): Promise<CategoryResponseDto[]> {
    return (
      await this.categoryRepository.find({
        where: {
          isActive: true,
        },
        order: { name: 'ASC' },
      })
    ).map((category) => this.toPublicDto(category));
  }

  /**
   * Trả toàn bộ danh mục cho Admin (bao gồm cả `isActive = false`), không phân trang (`FR-010`).
   */
  async findAllAdmin(): Promise<AdminCategoryResponseDto[]> {
    // Không cần lọc isActive
    return (await this.categoryRepository.find({ order: { createdAt: 'ASC' } })).map((category) =>
      this.toAdminDto(category),
    );
  }

  /**
   * Tìm danh mục theo UUID (hỗ trợ nội bộ và tái sử dụng ở `ProductsModule` — `T-110`).
   */
  async findById(id: string): Promise<Category | null> {
    return await this.categoryRepository.findOne({ where: { id } });
  }

  /**
   * Tạo danh mục mới cho Admin (`POST /api/v1/admin/categories`, `FR-010`, `BR-008`).
   */
  async create(dto: CreateCategoryDto): Promise<AdminCategoryResponseDto> {
    const slug = slugifyVietnamese(dto.name);
    if (slug === '')
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Tên danh mục không hợp lệ',
        details: [{ field: 'name', message: 'Name must only contain valid characters' }],
      });

    const savedCategory = this.categoryRepository.create({
      name: dto.name,
      slug,
      isActive: dto.isActive ?? true,
    });

    try {
      await this.categoryRepository.save(savedCategory);
    } catch (error) {
      if (isUniqueKeyViolation(error)) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.CATEGORY_SLUG_EXISTS,
          message: 'Tên hoặc đường dẫn (slug) danh mục đã tồn tại',
        });
      }
      throw error;
    }

    return this.toAdminDto(savedCategory);
  }

  /**
   * Cập nhật danh mục cho Admin (`PATCH /api/v1/admin/categories/:id`, `FR-010`, `BR-008`, `BR-001`).
   */
  async update(id: string, dto: UpdateCategoryDto): Promise<AdminCategoryResponseDto> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(Category);

        const category = await repository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!category) {
          throw new AppException({
            statusCode: HttpStatus.NOT_FOUND,
            errorCode: ERROR_CODES.NOT_FOUND,
            message: `Không tìm thấy danh mục #${id}`,
          });
        }

        const updatePayload: Partial<Category> = {};

        if (dto.name !== undefined) {
          const slug = slugifyVietnamese(dto.name);

          if (!slug) {
            throw new AppException({
              statusCode: HttpStatus.BAD_REQUEST,
              errorCode: ERROR_CODES.VALIDATION_ERROR,
              message: 'Tên danh mục không hợp lệ',
              details: [
                {
                  field: 'name',
                  message: 'Tên danh mục phải chứa ký tự hợp lệ để tạo slug',
                },
              ],
            });
          }

          updatePayload.name = dto.name;
          updatePayload.slug = slug;
        }

        if (dto.isActive !== undefined) {
          updatePayload.isActive = dto.isActive;
        }

        if (Object.keys(updatePayload).length > 0) {
          await repository.update(id, updatePayload);
        }

        const updatedCategory = await repository.findOneByOrFail({ id });

        return this.toAdminDto(updatedCategory);
      });
    } catch (error) {
      if (isUniqueKeyViolation(error)) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.CATEGORY_SLUG_EXISTS,
          message: 'Tên hoặc đường dẫn (slug) danh mục đã tồn tại',
        });
      }

      throw error;
    }
  }

  /**
   * Xóa cứng danh mục cho Admin (`DELETE /api/v1/admin/categories/:id`, `FR-010`, `BR-008`).
   */
  async remove(id: string): Promise<DeleteCategoryResponseDto> {
    try {
      const result = await this.categoryRepository.delete(id);

      if (result.affected === 0) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Không tìm thấy danh mục #${id}`,
        });
      }

      return { deleted: true };
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.CATEGORY_IN_USE,
          message: 'Không thể xóa danh mục đang có sản phẩm',
        });
      }
      throw error;
    }
  }

  /**
   * Ánh xạ `Category` entity sang DTO công khai (`{ id, name, slug, isActive }`).
   */
  toPublicDto(category: Category): CategoryResponseDto {
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      isActive: category.isActive,
    };
  }

  /**
   * Ánh xạ `Category` entity sang DTO cho Admin (`{ id, name, slug, isActive, createdAt, updatedAt }`).
   */
  toAdminDto(category: Category): AdminCategoryResponseDto {
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      isActive: category.isActive,
      createdAt: category.createdAt,
      updatedAt: category.updatedAt,
    };
  }
}
