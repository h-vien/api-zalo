import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    const isHttp = exception instanceof HttpException;
    const status = isHttp
      ? (exception as HttpException).getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    // Normalize message
    let message: any = 'Internal server error';
    if (isHttp) {
      const res = (exception as HttpException).getResponse() as any;
      message = typeof res === 'string' ? res : res?.message ?? res;
    } else if (typeof exception === 'object' && exception && 'message' in (exception as any)) {
      message = (exception as any).message;
    }

    const errorResponse = {
      success: false,
      statusCode: status,
      message,
    } as any;

    // Include stack in non-production to help debugging
    if (process.env.NODE_ENV !== 'production') {
      (errorResponse as any).stack = (exception as any)?.stack;
      (errorResponse as any).path = request.url;
      (errorResponse as any).timestamp = new Date().toISOString();
    }

    response.status(status).json(errorResponse);
  }
}


