import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import {
  PublicProductDetailResponseDto,
  PublicProductListItemResponseDto,
} from './dto/product-response.dto';
import { PublicProductsQueryDto } from './dto/public-products-query.dto';
import { ProductsService } from './products.service';

/**
 * Public Controller cho sản phẩm (`GET /api/v1/products*`, `T-111`, `FR-012`, `FR-013`, `BR-001`, `BR-011`).
 *
 * Lưu ý: Endpoint `POST /api/v1/products/recommend` (`US-10`) sẽ được bổ sung ở `T-112`.
 */
@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Tìm kiếm và lọc danh sách sản phẩm khả dụng (phân trang)' })
  @ApiOkResponse({ type: PublicProductListItemResponseDto, isArray: true })
  @ApiBadRequestResponse({
    description: 'Query parameters không hợp lệ hoặc minPrice > maxPrice (VALIDATION_ERROR)',
  })
  findAll(
    @Query() query: PublicProductsQueryDto,
  ): Promise<PaginatedResponseData<PublicProductListItemResponseDto>> {
    return this.productsService.findAllPublic(query);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Xem chi tiết sản phẩm khả dụng kèm gợi ý phụ kiện đi kèm' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID sản phẩm' })
  @ApiOkResponse({ type: PublicProductDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Sản phẩm không tồn tại hoặc không khả dụng (NOT_FOUND)' })
  findOne(@Param('id', AppParseUUIDPipe) id: string): Promise<PublicProductDetailResponseDto> {
    return this.productsService.findOnePublic(id);
  }
}
