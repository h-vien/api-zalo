import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'conversations' })
export class ConversationEntity {
  @PrimaryColumn({ type: 'varchar' })
  id!: string;

  @Column({ type: 'varchar', nullable: true })
  account_id!: string | null;

  @Column({ type: 'varchar', nullable: true })
  name!: string | null;

  @Column({ type: 'varchar', nullable: true })
  avatar!: string | null;

  @Column({ type: 'varchar', nullable: true })
  type!: string | null; // 'user' | 'group'

  @Column({ type: 'varchar', nullable: true })
  last_message!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  last_message_time!: Date | null;

  @Column({ type: 'varchar', nullable: true })
  last_message_type!: string | null;
}


