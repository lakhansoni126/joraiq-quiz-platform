import { INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { AuthGuard } from './auth/auth.guard';
import { LocalJwtVerifier, SupabaseTokenVerifier, TokenVerifier } from './auth/token-verifier';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { PgQuizRepository } from './db/pg-quiz.repository';
import { QuizRepository } from './db/quiz.repository';
import {
  HealthController,
  LeaderboardController,
  MeController,
  StudentController,
  TeacherController,
} from './quizzes/quizzes.controller';
import { QuizzesService } from './quizzes/quizzes.service';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function numberEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

@Module({
  controllers: [HealthController, MeController, TeacherController, StudentController, LeaderboardController],
  providers: [
    QuizzesService,
    { provide: APP_GUARD, useClass: AuthGuard },
    {
      provide: QuizRepository,
      useFactory: () =>
        new PgQuizRepository(
          new Pool({
            connectionString: requireEnv('DATABASE_URL'),
            ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
            // connections per API instance; keep instances x max under the pooler's limit
            max: numberEnv('DB_POOL_MAX', 10),
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 5_000,
            // a slow query fails instead of holding a connection forever (client-side, pooler safe)
            query_timeout: numberEnv('DB_QUERY_TIMEOUT_MS', 10_000),
          }),
        ),
    },
    {
      provide: TokenVerifier,
      useFactory: () => {
        const supabaseUrl = requireEnv('SUPABASE_URL');
        const remote = new SupabaseTokenVerifier(
          createClient(supabaseUrl, requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
            auth: { persistSession: false, autoRefreshToken: false },
          }),
        );
        if (process.env.AUTH_VERIFY_MODE === 'remote') return remote;
        return new LocalJwtVerifier({ supabaseUrl, jwtSecret: process.env.SUPABASE_JWT_SECRET, fallback: remote });
      },
    },
  ],
})
export class AppModule {}

/** Shared app setup, used by main.ts and the e2e tests. */
export function configureApp(app: INestApplication) {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  return app;
}
