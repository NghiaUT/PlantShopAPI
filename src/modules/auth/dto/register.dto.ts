import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { TransformEmail } from '../../../common/decorators/transform-email.decorator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';

/**
 * DTO đăng ký tài khoản (`POST /api/v1/auth/register`, `FR-002`, `BR-025`).
 */
export class RegisterDto {
  @ApiProperty({ format: 'email', example: 'customer@plantshop.vn' })
  @TransformEmail()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ minLength: 8, maxLength: 72, example: 'PlantShop@123' })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @ApiProperty({ minLength: 2, maxLength: 100, example: 'Nguyen Van An' })
  @TransformString()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName: string;
}
