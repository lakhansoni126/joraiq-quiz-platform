import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Response } from 'express';

/**
 * Every error leaves the API in the same shape:
 * { "statusCode": 409, "error": "Conflict", "message": "..." }
 * Unexpected errors are logged and returned as a generic 500.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse() as string | { message?: string | string[]; error?: string };
      const message = typeof body === 'string' ? body : body.message ?? exception.message;
      const error = typeof body === 'object' && body.error ? body.error : HttpStatus[status] ?? 'Error';
      response.status(status).json({ statusCode: status, error, message });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    response.status(500).json({ statusCode: 500, error: 'Internal Server Error', message: 'Something went wrong' });
  }
}
