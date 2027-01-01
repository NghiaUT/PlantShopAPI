import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { Request, Response } from 'express';
import {
  type AgentAuditRequestLike,
  AgentAuditService,
} from '../../modules/agent-audit/agent-audit.service';
import { AppException } from '../exceptions/app.exception';
import { ERROR_CODES, type ErrorCode } from '../constants/error-codes';
import { isVnpayIpnPath } from '../decorators/bypass-envelope.decorator';
import type { HttpResponseLocals } from '../middleware/http-logger.middleware';

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details: unknown;
}

interface HttpStatusMapping {
  statusCode: number;
  errorCode: ErrorCode;
  defaultMessage: string;
}

const HTTP_STATUS_MAP: Record<number, HttpStatusMapping> = {
  400: {
    statusCode: 400,
    errorCode: ERROR_CODES.VALIDATION_ERROR,
    defaultMessage: 'Dữ liệu đầu vào không hợp lệ',
  },
  401: {
    statusCode: 401,
    errorCode: ERROR_CODES.UNAUTHORIZED,
    defaultMessage: 'Chưa xác thực hoặc phiên đăng nhập không hợp lệ',
  },
  403: {
    statusCode: 403,
    errorCode: ERROR_CODES.FORBIDDEN,
    defaultMessage: 'Bạn không có quyền truy cập tài nguyên này',
  },
  404: {
    statusCode: 404,
    errorCode: ERROR_CODES.NOT_FOUND,
    defaultMessage: 'Không tìm thấy tài nguyên',
  },
  413: {
    statusCode: 400,
    errorCode: ERROR_CODES.FILE_TOO_LARGE,
    defaultMessage: 'Kích thước tệp vượt quá giới hạn cho phép',
  },
  429: {
    statusCode: 429,
    errorCode: ERROR_CODES.TOO_MANY_REQUESTS,
    defaultMessage: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
  },
};

/**
 * Global Exception Filter chuẩn hóa mọi lỗi và ẩn stack trace (`NFR-001`, `api-specification.md`).
 */
@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(@Optional() private readonly agentAuditService?: AgentAuditService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const locals = res.locals as HttpResponseLocals | undefined;
    const logPrefix = locals?.requestId ? `[${locals.requestId}] ` : '';

    // Xử lý ngoại lệ cho luồng vnpay-ipn.
    if (isVnpayIpnPath(req.path)) {
      if (locals) {
        locals.errorCode = ERROR_CODES.INTERNAL_SERVER_ERROR;
      }
      this.logger.error(
        `${logPrefix}Lỗi thanh toán VNPay IPN`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      res.status(200).json({ RspCode: '99', Message: 'Unknown Error' });
      return;
    }

    let statusCode: number;
    let message: string;
    let errorCode: string;
    let details: unknown = null;

    if (exception instanceof AppException) {
      statusCode = exception.getStatus();
      errorCode = exception.errorCode;
      message = exception.message;
      details = exception.details;
      if (statusCode >= 500) {
        this.logger.error(`${logPrefix}${exception.message}`, exception.stack);
      }
    } else if (exception instanceof HttpException) {
      const rawStatus = exception.getStatus();
      const extractedMessage = this.extractHttpExceptionMessage(exception);
      const mapped = HTTP_STATUS_MAP[rawStatus];

      if (mapped) {
        statusCode = mapped.statusCode;
        errorCode = mapped.errorCode;
        message = rawStatus === 400 && extractedMessage ? extractedMessage : mapped.defaultMessage;
      } else if (rawStatus >= 400 && rawStatus < 500) {
        statusCode = rawStatus;
        errorCode = ERROR_CODES.VALIDATION_ERROR;
        message = extractedMessage || 'Yêu cầu không hợp lệ';
      } else {
        this.logger.error(`${logPrefix}${exception.message}`, exception.stack);
        statusCode = rawStatus >= 500 ? rawStatus : 500;
        errorCode = ERROR_CODES.INTERNAL_SERVER_ERROR;
        message =
          rawStatus === 503
            ? extractedMessage || 'Dịch vụ tạm thời không khả dụng'
            : 'Lỗi hệ thống nội bộ';
      }
    } else {
      if (exception instanceof Error) {
        this.logger.error(`${logPrefix}${exception.message}`, exception.stack);
      } else {
        this.logger.error(`${logPrefix}${String(exception)}`);
      }
      statusCode = 500;
      message = 'Lỗi hệ thống nội bộ';
      errorCode = ERROR_CODES.INTERNAL_SERVER_ERROR;
    }

    const responseBody: ApiErrorResponse = { statusCode, errorCode, message, details };

    if (this.agentAuditService) {
      const auditRequest = req as unknown as AgentAuditRequestLike;
      let shouldAudit = false;

      try {
        shouldAudit = this.agentAuditService.shouldAuditException(
          auditRequest,
          statusCode,
          exception,
        );
      } catch (auditError: unknown) {
        this.logger.error(
          'Lỗi kiểm tra điều kiện ghi audit cho Agent PAT trong AllExceptionsFilter',
          auditError instanceof Error ? auditError.stack : String(auditError),
        );
      }

      if (shouldAudit) {
        try {
          void Promise.resolve(
            this.agentAuditService.recordExceptionFromRequest(auditRequest, {
              statusCode,
              errorCode,
              message,
              exception,
            }),
          )
            .catch((auditError: unknown) => {
              this.logger.error(
                'Lỗi ghi audit cho Agent PAT trong AllExceptionsFilter',
                auditError instanceof Error ? auditError.stack : String(auditError),
              );
            })
            .then(() => {
              res.status(statusCode).json(responseBody);
            });
          return;
        } catch (auditError: unknown) {
          this.logger.error(
            'Lỗi đồng bộ khi ghi audit cho Agent PAT trong AllExceptionsFilter',
            auditError instanceof Error ? auditError.stack : String(auditError),
          );
        }
      }
    }

    if (locals) {
      locals.errorCode = errorCode;
    }
    res.status(statusCode).json(responseBody);
  }

  private extractHttpExceptionMessage(exception: HttpException): string | undefined {
    const response = exception.getResponse();
    if (typeof response === 'string') {
      return response;
    }
    if (typeof response === 'object' && response !== null) {
      const msg = (response as Record<string, unknown>).message;
      if (typeof msg === 'string') {
        return msg;
      }
    }
    return undefined;
  }
}
