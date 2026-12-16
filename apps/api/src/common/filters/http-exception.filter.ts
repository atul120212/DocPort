import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ZodError } from 'zod';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown;

    if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      code = 'VALIDATION_ERROR';
      message = exception.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
      details = exception.errors;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        code = body;
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const b = body as Record<string, unknown>;
        code = String(b.code || b.error || body.constructor.name || 'HTTP_ERROR');
        message = Array.isArray(b.message) ? b.message.join('; ') : String(b.message || code);
        if (b.errors) details = b.errors;
      }
    } else if (exception instanceof Error) {
      const pgCode =
        (exception as { code?: string; cause?: { code?: string } }).code ||
        (exception as { cause?: { code?: string } }).cause?.code;
      if (pgCode === '23P01') {
        status = HttpStatus.CONFLICT;
        code = 'SLOT_ALREADY_TAKEN';
        message = 'This time slot is no longer available';
      } else if (pgCode === '23505') {
        status = HttpStatus.CONFLICT;
        code = 'DUPLICATE_RESOURCE';
        message = 'Resource already exists';
      }
    }

    res.status(status).json({
      error: {
        code,
        message,
        statusCode: status,
        requestId: req.headers['x-request-id'] || null,
        ...(details ? { details } : {}),
      },
    });
  }
}
