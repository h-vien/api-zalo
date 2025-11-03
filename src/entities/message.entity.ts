import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'messages' })
export class MessageEntity {
  // Allows either client-provided id or auto-generated UUID
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar' })
  conversation_id!: string;

  @Column({ type: 'varchar' })
  sender_id!: string;

  @Column({ type: 'varchar', nullable: true })
  content!: string | null;

  @Column({ type: 'varchar', nullable: true })
  type!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  raw_data!: any;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at!: Date;
}


