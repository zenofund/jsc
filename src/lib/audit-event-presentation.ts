export interface AuditLogForPresentation {
  action?: string;
  description?: string;
  entity?: string;
  entity_id?: string;
  event_type?: string;
  new_values?: unknown;
  old_values?: unknown;
  user_email?: string;
  user_id?: string;
  user_name?: string;
}

type AuditEventDefinition = {
  label: string;
  recordLabel: string;
  entityKind: string;
  verb: string;
  changeKind: 'create' | 'update' | 'delete' | 'process';
  subjectKind?:
    | 'staff'
    | 'cooperative'
    | 'membership'
    | 'named'
    | 'user'
    | 'deduction'
    | 'staff_deduction';
  subjectPrefix?: string;
};

export interface AuditEventPresentation {
  actionLabel: string;
  recordLabel: string;
  entityKind: string;
  subjectLabel: string;
  summary: string;
  detail: string;
  certainty:
    'explicit' | 'verified_legacy' | 'legacy_uncertain' | 'unrecognized';
  changeKind: AuditEventDefinition['changeKind'] | 'unknown';
}

const eventDefinitions: Record<string, AuditEventDefinition> = {
  staff_allowance_created: {
    label: 'Allowance added',
    recordLabel: 'Staff allowance',
    entityKind: 'staff',
    verb: 'added a staff allowance',
    changeKind: 'create',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_allowance_updated: {
    label: 'Allowance changed',
    recordLabel: 'Staff allowance',
    entityKind: 'staff',
    verb: 'changed a staff allowance',
    changeKind: 'update',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_allowances_status_updated: {
    label: 'Allowance statuses changed',
    recordLabel: 'Staff allowances',
    entityKind: 'staff',
    verb: 'changed staff allowance statuses',
    changeKind: 'update',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_deduction_created: {
    label: 'Deduction added',
    recordLabel: 'Staff deduction',
    entityKind: 'staff',
    verb: 'added a staff deduction',
    changeKind: 'create',
    subjectKind: 'staff_deduction',
  },
  staff_deduction_updated: {
    label: 'Deduction changed',
    recordLabel: 'Staff deduction',
    entityKind: 'staff',
    verb: 'changed a staff deduction',
    changeKind: 'update',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_deductions_status_updated: {
    label: 'Deduction statuses changed',
    recordLabel: 'Staff deductions',
    entityKind: 'staff',
    verb: 'changed staff deduction statuses',
    changeKind: 'update',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  loan_application_submitted: {
    label: 'Loan application submitted',
    recordLabel: 'Loan application',
    entityKind: 'loan_application',
    verb: 'submitted a loan application',
    changeKind: 'process',
    subjectKind: 'named',
    subjectPrefix: 'for',
  },
  loan_application_updated: {
    label: 'Loan application changed',
    recordLabel: 'Loan application',
    entityKind: 'loan_application',
    verb: 'changed a loan application',
    changeKind: 'update',
    subjectKind: 'named',
  },
  loan_application_approved: {
    label: 'Loan application approved',
    recordLabel: 'Loan application',
    entityKind: 'loan_application',
    verb: 'approved a loan application',
    changeKind: 'process',
    subjectKind: 'named',
  },
  loan_application_rejected: {
    label: 'Loan application declined',
    recordLabel: 'Loan application',
    entityKind: 'loan_application',
    verb: 'declined a loan application',
    changeKind: 'process',
    subjectKind: 'named',
  },
  loan_disbursement_recorded: {
    label: 'Loan disbursement recorded',
    recordLabel: 'Loan disbursement',
    entityKind: 'record',
    verb: 'recorded a loan disbursement',
    changeKind: 'create',
    subjectKind: 'named',
  },
  loan_disbursement_updated: {
    label: 'Loan disbursement changed',
    recordLabel: 'Loan disbursement',
    entityKind: 'record',
    verb: 'changed a loan disbursement',
    changeKind: 'update',
    subjectKind: 'named',
  },
  loan_disbursement_synchronized: {
    label: 'Loan disbursement synchronized',
    recordLabel: 'Loan disbursement',
    entityKind: 'record',
    verb: 'synchronized a loan disbursement',
    changeKind: 'update',
    subjectKind: 'named',
  },
  loan_disbursement_completed: {
    label: 'Loan disbursement completed',
    recordLabel: 'Loan disbursement',
    entityKind: 'record',
    verb: 'marked a loan disbursement complete',
    changeKind: 'process',
    subjectKind: 'named',
  },
  loan_repayment_recorded: {
    label: 'Loan repayment recorded',
    recordLabel: 'Loan repayment',
    entityKind: 'record',
    verb: 'recorded a loan repayment',
    changeKind: 'create',
    subjectKind: 'named',
  },
  loan_migration_imported: {
    label: 'Loan records imported',
    recordLabel: 'Loan records',
    entityKind: 'record',
    verb: 'imported loan records',
    changeKind: 'process',
  },
  bank_group_staff_assigned: {
    label: 'Staff assigned to bank group',
    recordLabel: 'Bank group',
    entityKind: 'record',
    verb: 'assigned staff to a bank group',
    changeKind: 'update',
  },
  bank_payment_file_generated: {
    label: 'Bank payment file generated',
    recordLabel: 'Bank payment file',
    entityKind: 'record',
    verb: 'generated a bank payment file',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_payment_batch_created: {
    label: 'Bank payment batch created',
    recordLabel: 'Bank payment batch',
    entityKind: 'record',
    verb: 'created a bank payment batch',
    changeKind: 'create',
    subjectKind: 'named',
  },
  bank_payment_batch_status_updated: {
    label: 'Bank payment batch status changed',
    recordLabel: 'Bank payment batch',
    entityKind: 'record',
    verb: 'changed a bank payment batch status',
    changeKind: 'update',
    subjectKind: 'named',
  },
  bank_payment_batch_processed: {
    label: 'Bank payment batch processed',
    recordLabel: 'Bank payment batch',
    entityKind: 'record',
    verb: 'processed a bank payment batch',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_payment_batch_approved: {
    label: 'Bank payment batch approved',
    recordLabel: 'Bank payment batch',
    entityKind: 'record',
    verb: 'approved a bank payment batch',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_payment_batch_executed: {
    label: 'Bank payment executed',
    recordLabel: 'Bank payment batch',
    entityKind: 'record',
    verb: 'executed a bank payment batch',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_payment_batch_confirmed: {
    label: 'Bank payment batch confirmed',
    recordLabel: 'Bank payment batch',
    entityKind: 'record',
    verb: 'confirmed a bank payment batch',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_transaction_retry_requested: {
    label: 'Bank transaction retry requested',
    recordLabel: 'Bank transaction',
    entityKind: 'record',
    verb: 'requested another attempt for a bank transaction',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_statement_uploaded: {
    label: 'Bank statement uploaded',
    recordLabel: 'Bank statement',
    entityKind: 'record',
    verb: 'uploaded a bank statement',
    changeKind: 'create',
    subjectKind: 'named',
  },
  bank_statement_parsed: {
    label: 'Bank statement processed',
    recordLabel: 'Bank statement',
    entityKind: 'record',
    verb: 'processed a bank statement',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_reconciliation_created: {
    label: 'Bank reconciliation started',
    recordLabel: 'Bank reconciliation',
    entityKind: 'record',
    verb: 'started a bank reconciliation',
    changeKind: 'create',
    subjectKind: 'named',
  },
  bank_reconciliation_auto_matched: {
    label: 'Bank reconciliation matched automatically',
    recordLabel: 'Bank reconciliation',
    entityKind: 'record',
    verb: 'matched bank transactions automatically',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_transaction_matched: {
    label: 'Bank transaction matched',
    recordLabel: 'Bank transaction',
    entityKind: 'record',
    verb: 'matched a bank transaction',
    changeKind: 'update',
    subjectKind: 'named',
  },
  bank_exception_created: {
    label: 'Bank exception recorded',
    recordLabel: 'Bank exception',
    entityKind: 'record',
    verb: 'recorded a bank exception',
    changeKind: 'create',
    subjectKind: 'named',
  },
  bank_exception_resolved: {
    label: 'Bank exception resolved',
    recordLabel: 'Bank exception',
    entityKind: 'record',
    verb: 'resolved a bank exception',
    changeKind: 'process',
    subjectKind: 'named',
  },
  bank_exception_escalated: {
    label: 'Bank exception escalated',
    recordLabel: 'Bank exception',
    entityKind: 'record',
    verb: 'escalated a bank exception',
    changeKind: 'process',
    subjectKind: 'named',
  },
  arrears_created: {
    label: 'Arrears recorded',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'recorded arrears',
    changeKind: 'create',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  arrears_previewed: {
    label: 'Arrears previewed',
    recordLabel: 'Arrears preview',
    entityKind: 'record',
    verb: 'previewed an arrears calculation',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  arrears_deleted: {
    label: 'Arrears removed',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'removed arrears',
    changeKind: 'delete',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  arrears_approved: {
    label: 'Arrears approved',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'approved arrears',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  arrears_rejected: {
    label: 'Arrears declined',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'declined arrears',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  arrears_bulk_approved: {
    label: 'Arrears approved in bulk',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'approved arrears items in bulk',
    changeKind: 'process',
  },
  arrears_bulk_rejected: {
    label: 'Arrears declined in bulk',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'declined arrears items in bulk',
    changeKind: 'process',
  },
  arrears_merged: {
    label: 'Arrears combined',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'combined arrears records',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  arrears_bulk_merged: {
    label: 'Arrears combined in bulk',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'combined arrears records in bulk',
    changeKind: 'process',
  },
  arrears_recalculated: {
    label: 'Arrears recalculated',
    recordLabel: 'Arrears',
    entityKind: 'record',
    verb: 'recalculated arrears',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  payroll_lines_generated: {
    label: 'Payroll lines generated',
    recordLabel: 'Payroll batch',
    entityKind: 'payroll',
    verb: 'generated payroll lines',
    changeKind: 'process',
    subjectKind: 'named',
  },
  payroll_submitted_for_approval: {
    label: 'Payroll submitted for approval',
    recordLabel: 'Payroll batch',
    entityKind: 'payroll',
    verb: 'submitted payroll for approval',
    changeKind: 'process',
    subjectKind: 'named',
  },
  payroll_approved: {
    label: 'Payroll approved',
    recordLabel: 'Payroll batch',
    entityKind: 'payroll',
    verb: 'approved payroll',
    changeKind: 'process',
    subjectKind: 'named',
  },
  payroll_rejected: {
    label: 'Payroll rejected',
    recordLabel: 'Payroll batch',
    entityKind: 'payroll',
    verb: 'rejected payroll',
    changeKind: 'process',
    subjectKind: 'named',
  },
  payroll_batch_locked: {
    label: 'Payroll batch locked',
    recordLabel: 'Payroll batch',
    entityKind: 'payroll',
    verb: 'locked a payroll batch',
    changeKind: 'update',
    subjectKind: 'named',
  },
  payroll_payment_executed: {
    label: 'Payroll payment executed',
    recordLabel: 'Payroll batch',
    entityKind: 'payroll',
    verb: 'executed payroll payment',
    changeKind: 'process',
    subjectKind: 'named',
  },
  report_executed: {
    label: 'Report generated',
    recordLabel: 'Report',
    entityKind: 'record',
    verb: 'generated a report',
    changeKind: 'process',
    subjectKind: 'named',
  },
  report_previewed: {
    label: 'Report previewed',
    recordLabel: 'Report preview',
    entityKind: 'record',
    verb: 'previewed a report',
    changeKind: 'process',
    subjectKind: 'named',
  },
  cooperative_migration_imported: {
    label: 'Cooperative records imported',
    recordLabel: 'Cooperative records',
    entityKind: 'cooperative',
    verb: 'imported cooperative records',
    changeKind: 'process',
  },
  cooperative_created: {
    label: 'Cooperative created',
    recordLabel: 'Cooperative',
    entityKind: 'cooperative',
    verb: 'created a cooperative',
    changeKind: 'create',
    subjectKind: 'cooperative',
  },
  cooperative_updated: {
    label: 'Cooperative details changed',
    recordLabel: 'Cooperative',
    entityKind: 'cooperative',
    verb: 'changed cooperative details',
    changeKind: 'update',
    subjectKind: 'cooperative',
  },
  cooperative_membership_created: {
    label: 'Cooperative membership added',
    recordLabel: 'Cooperative membership',
    entityKind: 'cooperative_member',
    verb: 'added a cooperative membership',
    changeKind: 'create',
    subjectKind: 'membership',
  },
  cooperative_membership_updated: {
    label: 'Cooperative membership changed',
    recordLabel: 'Cooperative membership',
    entityKind: 'cooperative_member',
    verb: 'changed a cooperative membership',
    changeKind: 'update',
    subjectKind: 'membership',
  },
  cooperative_membership_suspended: {
    label: 'Cooperative membership suspended',
    recordLabel: 'Cooperative membership',
    entityKind: 'cooperative_member',
    verb: 'suspended a cooperative membership',
    changeKind: 'update',
    subjectKind: 'membership',
  },
  cooperative_membership_reactivated: {
    label: 'Cooperative membership reactivated',
    recordLabel: 'Cooperative membership',
    entityKind: 'cooperative_member',
    verb: 'reactivated a cooperative membership',
    changeKind: 'update',
    subjectKind: 'membership',
  },
  cooperative_membership_removed: {
    label: 'Cooperative membership removed',
    recordLabel: 'Cooperative membership',
    entityKind: 'cooperative_member',
    verb: 'removed a cooperative membership',
    changeKind: 'delete',
    subjectKind: 'membership',
  },
  cooperative_contribution_recorded: {
    label: 'Cooperative contribution recorded',
    recordLabel: 'Cooperative contribution',
    entityKind: 'cooperative_contribution',
    verb: 'recorded a cooperative contribution',
    changeKind: 'create',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  cooperative_contribution_deleted: {
    label: 'Cooperative contribution removed',
    recordLabel: 'Cooperative contribution',
    entityKind: 'cooperative_contribution',
    verb: 'removed a cooperative contribution',
    changeKind: 'delete',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  cooperative_withdrawal_processed: {
    label: 'Cooperative withdrawal processed',
    recordLabel: 'Cooperative withdrawal',
    entityKind: 'record',
    verb: 'processed a cooperative withdrawal',
    changeKind: 'process',
    subjectKind: 'membership',
  },
  cooperative_dividends_distributed: {
    label: 'Cooperative dividends distributed',
    recordLabel: 'Cooperative dividends',
    entityKind: 'cooperative',
    verb: 'distributed cooperative dividends',
    changeKind: 'process',
    subjectKind: 'cooperative',
  },
  notification_read: {
    label: 'Notification marked as read',
    recordLabel: 'Notification',
    entityKind: 'record',
    verb: 'marked a notification as read',
    changeKind: 'update',
    subjectKind: 'named',
  },
  notifications_marked_read: {
    label: 'Notifications marked as read',
    recordLabel: 'Notifications',
    entityKind: 'record',
    verb: 'marked notifications as read',
    changeKind: 'update',
  },
  password_changed: {
    label: 'Password changed',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'changed an account password',
    changeKind: 'update',
    subjectKind: 'user',
  },
  password_reset_by_admin: {
    label: 'Password reset by administrator',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'reset an account password',
    changeKind: 'update',
    subjectKind: 'user',
  },
  two_factor_setup_started: {
    label: 'Two-step verification setup started',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'started two-step verification setup',
    changeKind: 'process',
    subjectKind: 'user',
  },
  two_factor_enabled: {
    label: 'Two-step verification enabled',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'enabled two-step verification',
    changeKind: 'update',
    subjectKind: 'user',
  },
  role_permission_template_updated: {
    label: 'Role access settings changed',
    recordLabel: 'Role access settings',
    entityKind: 'record',
    verb: 'changed access settings for a role',
    changeKind: 'update',
    subjectKind: 'named',
  },
  user_created: {
    label: 'User account created',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'created a user account',
    changeKind: 'create',
    subjectKind: 'user',
  },
  user_details_updated: {
    label: 'User account details changed',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'changed user account details',
    changeKind: 'update',
    subjectKind: 'user',
  },
  user_deactivated: {
    label: 'User account deactivated',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'deactivated a user account',
    changeKind: 'update',
    subjectKind: 'user',
  },
  user_deleted: {
    label: 'User account deleted',
    recordLabel: 'User account',
    entityKind: 'user',
    verb: 'deleted a user account',
    changeKind: 'delete',
    subjectKind: 'user',
  },
  promotion_approved: {
    label: 'Promotion approved',
    recordLabel: 'Promotion',
    entityKind: 'promotion',
    verb: 'approved a promotion',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  promotion_rejected: {
    label: 'Promotion declined',
    recordLabel: 'Promotion',
    entityKind: 'promotion',
    verb: 'declined a promotion',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  payroll_approval_submitted: {
    label: 'Payroll approval requested',
    recordLabel: 'Payroll batch',
    entityKind: 'payroll',
    verb: 'submitted a payroll approval request',
    changeKind: 'process',
    subjectKind: 'named',
  },
  leave_request_created: {
    label: 'Leave request submitted',
    recordLabel: 'Leave request',
    entityKind: 'record',
    verb: 'submitted a leave request',
    changeKind: 'create',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  leave_request_approved: {
    label: 'Leave request approved',
    recordLabel: 'Leave request',
    entityKind: 'record',
    verb: 'approved a leave request',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  leave_request_rejected: {
    label: 'Leave request declined',
    recordLabel: 'Leave request',
    entityKind: 'record',
    verb: 'declined a leave request',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  leave_request_cancelled: {
    label: 'Leave request cancelled',
    recordLabel: 'Leave request',
    entityKind: 'record',
    verb: 'cancelled a leave request',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_details_updated: {
    label: 'Staff details changed',
    recordLabel: 'Staff record',
    entityKind: 'staff',
    verb: 'changed staff details',
    changeKind: 'update',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_created: {
    label: 'Staff member added',
    recordLabel: 'Staff record',
    entityKind: 'staff',
    verb: 'added a staff member',
    changeKind: 'create',
    subjectKind: 'staff',
  },
  staff_users_synced: {
    label: 'Staff accounts synchronized',
    recordLabel: 'Staff accounts',
    entityKind: 'staff',
    verb: 'synchronized user accounts with staff records',
    changeKind: 'process',
  },
  staff_terminated: {
    label: 'Staff member terminated',
    recordLabel: 'Staff record',
    entityKind: 'staff',
    verb: 'recorded a staff member as terminated',
    changeKind: 'update',
    subjectKind: 'staff',
  },
  staff_request_created: {
    label: 'Staff request submitted',
    recordLabel: 'Staff request',
    entityKind: 'record',
    verb: 'submitted a staff request',
    changeKind: 'create',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_request_approved: {
    label: 'Staff request approved',
    recordLabel: 'Staff request',
    entityKind: 'record',
    verb: 'approved a staff request',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_request_rejected: {
    label: 'Staff request declined',
    recordLabel: 'Staff request',
    entityKind: 'record',
    verb: 'declined a staff request',
    changeKind: 'process',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  staff_import_completed: {
    label: 'Staff import completed',
    recordLabel: 'Staff records',
    entityKind: 'staff',
    verb: 'completed a staff import',
    changeKind: 'process',
  },
  staff_document_uploaded: {
    label: 'Staff document uploaded',
    recordLabel: 'Staff document',
    entityKind: 'staff',
    verb: 'uploaded a staff document',
    changeKind: 'create',
    subjectKind: 'staff',
    subjectPrefix: 'for',
  },
  leave_balances_initialized: {
    label: 'Leave balances initialized',
    recordLabel: 'Leave balances',
    entityKind: 'record',
    verb: 'initialized leave balances',
    changeKind: 'process',
  },
  workflow_request_returned: {
    label: 'Request returned for correction',
    recordLabel: 'Workflow request',
    entityKind: 'record',
    verb: 'returned a request for correction',
    changeKind: 'process',
    subjectKind: 'named',
  },
  workflow_request_approved: {
    label: 'Request approved',
    recordLabel: 'Workflow request',
    entityKind: 'record',
    verb: 'approved a request',
    changeKind: 'process',
    subjectKind: 'named',
  },
  workflow_request_rejected: {
    label: 'Request declined',
    recordLabel: 'Workflow request',
    entityKind: 'record',
    verb: 'declined a request',
    changeKind: 'process',
    subjectKind: 'named',
  },
  system_settings_updated: {
    label: 'System settings changed',
    recordLabel: 'System settings',
    entityKind: 'record',
    verb: 'changed system settings',
    changeKind: 'update',
  },
  approval_workflow_updated: {
    label: 'Approver configuration updated',
    recordLabel: 'Approver configuration',
    entityKind: 'record',
    verb: 'updated the approval workflow',
    changeKind: 'update',
  },
  tax_configuration_updated: {
    label: 'Tax settings changed',
    recordLabel: 'Tax settings',
    entityKind: 'record',
    verb: 'changed tax settings',
    changeKind: 'update',
  },
  staff_allowance_deleted: {
    label: 'Staff allowance removed',
    recordLabel: 'Staff allowance',
    entityKind: 'record',
    verb: 'removed a staff allowance',
    changeKind: 'delete',
  },
  global_allowance_created: {
    label: 'Allowance option created',
    recordLabel: 'Allowance option',
    entityKind: 'record',
    verb: 'created an allowance option',
    changeKind: 'create',
  },
  global_allowance_updated: {
    label: 'Allowance option updated',
    recordLabel: 'Allowance option',
    entityKind: 'record',
    verb: 'updated an allowance option',
    changeKind: 'update',
  },
  global_allowance_deleted: {
    label: 'Allowance option deleted',
    recordLabel: 'Allowance option',
    entityKind: 'record',
    verb: 'deleted an allowance option',
    changeKind: 'delete',
  },
  staff_deduction_deleted: {
    label: 'Staff deduction removed',
    recordLabel: 'Staff deduction',
    entityKind: 'record',
    verb: 'removed a staff deduction',
    changeKind: 'delete',
  },
  global_deduction_created: {
    label: 'Deduction option created',
    recordLabel: 'Deduction option',
    entityKind: 'record',
    verb: 'created a deduction option',
    changeKind: 'create',
  },
  global_deduction_updated: {
    label: 'Global deduction updated',
    recordLabel: 'Global deduction',
    entityKind: 'record',
    verb: 'updated a global deduction',
    changeKind: 'update',
    subjectKind: 'deduction',
  },
  global_deduction_deleted: {
    label: 'Deduction option deleted',
    recordLabel: 'Deduction option',
    entityKind: 'record',
    verb: 'deleted a deduction option',
    changeKind: 'delete',
  },
  department_created: {
    label: 'Department created',
    recordLabel: 'Department',
    entityKind: 'record',
    verb: 'created a department',
    changeKind: 'create',
    subjectKind: 'named',
  },
  department_updated: {
    label: 'Department updated',
    recordLabel: 'Department',
    entityKind: 'record',
    verb: 'updated a department',
    changeKind: 'update',
    subjectKind: 'named',
  },
  department_deleted: {
    label: 'Department deleted',
    recordLabel: 'Department',
    entityKind: 'record',
    verb: 'deleted a department',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  bank_group_created: {
    label: 'Bank group created',
    recordLabel: 'Bank group',
    entityKind: 'record',
    verb: 'created a bank group',
    changeKind: 'create',
    subjectKind: 'named',
  },
  bank_group_updated: {
    label: 'Bank group updated',
    recordLabel: 'Bank group',
    entityKind: 'record',
    verb: 'updated a bank group',
    changeKind: 'update',
    subjectKind: 'named',
  },
  bank_group_deleted: {
    label: 'Bank group deleted',
    recordLabel: 'Bank group',
    entityKind: 'record',
    verb: 'deleted a bank group',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  bank_account_created: {
    label: 'Bank account added',
    recordLabel: 'Bank account',
    entityKind: 'record',
    verb: 'added a bank account',
    changeKind: 'create',
  },
  bank_account_updated: {
    label: 'Bank account updated',
    recordLabel: 'Bank account',
    entityKind: 'record',
    verb: 'updated a bank account',
    changeKind: 'update',
  },
  bank_account_deleted: {
    label: 'Bank account removed',
    recordLabel: 'Bank account',
    entityKind: 'record',
    verb: 'removed a bank account',
    changeKind: 'delete',
  },
  cooperative_deleted: {
    label: 'Cooperative deleted',
    recordLabel: 'Cooperative',
    entityKind: 'cooperative',
    verb: 'deleted a cooperative',
    changeKind: 'delete',
    subjectKind: 'cooperative',
  },
  user_logged_in: {
    label: 'Signed in',
    recordLabel: 'User account',
    entityKind: 'record',
    verb: 'signed in',
    changeKind: 'process',
  },
  promotion_created: {
    label: 'Promotion request created',
    recordLabel: 'Promotion request',
    entityKind: 'record',
    verb: 'created a promotion request',
    changeKind: 'create',
  },
  promotion_deleted: {
    label: 'Promotion request deleted',
    recordLabel: 'Promotion request',
    entityKind: 'record',
    verb: 'deleted a promotion request',
    changeKind: 'delete',
  },
  external_api_key_created: {
    label: 'Integration access key created',
    recordLabel: 'Integration access key',
    entityKind: 'record',
    verb: 'created an integration access key',
    changeKind: 'create',
  },
  external_api_key_revoked: {
    label: 'Integration access key revoked',
    recordLabel: 'Integration access key',
    entityKind: 'record',
    verb: 'revoked an integration access key',
    changeKind: 'delete',
  },
  external_deduction_created: {
    label: 'External deduction recorded',
    recordLabel: 'Deduction',
    entityKind: 'record',
    verb: 'recorded a deduction',
    changeKind: 'create',
  },
  external_deduction_cancelled: {
    label: 'External deduction cancelled',
    recordLabel: 'Deduction',
    entityKind: 'record',
    verb: 'cancelled a deduction',
    changeKind: 'process',
  },
  external_webhook_created: {
    label: 'Integration webhook registered',
    recordLabel: 'Integration webhook',
    entityKind: 'record',
    verb: 'registered an integration webhook',
    changeKind: 'create',
  },
  leave_type_created: {
    label: 'Leave type created',
    recordLabel: 'Leave type',
    entityKind: 'record',
    verb: 'created a leave type',
    changeKind: 'create',
    subjectKind: 'named',
  },
  loan_type_created: {
    label: 'Loan type created',
    recordLabel: 'Loan type',
    entityKind: 'record',
    verb: 'created a loan type',
    changeKind: 'create',
    subjectKind: 'named',
  },
  loan_type_updated: {
    label: 'Loan type updated',
    recordLabel: 'Loan type',
    entityKind: 'record',
    verb: 'updated a loan type',
    changeKind: 'update',
    subjectKind: 'named',
  },
  loan_type_deleted: {
    label: 'Loan type deleted',
    recordLabel: 'Loan type',
    entityKind: 'record',
    verb: 'deleted a loan type',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  loan_application_created: {
    label: 'Loan application created',
    recordLabel: 'Loan application',
    entityKind: 'loan_application',
    verb: 'created a loan application',
    changeKind: 'create',
    subjectKind: 'named',
  },
  loan_application_deleted: {
    label: 'Loan application deleted',
    recordLabel: 'Loan application',
    entityKind: 'loan_application',
    verb: 'deleted a loan application',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  loan_guarantor_added: {
    label: 'Loan guarantor added',
    recordLabel: 'Loan guarantor',
    entityKind: 'record',
    verb: 'added a loan guarantor',
    changeKind: 'create',
    subjectKind: 'named',
  },
  loan_guarantor_updated: {
    label: 'Loan guarantor updated',
    recordLabel: 'Loan guarantor',
    entityKind: 'record',
    verb: 'updated a loan guarantor',
    changeKind: 'update',
    subjectKind: 'named',
  },
  loan_guarantor_removed: {
    label: 'Loan guarantor removed',
    recordLabel: 'Loan guarantor',
    entityKind: 'record',
    verb: 'removed a loan guarantor',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  loan_repayment_deleted: {
    label: 'Loan repayment deleted',
    recordLabel: 'Loan repayment',
    entityKind: 'record',
    verb: 'deleted a loan repayment',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  payroll_batch_created: {
    label: 'Payroll batch created',
    recordLabel: 'Payroll batch',
    entityKind: 'record',
    verb: 'created a payroll batch',
    changeKind: 'create',
    subjectKind: 'named',
  },
  payroll_batch_deleted: {
    label: 'Payroll batch deleted',
    recordLabel: 'Payroll batch',
    entityKind: 'record',
    verb: 'deleted a payroll batch',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  report_template_created: {
    label: 'Report template created',
    recordLabel: 'Report template',
    entityKind: 'record',
    verb: 'created a report template',
    changeKind: 'create',
    subjectKind: 'named',
  },
  report_template_updated: {
    label: 'Report template updated',
    recordLabel: 'Report template',
    entityKind: 'record',
    verb: 'updated a report template',
    changeKind: 'update',
    subjectKind: 'named',
  },
  report_template_deleted: {
    label: 'Report template deleted',
    recordLabel: 'Report template',
    entityKind: 'record',
    verb: 'deleted a report template',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  report_schedule_created: {
    label: 'Report scheduled',
    recordLabel: 'Report schedule',
    entityKind: 'record',
    verb: 'scheduled a report',
    changeKind: 'create',
    subjectKind: 'named',
  },
  report_shared: {
    label: 'Report shared',
    recordLabel: 'Report',
    entityKind: 'record',
    verb: 'shared a report',
    changeKind: 'create',
    subjectKind: 'named',
  },
  report_favorite_added: {
    label: 'Report added to favorites',
    recordLabel: 'Report',
    entityKind: 'record',
    verb: 'added a report to favorites',
    changeKind: 'create',
    subjectKind: 'named',
  },
  report_favorite_removed: {
    label: 'Report removed from favorites',
    recordLabel: 'Report',
    entityKind: 'record',
    verb: 'removed a report from favorites',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  salary_structure_created: {
    label: 'Salary structure created',
    recordLabel: 'Salary structure',
    entityKind: 'record',
    verb: 'created a salary structure',
    changeKind: 'create',
    subjectKind: 'named',
  },
  salary_structure_updated: {
    label: 'Salary structure updated',
    recordLabel: 'Salary structure',
    entityKind: 'record',
    verb: 'updated a salary structure',
    changeKind: 'update',
    subjectKind: 'named',
  },
  salary_structure_deactivated: {
    label: 'Salary structure deactivated',
    recordLabel: 'Salary structure',
    entityKind: 'record',
    verb: 'deactivated a salary structure',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  salary_structure_deleted: {
    label: 'Salary structure permanently deleted',
    recordLabel: 'Salary structure',
    entityKind: 'record',
    verb: 'permanently deleted a salary structure',
    changeKind: 'delete',
    subjectKind: 'named',
  },
  staff_document_deleted: {
    label: 'Staff document deleted',
    recordLabel: 'Staff document',
    entityKind: 'staff',
    verb: 'deleted a staff document',
    changeKind: 'delete',
  },
  workflow_created: {
    label: 'Approval workflow created',
    recordLabel: 'Approval workflow',
    entityKind: 'record',
    verb: 'created an approval workflow',
    changeKind: 'create',
    subjectKind: 'named',
  },
  workflow_step_added: {
    label: 'Approval step added',
    recordLabel: 'Approval workflow step',
    entityKind: 'record',
    verb: 'added an approval step',
    changeKind: 'create',
    subjectKind: 'named',
  },
};

const legacyLoanApplicationCreated: AuditEventDefinition = {
  label: 'Loan application created',
  recordLabel: 'Loan application',
  entityKind: 'loan_application',
  verb: 'created a loan application',
  changeKind: 'create',
  subjectKind: 'named',
};

const readObject = (value: unknown): Record<string, any> => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, any>;
  }
  if (typeof value !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, any>)
      : {};
  } catch {
    return {};
  }
};

const getSnapshot = (
  log: AuditLogForPresentation,
  definition?: AuditEventDefinition,
) => {
  const first =
    definition?.changeKind === 'delete' ? log.old_values : log.new_values;
  const second =
    definition?.changeKind === 'delete' ? log.new_values : log.old_values;
  return { ...readObject(second), ...readObject(first) };
};

const getSubjectLabel = (
  log: AuditLogForPresentation,
  definition: AuditEventDefinition,
): string => {
  const snapshot = getSnapshot(log, definition);
  const firstLast = [
    snapshot.first_name,
    snapshot.middle_name,
    snapshot.last_name,
  ]
    .filter((part) => typeof part === 'string' && part.trim())
    .join(' ')
    .trim();

  if (definition.subjectKind === 'staff') {
    return String(
      snapshot.staff_name || snapshot.full_name || firstLast || '',
    ).trim();
  }
  if (definition.subjectKind === 'cooperative') {
    return String(snapshot.cooperative_name || snapshot.name || '').trim();
  }
  if (definition.subjectKind === 'membership') {
    const staffName = String(
      snapshot.staff_name || snapshot.full_name || firstLast || '',
    ).trim();
    const cooperativeName = String(snapshot.cooperative_name || '').trim();
    return staffName && cooperativeName
      ? `${staffName} in ${cooperativeName}`
      : staffName || cooperativeName;
  }
  if (definition.subjectKind === 'user') {
    return String(
      snapshot.full_name || snapshot.name || snapshot.email || '',
    ).trim();
  }
  if (definition.subjectKind === 'deduction') {
    const code = String(snapshot.code || snapshot.deduction_code || '').trim();
    const name = String(snapshot.name || snapshot.deduction_name || '').trim();
    return code && name ? `${code} — ${name}` : code || name;
  }
  if (definition.subjectKind === 'staff_deduction') {
    const staffName = String(
      snapshot.staff_name || snapshot.full_name || firstLast || '',
    ).trim();
    const code = String(snapshot.deduction_code || '').trim();
    const name = String(snapshot.deduction_name || '').trim();
    const deduction = code && name ? `${code} — ${name}` : code || name;
    return staffName && deduction
      ? `${deduction} for ${staffName}`
      : deduction || staffName;
  }
  if (definition.subjectKind === 'named') {
    return String(
      snapshot.application_number ||
        snapshot.reference_number ||
        snapshot.batch_number ||
        snapshot.name ||
        snapshot.title ||
        snapshot.code ||
        '',
    ).trim();
  }
  return '';
};

const getActor = (log: AuditLogForPresentation) => {
  const eventType = String(log.event_type || '').toLowerCase();
  if (
    eventType === 'external_deduction_created' ||
    eventType === 'external_deduction_cancelled'
  ) {
    const actor = readObject(readObject(log.new_values).audit_actor);
    const name = String(actor.name || '').trim();
    return name ? `Integration ${name}` : 'An external integration';
  }
  return String(log.user_name || log.user_email || log.user_id || 'A user').trim() ||
    'A user';
};

const formatExplicitPresentation = (
  log: AuditLogForPresentation,
  definition: AuditEventDefinition,
  timeLabel: string,
  certainty: 'explicit' | 'verified_legacy',
): AuditEventPresentation => {
  const subjectLabel = getSubjectLabel(log, definition);
  const target =
    subjectLabel && definition.subjectPrefix
      ? ` ${definition.subjectPrefix} ${subjectLabel}`
      : subjectLabel
        ? `: ${subjectLabel}`
        : '';
  const time = timeLabel ? ` at ${timeLabel}` : '';
  return {
    actionLabel:
      certainty === 'explicit'
        ? definition.label
        : `${definition.label} (legacy)`,
    recordLabel: definition.recordLabel,
    entityKind: definition.entityKind,
    subjectLabel,
    summary: `${getActor(log)} ${definition.verb}${target}${time}.`,
    detail:
      certainty === 'verified_legacy'
        ? 'Legacy entry — the recorded action and details confirm the event.'
        : subjectLabel
          ? `${definition.subjectPrefix ? `${definition.subjectPrefix} ` : ''}${subjectLabel}`
          : definition.recordLabel,
    certainty,
    changeKind: definition.changeKind,
  };
};

const getVerifiedLegacyDefinition = (
  log: AuditLogForPresentation,
): AuditEventDefinition | null => {
  const description = String(log.description || '').trim();
  const oldSnapshot = readObject(log.old_values);
  const newSnapshot = readObject(log.new_values);
  const normalizeSnapshotValue = (value: any): any => {
    if (Array.isArray(value)) return value.map(normalizeSnapshotValue);
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, normalizeSnapshotValue(value[key])]),
      );
    }
    return value;
  };
  const snapshotsEqual = (left: unknown, right: unknown) =>
    JSON.stringify(normalizeSnapshotValue(left)) ===
    JSON.stringify(normalizeSnapshotValue(right));
  const getChangedKeys = (
    before: Record<string, any>,
    after: Record<string, any>,
    ignoredKeys: string[] = [],
  ) =>
    [
      ...new Set([...Object.keys(before), ...Object.keys(after)]),
    ].filter(
      (key) =>
        !ignoredKeys.includes(key) && !snapshotsEqual(before[key], after[key]),
    );

  if (
    String(log.action || '').toLowerCase() === 'login' &&
    String(log.entity || '').toLowerCase() === 'user' &&
    description === 'User logged in' &&
    Boolean(log.user_id) &&
    log.user_id === log.entity_id
  ) {
    return eventDefinitions.user_logged_in;
  }

  const changedTaxConfigKeys = getChangedKeys(oldSnapshot, newSnapshot);
  const taxConfigKeys = [
    'include_staff_adjustments_in_pension_base',
    'include_staff_adjustments_in_nhia_base',
    'include_staff_adjustments_in_nhf_base',
    'tax_brackets',
  ];
  const hasTaxConfigData = (values: Record<string, any>) =>
    taxConfigKeys.some((key) => values[key] !== undefined);
  if (
    String(log.action || '').toLowerCase() === 'update' &&
    String(log.entity || '').toLowerCase() === 'system_settings' &&
    log.entity_id === 'tax_configuration' &&
    description === 'Updated tax configuration' &&
    Object.keys(oldSnapshot).length > 0 &&
    Object.keys(newSnapshot).length > 0 &&
    hasTaxConfigData(oldSnapshot) &&
    hasTaxConfigData(newSnapshot) &&
    changedTaxConfigKeys.length > 0 &&
    changedTaxConfigKeys.every((key) => taxConfigKeys.includes(key))
  ) {
    return eventDefinitions.tax_configuration_updated;
  }

  const match = description
    .match(/^(POST|PATCH|PUT)\s+(\S+)/i);
  if (!match) return null;

  const method = match[1].toUpperCase();
  const pathname = match[2].split('?')[0].replace(/\/+$/, '');
  const snapshot = {
    ...oldSnapshot,
    ...newSnapshot,
  };
  const hasLoanApplicationData = (values: Record<string, any>) => [
    'application_number',
    'reference_number',
    'loan_type_id',
    'amount_requested',
  ].some((key) => values[key] !== undefined && values[key] !== null);
  const hasGlobalDeductionIdentity =
    typeof newSnapshot.code === 'string' &&
    Boolean(newSnapshot.code.trim()) &&
    typeof newSnapshot.name === 'string' &&
    Boolean(newSnapshot.name.trim());
  const isStoredNumber = (value: unknown) =>
    (typeof value === 'number' ||
      (typeof value === 'string' && Boolean(value.trim()))) &&
    Number.isFinite(Number(value));
  const hasPayrollGenerationResult =
    newSnapshot.total_staff !== undefined &&
    newSnapshot.total_staff !== null &&
    isStoredNumber(newSnapshot.total_staff) &&
    ['total_gross', 'total_deductions', 'total_net'].every((key) =>
      isStoredNumber(newSnapshot[key]),
    );
  const hasDeductionValue =
    isStoredNumber(newSnapshot.amount) ||
    isStoredNumber(newSnapshot.percentage);
  const hasStaffDeductionResult =
    Boolean(newSnapshot.staff_id) &&
    (Boolean(newSnapshot.deduction_id) ||
      (Boolean(newSnapshot.deduction_code) &&
        Boolean(newSnapshot.deduction_name))) &&
    hasDeductionValue;
  const hasCooperativeMembershipData = (values: Record<string, any>) =>
    Boolean(values.staff_id && values.cooperative_id) &&
    [
      'member_number',
      'monthly_contribution',
      'join_date',
      'shares_owned',
      'registration_fee_amount',
      'annual_subscription_amount',
    ].some((key) => values[key] !== undefined && values[key] !== null);
  const applicationApprovalRoute = pathname.match(
    /\/loans\/applications\/([^/]+)\/(approve|reject)$/,
  );
  const globalDeductionUpdateRoute = pathname.match(
    /\/deductions\/global\/([^/]+)$/,
  );
  const payrollLinesGenerationRoute = pathname.match(
    /\/payroll\/batches\/([^/]+)\/generate-lines$/,
  );
  const settingsUpdateRoute =
    method === 'PUT' && /(?:^|\/)api\/v\d+\/settings$/.test(pathname);
  const staffDeductionCreationRoute =
    method === 'POST' && /\/deductions\/staff$/.test(pathname);
  const isCooperativeMembershipRoute =
    method === 'POST' && /\/cooperatives\/members$/.test(pathname);
  const cooperativeMembershipUpdateRoute = pathname.match(
    /\/cooperatives\/members\/([^/]+)$/,
  );
  const changedSettingsKeys = getChangedKeys(
    oldSnapshot,
    newSnapshot,
    ['created_at', 'updated_at'],
  );
  const hasSettingsBeforeAndAfter =
    Object.keys(oldSnapshot).some(
      (key) => key !== 'created_at' && key !== 'updated_at',
    ) &&
    Object.keys(newSnapshot).some(
      (key) => key !== 'created_at' && key !== 'updated_at',
    );

  if (
    settingsUpdateRoute &&
    String(log.action || '').toLowerCase() === 'update' &&
    String(log.entity || '').toLowerCase() === 'settings' &&
    Array.isArray(oldSnapshot.approval_workflow) &&
    Array.isArray(newSnapshot.approval_workflow) &&
    changedSettingsKeys.length === 1 &&
    changedSettingsKeys[0] === 'approval_workflow'
  ) {
    return eventDefinitions.approval_workflow_updated;
  }

  if (
    settingsUpdateRoute &&
    String(log.action || '').toLowerCase() === 'update' &&
    String(log.entity || '').toLowerCase() === 'settings' &&
    hasSettingsBeforeAndAfter &&
    changedSettingsKeys.length > 0
  ) {
    return eventDefinitions.system_settings_updated;
  }

  if (
    staffDeductionCreationRoute &&
    String(log.action || '').toLowerCase() === 'create' &&
    newSnapshot.id === log.entity_id &&
    hasStaffDeductionResult
  ) {
    return eventDefinitions.staff_deduction_created;
  }

  if (
    method === 'POST' &&
    payrollLinesGenerationRoute &&
    String(log.action || '').toLowerCase() === 'create' &&
    payrollLinesGenerationRoute[1] === log.entity_id &&
    newSnapshot.batch_id === payrollLinesGenerationRoute[1] &&
    hasPayrollGenerationResult
  ) {
    return eventDefinitions.payroll_lines_generated;
  }

  if (
    method === 'PATCH' &&
    String(log.action || '').toLowerCase() === 'update' &&
    globalDeductionUpdateRoute &&
    globalDeductionUpdateRoute[1] === log.entity_id &&
    hasGlobalDeductionIdentity
  ) {
    return eventDefinitions.global_deduction_updated;
  }

  if (
    isCooperativeMembershipRoute &&
    hasCooperativeMembershipData(newSnapshot) &&
    (newSnapshot.id || log.entity_id)
  ) {
    return eventDefinitions.cooperative_membership_created;
  }

  if (
    method === 'PUT' &&
    cooperativeMembershipUpdateRoute &&
    cooperativeMembershipUpdateRoute[1] === log.entity_id &&
    Boolean(snapshot.staff_id && snapshot.cooperative_id)
  ) {
    const oldStatus = String(oldSnapshot.status || '').toLowerCase();
    const newStatus = String(newSnapshot.status || '').toLowerCase();
    if (oldStatus !== newStatus) {
      if (newStatus === 'suspended')
        return eventDefinitions.cooperative_membership_suspended;
      if (newStatus === 'active' && oldStatus) {
        return eventDefinitions.cooperative_membership_reactivated;
      }
      if (newStatus === 'inactive')
        return eventDefinitions.cooperative_membership_removed;
    }
  }

  if (
    method === 'POST' &&
    /\/loans\/applications$/.test(pathname) &&
    hasLoanApplicationData(newSnapshot) &&
    (newSnapshot.id || log.entity_id)
  ) {
    return legacyLoanApplicationCreated;
  }

  if (
    method === 'PATCH' &&
    applicationApprovalRoute &&
    applicationApprovalRoute[1] === log.entity_id &&
    hasLoanApplicationData(snapshot) &&
    String(newSnapshot.status || '').toLowerCase() ===
      (applicationApprovalRoute[2] === 'approve' ? 'approved' : 'rejected')
  ) {
    return applicationApprovalRoute[2] === 'approve'
      ? eventDefinitions.loan_application_approved
      : eventDefinitions.loan_application_rejected;
  }

  return null;
};

const isLegacySettingsUpdateWithoutBeforeSnapshot = (
  log: AuditLogForPresentation,
) => {
  const match = String(log.description || '')
    .trim()
    .match(/^(PUT)\s+(\S+)/i);
  if (
    !match ||
    String(log.action || '').toLowerCase() !== 'update' ||
    String(log.entity || '').toLowerCase() !== 'settings' ||
    !/(?:^|\/)api\/v\d+\/settings$/.test(
      match[2].split('?')[0].replace(/\/+$/, ''),
    )
  ) {
    return false;
  }

  const oldSnapshot = readObject(log.old_values);
  const newSnapshot = readObject(log.new_values);
  const hasBeforeSnapshot = Object.keys(oldSnapshot).some(
    (key) => key !== 'created_at' && key !== 'updated_at',
  );
  const hasAfterSnapshot = Object.keys(newSnapshot).some(
    (key) => key !== 'created_at' && key !== 'updated_at',
  );
  return !hasBeforeSnapshot && hasAfterSnapshot;
};

export const getAuditEventPresentation = (
  log: AuditLogForPresentation,
  timeLabel = '',
): AuditEventPresentation => {
  const eventType = String(log.event_type || '')
    .trim()
    .toLowerCase();
  if (eventType) {
    const definition = eventDefinitions[eventType];
    if (definition)
      return formatExplicitPresentation(log, definition, timeLabel, 'explicit');
    return {
      actionLabel: 'Unrecognized event',
      recordLabel: 'Audit entry',
      entityKind: 'record',
      subjectLabel: '',
      summary:
        'This event type is not recognized by this version of the audit interface.',
      detail: 'Check the original audit data below.',
      certainty: 'unrecognized',
      changeKind: 'unknown',
    };
  }

  const verifiedLegacyDefinition = getVerifiedLegacyDefinition(log);
  if (verifiedLegacyDefinition) {
    return formatExplicitPresentation(
      log,
      verifiedLegacyDefinition,
      timeLabel,
      'verified_legacy',
    );
  }

  if (isLegacySettingsUpdateWithoutBeforeSnapshot(log)) {
    return {
      actionLabel: 'System settings update (legacy)',
      recordLabel: 'System settings',
      entityKind: 'record',
      subjectLabel: '',
      summary: `${getActor(log)} submitted a system settings update; exact changed fields were not recorded.`,
      detail:
        'Legacy entry — the settings route and after-snapshot were recorded, but no before-snapshot or event type was stored.',
      certainty: 'legacy_uncertain',
      changeKind: 'update',
    };
  }

  return {
    actionLabel: 'Unclassified / uncertain',
    recordLabel: 'Unclassified audit entry',
    entityKind: 'record',
    subjectLabel: '',
    summary: 'This audit entry does not establish exactly what happened.',
    detail:
      'Exact event uncertain. Original details are retained below.',
    certainty: 'legacy_uncertain',
    changeKind: 'unknown',
  };
};
