import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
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
  RecommendedPlantResponseDto,
} from './dto/product-response.dto';
import { PublicProductsQueryDto } from './dto/public-products-query.dto';
import { RecommendPlantsDto } from './dto/recommend-plants.dto';
import { ProductsService } from './products.service';

/**
 * Public Controller cho sản phẩm (`GET /api/v1/products*`, `POST /api/v1/products/recommend`, `T-111`, `T-112`, `FR-012`..`FR-014`).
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
  @Post('recommend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Gợi ý tối đa 10 cây cảnh phù hợp với điều kiện không gian sống' })
  @ApiOkResponse({ type: RecommendedPlantResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Dữ liệu đầu vào không hợp lệ (VALIDATION_ERROR)' })
  recommend(@Body() dto: RecommendPlantsDto): Promise<RecommendedPlantResponseDto[]> {
    return this.productsService.recommendPlants(dto);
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
