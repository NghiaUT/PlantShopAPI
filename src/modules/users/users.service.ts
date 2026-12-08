import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { UserProfileResponseDto } from './dto/user-profile-response.dto';
import { User } from './entities/user.entity';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { UserRole } from '../../common/enums/database.enums';

export interface CreateCustomerInput {
  email: string;
  passwordHash: string;
  fullName: string;
}

/**
 * Service quản lý người dùng (`T-105`, `FR-006`, `NFR-004`).
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /**
   * Lấy hồ sơ cá nhân của user đang đăng nhập cho `GET /api/v1/users/me`.
   */
  async getProfile(userId: string): Promise<UserProfileResponseDto> {
    const user = await this.findById(userId);
    if (!user)
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Unauthorized',
      });
    return this.toProfileDto(user);
  }

  /**
   * Tìm user theo `id` (mặc định không chọn `passwordHash` và `emailVerifyTokenHash` nhờ `select: false`).
   */
  findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
  }

  /**
   * Tìm user theo `email` đã chuẩn hóa (`trim().toLowerCase()` theo `BR-025`).
   */
  findByEmail(email: string): Promise<User | null> {
    const normalizedEmail = email.trim().toLowerCase();
    return this.userRepository.findOne({ where: { email: normalizedEmail } });
  }

  /**
   * Tìm user theo `email` kèm `passwordHash` (phục vụ `AuthService.login` ở `T-106`
   * và giúp kiểm chứng sớm `select: false` của `User` entity).
   */
  findByEmailWithPassword(email: string): Promise<User | null> {
    const normalizedEmail = email.trim().toLowerCase();
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: normalizedEmail })
      .getOne();
  }

  /**
   * Tạo tài khoản `CUSTOMER` mới cho luồng `AuthService.register` (`T-106`, `FR-002`).
   */
  async createCustomer(input: CreateCustomerInput): Promise<User> {
    const user = this.userRepository.create({
      email: input.email.trim().toLowerCase(),
      fullName: input.fullName.trim(),
      passwordHash: input.passwordHash,
      role: UserRole.CUSTOMER,
      greenPoints: 0,
      isEmailVerified: false,
    });

    // Bắt lỗi chuyên biệt khi trùng khóa email.
    try {
      return await this.userRepository.save(user);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string })?.code === '23505'
      ) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.EMAIL_ALREADY_EXISTS,
          message: 'Email already exists',
        });
      }
      throw error;
    }
  }

  /**
   * Ánh xạ `User` entity sang `UserProfileResponseDto` bằng whitelist tường minh.
   */
  toProfileDto(user: User): UserProfileResponseDto {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      greenPoints: user.greenPoints,
      isEmailVerified: user.isEmailVerified,
      createdAt: user.createdAt,
    };
  }
}
