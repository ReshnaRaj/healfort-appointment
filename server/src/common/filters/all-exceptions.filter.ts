import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let code: string | undefined;
    let existingId: string | undefined;
    const e = exception as { code?: string; name?: string; message?: string; stack?: string };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') message = body;
      else {
        const b = body as Record<string, any>;
        message = b.message ?? exception.message;
        code = b.code;
        existingId = b.existingId;
      }
    } else if (e?.code === 'P2002') {
      status = HttpStatus.CONFLICT; message = 'A record with the same unique value already exists'; code = 'DUPLICATE';
    } else if (e?.code === 'P2025') {
      status = HttpStatus.NOT_FOUND; message = 'Record not found';
    } else if (e?.code === 'P2003') {
      status = HttpStatus.CONFLICT; message = 'Record is referenced by other data'; code = 'IN_USE';
    } else {
      // Log name/message only – never request bodies (may hold patient or credential data).
      this.logger.error(`${e?.name}: ${e?.message}`, e?.stack);
    }
    res.status(status).json({ success: false, statusCode: status, message, code, existingId });
  }
}
