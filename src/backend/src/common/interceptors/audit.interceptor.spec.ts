import { sanitizeAuditValues } from '../utils/audit-sanitization';
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of } from 'rxjs';
import { AuditService } from '@modules/audit/audit.service';
import { AuditAction, AuditEventType } from '@modules/audit/dto/audit.dto';
import { AuditEvent } from '../decorators/audit-event.decorator';
import { SkipAudit } from '../decorators/skip-audit.decorator';
import { AuditInterceptor } from './audit.interceptor';

describe('sanitizeAuditValues', () => {
  it('redacts sensitive values recursively while preserving ordinary audit fields', () => {
    expect(
      sanitizeAuditValues({
        email: 'payroll@example.test',
        password: 'plain-text-password',
        password_hash: 'plain-text-password',
        accessToken: 'access-token',
        api_key: 'api-key',
        details: [{ secret: 'private-value', status: 'active' }],
      }),
    ).toEqual({
      email: 'payroll@example.test',
      password: '[REDACTED]',
      password_hash: '[REDACTED]',
      accessToken: '[REDACTED]',
      api_key: '[REDACTED]',
      details: [{ secret: '[REDACTED]', status: 'active' }],
    });
  });
});

describe('AuditInterceptor event metadata', () => {
  const createContext = (
    handler: object,
    controller: object,
    request: object,
  ) =>
    ({
      getHandler: () => handler,
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  it('uses the declared business event rather than inferring it from the HTTP method', async () => {
    class TestController {
      @AuditEvent({
        type: AuditEventType.LOAN_APPLICATION_APPROVED,
        action: AuditAction.APPROVE,
        entity: 'loan_application',
      })
      handle() {}
    }

    const request = {
      method: 'PATCH',
      originalUrl: '/api/v1/loans/applications/loan-id/approve',
      params: { id: 'loan-id' },
      user: { userId: 'actor-id' },
      ip: '127.0.0.1',
      body: {},
    };
    const auditService = { log: jest.fn().mockResolvedValue(null) };
    const interceptor = new AuditInterceptor(
      auditService as unknown as AuditService,
      new Reflector(),
    );
    const next = {
      handle: () => of({ id: 'loan-id', status: 'approved' }),
    } as CallHandler;

    await firstValueFrom(
      interceptor.intercept(
        createContext(TestController.prototype.handle, TestController, request),
        next,
      ),
    );

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.APPROVE,
        entity: 'loan_application',
        entityId: 'loan-id',
        eventType: AuditEventType.LOAN_APPLICATION_APPROVED,
        newValues: { id: 'loan-id', status: 'approved' },
      }),
    );
  });

  it('does not add an interceptor record to a handler that records its own audit event', async () => {
    class TestController {
      @SkipAudit()
      handle() {}
    }

    const auditService = { log: jest.fn() };
    const interceptor = new AuditInterceptor(
      auditService as unknown as AuditService,
      new Reflector(),
    );
    const next = { handle: () => of({ success: true }) } as CallHandler;

    await firstValueFrom(
      interceptor.intercept(
        createContext(TestController.prototype.handle, TestController, {
          method: 'POST',
        }),
        next,
      ),
    );

    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('rejects mutating handlers without explicit audit policy', () => {
    class TestController {
      handle() {}
    }

    const interceptor = new AuditInterceptor(
      { log: jest.fn() } as unknown as AuditService,
      new Reflector(),
    );

    expect(() =>
      interceptor.intercept(
        createContext(TestController.prototype.handle, TestController, {
          method: 'POST',
          originalUrl: '/api/v1/test',
        }),
        { handle: () => of({ success: true }) } as CallHandler,
      ),
    ).toThrow('Mutating route is missing explicit audit metadata or @SkipAudit()');
  });

  it('waits for the audit write before returning the mutation response', async () => {
    class TestController {
      @AuditEvent({
        type: AuditEventType.LOAN_APPLICATION_APPROVED,
        action: AuditAction.APPROVE,
        entity: 'loan_application',
      })
      handle() {}
    }

    let resolveAudit!: (value: null) => void;
    const auditWrite = new Promise<null>((resolve) => {
      resolveAudit = resolve;
    });
    const auditService = { log: jest.fn(() => auditWrite) };
    const interceptor = new AuditInterceptor(
      auditService as unknown as AuditService,
      new Reflector(),
    );
    const next = { handle: () => of({ id: 'loan-id' }) } as CallHandler;
    let responseReturned = false;
    const responsePromise = firstValueFrom(
      interceptor.intercept(
        createContext(TestController.prototype.handle, TestController, {
          method: 'PATCH',
          originalUrl: '/api/v1/loans/applications/loan-id/approve',
          params: { id: 'loan-id' },
          user: { userId: 'actor-id' },
        }),
        next,
      ),
    ).then((response) => {
      responseReturned = true;
      return response;
    });

    await Promise.resolve();
    expect(auditService.log).toHaveBeenCalled();
    expect(responseReturned).toBe(false);

    resolveAudit(null);
    await expect(responsePromise).resolves.toEqual({ id: 'loan-id' });
    expect(responseReturned).toBe(true);
  });

  it('includes the validated integration identity in the audit snapshot', async () => {
    class TestController {
      @AuditEvent({
        type: AuditEventType.EXTERNAL_DEDUCTION_CREATED,
        action: AuditAction.CREATE,
        entity: 'external_deduction',
      })
      handle() {}
    }

    const auditService = { log: jest.fn().mockResolvedValue({}) };
    const interceptor = new AuditInterceptor(
      auditService as unknown as AuditService,
      new Reflector(),
    );

    await firstValueFrom(
      interceptor.intercept(
        createContext(TestController.prototype.handle, TestController, {
          method: 'POST',
          originalUrl: '/api/v1/external/deductions',
          body: { amount: 2500 },
          auditActor: {
            type: 'integration',
            id: 'api-key-id',
            name: 'Payroll Connector',
          },
        }),
        { handle: () => of({ id: 'deduction-id' }) } as CallHandler,
      ),
    );

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        newValues: expect.objectContaining({
          audit_actor: {
            type: 'integration',
            id: 'api-key-id',
            name: 'Payroll Connector',
          },
        }),
      }),
    );
  });

  it('omits snapshots for high-volume preview events', async () => {
    class TestController {
      @AuditEvent({
        type: AuditEventType.REPORT_PREVIEWED,
        action: AuditAction.PROCESS,
        entity: 'report_preview',
        captureSnapshots: false,
      })
      handle() {}
    }

    const auditService = { log: jest.fn().mockResolvedValue(null) };
    const interceptor = new AuditInterceptor(
      auditService as unknown as AuditService,
      new Reflector(),
    );
    const next = {
      handle: () => of({ rows: [{ email: 'private@example.test' }] }),
    } as CallHandler;

    await firstValueFrom(
      interceptor.intercept(
        createContext(TestController.prototype.handle, TestController, {
          method: 'POST',
          originalUrl: '/api/v1/reports/preview',
          body: { report: 'staff' },
        }),
        next,
      ),
    );

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: AuditEventType.REPORT_PREVIEWED,
        oldValues: undefined,
        newValues: undefined,
      }),
    );
  });
});
