import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { SupabaseController } from './supabase.controller';

export const SUPABASE_CLIENT = 'SUPABASE_CLIENT';

@Module({
  providers: [
    {
      provide: SUPABASE_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): SupabaseClient => {
        const url = configService.get<string>('SUPABASE_URL');
        const anonKey = configService.get<string>('SUPABASE_ANON_KEY');
        if (!url || !anonKey) {
          throw new Error('Missing SUPABASE_URL or SUPABASE_ANON_KEY');
        }
        return createClient(url, anonKey);
      },
    },
    SupabaseService,
  ],
  controllers: [SupabaseController],
  exports: [SUPABASE_CLIENT, SupabaseService],
})
export class SupabaseModule {}


