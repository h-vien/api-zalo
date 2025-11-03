import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'zalo_sessions' })
export class ZaloSessionEntity {
  // Using user_id as primary to simplify upsert logic
  @PrimaryColumn({ type: 'varchar' })
  user_id!: string;

  @Column({ type: 'varchar', nullable: true })
  imei!: string | null;

  @Column({ type: 'varchar', nullable: true })
  user_agent!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  cookies!: any;
}


