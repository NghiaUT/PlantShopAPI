import 'reflect-metadata';
import { HttpStatus, Logger } from '@nestjs/common';
import { type ConfigService } from '@nestjs/config';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  type DataSource,
  type EntityManager,
  FindOperator,
  getMetadataArgsStorage,
  type Repository,
} from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { AGENT_SCOPE_KEY } from '../../common/decorators/agent-scope.decorator';
import { type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { AgentScope, UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import {
  createGlobalValidationPipe,
  type ValidationErrorDetail,
} from '../../common/pipes/validation.pipe';
import { bigintTransformer } from '../../common/transformers/bigint.transformer';
import { sha256Hex } from '../../common/utils/crypto.util';
import { User } from '../users/entities/user.entity';
import {
  AGENT_TOKEN_ADDRESS_MAX_LENGTH,
  AGENT_TOKEN_DEFAULT_MAX_ORDER_SUBTOTAL,
  AGENT_TOKEN_DEFAULT_MAX_ORDERS_PER_DAY,
  AGENT_TOKEN_DISPLAY_PREFIX_LENGTH,
  AGENT_TOKEN_HARD_MAX_ORDER_SUBTOTAL,
  AGENT_TOKEN_HARD_MAX_ORDERS_PER_DAY,
  AGENT_TOKEN_HASH_LENGTH,
  AGENT_TOKEN_MAX_ACTIVE_PER_USER,
  AGENT_TOKEN_MS_PER_DAY,
  AGENT_TOKEN_NAME_MAX_LENGTH,
  AGENT_TOKEN_PHONE_MAX_LENGTH,
  AGENT_TOKEN_PREFIX_MAX_LENGTH,
  AGENT_TOKEN_RAW_PREFIX,
  AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH,
} from './agent-tokens.constants';
import { AgentTokensController } from './agent-tokens.controller';
import { AgentTokensService } from './agent-tokens.service';
import {
  type AgentTokenListItemResponseDto,
  type CreateAgentTokenResponseDto,
  type RevokeAgentTokenResponseDto,
} from './dto/agent-token-response.dto';
import { CreateAgentTokenDto } from './dto/create-agent-token.dto';
import { AgentToken } from './entities/agent-token.entity';

const CUSTOMER_ID = '10000000-0000-4000-8000-000000000002';
const ADMIN_ID = '10000000-0000-4000-8000-000000000001';
const TOKEN_ID_1 = '60000000-0000-4000-8000-000000000001';
const TOKEN_ID_2 = '60000000-0000-4000-8000-000000000002';

async function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

function createMockUser(overrides: Partial<User> = {}): User {
  const createdAt = new Date('2026-12-01T00:00:00.000Z');
  return {
    id: CUSTOMER_ID,
    email: 'customer@plantshop.vn',
    passwordHash: '$2b$10$secret',
    fullName: 'Nguyen Van An',
    role: UserRole.CUSTOMER,
    greenPoints: 100,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function createMockAgentToken(overrides: Partial<AgentToken> = {}): AgentToken {
  const createdAt = new Date('2026-12-20T00:00:00.000Z');
  const expiresAt = new Date('2027-01-19T00:00:00.000Z');
  const user = overrides.user ?? createMockUser();
  return {
    id: TOKEN_ID_1,
    userId: user.id,
    user,
    name: 'Cursor Shopping Assistant',
    tokenPrefix: 'ps_pat_9a1b2c3d',
    tokenHash: sha256Hex('ps_pat_dummy_raw_token'),
    scopes: [AgentScope.READ, AgentScope.PLAN],
    allowUsePoints: false,
    maxOrdersPerDay: null,
    maxOrderSubtotal: null,
    shippingReceiverName: null,
    shippingPhone: null,
    shippingAddress: null,
    expiresAt,
    lastUsedAt: null,
    revokedAt: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function createOrderDto(overrides: Partial<CreateAgentTokenDto> = {}): CreateAgentTokenDto {
  return {
    name: 'Claude Order Bot',
    scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
    expiresInDays: 30,
    shippingReceiverName: 'Nguyen Van A',
    shippingPhone: '0912345678',
    shippingAddress: '123 Duong Lang, Dong Da, Ha Noi',
    ...overrides,
  };
}

function createServiceHarness(configValues: Record<string, unknown> = {}) {
  const repoFind = jest.fn();
  const repoFindOne = jest.fn();
  const repoUpdate = jest.fn();
  const qbExecute = jest.fn().mockResolvedValue({ affected: 1 });
  const qbAndWhere = jest.fn().mockReturnValue({ execute: qbExecute });
  const qbWhere = jest.fn().mockReturnValue({ andWhere: qbAndWhere });
  const qbSet = jest.fn().mockReturnValue({ where: qbWhere });
  const qbUpdate = jest.fn().mockReturnValue({ set: qbSet });
  const repoCreateQueryBuilder = jest.fn().mockReturnValue({ update: qbUpdate });
  const agentTokenRepository = {
    find: repoFind,
    findOne: repoFindOne,
    update: repoUpdate,
    createQueryBuilder: repoCreateQueryBuilder,
  } as unknown as Repository<AgentToken>;

  const txUserFindOne = jest.fn();
  const txTokenCount = jest.fn();
  const txTokenCreate = jest.fn((input: Partial<AgentToken>) => ({
    ...input,
  }));
  const txTokenSave = jest.fn((entity: Partial<AgentToken>) =>
    Promise.resolve({
      id: TOKEN_ID_1,
      createdAt: new Date('2026-12-29T03:00:00.000Z'),
      updatedAt: new Date('2026-12-29T03:00:00.000Z'),
      ...entity,
    } as AgentToken),
  );

  const txUserRepo = {
    findOne: txUserFindOne,
  } as unknown as Repository<User>;
  const txTokenRepo = {
    count: txTokenCount,
    create: txTokenCreate,
    save: txTokenSave,
  } as unknown as Repository<AgentToken>;

  const mockManager = {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === User) return txUserRepo;
      if (entity === AgentToken) return txTokenRepo;
      throw new Error(`Unexpected repository requested: ${String(entity)}`);
    }),
  } as unknown as EntityManager;

  const transaction = jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> =>
    cb(mockManager),
  );
  const dataSource = { transaction } as unknown as DataSource;

  const configGet = jest.fn((key: string) => configValues[key]);
  const configService = { get: configGet } as unknown as ConfigService;

  const service = new AgentTokensService(agentTokenRepository, dataSource, configService);

  return {
    service,
    repoFind,
    repoFindOne,
    repoUpdate,
    repoCreateQueryBuilder,
    qbUpdate,
    qbSet,
    qbWhere,
    qbAndWhere,
    qbExecute,
    transaction,
    txUserFindOne,
    txTokenCount,
    txTokenCreate,
    txTokenSave,
    configGet,
  };
}

describe('AgentToken Entity metadata (T-403)', () => {
  it('maps table agent_tokens with tokenHash select:false, unique constraint, and bigintTransformer (data-model.md §4.3, NFR-016)', () => {
    const table = getMetadataArgsStorage().tables.find((t) => t.target === AgentToken);
    expect(table?.name).toBe('agent_tokens');

    const columns = getMetadataArgsStorage().columns.filter((c) => c.target === AgentToken);
    const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

    expect(columnMap.get('tokenHash')?.options).toMatchObject({
      type: 'varchar',
      length: AGENT_TOKEN_HASH_LENGTH,
      unique: true,
      select: false,
    });
    expect(columnMap.get('tokenPrefix')?.options).toMatchObject({
      type: 'varchar',
      length: AGENT_TOKEN_PREFIX_MAX_LENGTH,
    });
    expect(columnMap.get('name')?.options).toMatchObject({
      type: 'varchar',
      length: AGENT_TOKEN_NAME_MAX_LENGTH,
    });
    expect(columnMap.get('scopes')?.options).toMatchObject({
      type: 'text',
      array: true,
    });
    expect(columnMap.get('allowUsePoints')?.options).toMatchObject({
      type: 'boolean',
      default: false,
    });
    expect(columnMap.get('maxOrdersPerDay')?.options).toMatchObject({
      type: 'integer',
      nullable: true,
    });
    expect(columnMap.get('maxOrderSubtotal')?.options).toMatchObject({
      type: 'bigint',
      nullable: true,
      transformer: bigintTransformer,
    });
    expect(columnMap.get('shippingReceiverName')?.options).toMatchObject({
      type: 'varchar',
      length: AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH,
      nullable: true,
    });
    expect(columnMap.get('shippingPhone')?.options).toMatchObject({
      type: 'varchar',
      length: AGENT_TOKEN_PHONE_MAX_LENGTH,
      nullable: true,
    });
    expect(columnMap.get('shippingAddress')?.options).toMatchObject({
      type: 'varchar',
      length: AGENT_TOKEN_ADDRESS_MAX_LENGTH,
      nullable: true,
    });
    expect(columnMap.get('expiresAt')?.options).toMatchObject({ type: 'timestamptz' });
    expect(columnMap.get('lastUsedAt')?.options).toMatchObject({
      type: 'timestamptz',
      nullable: true,
    });
    expect(columnMap.get('revokedAt')?.options).toMatchObject({
      type: 'timestamptz',
      nullable: true,
    });

    const userRelation = getMetadataArgsStorage().relations.find(
      (r) => r.target === AgentToken && r.propertyName === 'user',
    );
    expect(userRelation?.relationType).toBe('many-to-one');
    expect(userRelation?.options.onDelete).toBe('CASCADE');
  });
});

describe('CreateAgentTokenDto validation (T-403)', () => {
  it.each([7, 30, 90] as const)(
    'accepts valid read/plan token payload with expiresInDays=%i and trims name (FR-029, BR-029)',
    (expiresInDays) => {
      const dto = plainToInstance(CreateAgentTokenDto, {
        name: '  Cursor Shopping Assistant  ',
        scopes: [AgentScope.READ, AgentScope.PLAN],
        expiresInDays,
      });

      expect(dto.name).toBe('Cursor Shopping Assistant');
      expect(validateSync(dto)).toHaveLength(0);
    },
  );

  it.each([
    '0312345678',
    '0512345678',
    '0712345678',
    '0812345678',
    '0912345678',
    '+84312345678',
    '+84512345678',
    '+84712345678',
    '+84812345678',
    '+84912345678',
  ])(
    'accepts valid order token payload with VN mobile phone %s and positive integer limits (BR-030)',
    (shippingPhone) => {
      const dto = plainToInstance(CreateAgentTokenDto, {
        name: 'Order Agent',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
        expiresInDays: 30,
        allowUsePoints: true,
        maxOrdersPerDay: 3,
        maxOrderSubtotal: 2_000_000,
        shippingReceiverName: '  Nguyen Van A  ',
        shippingPhone: `  ${shippingPhone}  `,
        shippingAddress: '  123 Duong Lang, Dong Da, Ha Noi  ',
      });

      expect(dto.shippingReceiverName).toBe('Nguyen Van A');
      expect(dto.shippingPhone).toBe(shippingPhone);
      expect(dto.shippingAddress).toBe('123 Duong Lang, Dong Da, Ha Noi');
      expect(validateSync(dto)).toHaveLength(0);
    },
  );

  it.each([
    { label: 'empty name', payload: { name: '', scopes: [AgentScope.READ], expiresInDays: 7 } },
    {
      label: 'whitespace-only name',
      payload: { name: '   ', scopes: [AgentScope.READ], expiresInDays: 7 },
    },
    {
      label: 'name > 100 chars',
      payload: { name: 'a'.repeat(101), scopes: [AgentScope.READ], expiresInDays: 7 },
    },
    { label: 'empty scopes', payload: { name: 'Bot', scopes: [], expiresInDays: 7 } },
    {
      label: 'duplicate scopes',
      payload: { name: 'Bot', scopes: [AgentScope.READ, AgentScope.READ], expiresInDays: 7 },
    },
    {
      label: 'more than 3 scopes',
      payload: {
        name: 'Bot',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER, 'extra'],
        expiresInDays: 7,
      },
    },
    {
      label: 'invalid scope enum value',
      payload: { name: 'Bot', scopes: ['admin'], expiresInDays: 7 },
    },
    {
      label: 'non-array scopes',
      payload: { name: 'Bot', scopes: 'read', expiresInDays: 7 },
    },
  ])('rejects invalid name/scopes payload: $label (BR-029)', ({ payload }) => {
    const dto = plainToInstance(CreateAgentTokenDto, payload);
    expect(validateSync(dto).length).toBeGreaterThan(0);
  });

  it.each([0, -7, 1, 14, 15, 60, 180, 365, 7.5, '30'])(
    'rejects expiresInDays outside {7, 30, 90}: %p (BR-029)',
    (expiresInDays) => {
      const dto = plainToInstance(CreateAgentTokenDto, {
        name: 'Bot',
        scopes: [AgentScope.READ],
        expiresInDays,
      });
      const errors = validateSync(dto);
      expect(errors.some((e) => e.property === 'expiresInDays')).toBe(true);
    },
  );

  it.each([
    { field: 'shippingPhone', override: { shippingPhone: '0212345678' } },
    { field: 'shippingPhone', override: { shippingPhone: '091234567' } },
    { field: 'shippingPhone', override: { shippingPhone: '09123456789' } },
    { field: 'shippingPhone', override: { shippingPhone: '84912345678' } },
    { field: 'shippingPhone', override: { shippingPhone: '+84112345678' } },
    { field: 'shippingReceiverName', override: { shippingReceiverName: 'A' } },
    { field: 'shippingReceiverName', override: { shippingReceiverName: 'A'.repeat(101) } },
    { field: 'shippingAddress', override: { shippingAddress: '1234' } },
    { field: 'shippingAddress', override: { shippingAddress: 'A'.repeat(501) } },
    { field: 'maxOrdersPerDay', override: { maxOrdersPerDay: 0 } },
    { field: 'maxOrdersPerDay', override: { maxOrdersPerDay: -1 } },
    { field: 'maxOrdersPerDay', override: { maxOrdersPerDay: 1.5 } },
    { field: 'maxOrderSubtotal', override: { maxOrderSubtotal: 999 } },
    { field: 'maxOrderSubtotal', override: { maxOrderSubtotal: 0 } },
    { field: 'maxOrderSubtotal', override: { maxOrderSubtotal: 10_000.5 } },
    { field: 'allowUsePoints', override: { allowUsePoints: 'true' } },
  ])('rejects invalid $field in order config payload (BR-030)', ({ field, override }) => {
    const dto = plainToInstance(CreateAgentTokenDto, {
      ...createOrderDto(),
      ...override,
    });
    const errors = validateSync(dto);
    expect(errors.some((e) => e.property === field)).toBe(true);
  });

  it('rejects mass-assignment fields via global ValidationPipe (NFR-003)', async () => {
    const pipe = createGlobalValidationPipe();
    await expectAppError(
      () =>
        pipe.transform(
          {
            name: 'Bot',
            scopes: [AgentScope.READ],
            expiresInDays: 7,
            userId: ADMIN_ID,
            tokenHash: 'injected',
            revokedAt: null,
          },
          { type: 'body', metatype: CreateAgentTokenDto },
        ),
      HttpStatus.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
    );
  });
});

describe('AgentTokensService (T-403)', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('create', () => {
    it.each([7, 30, 90] as const)(
      'creates read/plan PAT with expiresInDays=%i, locks user FOR UPDATE, hashes SHA-256, stores <=16-char tokenPrefix, and returns raw ps_pat_... once (FR-029, BR-029, NFR-016)',
      async (expiresInDays) => {
        const fixedNow = new Date('2026-12-29T03:00:00.000Z');
        jest.useFakeTimers().setSystemTime(fixedNow);

        const { service, txUserFindOne, txTokenCount, txTokenCreate, txTokenSave } =
          createServiceHarness();
        txUserFindOne.mockResolvedValue(createMockUser({ isEmailVerified: false }));
        txTokenCount.mockResolvedValue(0);

        const result = await service.create(CUSTOMER_ID, {
          name: '  Cursor Helper  ',
          scopes: [AgentScope.READ, AgentScope.PLAN],
          expiresInDays,
        });

        expect(txUserFindOne).toHaveBeenCalledWith({
          where: { id: CUSTOMER_ID },
          lock: { mode: 'pessimistic_write' },
        });
        expect(txTokenCount).toHaveBeenCalledTimes(1);
        const countArgs = txTokenCount.mock.calls[0] as [
          {
            where: {
              userId: string;
              revokedAt: FindOperator<unknown>;
              expiresAt: FindOperator<Date>;
            };
          },
        ];
        expect(countArgs[0].where.userId).toBe(CUSTOMER_ID);
        expect(countArgs[0].where.revokedAt).toBeInstanceOf(FindOperator);
        expect(countArgs[0].where.revokedAt.type).toBe('isNull');
        expect(countArgs[0].where.expiresAt).toBeInstanceOf(FindOperator);
        expect(countArgs[0].where.expiresAt.type).toBe('moreThan');
        expect(countArgs[0].where.expiresAt.value).toEqual(fixedNow);

        // Raw token has ps_pat_ prefix + 64 hex chars (32 bytes entropy)
        expect(result.token.startsWith(AGENT_TOKEN_RAW_PREFIX)).toBe(true);
        expect(result.token).toMatch(/^ps_pat_[0-9a-f]{64}$/);
        expect(result.tokenPrefix).toBe(result.token.slice(0, AGENT_TOKEN_DISPLAY_PREFIX_LENGTH));
        expect(result.tokenPrefix.length).toBeLessThanOrEqual(AGENT_TOKEN_PREFIX_MAX_LENGTH);

        const createdArg = txTokenCreate.mock.calls[0]?.[0];
        expect(createdArg.tokenHash).toBe(sha256Hex(result.token));
        expect(createdArg.tokenHash).toHaveLength(AGENT_TOKEN_HASH_LENGTH);
        expect(createdArg.name).toBe('Cursor Helper');
        expect(createdArg.allowUsePoints).toBe(false);
        expect(createdArg.maxOrdersPerDay).toBeNull();
        expect(createdArg.maxOrderSubtotal).toBeNull();
        expect(createdArg.shippingReceiverName).toBeNull();
        expect(createdArg.shippingPhone).toBeNull();
        expect(createdArg.shippingAddress).toBeNull();
        expect(createdArg.expiresAt).toEqual(
          new Date(fixedNow.getTime() + expiresInDays * AGENT_TOKEN_MS_PER_DAY),
        );
        expect(txTokenSave).toHaveBeenCalledTimes(1);

        expect(result).toEqual({
          id: TOKEN_ID_1,
          name: 'Cursor Helper',
          token: result.token,
          tokenPrefix: result.tokenPrefix,
          scopes: [AgentScope.READ, AgentScope.PLAN],
          allowUsePoints: false,
          maxOrdersPerDay: null,
          maxOrderSubtotal: null,
          shippingReceiverName: null,
          shippingPhone: null,
          shippingAddress: null,
          expiresAt: new Date(fixedNow.getTime() + expiresInDays * AGENT_TOKEN_MS_PER_DAY),
          createdAt: new Date('2026-12-29T03:00:00.000Z'),
        } satisfies CreateAgentTokenResponseDto);
        expect(result).not.toHaveProperty('tokenHash');
      },
    );

    it.each([
      { field: 'allowUsePoints', extra: { allowUsePoints: true } },
      { field: 'allowUsePoints', extra: { allowUsePoints: null as unknown as boolean } },
      { field: 'maxOrdersPerDay', extra: { maxOrdersPerDay: 3 } },
      { field: 'maxOrderSubtotal', extra: { maxOrderSubtotal: 1_000_000 } },
      { field: 'shippingReceiverName', extra: { shippingReceiverName: 'Nguyen Van A' } },
      { field: 'shippingPhone', extra: { shippingPhone: '0912345678' } },
      { field: 'shippingAddress', extra: { shippingAddress: '123 Duong Lang, Ha Noi' } },
    ])(
      'rejects 400 VALIDATION_ERROR without DB transaction when scope lacks order and $field is provided (BR-030)',
      async ({ field, extra }) => {
        const { service, transaction } = createServiceHarness();

        const error = await expectAppError(
          () =>
            service.create(CUSTOMER_ID, {
              name: 'Read Only Bot',
              scopes: [AgentScope.READ],
              expiresInDays: 7,
              ...extra,
            }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );

        const details = error.details as ValidationErrorDetail[];
        expect(details.some((d) => d.field === field)).toBe(true);
        expect(transaction).not.toHaveBeenCalled();
      },
    );

    it('allows allowUsePoints=false (or omitted) when scope does not include order and stores null limits/shipping (BR-030)', async () => {
      const { service, txUserFindOne, txTokenCount } = createServiceHarness();
      txUserFindOne.mockResolvedValue(createMockUser({ isEmailVerified: false }));
      txTokenCount.mockResolvedValue(0);

      const result = await service.create(CUSTOMER_ID, {
        name: 'Plan Bot',
        scopes: [AgentScope.PLAN],
        expiresInDays: 30,
        allowUsePoints: false,
      });

      expect(result.allowUsePoints).toBe(false);
      expect(result.maxOrdersPerDay).toBeNull();
      expect(result.maxOrderSubtotal).toBeNull();
      expect(result.shippingReceiverName).toBeNull();
      expect(result.shippingPhone).toBeNull();
      expect(result.shippingAddress).toBeNull();
    });

    it('creates order PAT when user.isEmailVerified=true and applies fallback/env default limits when omitted (BR-030)', async () => {
      const { service, txUserFindOne, txTokenCount } = createServiceHarness();
      txUserFindOne.mockResolvedValue(createMockUser({ isEmailVerified: true }));
      txTokenCount.mockResolvedValue(0);

      const result = await service.create(CUSTOMER_ID, createOrderDto());

      expect(result.allowUsePoints).toBe(false);
      expect(result.maxOrdersPerDay).toBe(AGENT_TOKEN_DEFAULT_MAX_ORDERS_PER_DAY);
      expect(result.maxOrderSubtotal).toBe(AGENT_TOKEN_DEFAULT_MAX_ORDER_SUBTOTAL);
      expect(result.shippingReceiverName).toBe('Nguyen Van A');
      expect(result.shippingPhone).toBe('0912345678');
      expect(result.shippingAddress).toBe('123 Duong Lang, Dong Da, Ha Noi');

      // Also verifies custom env defaults from ConfigService
      const customHarness = createServiceHarness({
        AGENT_DEFAULT_MAX_ORDERS_PER_DAY: 2,
        AGENT_HARD_MAX_ORDERS_PER_DAY: 6,
        AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: 1_500_000,
        AGENT_HARD_MAX_ORDER_SUBTOTAL: 4_000_000,
      });
      customHarness.txUserFindOne.mockResolvedValue(createMockUser({ isEmailVerified: true }));
      customHarness.txTokenCount.mockResolvedValue(0);

      const customResult = await customHarness.service.create(CUSTOMER_ID, createOrderDto());
      expect(customResult.maxOrdersPerDay).toBe(2);
      expect(customResult.maxOrderSubtotal).toBe(1_500_000);
    });

    it('creates order PAT with custom maxOrdersPerDay/maxOrderSubtotal at exact hard cap & min boundaries and allowUsePoints=true (BR-030)', async () => {
      const { service, txUserFindOne, txTokenCount } = createServiceHarness({
        AGENT_HARD_MAX_ORDERS_PER_DAY: AGENT_TOKEN_HARD_MAX_ORDERS_PER_DAY,
        AGENT_HARD_MAX_ORDER_SUBTOTAL: AGENT_TOKEN_HARD_MAX_ORDER_SUBTOTAL,
      });
      txUserFindOne.mockResolvedValue(createMockUser({ isEmailVerified: true }));
      txTokenCount.mockResolvedValue(0);

      const atHardCap = await service.create(
        CUSTOMER_ID,
        createOrderDto({
          allowUsePoints: true,
          maxOrdersPerDay: AGENT_TOKEN_HARD_MAX_ORDERS_PER_DAY,
          maxOrderSubtotal: AGENT_TOKEN_HARD_MAX_ORDER_SUBTOTAL,
          shippingReceiverName: '  Tran Thi B  ',
          shippingPhone: '  +84912345678  ',
          shippingAddress: '  456 Nguyen Trai, Thanh Xuan, Ha Noi  ',
        }),
      );

      expect(atHardCap.allowUsePoints).toBe(true);
      expect(atHardCap.maxOrdersPerDay).toBe(AGENT_TOKEN_HARD_MAX_ORDERS_PER_DAY);
      expect(atHardCap.maxOrderSubtotal).toBe(AGENT_TOKEN_HARD_MAX_ORDER_SUBTOTAL);
      expect(atHardCap.shippingReceiverName).toBe('Tran Thi B');
      expect(atHardCap.shippingPhone).toBe('+84912345678');
      expect(atHardCap.shippingAddress).toBe('456 Nguyen Trai, Thanh Xuan, Ha Noi');

      const atMin = await service.create(
        CUSTOMER_ID,
        createOrderDto({
          maxOrdersPerDay: 1,
          maxOrderSubtotal: 1_000,
        }),
      );
      expect(atMin.maxOrdersPerDay).toBe(1);
      expect(atMin.maxOrderSubtotal).toBe(1_000);
    });

    it.each([
      {
        label: 'missing all shipping fields',
        override: {
          shippingReceiverName: undefined,
          shippingPhone: undefined,
          shippingAddress: undefined,
        },
        expectedFields: ['shippingReceiverName', 'shippingPhone', 'shippingAddress'],
      },
      {
        label: 'missing shippingReceiverName',
        override: { shippingReceiverName: '   ' },
        expectedFields: ['shippingReceiverName'],
      },
      {
        label: 'invalid shippingPhone',
        override: { shippingPhone: '0123456789' },
        expectedFields: ['shippingPhone'],
      },
      {
        label: 'short shippingAddress',
        override: { shippingAddress: '1234' },
        expectedFields: ['shippingAddress'],
      },
      {
        label: 'non-boolean allowUsePoints (null)',
        override: { allowUsePoints: null as unknown as boolean },
        expectedFields: ['allowUsePoints'],
      },
    ])(
      'throws 400 VALIDATION_ERROR when order scope has $label (BR-030)',
      async ({ override, expectedFields }) => {
        const { service, transaction } = createServiceHarness();

        const error = await expectAppError(
          () => service.create(CUSTOMER_ID, createOrderDto(override)),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );

        const details = error.details as ValidationErrorDetail[];
        for (const field of expectedFields) {
          expect(details.some((d) => d.field === field)).toBe(true);
        }
        expect(transaction).not.toHaveBeenCalled();
      },
    );

    it.each([
      {
        label: 'maxOrdersPerDay > configured AGENT_HARD_MAX_ORDERS_PER_DAY',
        config: { AGENT_HARD_MAX_ORDERS_PER_DAY: 5 },
        override: { maxOrdersPerDay: 6 },
        field: 'maxOrdersPerDay',
      },
      {
        label: 'maxOrdersPerDay < 1',
        config: {},
        override: { maxOrdersPerDay: 0 },
        field: 'maxOrdersPerDay',
      },
      {
        label: 'maxOrdersPerDay null',
        config: {},
        override: { maxOrdersPerDay: null as unknown as number },
        field: 'maxOrdersPerDay',
      },
      {
        label: 'maxOrderSubtotal > configured AGENT_HARD_MAX_ORDER_SUBTOTAL',
        config: { AGENT_HARD_MAX_ORDER_SUBTOTAL: 3_000_000 },
        override: { maxOrderSubtotal: 3_000_001 },
        field: 'maxOrderSubtotal',
      },
      {
        label: 'maxOrderSubtotal < 1000',
        config: {},
        override: { maxOrderSubtotal: 999 },
        field: 'maxOrderSubtotal',
      },
      {
        label: 'maxOrderSubtotal null',
        config: {},
        override: { maxOrderSubtotal: null as unknown as number },
        field: 'maxOrderSubtotal',
      },
    ])('throws 400 VALIDATION_ERROR when $label (BR-030)', async ({ config, override, field }) => {
      const { service, transaction } = createServiceHarness(config);

      const error = await expectAppError(
        () => service.create(CUSTOMER_ID, createOrderDto(override)),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );

      const details = error.details as ValidationErrorDetail[];
      expect(details.some((d) => d.field === field)).toBe(true);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('throws 403 EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER when order scope is enabled and user.isEmailVerified=false (BR-030)', async () => {
      const { service, txUserFindOne, txTokenCount, txTokenSave } = createServiceHarness();
      txUserFindOne.mockResolvedValue(createMockUser({ isEmailVerified: false }));

      await expectAppError(
        () => service.create(CUSTOMER_ID, createOrderDto()),
        HttpStatus.FORBIDDEN,
        ERROR_CODES.EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER,
      );

      expect(txTokenCount).not.toHaveBeenCalled();
      expect(txTokenSave).not.toHaveBeenCalled();
    });

    it('throws 403 FORBIDDEN when user role is ADMIN and 401 UNAUTHORIZED when user is missing (BR-029)', async () => {
      const { service, txUserFindOne, txTokenSave } = createServiceHarness();

      txUserFindOne.mockResolvedValueOnce(
        createMockUser({ id: ADMIN_ID, role: UserRole.ADMIN, isEmailVerified: true }),
      );
      await expectAppError(
        () =>
          service.create(ADMIN_ID, {
            name: 'Admin Bot',
            scopes: [AgentScope.READ],
            expiresInDays: 7,
          }),
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
      );

      txUserFindOne.mockResolvedValueOnce(null);
      await expectAppError(
        () =>
          service.create(CUSTOMER_ID, {
            name: 'Ghost Bot',
            scopes: [AgentScope.READ],
            expiresInDays: 7,
          }),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );

      expect(txTokenSave).not.toHaveBeenCalled();
    });

    it('throws 409 AGENT_TOKEN_LIMIT_REACHED when user already has 5 active tokens (BR-029)', async () => {
      const { service, txUserFindOne, txTokenCount, txTokenSave } = createServiceHarness();
      txUserFindOne.mockResolvedValue(createMockUser());
      txTokenCount.mockResolvedValue(AGENT_TOKEN_MAX_ACTIVE_PER_USER);

      await expectAppError(
        () =>
          service.create(CUSTOMER_ID, {
            name: 'Sixth Active Bot',
            scopes: [AgentScope.READ],
            expiresInDays: 7,
          }),
        HttpStatus.CONFLICT,
        ERROR_CODES.AGENT_TOKEN_LIMIT_REACHED,
      );

      expect(txTokenSave).not.toHaveBeenCalled();
    });

    it('allows creating a new token when active count is 4 (e.g., total >= 5 with revoked/expired excluded by query) (BR-029)', async () => {
      const { service, txUserFindOne, txTokenCount, txTokenSave } = createServiceHarness();
      txUserFindOne.mockResolvedValue(createMockUser());
      txTokenCount.mockResolvedValue(AGENT_TOKEN_MAX_ACTIVE_PER_USER - 1);

      const result = await service.create(CUSTOMER_ID, {
        name: 'Fifth Active Bot',
        scopes: [AgentScope.READ],
        expiresInDays: 7,
      });

      expect(result.id).toBe(TOKEN_ID_1);
      expect(txTokenSave).toHaveBeenCalledTimes(1);
    });
  });

  describe('findAllByUser', () => {
    it('returns user tokens sorted by createdAt DESC with accurate isActive flags and never exposes tokenHash or raw token (FR-029, NFR-016)', async () => {
      const fixedNow = new Date('2026-12-29T10:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);

      const { service, repoFind } = createServiceHarness();
      const activeToken = createMockAgentToken({
        id: TOKEN_ID_1,
        name: 'Active Bot',
        scopes: [AgentScope.READ, AgentScope.ORDER],
        allowUsePoints: true,
        maxOrdersPerDay: 3,
        maxOrderSubtotal: 2_000_000,
        shippingReceiverName: 'Nguyen Van A',
        shippingPhone: '0912345678',
        shippingAddress: '123 Duong Lang, Ha Noi',
        expiresAt: new Date('2027-01-10T10:00:00.000Z'),
        lastUsedAt: new Date('2026-12-29T09:00:00.000Z'),
        revokedAt: null,
        createdAt: new Date('2026-12-25T10:00:00.000Z'),
      });
      const revokedToken = createMockAgentToken({
        id: TOKEN_ID_2,
        name: 'Revoked Bot',
        expiresAt: new Date('2027-01-10T10:00:00.000Z'),
        revokedAt: new Date('2026-12-28T10:00:00.000Z'),
        createdAt: new Date('2026-12-20T10:00:00.000Z'),
      });
      const expiredAtBoundaryToken = createMockAgentToken({
        id: '60000000-0000-4000-8000-000000000003',
        name: 'Expired Boundary Bot',
        expiresAt: fixedNow,
        revokedAt: null,
        createdAt: new Date('2026-12-15T10:00:00.000Z'),
      });

      repoFind.mockResolvedValue([activeToken, revokedToken, expiredAtBoundaryToken]);

      const result = await service.findAllByUser(CUSTOMER_ID);

      expect(repoFind).toHaveBeenCalledWith({
        where: { userId: CUSTOMER_ID },
        order: { createdAt: 'DESC', id: 'DESC' },
      });
      expect(result).toHaveLength(3);
      expect(result[0]).toEqual({
        id: activeToken.id,
        name: activeToken.name,
        tokenPrefix: activeToken.tokenPrefix,
        scopes: [AgentScope.READ, AgentScope.ORDER],
        allowUsePoints: true,
        maxOrdersPerDay: 3,
        maxOrderSubtotal: 2_000_000,
        shippingReceiverName: 'Nguyen Van A',
        shippingPhone: '0912345678',
        shippingAddress: '123 Duong Lang, Ha Noi',
        expiresAt: activeToken.expiresAt,
        lastUsedAt: activeToken.lastUsedAt,
        revokedAt: null,
        isActive: true,
        createdAt: activeToken.createdAt,
      } satisfies AgentTokenListItemResponseDto);
      expect(result[1]?.isActive).toBe(false);
      expect(result[2]?.isActive).toBe(false);

      for (const item of result) {
        expect(item).not.toHaveProperty('tokenHash');
        expect(item).not.toHaveProperty('token');
      }
    });

    it('returns empty array when user has no agent tokens', async () => {
      const { service, repoFind } = createServiceHarness();
      repoFind.mockResolvedValue([]);

      await expect(service.findAllByUser(CUSTOMER_ID)).resolves.toEqual([]);
    });
  });

  describe('revoke', () => {
    it('sets revokedAt on active token owned by user and returns { id, revokedAt } (FR-029)', async () => {
      const fixedNow = new Date('2026-12-29T12:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);

      const { service, repoFindOne, repoUpdate } = createServiceHarness();
      repoFindOne.mockResolvedValue(createMockAgentToken({ id: TOKEN_ID_1, revokedAt: null }));
      repoUpdate.mockResolvedValue({ affected: 1 });

      const result = await service.revoke(CUSTOMER_ID, TOKEN_ID_1);

      expect(repoFindOne).toHaveBeenCalledWith({ where: { id: TOKEN_ID_1, userId: CUSTOMER_ID } });
      expect(repoUpdate).toHaveBeenCalledTimes(1);
      const [criteria, partial] = repoUpdate.mock.calls[0] as [
        { id: string; userId: string; revokedAt: FindOperator<unknown> },
        { revokedAt: Date },
      ];
      expect(criteria.id).toBe(TOKEN_ID_1);
      expect(criteria.userId).toBe(CUSTOMER_ID);
      expect(criteria.revokedAt).toBeInstanceOf(FindOperator);
      expect(criteria.revokedAt.type).toBe('isNull');
      expect(partial.revokedAt).toEqual(fixedNow);
      expect(result).toEqual({
        id: TOKEN_ID_1,
        revokedAt: fixedNow,
      } satisfies RevokeAgentTokenResponseDto);
    });

    it('is idempotent when token is already revoked and preserves original revokedAt (FR-029)', async () => {
      const originalRevokedAt = new Date('2026-12-25T08:30:00.000Z');
      const { service, repoFindOne, repoUpdate } = createServiceHarness();
      repoFindOne.mockResolvedValue(
        createMockAgentToken({ id: TOKEN_ID_1, revokedAt: originalRevokedAt }),
      );

      const result = await service.revoke(CUSTOMER_ID, TOKEN_ID_1);

      expect(repoUpdate).not.toHaveBeenCalled();
      expect(result).toEqual({
        id: TOKEN_ID_1,
        revokedAt: originalRevokedAt,
      });
    });

    it('handles concurrent revoke race (affected === 0) by returning latest revokedAt or 404 if missing (FR-029)', async () => {
      const concurrentRevokedAt = new Date('2026-12-29T11:59:59.000Z');
      const { service, repoFindOne, repoUpdate } = createServiceHarness();

      repoFindOne
        .mockResolvedValueOnce(createMockAgentToken({ id: TOKEN_ID_1, revokedAt: null }))
        .mockResolvedValueOnce(
          createMockAgentToken({ id: TOKEN_ID_1, revokedAt: concurrentRevokedAt }),
        );
      repoUpdate.mockResolvedValueOnce({ affected: 0 });

      const result = await service.revoke(CUSTOMER_ID, TOKEN_ID_1);
      expect(result).toEqual({ id: TOKEN_ID_1, revokedAt: concurrentRevokedAt });

      // Token deleted mid-race -> 404 NOT_FOUND
      repoFindOne
        .mockResolvedValueOnce(createMockAgentToken({ id: TOKEN_ID_2, revokedAt: null }))
        .mockResolvedValueOnce(null);
      repoUpdate.mockResolvedValueOnce({ affected: 0 });

      await expectAppError(
        () => service.revoke(CUSTOMER_ID, TOKEN_ID_2),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it('throws 404 NOT_FOUND when token does not exist or belongs to another user (BR-036, ADR-013)', async () => {
      const { service, repoFindOne, repoUpdate } = createServiceHarness();
      repoFindOne.mockResolvedValue(null);

      await expectAppError(
        () => service.revoke(CUSTOMER_ID, TOKEN_ID_2),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      expect(repoFindOne).toHaveBeenCalledWith({
        where: { id: TOKEN_ID_2, userId: CUSTOMER_ID },
      });
      expect(repoUpdate).not.toHaveBeenCalled();
    });
  });

  describe('authenticatePat', () => {
    it('hashes raw token with SHA-256, resolves active CUSTOMER token without writing lastUsedAt in guard path, and returns { user, token } without tokenHash (FR-030, NFR-016)', async () => {
      const fixedNow = new Date('2026-12-29T10:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);

      const rawToken = `${AGENT_TOKEN_RAW_PREFIX}${'ab'.repeat(32)}`;
      const expectedHash = sha256Hex(rawToken);
      const lastUsedAt = new Date('2026-12-29T09:00:00.000Z');
      const tokenEntity = createMockAgentToken({
        tokenHash: expectedHash,
        scopes: [AgentScope.READ, AgentScope.ORDER],
        allowUsePoints: true,
        maxOrdersPerDay: 3,
        maxOrderSubtotal: 2_000_000,
        shippingReceiverName: 'Nguyen Van A',
        shippingPhone: '0912345678',
        shippingAddress: '123 Duong Lang, Ha Noi',
        expiresAt: new Date('2027-01-20T00:00:00.000Z'),
        lastUsedAt,
      });

      const { service, repoFindOne, repoUpdate, repoCreateQueryBuilder } = createServiceHarness();
      repoFindOne.mockResolvedValue(tokenEntity);

      const result = await service.authenticatePat(rawToken);

      expect(repoFindOne).toHaveBeenCalledWith({
        where: { tokenHash: expectedHash },
        relations: { user: true },
      });
      expect(repoUpdate).not.toHaveBeenCalled();
      expect(repoCreateQueryBuilder).not.toHaveBeenCalled();
      expect(result).toEqual({
        user: {
          sub: CUSTOMER_ID,
          email: 'customer@plantshop.vn',
          role: UserRole.CUSTOMER,
        },
        token: {
          id: tokenEntity.id,
          userId: CUSTOMER_ID,
          name: tokenEntity.name,
          tokenPrefix: tokenEntity.tokenPrefix,
          scopes: [AgentScope.READ, AgentScope.ORDER],
          allowUsePoints: true,
          maxOrdersPerDay: 3,
          maxOrderSubtotal: 2_000_000,
          shippingReceiverName: 'Nguyen Van A',
          shippingPhone: '0912345678',
          shippingAddress: '123 Duong Lang, Ha Noi',
          expiresAt: tokenEntity.expiresAt,
          lastUsedAt,
        },
      });
      expect(result.token).not.toHaveProperty('tokenHash');
      expect(result.token).not.toHaveProperty('token');
    });

    it('touchLastUsedAtIfStale skips DB write when lastUsedAt is < 60s old, updates conditionally when null or stale, and stays fail-safe', async () => {
      const fixedNow = new Date('2026-12-29T10:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const { service, repoCreateQueryBuilder, qbSet, qbWhere, qbAndWhere, qbExecute } =
        createServiceHarness();

      // 1. Fresh (< 60s) -> skipped
      service.touchLastUsedAtIfStale(TOKEN_ID_1, new Date(fixedNow.getTime() - 59_000));
      expect(repoCreateQueryBuilder).not.toHaveBeenCalled();

      // 2. Null -> conditional update
      service.touchLastUsedAtIfStale(TOKEN_ID_1, null);
      expect(repoCreateQueryBuilder).toHaveBeenCalledTimes(1);
      expect(qbSet).toHaveBeenCalledWith({ lastUsedAt: fixedNow });
      expect(qbWhere).toHaveBeenCalledWith('id = :tokenId', { tokenId: TOKEN_ID_1 });
      expect(qbAndWhere).toHaveBeenCalledWith(
        '(last_used_at IS NULL OR last_used_at < :staleThreshold)',
        { staleThreshold: new Date(fixedNow.getTime() - 60_000) },
      );

      // 3. Stale (>= 60s) -> conditional update, async rejection logged fail-safe
      qbExecute.mockRejectedValueOnce(new Error('db write timeout'));
      service.touchLastUsedAtIfStale(TOKEN_ID_1, new Date(fixedNow.getTime() - 60_000));
      await Promise.resolve();
      await Promise.resolve();
      expect(errorSpy).toHaveBeenCalledTimes(1);

      // 4. Synchronous throw logged fail-safe
      repoCreateQueryBuilder.mockImplementationOnce(() => {
        throw new Error('sync update error');
      });
      service.touchLastUsedAtIfStale(TOKEN_ID_1, null);
      expect(errorSpy).toHaveBeenCalledTimes(2);
    });

    it.each(['', 'invalid_token', AGENT_TOKEN_RAW_PREFIX])(
      'throws 401 INVALID_AGENT_TOKEN without DB query for malformed PAT %p (FR-030)',
      async (badRawToken) => {
        const { service, repoFindOne, repoUpdate } = createServiceHarness();

        await expectAppError(
          () => service.authenticatePat(badRawToken),
          HttpStatus.UNAUTHORIZED,
          ERROR_CODES.INVALID_AGENT_TOKEN,
        );

        expect(repoFindOne).not.toHaveBeenCalled();
        expect(repoUpdate).not.toHaveBeenCalled();
      },
    );

    it('throws 401 INVALID_AGENT_TOKEN when token hash is not found, missing user, revoked, or expired (FR-030)', async () => {
      const fixedNow = new Date('2026-12-29T10:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);

      const rawToken = `${AGENT_TOKEN_RAW_PREFIX}${'ef'.repeat(32)}`;
      const { service, repoFindOne, repoUpdate } = createServiceHarness();

      // 1. Not found
      repoFindOne.mockResolvedValueOnce(null);
      await expectAppError(
        () => service.authenticatePat(rawToken),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.INVALID_AGENT_TOKEN,
      );

      // 2. Missing owner relation
      repoFindOne.mockResolvedValueOnce(
        createMockAgentToken({ user: undefined as unknown as User }),
      );
      await expectAppError(
        () => service.authenticatePat(rawToken),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.INVALID_AGENT_TOKEN,
      );

      // 3. Revoked
      repoFindOne.mockResolvedValueOnce(
        createMockAgentToken({
          revokedAt: new Date('2026-12-29T09:00:00.000Z'),
          expiresAt: new Date('2027-01-20T00:00:00.000Z'),
        }),
      );
      await expectAppError(
        () => service.authenticatePat(rawToken),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.INVALID_AGENT_TOKEN,
      );

      // 4. Expired (exact boundary expiresAt === now)
      repoFindOne.mockResolvedValueOnce(
        createMockAgentToken({
          revokedAt: null,
          expiresAt: fixedNow,
        }),
      );
      await expectAppError(
        () => service.authenticatePat(rawToken),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.INVALID_AGENT_TOKEN,
      );

      // 5. Expired in the past
      repoFindOne.mockResolvedValueOnce(
        createMockAgentToken({
          revokedAt: null,
          expiresAt: new Date('2026-12-28T10:00:00.000Z'),
        }),
      );
      await expectAppError(
        () => service.authenticatePat(rawToken),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.INVALID_AGENT_TOKEN,
      );

      expect(repoUpdate).not.toHaveBeenCalled();
    });

    it('throws 403 FORBIDDEN when token owner has role ADMIN (FR-030, BR-029)', async () => {
      const rawToken = `${AGENT_TOKEN_RAW_PREFIX}${'12'.repeat(32)}`;
      const { service, repoFindOne, repoUpdate } = createServiceHarness();
      repoFindOne.mockResolvedValue(
        createMockAgentToken({
          userId: ADMIN_ID,
          user: createMockUser({ id: ADMIN_ID, role: UserRole.ADMIN }),
          expiresAt: new Date(Date.now() + 60_000),
          revokedAt: null,
        }),
      );

      await expectAppError(
        () => service.authenticatePat(rawToken),
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
      );

      expect(repoUpdate).not.toHaveBeenCalled();
    });
  });
});

describe('AgentTokensController (T-403)', () => {
  it('declares @Roles(UserRole.CUSTOMER), Swagger metadata, exact routes, no PATCH, and intentionally omits @AgentScope and ThrottlerGuard (FR-029, BR-031, NFR-002)', () => {
    expect(Reflect.getMetadata(PATH_METADATA, AgentTokensController)).toBe('agent-tokens');
    expect(Reflect.getMetadata(ROLES_KEY, AgentTokensController)).toEqual([UserRole.CUSTOMER]);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AgentTokensController)).toBeUndefined();
    expect(Reflect.getMetadata(AGENT_SCOPE_KEY, AgentTokensController)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, AgentTokensController)).toBeUndefined();

    // Swagger class decorators (@ApiTags, @ApiBearerAuth)
    expect(Reflect.getMetadata('swagger/apiUseTags', AgentTokensController)).toEqual([
      'Agent Tokens',
    ]);
    expect(Reflect.getMetadata('swagger/apiSecurity', AgentTokensController)).toEqual([
      { bearer: [] },
    ]);

    const expectedRoutes: Array<{
      methodName: 'create' | 'findAll' | 'revoke';
      httpMethod: RequestMethod;
      path: string;
    }> = [
      { methodName: 'create', httpMethod: RequestMethod.POST, path: '/' },
      { methodName: 'findAll', httpMethod: RequestMethod.GET, path: '/' },
      { methodName: 'revoke', httpMethod: RequestMethod.DELETE, path: ':id' },
    ];

    for (const { methodName, httpMethod, path } of expectedRoutes) {
      const descriptor = Object.getOwnPropertyDescriptor(
        AgentTokensController.prototype,
        methodName,
      );
      const handler = descriptor?.value as object;
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(httpMethod);
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(AGENT_SCOPE_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      expect(Reflect.getMetadata('swagger/apiOperation', handler)).toBeDefined();
    }

    // Immutability check: no PATCH route handler on controller prototype
    const protoMethods = Object.getOwnPropertyNames(AgentTokensController.prototype).filter(
      (name) => name !== 'constructor',
    );
    expect(protoMethods.sort()).toEqual(['create', 'findAll', 'revoke']);
  });

  it('delegates create, findAll, and revoke to AgentTokensService with currentUser.sub', async () => {
    const createMock = jest.fn();
    const findAllByUserMock = jest.fn();
    const revokeMock = jest.fn();
    const mockService = {
      create: createMock,
      findAllByUser: findAllByUserMock,
      revoke: revokeMock,
    } as unknown as AgentTokensService;

    const controller = new AgentTokensController(mockService);
    const currentUser: JwtUserPayload = {
      sub: CUSTOMER_ID,
      email: 'customer@plantshop.vn',
      role: UserRole.CUSTOMER,
    };

    const createDto: CreateAgentTokenDto = {
      name: 'Cursor Assistant',
      scopes: [AgentScope.READ],
      expiresInDays: 30,
    };
    const createdResponse: CreateAgentTokenResponseDto = {
      id: TOKEN_ID_1,
      name: 'Cursor Assistant',
      token: `${AGENT_TOKEN_RAW_PREFIX}${'aa'.repeat(32)}`,
      tokenPrefix: `${AGENT_TOKEN_RAW_PREFIX}aaaaaaaa`,
      scopes: [AgentScope.READ],
      allowUsePoints: false,
      maxOrdersPerDay: null,
      maxOrderSubtotal: null,
      shippingReceiverName: null,
      shippingPhone: null,
      shippingAddress: null,
      expiresAt: new Date('2027-01-28T00:00:00.000Z'),
      createdAt: new Date('2026-12-29T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(createdResponse);
    await expect(controller.create(currentUser, createDto)).resolves.toEqual(createdResponse);
    expect(createMock).toHaveBeenCalledWith(CUSTOMER_ID, createDto);

    const listResponse: AgentTokenListItemResponseDto[] = [];
    findAllByUserMock.mockResolvedValue(listResponse);
    await expect(controller.findAll(currentUser)).resolves.toEqual(listResponse);
    expect(findAllByUserMock).toHaveBeenCalledWith(CUSTOMER_ID);

    const revokeResponse: RevokeAgentTokenResponseDto = {
      id: TOKEN_ID_1,
      revokedAt: new Date('2026-12-29T12:00:00.000Z'),
    };
    revokeMock.mockResolvedValue(revokeResponse);
    await expect(controller.revoke(currentUser, TOKEN_ID_1)).resolves.toEqual(revokeResponse);
    expect(revokeMock).toHaveBeenCalledWith(CUSTOMER_ID, TOKEN_ID_1);
  });
});
