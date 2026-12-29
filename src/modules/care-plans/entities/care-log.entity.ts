import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CareActionType, PG_ENUM_NAMES } from '../../../common/enums/database.enums';
import { CarePlan } from './care-plan.entity';

/**
 * Entity `CareLog` ánh xạ 1-1 với bảng `care_logs` trong `AddPhase4AgentNativeTables`
 * thông qua `SnakeNamingStrategy` (`T-410`, `FR-034`, `BR-035`, `docs/architecture/data-model.md` §4.3).
 */
@Entity('care_logs')
export class CareLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  carePlanId: string;

  @ManyToOne(() => CarePlan, (plan) => plan.logs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'care_plan_id' })
  carePlan: CarePlan;

  @Column({
    type: 'enum',
    enum: CareActionType,
    enumName: PG_ENUM_NAMES.CARE_ACTION_TYPE,
  })
  actionType: CareActionType;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ type: 'timestamptz', default: () => 'NOW()' })
  performedAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
