import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, Max, Min } from 'class-validator';
import { LightRequirement } from '../../../common/enums/database.enums';
import { WATERING_INTERVAL_MAX, WATERING_INTERVAL_MIN } from '../products.constants';

/**
 * DTO đầu vào cho `POST /api/v1/products/recommend` (`T-112`, `FR-014`, `BR-010`, `US-10`).
 */
export class RecommendPlantsDto {
  @ApiProperty({
    enum: LightRequirement,
    example: LightRequirement.MEDIUM_LIGHT,
    description: 'Điều kiện ánh sáng tại không gian sống của khách hàng',
  })
  @IsEnum(LightRequirement)
  lightRequirement: LightRequirement;

  @ApiProperty({
    type: Boolean,
    example: false,
    description: 'Gia đình có nuôi thú cưng (chó/mèo) hay không',
  })
  @IsBoolean()
  hasPets: boolean;

  @ApiProperty({
    type: Number,
    minimum: WATERING_INTERVAL_MIN,
    maximum: WATERING_INTERVAL_MAX,
    example: 5,
    description: 'Chu kỳ tưới cây mong muốn (số ngày/lần, từ 1 đến 30)',
  })
  @IsInt()
  @Min(WATERING_INTERVAL_MIN)
  @Max(WATERING_INTERVAL_MAX)
  wateringIntervalDays: number;
}
