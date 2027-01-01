import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AgentScope } from '../../common/decorators/agent-scope.decorator';
import { CurrentUser, type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AgentScope as AgentScopeEnum, UserRole } from '../../common/enums/database.enums';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import {
  AddWishlistResponseDto,
  RemoveWishlistResponseDto,
  WishlistItemResponseDto,
} from './dto/wishlist-response.dto';
import { WishlistsService } from './wishlists.service';

/**
 * Customer Controller quản lý danh sách yêu thích (`/api/v1/wishlists*`,
 * `T-204`, `US-11`, `FR-027`, `BR-001`, `BR-015`, `NFR-013`).
 *
 * Lưu ý:
 * - Chỉ `CUSTOMER` được phép truy cập (`ADMIN` bị chặn `403 FORBIDDEN`).
 * - `POST /api/v1/wishlists/:productId` bắt buộc trả `200 OK` (idempotent, `api-specification.md` §1 & §2.9).
 * - TUYỆT ĐỐI KHÔNG gắn `ThrottlerGuard` (`NFR-002`, `ADR-003`).
 */
@ApiTags('Wishlists')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('wishlists')
export class WishlistsController {
  constructor(private readonly wishlistsService: WishlistsService) {}

  @AgentScope(AgentScopeEnum.READ)
  @Get()
  @ApiOperation({
    summary:
      'Xem danh sách sản phẩm yêu thích của khách hàng hiện tại (bao gồm sản phẩm đã ẩn kèm isAvailable)',
  })
  @ApiOkResponse({ type: WishlistItemResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query phân trang không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  findAll(
    @CurrentUser() currentUser: JwtUserPayload,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<WishlistItemResponseDto>> {
    return this.wishlistsService.findAllByUser(currentUser.sub, query);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Post(':productId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Thêm sản phẩm khả dụng vào danh sách yêu thích (idempotent, 200 OK)' })
  @ApiParam({ name: 'productId', format: 'uuid', description: 'UUID sản phẩm' })
  @ApiOkResponse({ type: AddWishlistResponseDto })
  @ApiBadRequestResponse({
    description:
      'UUID không hợp lệ (VALIDATION_ERROR) hoặc sản phẩm không khả dụng (PRODUCT_NOT_AVAILABLE, details: { productId })',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  add(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('productId', AppParseUUIDPipe) productId: string,
  ): Promise<AddWishlistResponseDto> {
    return this.wishlistsService.add(currentUser.sub, productId);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Delete(':productId')
  @ApiOperation({ summary: 'Xóa sản phẩm khỏi danh sách yêu thích (idempotent, 200 OK)' })
  @ApiParam({ name: 'productId', format: 'uuid', description: 'UUID sản phẩm' })
  @ApiOkResponse({ type: RemoveWishlistResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  remove(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('productId', AppParseUUIDPipe) productId: string,
  ): Promise<RemoveWishlistResponseDto> {
    return this.wishlistsService.remove(currentUser.sub, productId);
  }
}
