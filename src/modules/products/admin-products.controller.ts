import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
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
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { AdjustProductStockDto } from './dto/adjust-product-stock.dto';
import { AdminProductsQueryDto } from './dto/admin-products-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import {
  AdjustProductStockResponseDto,
  AdminProductListItemResponseDto,
  AdminProductResponseDto,
} from './dto/product-response.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsService } from './products.service';

/**
 * Admin Controller quản lý sản phẩm & tồn kho (`GET/POST/PATCH /api/v1/admin/products*`, `T-110`, `FR-015`).
 *
 * Bảo vệ bằng global `JwtAuthGuard` + `RolesGuard` với `@Roles(UserRole.ADMIN)` ở cấp class.
 * Lưu ý Out-of-Scope V1 (`BR-009`): không có endpoint `DELETE /admin/products/:id`; ẩn sản phẩm bằng `isActive = false`.
 */
@ApiTags('Admin Products')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({
    summary: 'Xem danh sách toàn bộ sản phẩm cho Admin (bao gồm đang ẩn, phân trang)',
  })
  @ApiOkResponse({ type: AdminProductListItemResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query parameters không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  findAll(
    @Query() query: AdminProductsQueryDto,
  ): Promise<PaginatedResponseData<AdminProductListItemResponseDto>> {
    return this.productsService.findAllAdmin(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Xem chi tiết sản phẩm bất kỳ cho Admin (kể cả không khả dụng)' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID sản phẩm' })
  @ApiOkResponse({ type: AdminProductResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy sản phẩm (NOT_FOUND)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  findOne(@Param('id', AppParseUUIDPipe) id: string): Promise<AdminProductResponseDto> {
    return this.productsService.findOneAdmin(id);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo sản phẩm mới (stock mặc định = 0, validate ma trận productType)' })
  @ApiCreatedResponse({ type: AdminProductResponseDto })
  @ApiBadRequestResponse({
    description:
      'Dữ liệu không hợp lệ (VALIDATION_ERROR) hoặc imageKey sai/không tồn tại (INVALID_IMAGE_KEY)',
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy danh mục (NOT_FOUND)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  create(@Body() dto: CreateProductDto): Promise<AdminProductResponseDto> {
    return this.productsService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật thông tin sản phẩm (cấm gửi stock và productType)' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID sản phẩm' })
  @ApiOkResponse({ type: AdminProductResponseDto })
  @ApiBadRequestResponse({
    description:
      'Dữ liệu không hợp lệ (VALIDATION_ERROR) hoặc imageKey sai/không tồn tại (INVALID_IMAGE_KEY)',
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy sản phẩm hoặc danh mục (NOT_FOUND)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  update(
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<AdminProductResponseDto> {
    return this.productsService.update(id, dto);
  }

  @Patch(':id/stock')
  @ApiOperation({ summary: 'Điều chỉnh tồn kho nguyên tử theo delta (stock + delta >= 0)' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID sản phẩm' })
  @ApiOkResponse({ type: AdjustProductStockResponseDto })
  @ApiBadRequestResponse({ description: 'UUID hoặc delta không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy sản phẩm (NOT_FOUND)' })
  @ApiConflictResponse({ description: 'Tồn kho sau điều chỉnh bị âm (STOCK_WOULD_BE_NEGATIVE)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  adjustStock(
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: AdjustProductStockDto,
  ): Promise<AdjustProductStockResponseDto> {
    return this.productsService.adjustStock(id, dto);
  }
}
