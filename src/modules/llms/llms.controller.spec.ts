import 'reflect-metadata';
import { type ExecutionContext, RequestMethod } from '@nestjs/common';
import { HEADERS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { BYPASS_ENVELOPE_KEY } from '../../common/decorators/bypass-envelope.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { TransformResponseInterceptor } from '../../common/interceptors/transform-response.interceptor';
import { LlmsController } from './llms.controller';
import { type LlmsService } from './llms.service';

describe('LlmsController (T-414)', () => {
  describe('GET /llms.txt', () => {
    it('should be marked @Public() and @BypassEnvelope() on GET /llms.txt (FR-035, ADR-017)', () => {
      const controllerPath = Reflect.getMetadata(PATH_METADATA, LlmsController) as string;
      const descriptor = Object.getOwnPropertyDescriptor(LlmsController.prototype, 'getLlmsTxt');
      const handler = descriptor?.value as object;

      expect(controllerPath).toBe('llms.txt');
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(BYPASS_ENVELOPE_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata('swagger/apiUseTags', LlmsController)).toEqual(['System']);
      expect(Reflect.getMetadata('swagger/apiProduces', handler)).toEqual(['text/plain']);
    });

    it('should set Content-Type text/plain; charset=utf-8, delegate to LlmsService, and bypass TransformResponseInterceptor', async () => {
      const descriptor = Object.getOwnPropertyDescriptor(LlmsController.prototype, 'getLlmsTxt');
      const handler = descriptor?.value as (...args: unknown[]) => unknown;
      const headers = Reflect.getMetadata(HEADERS_METADATA, handler) as
        Array<{ name: string; value: string }> | undefined;

      expect(headers).toEqual(
        expect.arrayContaining([{ name: 'Content-Type', value: 'text/plain; charset=utf-8' }]),
      );

      const rawText = '# PlantShop API — Agent Discovery (llms.txt)\n';
      const getLlmsTxt = jest.fn().mockReturnValue(rawText);
      const controller = new LlmsController({ getLlmsTxt } as unknown as LlmsService);

      const result = controller.getLlmsTxt();
      expect(getLlmsTxt).toHaveBeenCalledTimes(1);
      expect(result).toBe(rawText);

      const interceptor = new TransformResponseInterceptor(new Reflector());
      const context = {
        getHandler: () => handler,
        getClass: () => LlmsController,
        switchToHttp: () => ({
          getRequest: () => ({ path: '/llms.txt', url: '/llms.txt' }),
          getResponse: () => ({ statusCode: 200 }),
        }),
      } as unknown as ExecutionContext;

      const intercepted = await lastValueFrom(
        interceptor.intercept(context, { handle: () => of(result) }),
      );
      expect(intercepted).toBe(rawText);
    });
  });
});
