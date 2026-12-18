import { SetMetadata } from '@nestjs/common';
import { AuditAction, AuditEventType } from '@modules/audit/dto/audit.dto';

export const AUDIT_EVENT_KEY = 'audit_event';

export interface AuditEventMetadata {
  type: AuditEventType;
  action: AuditAction;
  entity: string;
  captureSnapshots?: boolean;
}

export const AuditEvent = (metadata: AuditEventMetadata) =>
  SetMetadata(AUDIT_EVENT_KEY, metadata);
