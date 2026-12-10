import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { CategoriesService } from './categories.service';
import { CategoryResponseDto } from './dto/category-response.dto';

/**
 * Public Controller cho danh mục (`GET /api/v1/categories`, `T-108`, `FR-009`).
 *
 * Lưu ý (`api-specification.md` mục 2.3):
 * - Endpoint công khai (`@Public()`), trả toàn bộ danh mục `isActive = true`, KHÔNG phân trang.
 */
@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Xem danh sách danh mục đang hoạt động (không phân trang)' })
  @ApiOkResponse({ type: CategoryResponseDto, isArray: true })
  findAllActive(): Promise<CategoryResponseDto[]> {
    return this.categoriesService.findAllActive();
  }
}
