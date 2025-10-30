import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { ZaloService } from './zalo.service';
import { ZaloController } from './zalo.controller';

@Module({
  imports: [SupabaseModule],
  providers: [ZaloService],
  controllers: [ZaloController],
  exports: [ZaloService],
})
export class ZaloModule {}


