import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PG_ENUM_NAMES, UserRole } from '../../../common/enums/database.enums';

/**
 * Entity `User` ánh xạ 1-1 với bảng `users` trong `InitPhase1Schema`
 * thông qua `SnakeNamingStrategy` (`T-105`, `FR-006`, `NFR-004`).
 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  /**
   * Bắt buộc đặt `select: false` để không bao giờ lộ ra qua các truy vấn mặc định (`NFR-004`).
   * `null` đối với tài khoản đăng nhập bằng Google OAuth (`BR-025`).
   */
  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  passwordHash: string | null;

  @Column({ type: 'varchar', length: 100 })
  fullName: string;

  @Column({
    type: 'enum',
    enum: UserRole,
    enumName: PG_ENUM_NAMES.USER_ROLE,
    default: UserRole.CUSTOMER,
  })
  role: UserRole;

  @Column({ type: 'integer', default: 0 })
  greenPoints: number;

  @Column({ type: 'boolean', default: false })
  isEmailVerified: boolean;

  /**
   * Bắt buộc đặt `select: false` để bảo vệ token xác thực email (`NFR-004`, dùng ở `P3`).
   */
  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  emailVerifyTokenHash: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  emailVerifyExpiresAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true, unique: true })
  googleId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
