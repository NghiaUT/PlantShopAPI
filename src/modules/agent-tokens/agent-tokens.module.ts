import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { AgentTokensController } from './agent-tokens.controller';
import { AgentTokensService } from './agent-tokens.service';
import { AgentToken } from './entities/agent-token.entity';

/**
 * Module quản lý Agent Personal Access Tokens (`T-403`, `FR-029`, `FR-030`).
 * Export `AgentTokensService` và `TypeOrmModule` để global `DualAuthGuard` (`AppModule`)
 * và các module Phase 4 sau (`AgentAuditModule`, `OrdersModule`) tái sử dụng.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AgentToken]), UsersModule],
  controllers: [AgentTokensController],
  providers: [AgentTokensService],
  exports: [AgentTokensService, TypeOrmModule],
})
export class AgentTokensModule {}
