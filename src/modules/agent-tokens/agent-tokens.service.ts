import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import {
  type AgentTokenAuthPayload,
  type JwtUserPayload,
} from '../../common/decorators/current-user.decorator';
import { AgentScope, UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { type ValidationErrorDetail } from '../../common/pipes/validation.pipe';
import { sha256Hex } from '../../common/utils/crypto.util';
import { attachAgentAuditActor } from '../agent-audit/agent-audit.constants';
import { User } from '../users/entities/user.entity';
import {
  AGENT_SHIPPING_PHONE_REGEX,
  AGENT_TOKEN_ADDRESS_MAX_LENGTH,
  AGENT_TOKEN_ADDRESS_MIN_LENGTH,
  AGENT_TOKEN_DEFAULT_MAX_ORDER_SUBTOTAL,
  AGENT_TOKEN_DEFAULT_MAX_ORDERS_PER_DAY,
  AGENT_TOKEN_DISPLAY_PREFIX_LENGTH,
  AGENT_TOKEN_HARD_MAX_ORDER_SUBTOTAL,
  AGENT_TOKEN_HARD_MAX_ORDERS_PER_DAY,
  AGENT_TOKEN_LAST_USED_UPDATE_INTERVAL_MS,
  AGENT_TOKEN_MAX_ACTIVE_PER_USER,
  AGENT_TOKEN_MIN_ORDER_SUBTOTAL,
  AGENT_TOKEN_MIN_ORDERS_PER_DAY,
  AGENT_TOKEN_MS_PER_DAY,
  AGENT_TOKEN_PHONE_MAX_LENGTH,
  AGENT_TOKEN_RANDOM_BYTES,
  AGENT_TOKEN_RAW_PREFIX,
  AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH,
  AGENT_TOKEN_RECEIVER_NAME_MIN_LENGTH,
} from './agent-tokens.constants';
import {
  AgentTokenListItemResponseDto,
  CreateAgentTokenResponseDto,
  RevokeAgentTokenResponseDto,
} from './dto/agent-token-response.dto';
import { CreateAgentTokenDto } from './dto/create-agent-token.dto';
import { AgentToken } from './entities/agent-token.entity';

/**
 * Kết quả xác thực thành công một Agent PAT dùng cho `DualAuthGuard` (`T-403`, `FR-030`).
 */
export interface AuthenticatedPatResult {
  user: JwtUserPayload;
  token: AgentTokenAuthPayload;
}

interface ResolvedOrderScopeConfig {
  allowUsePoints: boolean;
  maxOrdersPerDay: number | null;
  maxOrderSubtotal: number | null;
  shippingReceiverName: string | null;
  shippingPhone: string | null;
  shippingAddress: string | null;
}

const ORDER_ONLY_FIELDS: readonly (keyof Pick<
  CreateAgentTokenDto,
  | 'maxOrdersPerDay'
  | 'maxOrderSubtotal'
  | 'shippingReceiverName'
  | 'shippingPhone'
  | 'shippingAddress'
>)[] = [
  'maxOrdersPerDay',
  'maxOrderSubtotal',
  'shippingReceiverName',
  'shippingPhone',
  'shippingAddress',
];

/**
 * Service quản lý vòng đời Agent Personal Access Tokens (PAT) & xác thực PAT cho `DualAuthGuard`
 * (`T-403`, `FR-029`, `FR-030`, `BR-029`, `BR-030`, `BR-036`, `NFR-016`, `ADR-015`).
 */
@Injectable()
export class AgentTokensService {
  private readonly logger = new Logger(AgentTokensService.name);

  constructor(
    @InjectRepository(AgentToken)
    private readonly agentTokenRepository: Repository<AgentToken>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Tạo mới một Agent PAT cho `CUSTOMER` hiện tại (`FR-029`, `BR-029`, `BR-030`, `NFR-016`).
   * Raw token `ps_pat_...` chỉ được trả về duy nhất 1 lần trong response `201 Created`.
   */
  async create(userId: string, dto: CreateAgentTokenDto): Promise<CreateAgentTokenResponseDto> {
    const hasOrderScope = dto.scopes.includes(AgentScope.ORDER);
    const orderConfig = this.validateAndResolveOrderConfig(dto, hasOrderScope);

    const { savedToken, rawToken } = await this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const tokenRepo = manager.getRepository(AgentToken);

      // Khóa dòng `users` (`FOR UPDATE`) để đọc `isEmailVerified`/`role` mới nhất và tuần tự hóa giới hạn 5 active tokens.
      const user = await userRepo.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          errorCode: ERROR_CODES.UNAUTHORIZED,
          message: 'Chưa xác thực người dùng',
        });
      }

      if (user.role !== UserRole.CUSTOMER) {
        throw new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: ERROR_CODES.FORBIDDEN,
          message: 'Chỉ tài khoản khách hàng mới được phép tạo Agent token',
        });
      }

      if (hasOrderScope && !user.isEmailVerified) {
        throw new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: ERROR_CODES.EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER,
          message: 'Cần xác thực email trước khi cấp quyền order cho Agent token',
        });
      }

      const now = new Date();
      const activeTokenCount = await tokenRepo.count({
        where: {
          userId,
          revokedAt: IsNull(),
          expiresAt: MoreThan(now),
        },
      });

      if (activeTokenCount >= AGENT_TOKEN_MAX_ACTIVE_PER_USER) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.AGENT_TOKEN_LIMIT_REACHED,
          message: `Bạn chỉ được phép có tối đa ${AGENT_TOKEN_MAX_ACTIVE_PER_USER} Agent token đang hoạt động`,
        });
      }

      const generatedRawToken = `${AGENT_TOKEN_RAW_PREFIX}${randomBytes(AGENT_TOKEN_RANDOM_BYTES).toString('hex')}`;
      const tokenPrefix = generatedRawToken.slice(0, AGENT_TOKEN_DISPLAY_PREFIX_LENGTH);
      const tokenHash = sha256Hex(generatedRawToken);
      const expiresAt = new Date(now.getTime() + dto.expiresInDays * AGENT_TOKEN_MS_PER_DAY);

      const entity = tokenRepo.create({
        userId,
        name: dto.name.trim(),
        tokenPrefix,
        tokenHash,
        scopes: [...dto.scopes],
        allowUsePoints: orderConfig.allowUsePoints,
        maxOrdersPerDay: orderConfig.maxOrdersPerDay,
        maxOrderSubtotal: orderConfig.maxOrderSubtotal,
        shippingReceiverName: orderConfig.shippingReceiverName,
        shippingPhone: orderConfig.shippingPhone,
        shippingAddress: orderConfig.shippingAddress,
        expiresAt,
        lastUsedAt: null,
        revokedAt: null,
      });

      const persisted = await tokenRepo.save(entity);
      return { savedToken: persisted, rawToken: generatedRawToken };
    });

    return {
      id: savedToken.id,
      name: savedToken.name,
      token: rawToken,
      tokenPrefix: savedToken.tokenPrefix,
      scopes: [...savedToken.scopes],
      allowUsePoints: savedToken.allowUsePoints,
      maxOrdersPerDay: savedToken.maxOrdersPerDay,
      maxOrderSubtotal: savedToken.maxOrderSubtotal,
      shippingReceiverName: savedToken.shippingReceiverName,
      shippingPhone: savedToken.shippingPhone,
      shippingAddress: savedToken.shippingAddress,
      expiresAt: savedToken.expiresAt,
      createdAt: savedToken.createdAt,
    };
  }

  /**
   * Liệt kê toàn bộ Agent PAT thuộc `CUSTOMER` hiện tại, không phân trang, sắp xếp `createdAt DESC`
   * (`FR-029`, `NFR-016`, `api-specification.md` §2.11 #43).
   */
  async findAllByUser(userId: string): Promise<AgentTokenListItemResponseDto[]> {
    const tokens = await this.agentTokenRepository.find({
      where: { userId },
      order: { createdAt: 'DESC', id: 'DESC' },
    });

    const nowMs = Date.now();
    return tokens.map((token) => this.toListItemDto(token, nowMs));
  }

  /**
   * Thu hồi tức thì một Agent PAT thuộc user hiện tại (`FR-029`, `BR-029`, `BR-036`, `ADR-013`).
   * Idempotent nếu token đã được thu hồi trước đó; truy cập token của user khác trả `404 NOT_FOUND`.
   */
  async revoke(userId: string, tokenId: string): Promise<RevokeAgentTokenResponseDto> {
    const token = await this.agentTokenRepository.findOne({
      where: { id: tokenId, userId },
    });

    if (!token) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy Agent token',
      });
    }

    if (token.revokedAt !== null) {
      return {
        id: token.id,
        revokedAt: token.revokedAt,
      };
    }

    const revokedAt = new Date();
    const updateResult = await this.agentTokenRepository.update(
      { id: token.id, userId, revokedAt: IsNull() },
      { revokedAt },
    );

    if (updateResult.affected === 0) {
      const latest = await this.agentTokenRepository.findOne({
        where: { id: tokenId, userId },
      });
      if (!latest || latest.revokedAt === null) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy Agent token',
        });
      }
      return {
        id: latest.id,
        revokedAt: latest.revokedAt,
      };
    }

    return {
      id: token.id,
      revokedAt,
    };
  }

  /**
   * Xác thực raw PAT (`ps_pat_...`) cho `DualAuthGuard` (`FR-030`, `BR-029`, `NFR-016`).
   */
  async authenticatePat(rawToken: string): Promise<AuthenticatedPatResult> {
    if (
      !rawToken.startsWith(AGENT_TOKEN_RAW_PREFIX) ||
      rawToken.length <= AGENT_TOKEN_RAW_PREFIX.length
    ) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
        message: 'Agent token không hợp lệ, đã bị thu hồi hoặc đã hết hạn',
      });
    }

    const tokenHash = sha256Hex(rawToken);
    const token = await this.agentTokenRepository.findOne({
      where: { tokenHash },
      relations: { user: true },
    });

    if (
      !token ||
      !token.user ||
      token.revokedAt !== null ||
      token.expiresAt.getTime() <= Date.now()
    ) {
      const error = new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
        message: 'Agent token không hợp lệ, đã bị thu hồi hoặc đã hết hạn',
      });
      if (token && token.user) {
        attachAgentAuditActor(error, {
          userId: token.userId || token.user.id,
          tokenId: token.id,
          tokenPrefix: token.tokenPrefix,
        });
      }
      throw error;
    }

    if (token.user.role !== UserRole.CUSTOMER) {
      const error = new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.FORBIDDEN,
        message: 'Chỉ tài khoản khách hàng mới được phép sử dụng Agent token',
      });
      attachAgentAuditActor(error, {
        userId: token.userId || token.user.id,
        tokenId: token.id,
        tokenPrefix: token.tokenPrefix,
      });
      throw error;
    }

    return {
      user: {
        sub: token.user.id,
        email: token.user.email,
        role: token.user.role,
      },
      token: {
        id: token.id,
        userId: token.userId,
        name: token.name,
        tokenPrefix: token.tokenPrefix,
        scopes: [...token.scopes],
        allowUsePoints: token.allowUsePoints,
        maxOrdersPerDay: token.maxOrdersPerDay,
        maxOrderSubtotal: token.maxOrderSubtotal,
        shippingReceiverName: token.shippingReceiverName,
        shippingPhone: token.shippingPhone,
        shippingAddress: token.shippingAddress,
        expiresAt: token.expiresAt,
        lastUsedAt: token.lastUsedAt,
      },
    };
  }

  private validateAndResolveOrderConfig(
    dto: CreateAgentTokenDto,
    hasOrderScope: boolean,
  ): ResolvedOrderScopeConfig {
    const errors: ValidationErrorDetail[] = [];

    if (!hasOrderScope) {
      if (dto.allowUsePoints !== undefined && dto.allowUsePoints !== false) {
        errors.push({
          field: 'allowUsePoints',
          message: 'Chỉ được bật allowUsePoints khi token có scope order',
        });
      }

      for (const field of ORDER_ONLY_FIELDS) {
        if (dto[field] !== undefined) {
          errors.push({
            field,
            message: `Không được gửi trường ${field} khi token không có scope order`,
          });
        }
      }

      if (errors.length > 0) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Dữ liệu cấu hình Agent token không hợp lệ',
          details: errors,
        });
      }

      return {
        allowUsePoints: false,
        maxOrdersPerDay: null,
        maxOrderSubtotal: null,
        shippingReceiverName: null,
        shippingPhone: null,
        shippingAddress: null,
      };
    }

    const defaultMaxOrdersPerDay =
      this.configService.get<number>('AGENT_DEFAULT_MAX_ORDERS_PER_DAY') ??
      AGENT_TOKEN_DEFAULT_MAX_ORDERS_PER_DAY;
    const hardMaxOrdersPerDay =
      this.configService.get<number>('AGENT_HARD_MAX_ORDERS_PER_DAY') ??
      AGENT_TOKEN_HARD_MAX_ORDERS_PER_DAY;
    const defaultMaxOrderSubtotal =
      this.configService.get<number>('AGENT_DEFAULT_MAX_ORDER_SUBTOTAL') ??
      AGENT_TOKEN_DEFAULT_MAX_ORDER_SUBTOTAL;
    const hardMaxOrderSubtotal =
      this.configService.get<number>('AGENT_HARD_MAX_ORDER_SUBTOTAL') ??
      AGENT_TOKEN_HARD_MAX_ORDER_SUBTOTAL;

    const shippingReceiverName =
      typeof dto.shippingReceiverName === 'string' ? dto.shippingReceiverName.trim() : '';
    if (
      shippingReceiverName.length < AGENT_TOKEN_RECEIVER_NAME_MIN_LENGTH ||
      shippingReceiverName.length > AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH
    ) {
      errors.push({
        field: 'shippingReceiverName',
        message: `shippingReceiverName bắt buộc và dài từ ${AGENT_TOKEN_RECEIVER_NAME_MIN_LENGTH} đến ${AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH} ký tự khi bật scope order`,
      });
    }

    const shippingPhone = typeof dto.shippingPhone === 'string' ? dto.shippingPhone.trim() : '';
    if (
      shippingPhone.length === 0 ||
      shippingPhone.length > AGENT_TOKEN_PHONE_MAX_LENGTH ||
      !AGENT_SHIPPING_PHONE_REGEX.test(shippingPhone)
    ) {
      errors.push({
        field: 'shippingPhone',
        message: 'shippingPhone bắt buộc và phải là số di động Việt Nam hợp lệ khi bật scope order',
      });
    }

    const shippingAddress =
      typeof dto.shippingAddress === 'string' ? dto.shippingAddress.trim() : '';
    if (
      shippingAddress.length < AGENT_TOKEN_ADDRESS_MIN_LENGTH ||
      shippingAddress.length > AGENT_TOKEN_ADDRESS_MAX_LENGTH
    ) {
      errors.push({
        field: 'shippingAddress',
        message: `shippingAddress bắt buộc và dài từ ${AGENT_TOKEN_ADDRESS_MIN_LENGTH} đến ${AGENT_TOKEN_ADDRESS_MAX_LENGTH} ký tự khi bật scope order`,
      });
    }

    if (dto.allowUsePoints !== undefined && typeof dto.allowUsePoints !== 'boolean') {
      errors.push({
        field: 'allowUsePoints',
        message: 'allowUsePoints phải là kiểu boolean',
      });
    }

    const resolvedMaxOrdersPerDay =
      dto.maxOrdersPerDay === undefined ? defaultMaxOrdersPerDay : dto.maxOrdersPerDay;
    if (
      typeof resolvedMaxOrdersPerDay !== 'number' ||
      !Number.isSafeInteger(resolvedMaxOrdersPerDay) ||
      resolvedMaxOrdersPerDay < AGENT_TOKEN_MIN_ORDERS_PER_DAY ||
      resolvedMaxOrdersPerDay > hardMaxOrdersPerDay
    ) {
      errors.push({
        field: 'maxOrdersPerDay',
        message: `maxOrdersPerDay phải là số nguyên trong khoảng ${AGENT_TOKEN_MIN_ORDERS_PER_DAY} đến ${hardMaxOrdersPerDay}`,
      });
    }

    const resolvedMaxOrderSubtotal =
      dto.maxOrderSubtotal === undefined ? defaultMaxOrderSubtotal : dto.maxOrderSubtotal;
    if (
      typeof resolvedMaxOrderSubtotal !== 'number' ||
      !Number.isSafeInteger(resolvedMaxOrderSubtotal) ||
      resolvedMaxOrderSubtotal < AGENT_TOKEN_MIN_ORDER_SUBTOTAL ||
      resolvedMaxOrderSubtotal > hardMaxOrderSubtotal
    ) {
      errors.push({
        field: 'maxOrderSubtotal',
        message: `maxOrderSubtotal phải là số nguyên trong khoảng ${AGENT_TOKEN_MIN_ORDER_SUBTOTAL} đến ${hardMaxOrderSubtotal}`,
      });
    }

    if (errors.length > 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Dữ liệu cấu hình Agent token không hợp lệ',
        details: errors,
      });
    }

    return {
      allowUsePoints: dto.allowUsePoints ?? false,
      maxOrdersPerDay: resolvedMaxOrdersPerDay,
      maxOrderSubtotal: resolvedMaxOrderSubtotal,
      shippingReceiverName,
      shippingPhone,
      shippingAddress,
    };
  }

  private toListItemDto(token: AgentToken, nowMs: number): AgentTokenListItemResponseDto {
    return {
      id: token.id,
      name: token.name,
      tokenPrefix: token.tokenPrefix,
      scopes: [...token.scopes],
      allowUsePoints: token.allowUsePoints,
      maxOrdersPerDay: token.maxOrdersPerDay,
      maxOrderSubtotal: token.maxOrderSubtotal,
      shippingReceiverName: token.shippingReceiverName,
      shippingPhone: token.shippingPhone,
      shippingAddress: token.shippingAddress,
      expiresAt: token.expiresAt,
      lastUsedAt: token.lastUsedAt,
      revokedAt: token.revokedAt,
      isActive: token.revokedAt === null && token.expiresAt.getTime() > nowMs,
      createdAt: token.createdAt,
    };
  }

  /**
   * Cập nhật không chặn (non-blocking, fail-safe) `last_used_at` nếu đã quá ngưỡng
   * `AGENT_TOKEN_LAST_USED_UPDATE_INTERVAL_MS` (60 giây), được gọi sau khi request qua hết guards & handler
   * để không gây tranh chấp khóa dòng với `POST /orders` hay spam DB khi bị `429`/`403`.
   */
  touchLastUsedAtIfStale(tokenId: string, lastUsedAt?: Date | null): void {
    const now = new Date();
    if (
      lastUsedAt instanceof Date &&
      now.getTime() - lastUsedAt.getTime() < AGENT_TOKEN_LAST_USED_UPDATE_INTERVAL_MS
    ) {
      return;
    }

    const staleThreshold = new Date(now.getTime() - AGENT_TOKEN_LAST_USED_UPDATE_INTERVAL_MS);

    try {
      void Promise.resolve(
        this.agentTokenRepository
          .createQueryBuilder()
          .update(AgentToken)
          .set({ lastUsedAt: now })
          .where('id = :tokenId', { tokenId })
          .andWhere('(last_used_at IS NULL OR last_used_at < :staleThreshold)', {
            staleThreshold,
          })
          .execute(),
      ).catch((error: unknown) => {
        this.logger.error(
          `Không thể cập nhật last_used_at cho Agent token ${tokenId}`,
          error instanceof Error ? error.stack : String(error),
        );
      });
    } catch (error: unknown) {
      this.logger.error(
        `Không thể cập nhật last_used_at cho Agent token ${tokenId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
