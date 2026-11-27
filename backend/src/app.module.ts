import { INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { AuthGuard } from './auth/auth.guard';
import { SupabaseTokenVerifier, TokenVerifier } from './auth/token-verifier';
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
            max: 10,
          }),
        ),
    },
    {
      provide: TokenVerifier,
      useFactory: () =>
        new SupabaseTokenVerifier(
          createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
            auth: { persistSession: false, autoRefreshToken: false },
          }),
        ),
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
