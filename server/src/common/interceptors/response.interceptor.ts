import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { Observable, map } from 'rxjs';

/** Wraps JSON results as { success, data, meta? }. Paginated services return { items, meta }. */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((result) => {
        if (result instanceof StreamableFile) return result;
        if (result && typeof result === 'object' && 'items' in result && 'meta' in result) {
          return { success: true, data: (result as any).items, meta: (result as any).meta };
        }
        return { success: true, data: result ?? null };
      }),
    );
  }
}
