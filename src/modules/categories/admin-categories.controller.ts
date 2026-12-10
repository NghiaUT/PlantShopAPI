import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { CategoriesService } from './categories.service';
import { AdminCategoryResponseDto, DeleteCategoryResponseDto } from './dto/category-response.dto';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

/**
 * Admin Controller quản lý danh mục (`GET/POST/PATCH/DELETE /api/v1/admin/categories*`, `T-108`, `FR-010`).
 *
 * Bảo vệ bằng global `JwtAuthGuard` + `RolesGuard` với `@Roles(UserRole.ADMIN)` ở cấp class.
 */
@ApiTags('Admin Categories')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'Xem toàn bộ danh mục (bao gồm đang ẩn, không phân trang)' })
  @ApiOkResponse({ type: AdminCategoryResponseDto, isArray: true })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  findAll(): Promise<AdminCategoryResponseDto[]> {
    return this.categoriesService.findAllAdmin();
  }

  @Post()
  @ApiOperation({ summary: 'Tạo danh mục mới (tự sinh slug tiếng Việt kebab-case)' })
  @ApiCreatedResponse({ type: AdminCategoryResponseDto })
  @ApiBadRequestResponse({ description: 'Dữ liệu không hợp lệ (VALIDATION_ERROR)' })
  @ApiConflictResponse({ description: 'Trùng slug danh mục (CATEGORY_SLUG_EXISTS)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  create(@Body() dto: CreateCategoryDto): Promise<AdminCategoryResponseDto> {
    return this.categoriesService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật tên (tự sinh lại slug) hoặc trạng thái ẩn/hiện danh mục' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID danh mục' })
  @ApiOkResponse({ type: AdminCategoryResponseDto })
  @ApiBadRequestResponse({ description: 'UUID hoặc dữ liệu không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy danh mục (NOT_FOUND)' })
  @ApiConflictResponse({ description: 'Trùng slug danh mục (CATEGORY_SLUG_EXISTS)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  update(
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<AdminCategoryResponseDto> {
    return this.categoriesService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa cứng danh mục (cấm xóa nếu còn sản phẩm tham chiếu)' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID danh mục' })
  @ApiOkResponse({ type: DeleteCategoryResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy danh mục (NOT_FOUND)' })
  @ApiConflictResponse({ description: 'Danh mục đang được sản phẩm tham chiếu (CATEGORY_IN_USE)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  remove(@Param('id', AppParseUUIDPipe) id: string): Promise<DeleteCategoryResponseDto> {
    return this.categoriesService.remove(id);
  }
}
