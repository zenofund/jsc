import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  InternalServerErrorException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { concatMap } from 'rxjs/operators';
import { AuditService } from '@modules/audit/audit.service';
import { AuditAction } from '@modules/audit/dto/audit.dto';
import { AUDIT_EVENT_KEY, AuditEventMetadata } from '../decorators/audit-event.decorator';
import { SKIP_AUDIT_KEY } from '../decorators/skip-audit.decorator';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly auditService: AuditService,
    private readonly reflector: Reflector
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const skipAudit = this.reflector.getAllAndOverride<boolean>(SKIP_AUDIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const auditEvent = this.reflector.getAllAndOverride<AuditEventMetadata>(AUDIT_EVENT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (skipAudit) {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest();
    const method = (req?.method || '').toUpperCase();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return next.handle();
    }
    if (!auditEvent) {
      throw new InternalServerErrorException(
        'Mutating route is missing explicit audit metadata or @SkipAudit()',
      );
    }

    const url: string = req?.originalUrl || req?.url || '';
    const userId = req?.user?.userId || null;
    const ipAddress = req?.ip || null;
    const params = req?.params || {};
    const body = req?.body || null;
    const action: AuditAction = auditEvent.action;
    const entity = auditEvent.entity;

    return next.handle().pipe(
      concatMap(async (response) => {
        const entityId =
          (params?.id as string) ||
          (typeof response === 'object' && response && (response.id as string)) ||
          null;
        let oldValues: Record<string, any> | undefined = undefined;
        let newValues: Record<string, any> | undefined = undefined;
        if (auditEvent?.captureSnapshots === false) {
          oldValues = undefined;
          newValues = undefined;
        } else if (action === AuditAction.CREATE) {
          if (typeof body === 'object' && body) {
            newValues = {
              ...body,
              ...(typeof response === 'object' && response ? response : {}),
            };
          } else {
            newValues = typeof response === 'object' ? response : undefined;
          }
        } else if (
          action === AuditAction.UPDATE ||
          action === AuditAction.APPROVE ||
          action === AuditAction.REJECT ||
          action === AuditAction.PROCESS
        ) {
          oldValues = undefined; // We cannot reliably know old values in a generic interceptor
          newValues = typeof response === 'object' ? response : undefined;
        } else if (action === AuditAction.DELETE) {
          oldValues = entityId ? { id: entityId } : undefined;
        }
        if (req?.auditActor && auditEvent.captureSnapshots !== false) {
          const snapshot =
            newValues && typeof newValues === 'object' && !Array.isArray(newValues)
              ? newValues
              : {};
          newValues = { ...snapshot, audit_actor: req.auditActor };
        }
        await this.auditService.log({
          userId: userId || undefined,
          action,
          entity: entity || 'unknown',
          entityId: entityId || undefined,
          description: `${method} ${url.split('?')[0]}`,
          eventType: auditEvent?.type,
          oldValues,
          newValues,
          ipAddress: ipAddress || undefined,
        });
        return response;
      }),
    );
  }
}
