import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { TransformEmail } from '../../../common/decorators/transform-email.decorator';

/**
 * DTO đăng nhập bằng Email & Mật khẩu (`POST /api/v1/auth/login`, `FR-003`, `BR-025`).
 */
export class LoginDto {
  @ApiProperty({ format: 'email', example: 'customer@plantshop.vn' })
  @TransformEmail()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: 'PlantShop@123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  password: string;
}
