import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentAuditController } from './agent-audit.controller';
import { AgentAuditService } from './agent-audit.service';
import { AgentAuditLog } from './entities/agent-audit-log.entity';

/**
 * Module quản lý nhật ký hoạt động của Agent PAT (`T-404`, `FR-029`, `FR-030`, `NFR-018`).
 * Export `AgentAuditService` và `TypeOrmModule` để global `AgentAuditInterceptor` và
 * `AllExceptionsFilter` (`AppModule`) sử dụng.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AgentAuditLog])],
  controllers: [AgentAuditController],
  providers: [AgentAuditService],
  exports: [AgentAuditService, TypeOrmModule],
})
export class AgentAuditModule {}
