import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser, Public, Roles } from '../auth/auth.guard';
import { Profile } from '../domain/types';
import { AssignQuizDto, CreateQuizDto, SubmitAttemptDto } from './dto';
import { QuizzesService } from './quizzes.service';

const uuid = new ParseUUIDPipe({ version: undefined });

@Controller()
export class HealthController {
  @Public()
  @Get('health')
  health() {
    return { status: 'ok' };
  }
}

@Controller('me')
export class MeController {
  @Get()
  me(@CurrentUser() user: Profile) {
    return user;
  }
}

@Controller('teacher')
@Roles('teacher')
export class TeacherController {
  constructor(private readonly quizzes: QuizzesService) {}

  @Get('students')
  students() {
    return this.quizzes.listStudents();
  }

  @Post('quizzes')
  create(@CurrentUser() user: Profile, @Body() dto: CreateQuizDto) {
    return this.quizzes.createQuiz(user, dto);
  }

  @Get('quizzes')
  list(@CurrentUser() user: Profile) {
    return this.quizzes.listTeacherQuizzes(user);
  }

  @Get('quizzes/:quizId')
  get(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string) {
    return this.quizzes.getTeacherQuiz(user, quizId);
  }

  @Post('quizzes/:quizId/assignments')
  @HttpCode(200)
  assign(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string, @Body() dto: AssignQuizDto) {
    return this.quizzes.assign(user, quizId, dto);
  }

  @Post('quizzes/:quizId/assignments/remove')
  @HttpCode(200)
  unassign(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string, @Body() dto: AssignQuizDto) {
    return this.quizzes.unassign(user, quizId, dto);
  }

  @Get('quizzes/:quizId/analytics')
  analytics(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string) {
    return this.quizzes.analytics(user, quizId);
  }
}

@Controller('student')
@Roles('student')
export class StudentController {
  constructor(private readonly quizzes: QuizzesService) {}

  @Get('quizzes')
  list(@CurrentUser() user: Profile) {
    return this.quizzes.listStudentAssignments(user);
  }

  @Get('quizzes/:quizId')
  get(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string) {
    return this.quizzes.getQuizForStudent(user, quizId);
  }

  @Post('quizzes/:quizId/attempts')
  submit(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string, @Body() dto: SubmitAttemptDto) {
    return this.quizzes.submit(user, quizId, dto);
  }

  @Get('quizzes/:quizId/result')
  result(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string) {
    return this.quizzes.result(user, quizId);
  }
}

@Controller('quizzes')
export class LeaderboardController {
  constructor(private readonly quizzes: QuizzesService) {}

  @Get(':quizId/leaderboard')
  leaderboard(@CurrentUser() user: Profile, @Param('quizId', uuid) quizId: string) {
    return this.quizzes.leaderboard(user, quizId);
  }
}
