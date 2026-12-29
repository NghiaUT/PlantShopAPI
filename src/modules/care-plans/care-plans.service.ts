import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CareActionType, OrderStatus, ProductType } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { type PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import {
  CARE_LOG_FUTURE_TOLERANCE_MS,
  CARE_PLAN_DEFAULT_WATERING_INTERVAL_DAYS,
  CARE_PLAN_DETAIL_RECENT_LOGS_LIMIT,
  CARE_PLAN_NICKNAME_MAX_LENGTH,
} from './care-plans.constants';
import {
  type CareLogResponseDto,
  type CarePlanDetailResponseDto,
  type CarePlanResponseDto,
  type CreateCareLogResponseDto,
  type DeleteCarePlanResponseDto,
  type DueCarePlanItemResponseDto,
} from './dto/care-plan-response.dto';
import { type CarePlansQueryDto } from './dto/care-plans-query.dto';
import { type CreateCareLogDto } from './dto/create-care-log.dto';
import { type CreateCarePlanDto } from './dto/create-care-plan.dto';
import { type UpdateCarePlanDto } from './dto/update-care-plan.dto';
import { CareLog } from './entities/care-log.entity';
import { CarePlan } from './entities/care-plan.entity';
import { CareScheduleService } from './services/care-schedule.service';

/**
 * Service quản lý Care Plans & Care Logs theo mô hình Pull-based (`GMT+7`)
 * (`T-410`, `FR-034`, `BR-035`, `BR-036`, `NFR-019`, `ADR-016`).
 */
@Injectable()
export class CarePlansService {
  constructor(
    @InjectRepository(CarePlan)
    private readonly carePlanRepository: Repository<CarePlan>,
    @InjectRepository(CareLog)
    private readonly careLogRepository: Repository<CareLog>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,
    private readonly careScheduleService: CareScheduleService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Tạo Care Plan mới từ `orderItemId` (đơn `DELIVERED` của user) HOẶC `productId` (`PLANT`, kể cả ẩn)
   * (`FR-034`, `BR-035`, `api-specification.md` #52).
   */
  async create(userId: string, dto: CreateCarePlanDto): Promise<CarePlanResponseDto> {
    const hasOrderItemId = Boolean(dto.orderItemId);
    const hasProductId = Boolean(dto.productId);
    if (hasOrderItemId === hasProductId) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Bắt buộc truyền đúng 1 trong 2 trường: orderItemId hoặc productId',
      });
    }

    const now = new Date();
    const lastWateredAt = this.resolveLastWateredAt(dto.lastWateredAt, now);

    let product: Product;
    let orderItemId: string | null = null;

    if (dto.orderItemId) {
      const orderItem = await this.orderItemRepository.findOne({
        where: { id: dto.orderItemId },
        relations: { order: true, product: true },
      });

      if (!orderItem || orderItem.order.userId !== userId) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.ORDER_ITEM_NOT_FOUND,
          message: 'Không tìm thấy sản phẩm trong đơn hàng của bạn',
        });
      }

      if (orderItem.order.orderStatus !== OrderStatus.DELIVERED) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.ORDER_NOT_DELIVERED,
          message: 'Chỉ có thể tạo lịch chăm sóc cho đơn hàng đã giao thành công',
        });
      }

      product = orderItem.product;
      orderItemId = orderItem.id;
    } else {
      const foundProduct = await this.productRepository.findOne({
        where: { id: dto.productId },
      });

      if (!foundProduct) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy sản phẩm',
        });
      }

      product = foundProduct;
    }

    if (product.productType !== ProductType.PLANT) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.CARE_PLAN_PLANT_ONLY,
        message: 'Chỉ có thể tạo lịch chăm sóc cho sản phẩm thuộc loại cây cảnh (PLANT)',
      });
    }

    const nickname =
      dto.nickname !== undefined
        ? dto.nickname
        : product.name.trim().slice(0, CARE_PLAN_NICKNAME_MAX_LENGTH);
    const lightNote =
      dto.lightNote !== undefined
        ? this.normalizeNullableText(dto.lightNote)
        : (product.lightRequirement ?? null);
    const wateringIntervalDays =
      dto.wateringIntervalDays ??
      product.wateringIntervalDays ??
      CARE_PLAN_DEFAULT_WATERING_INTERVAL_DAYS;
    const careTips = dto.careTips !== undefined ? [...dto.careTips] : [...(product.careTips ?? [])];

    const entity = this.carePlanRepository.create({
      userId,
      productId: product.id,
      orderItemId,
      nickname,
      lightNote,
      wateringIntervalDays,
      careTips,
      lastWateredAt,
      isActive: true,
    });

    const saved = await this.carePlanRepository.save(entity);
    return this.toCarePlanResponseDto(saved, now);
  }

  /**
   * Danh sách Care Plans của khách hàng hiện tại (mặc định `isActive = true`, phân trang)
   * (`FR-034`, `BR-035`, `api-specification.md` #53).
   */
  async findAllByUser(
    userId: string,
    query: CarePlansQueryDto,
  ): Promise<PaginatedResponseData<CarePlanResponseDto>> {
    const now = new Date();
    const [plans, total] = await this.carePlanRepository.findAndCount({
      where: { userId, isActive: query.isActive },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    return {
      data: plans.map((plan) => this.toCarePlanResponseDto(plan, now)),
      meta: createPaginationMeta(total, query.page, query.limit),
    };
  }

  /**
   * Danh sách Care Plans đang `isActive = true` và đến hạn / quá hạn tưới hôm nay theo `GMT+7`,
   * sắp xếp `overdueDays DESC, createdAt ASC` (`FR-034`, `BR-035`, `NFR-019`, `api-specification.md` #54).
   */
  async findDueByUser(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<DueCarePlanItemResponseDto>> {
    const now = new Date();
    const activePlans = await this.carePlanRepository.find({
      where: { userId, isActive: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });

    const dueItems = activePlans
      .map((plan) => {
        const schedule = this.careScheduleService.calculate(
          {
            lastWateredAt: plan.lastWateredAt,
            wateringIntervalDays: plan.wateringIntervalDays,
          },
          now,
        );
        return { plan, schedule };
      })
      .filter(({ schedule }) => schedule.isDue)
      .sort((a, b) => {
        if (b.schedule.overdueDays !== a.schedule.overdueDays) {
          return b.schedule.overdueDays - a.schedule.overdueDays;
        }
        const createdDiff = a.plan.createdAt.getTime() - b.plan.createdAt.getTime();
        if (createdDiff !== 0) {
          return createdDiff;
        }
        return a.plan.id.localeCompare(b.plan.id);
      });

    const start = (query.page - 1) * query.limit;
    const paged = dueItems.slice(start, start + query.limit);

    return {
      data: paged.map(({ plan, schedule }) => ({
        ...this.mapCarePlanWithSchedule(plan, schedule),
        todayGmt7: schedule.todayGmt7,
      })),
      meta: createPaginationMeta(dueItems.length, query.page, query.limit),
    };
  }

  /**
   * Chi tiết một Care Plan của khách hàng hiện tại kèm lịch sử `care_logs` gần nhất (`performedAt DESC`).
   * Truy cập Care Plan của user khác trả `404 NOT_FOUND` (`BR-036`, `api-specification.md` #55).
   */
  async findOneByUser(userId: string, id: string): Promise<CarePlanDetailResponseDto> {
    const plan = await this.carePlanRepository.findOne({
      where: { id, userId },
    });

    if (!plan) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy lịch chăm sóc cây',
      });
    }

    const logs = await this.careLogRepository.find({
      where: { carePlanId: plan.id },
      order: { performedAt: 'DESC', createdAt: 'DESC', id: 'DESC' },
      take: CARE_PLAN_DETAIL_RECENT_LOGS_LIMIT,
    });

    const now = new Date();
    return {
      ...this.toCarePlanResponseDto(plan, now),
      logs: logs.map((log) => this.toCareLogResponseDto(log)),
    };
  }

  /**
   * Cập nhật `nickname`, `wateringIntervalDays`, `lightNote`, `careTips`, `isActive`
   * và tính lại hạn tưới tức thì (`FR-034`, `BR-035`, `BR-036`, `api-specification.md` #56).
   */
  async update(userId: string, id: string, dto: UpdateCarePlanDto): Promise<CarePlanResponseDto> {
    const plan = await this.carePlanRepository.findOne({
      where: { id, userId },
    });

    if (!plan) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy lịch chăm sóc cây',
      });
    }

    if (dto.nickname !== undefined) {
      plan.nickname = dto.nickname;
    }
    if (dto.wateringIntervalDays !== undefined) {
      plan.wateringIntervalDays = dto.wateringIntervalDays;
    }
    if (dto.lightNote !== undefined) {
      plan.lightNote = this.normalizeNullableText(dto.lightNote);
    }
    if (dto.careTips !== undefined) {
      plan.careTips = [...dto.careTips];
    }
    if (dto.isActive !== undefined) {
      plan.isActive = dto.isActive;
    }

    const saved = await this.carePlanRepository.save(plan);
    return this.toCarePlanResponseDto(saved, new Date());
  }

  /**
   * Xóa Care Plan của khách hàng hiện tại (DB cascade xóa `care_logs`).
   * Truy cập Care Plan của user khác trả `404 NOT_FOUND` (`FR-034`, `BR-036`, `api-specification.md` #57).
   */
  async remove(userId: string, id: string): Promise<DeleteCarePlanResponseDto> {
    const result = await this.carePlanRepository.delete({ id, userId });
    if (!result.affected) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy lịch chăm sóc cây',
      });
    }

    return { deleted: true };
  }

  /**
   * Ghi nhật ký chăm sóc (`care_logs`). Riêng `actionType === 'WATER'` cập nhật `care_plans.last_watered_at`
   * nếu `lastWateredAt === null || performedAt > lastWateredAt` trong cùng 1 transaction
   * (`FR-034`, `BR-035`, `BR-036`, `api-specification.md` #58).
   */
  async createLog(
    userId: string,
    id: string,
    dto: CreateCareLogDto,
  ): Promise<CreateCareLogResponseDto> {
    const now = new Date();
    const performedAt = this.resolvePerformedAt(dto.performedAt, now);

    const { log, carePlan } = await this.dataSource.transaction(async (manager) => {
      const plan = await manager.getRepository(CarePlan).findOne({
        where: { id, userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!plan) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy lịch chăm sóc cây',
        });
      }

      const logRepo = manager.getRepository(CareLog);
      const createdLog = logRepo.create({
        carePlanId: plan.id,
        actionType: dto.actionType,
        note: this.normalizeNullableText(dto.note),
        performedAt,
      });
      const savedLog = await logRepo.save(createdLog);

      let updatedPlan = plan;
      if (
        dto.actionType === CareActionType.WATER &&
        (plan.lastWateredAt === null || performedAt.getTime() > plan.lastWateredAt.getTime())
      ) {
        plan.lastWateredAt = performedAt;
        updatedPlan = await manager.getRepository(CarePlan).save(plan);
      }

      return { log: savedLog, carePlan: updatedPlan };
    });

    return {
      log: this.toCareLogResponseDto(log),
      carePlan: this.toCarePlanResponseDto(carePlan, now),
    };
  }

  private resolveLastWateredAt(raw: string | null | undefined, now: Date): Date | null {
    if (raw === undefined) {
      return now;
    }
    if (raw === null) {
      return null;
    }

    const parsed = new Date(raw);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getTime() > now.getTime() + CARE_LOG_FUTURE_TOLERANCE_MS
    ) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'lastWateredAt không hợp lệ hoặc vượt quá hiện tại quá 5 phút',
      });
    }
    return parsed;
  }

  private resolvePerformedAt(raw: string | undefined, now: Date): Date {
    if (raw === undefined) {
      return now;
    }

    const parsed = new Date(raw);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getTime() > now.getTime() + CARE_LOG_FUTURE_TOLERANCE_MS
    ) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'performedAt không hợp lệ hoặc vượt quá hiện tại quá 5 phút',
      });
    }
    return parsed;
  }

  private normalizeNullableText(value: string | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private toCarePlanResponseDto(plan: CarePlan, now: Date): CarePlanResponseDto {
    const schedule = this.careScheduleService.calculate(
      {
        lastWateredAt: plan.lastWateredAt,
        wateringIntervalDays: plan.wateringIntervalDays,
      },
      now,
    );
    return this.mapCarePlanWithSchedule(plan, schedule);
  }

  private mapCarePlanWithSchedule(
    plan: CarePlan,
    schedule: { nextWateringDate: string; isDue: boolean; overdueDays: number },
  ): CarePlanResponseDto {
    return {
      id: plan.id,
      userId: plan.userId,
      productId: plan.productId,
      orderItemId: plan.orderItemId,
      nickname: plan.nickname,
      lightNote: plan.lightNote,
      wateringIntervalDays: plan.wateringIntervalDays,
      careTips: plan.careTips,
      lastWateredAt: plan.lastWateredAt,
      isActive: plan.isActive,
      nextWateringDate: schedule.nextWateringDate,
      isDue: schedule.isDue,
      overdueDays: schedule.overdueDays,
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
  }

  private toCareLogResponseDto(log: CareLog): CareLogResponseDto {
    return {
      id: log.id,
      carePlanId: log.carePlanId,
      actionType: log.actionType,
      note: log.note,
      performedAt: log.performedAt,
      createdAt: log.createdAt,
      updatedAt: log.updatedAt,
    };
  }
}
