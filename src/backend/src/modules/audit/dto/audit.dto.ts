import { IsString, IsNotEmpty, IsOptional, IsEnum } from 'class-validator';

export enum AuditAction {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LOGIN = 'login',
  LOGOUT = 'logout',
  APPROVE = 'approve',
  REJECT = 'reject',
  PROCESS = 'process',
  EXPORT = 'export',
}

export enum AuditEventType {
  STAFF_ALLOWANCE_CREATED = 'staff_allowance_created',
  STAFF_ALLOWANCE_UPDATED = 'staff_allowance_updated',
  STAFF_ALLOWANCE_DELETED = 'staff_allowance_deleted',
  STAFF_ALLOWANCES_STATUS_UPDATED = 'staff_allowances_status_updated',
  GLOBAL_ALLOWANCE_CREATED = 'global_allowance_created',
  GLOBAL_ALLOWANCE_UPDATED = 'global_allowance_updated',
  GLOBAL_ALLOWANCE_DELETED = 'global_allowance_deleted',
  STAFF_DEDUCTION_CREATED = 'staff_deduction_created',
  STAFF_DEDUCTION_UPDATED = 'staff_deduction_updated',
  STAFF_DEDUCTION_DELETED = 'staff_deduction_deleted',
  STAFF_DEDUCTIONS_STATUS_UPDATED = 'staff_deductions_status_updated',
  GLOBAL_DEDUCTION_CREATED = 'global_deduction_created',
  GLOBAL_DEDUCTION_UPDATED = 'global_deduction_updated',
  GLOBAL_DEDUCTION_DELETED = 'global_deduction_deleted',
  DEPARTMENT_CREATED = 'department_created',
  DEPARTMENT_UPDATED = 'department_updated',
  DEPARTMENT_DELETED = 'department_deleted',
  BANK_GROUP_CREATED = 'bank_group_created',
  BANK_GROUP_UPDATED = 'bank_group_updated',
  BANK_GROUP_DELETED = 'bank_group_deleted',
  BANK_ACCOUNT_CREATED = 'bank_account_created',
  BANK_ACCOUNT_UPDATED = 'bank_account_updated',
  BANK_ACCOUNT_DELETED = 'bank_account_deleted',
  LOAN_APPLICATION_SUBMITTED = 'loan_application_submitted',
  LOAN_APPLICATION_UPDATED = 'loan_application_updated',
  LOAN_APPLICATION_APPROVED = 'loan_application_approved',
  LOAN_APPLICATION_REJECTED = 'loan_application_rejected',
  LOAN_DISBURSEMENT_RECORDED = 'loan_disbursement_recorded',
  LOAN_DISBURSEMENT_UPDATED = 'loan_disbursement_updated',
  LOAN_DISBURSEMENT_SYNCHRONIZED = 'loan_disbursement_synchronized',
  LOAN_DISBURSEMENT_COMPLETED = 'loan_disbursement_completed',
  LOAN_REPAYMENT_RECORDED = 'loan_repayment_recorded',
  LOAN_MIGRATION_IMPORTED = 'loan_migration_imported',
  BANK_GROUP_STAFF_ASSIGNED = 'bank_group_staff_assigned',
  BANK_PAYMENT_FILE_GENERATED = 'bank_payment_file_generated',
  BANK_PAYMENT_BATCH_CREATED = 'bank_payment_batch_created',
  BANK_PAYMENT_BATCH_STATUS_UPDATED = 'bank_payment_batch_status_updated',
  BANK_PAYMENT_BATCH_PROCESSED = 'bank_payment_batch_processed',
  BANK_PAYMENT_BATCH_APPROVED = 'bank_payment_batch_approved',
  BANK_PAYMENT_BATCH_EXECUTED = 'bank_payment_batch_executed',
  BANK_PAYMENT_BATCH_CONFIRMED = 'bank_payment_batch_confirmed',
  BANK_TRANSACTION_RETRY_REQUESTED = 'bank_transaction_retry_requested',
  BANK_STATEMENT_UPLOADED = 'bank_statement_uploaded',
  BANK_STATEMENT_PARSED = 'bank_statement_parsed',
  BANK_RECONCILIATION_CREATED = 'bank_reconciliation_created',
  BANK_RECONCILIATION_AUTO_MATCHED = 'bank_reconciliation_auto_matched',
  BANK_TRANSACTION_MATCHED = 'bank_transaction_matched',
  BANK_EXCEPTION_CREATED = 'bank_exception_created',
  BANK_EXCEPTION_RESOLVED = 'bank_exception_resolved',
  BANK_EXCEPTION_ESCALATED = 'bank_exception_escalated',
  ARREARS_CREATED = 'arrears_created',
  ARREARS_PREVIEWED = 'arrears_previewed',
  ARREARS_DELETED = 'arrears_deleted',
  ARREARS_APPROVED = 'arrears_approved',
  ARREARS_REJECTED = 'arrears_rejected',
  ARREARS_BULK_APPROVED = 'arrears_bulk_approved',
  ARREARS_BULK_REJECTED = 'arrears_bulk_rejected',
  ARREARS_MERGED = 'arrears_merged',
  ARREARS_BULK_MERGED = 'arrears_bulk_merged',
  ARREARS_RECALCULATED = 'arrears_recalculated',
  PAYROLL_LINES_GENERATED = 'payroll_lines_generated',
  PAYROLL_SUBMITTED_FOR_APPROVAL = 'payroll_submitted_for_approval',
  PAYROLL_APPROVED = 'payroll_approved',
  PAYROLL_REJECTED = 'payroll_rejected',
  PAYROLL_BATCH_LOCKED = 'payroll_batch_locked',
  PAYROLL_PAYMENT_EXECUTED = 'payroll_payment_executed',
  REPORT_EXECUTED = 'report_executed',
  REPORT_PREVIEWED = 'report_previewed',
  COOPERATIVE_MIGRATION_IMPORTED = 'cooperative_migration_imported',
  COOPERATIVE_CREATED = 'cooperative_created',
  COOPERATIVE_UPDATED = 'cooperative_updated',
  COOPERATIVE_DELETED = 'cooperative_deleted',
  COOPERATIVE_MEMBERSHIP_CREATED = 'cooperative_membership_created',
  COOPERATIVE_MEMBERSHIP_UPDATED = 'cooperative_membership_updated',
  COOPERATIVE_MEMBERSHIP_SUSPENDED = 'cooperative_membership_suspended',
  COOPERATIVE_MEMBERSHIP_REACTIVATED = 'cooperative_membership_reactivated',
  COOPERATIVE_MEMBERSHIP_REMOVED = 'cooperative_membership_removed',
  COOPERATIVE_CONTRIBUTION_RECORDED = 'cooperative_contribution_recorded',
  COOPERATIVE_CONTRIBUTION_DELETED = 'cooperative_contribution_deleted',
  COOPERATIVE_WITHDRAWAL_PROCESSED = 'cooperative_withdrawal_processed',
  COOPERATIVE_DIVIDENDS_DISTRIBUTED = 'cooperative_dividends_distributed',
  NOTIFICATION_READ = 'notification_read',
  NOTIFICATIONS_MARKED_READ = 'notifications_marked_read',
  PASSWORD_CHANGED = 'password_changed',
  PASSWORD_RESET_BY_ADMIN = 'password_reset_by_admin',
  TWO_FACTOR_SETUP_STARTED = 'two_factor_setup_started',
  TWO_FACTOR_ENABLED = 'two_factor_enabled',
  ROLE_PERMISSION_TEMPLATE_UPDATED = 'role_permission_template_updated',
  USER_CREATED = 'user_created',
  USER_DETAILS_UPDATED = 'user_details_updated',
  USER_DEACTIVATED = 'user_deactivated',
  USER_DELETED = 'user_deleted',
  USER_LOGGED_IN = 'user_logged_in',
  PROMOTION_CREATED = 'promotion_created',
  PROMOTION_DELETED = 'promotion_deleted',
  PROMOTION_APPROVED = 'promotion_approved',
  PROMOTION_REJECTED = 'promotion_rejected',
  EXTERNAL_API_KEY_CREATED = 'external_api_key_created',
  EXTERNAL_API_KEY_REVOKED = 'external_api_key_revoked',
  EXTERNAL_DEDUCTION_CREATED = 'external_deduction_created',
  EXTERNAL_DEDUCTION_CANCELLED = 'external_deduction_cancelled',
  EXTERNAL_WEBHOOK_CREATED = 'external_webhook_created',
  PAYROLL_APPROVAL_SUBMITTED = 'payroll_approval_submitted',
  LEAVE_REQUEST_CREATED = 'leave_request_created',
  LEAVE_REQUEST_APPROVED = 'leave_request_approved',
  LEAVE_REQUEST_REJECTED = 'leave_request_rejected',
  LEAVE_REQUEST_CANCELLED = 'leave_request_cancelled',
  STAFF_DETAILS_UPDATED = 'staff_details_updated',
  STAFF_CREATED = 'staff_created',
  STAFF_USERS_SYNCED = 'staff_users_synced',
  STAFF_TERMINATED = 'staff_terminated',
  STAFF_REQUEST_CREATED = 'staff_request_created',
  STAFF_REQUEST_APPROVED = 'staff_request_approved',
  STAFF_REQUEST_REJECTED = 'staff_request_rejected',
  STAFF_IMPORT_COMPLETED = 'staff_import_completed',
  STAFF_DOCUMENT_UPLOADED = 'staff_document_uploaded',
  LEAVE_BALANCES_INITIALIZED = 'leave_balances_initialized',
  LEAVE_TYPE_CREATED = 'leave_type_created',
  LOAN_TYPE_CREATED = 'loan_type_created',
  LOAN_TYPE_UPDATED = 'loan_type_updated',
  LOAN_TYPE_DELETED = 'loan_type_deleted',
  LOAN_APPLICATION_CREATED = 'loan_application_created',
  LOAN_APPLICATION_DELETED = 'loan_application_deleted',
  LOAN_GUARANTOR_ADDED = 'loan_guarantor_added',
  LOAN_GUARANTOR_UPDATED = 'loan_guarantor_updated',
  LOAN_GUARANTOR_REMOVED = 'loan_guarantor_removed',
  LOAN_REPAYMENT_DELETED = 'loan_repayment_deleted',
  PAYROLL_BATCH_CREATED = 'payroll_batch_created',
  PAYROLL_BATCH_DELETED = 'payroll_batch_deleted',
  REPORT_TEMPLATE_CREATED = 'report_template_created',
  REPORT_TEMPLATE_UPDATED = 'report_template_updated',
  REPORT_TEMPLATE_DELETED = 'report_template_deleted',
  REPORT_SCHEDULE_CREATED = 'report_schedule_created',
  REPORT_SHARED = 'report_shared',
  REPORT_FAVORITE_ADDED = 'report_favorite_added',
  REPORT_FAVORITE_REMOVED = 'report_favorite_removed',
  SALARY_STRUCTURE_CREATED = 'salary_structure_created',
  SALARY_STRUCTURE_UPDATED = 'salary_structure_updated',
  SALARY_STRUCTURE_DEACTIVATED = 'salary_structure_deactivated',
  SALARY_STRUCTURE_DELETED = 'salary_structure_deleted',
  STAFF_DOCUMENT_DELETED = 'staff_document_deleted',
  WORKFLOW_CREATED = 'workflow_created',
  WORKFLOW_STEP_ADDED = 'workflow_step_added',
  WORKFLOW_REQUEST_RETURNED = 'workflow_request_returned',
  WORKFLOW_REQUEST_APPROVED = 'workflow_request_approved',
  WORKFLOW_REQUEST_REJECTED = 'workflow_request_rejected',
  APPROVAL_WORKFLOW_UPDATED = 'approval_workflow_updated',
  SYSTEM_SETTINGS_UPDATED = 'system_settings_updated',
  TAX_CONFIGURATION_UPDATED = 'tax_configuration_updated',
}

export class CreateAuditDto {
  @IsString()
  @IsOptional()
  userId?: string;

  @IsEnum(AuditAction)
  action: AuditAction;

  @IsString()
  @IsNotEmpty()
  entity: string;

  @IsString()
  @IsOptional()
  entityId?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsEnum(AuditEventType)
  eventType: AuditEventType;

  @IsOptional()
  oldValues?: Record<string, any>;

  @IsOptional()
  newValues?: Record<string, any>;

  @IsString()
  @IsOptional()
  ipAddress?: string;
}
