import { Controller, Get, Post, Put, Delete, Body, Param, Query, Request, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RolesGuard } from '@common/guards/roles.guard';
import { Roles } from '@common/decorators/roles.decorator';
import { BankService } from './bank.service';
import {
  CreateBankGroupDto,
  UpdateBankGroupDto,
  BulkAssignBankGroupDto,
  CreateBankAccountDto,
  UpdateBankAccountDto,
  CreatePaymentBatchDto,
  UpdatePaymentBatchDto,
  ProcessPaymentDto,
  ApprovePaymentDto,
  CreateBankStatementDto,
  ParseStatementDto,
  CreateReconciliationDto,
  ManualMatchDto,
  CreateExceptionDto,
  ResolveExceptionDto,
  EscalateExceptionDto,
} from './dto/bank.dto';
import { AuditEvent } from '@common/decorators/audit-event.decorator';
import { AuditAction, AuditEventType } from '@modules/audit/dto/audit.dto';

@ApiTags('E-Mandate')
@ApiBearerAuth()
@Controller('bank')
@UseGuards(RolesGuard)
export class BankController {
  constructor(private readonly bankService: BankService) {}

  @Get('supported-banks')
  @ApiOperation({ summary: 'Get list of supported banks' })
  getSupportedBanks() {
    return this.bankService.getSupportedBanks();
  }

  // ==================== BANK GROUPS ====================

  @Post('groups')
  @AuditEvent({
    type: AuditEventType.BANK_GROUP_CREATED,
    action: AuditAction.CREATE,
    entity: 'bank_group',
  })
  @Roles('policy_admin', 'payroll_manager')
  @ApiOperation({ summary: 'Create bank group' })
  createBankGroup(@Body() dto: CreateBankGroupDto, @Request() req) {
    return this.bankService.createBankGroup(dto, req.user.userId);
  }

  @Get('groups')
  @ApiOperation({ summary: 'Get all bank groups' })
  findAllBankGroups(
    @Query('is_active') isActive?: string,
    @Query('bank_code') bankCode?: string,
    @Query('bank_name') bankName?: string,
  ) {
    return this.bankService.findAllBankGroups({
      isActive: isActive === undefined ? undefined : isActive === 'true',
      bankCode,
      bankName,
    });
  }

  @Get('groups/staff-assignments')
  @Roles('policy_admin', 'payroll_manager')
  @ApiOperation({ summary: 'Get staff bank-group assignment list' })
  getBankGroupAssignableStaff() {
    return this.bankService.getBankGroupAssignableStaff();
  }

  @Post('groups/bulk-assign-staff')
  @AuditEvent({
    type: AuditEventType.BANK_GROUP_STAFF_ASSIGNED,
    action: AuditAction.PROCESS,
    entity: 'bank_group',
    captureSnapshots: false,
  })
  @Roles('policy_admin', 'payroll_manager')
  @ApiOperation({ summary: 'Bulk assign staff to a bank group' })
  bulkAssignStaffToBankGroup(@Body() dto: BulkAssignBankGroupDto, @Request() req) {
    return this.bankService.bulkAssignStaffToBankGroup(dto, req.user.userId);
  }

  @Get('groups/:id')
  @ApiOperation({ summary: 'Get bank group by ID' })
  findOneBankGroup(@Param('id') id: string) {
    return this.bankService.findOneBankGroup(id);
  }

  @Put('groups/:id')
  @AuditEvent({
    type: AuditEventType.BANK_GROUP_UPDATED,
    action: AuditAction.UPDATE,
    entity: 'bank_group',
  })
  @Roles('policy_admin', 'payroll_manager')
  @ApiOperation({ summary: 'Update bank group' })
  updateBankGroup(
    @Param('id') id: string,
    @Body() dto: UpdateBankGroupDto,
    @Request() req,
  ) {
    return this.bankService.updateBankGroup(id, dto, req.user.userId);
  }

  @Delete('groups/:id')
  @AuditEvent({
    type: AuditEventType.BANK_GROUP_DELETED,
    action: AuditAction.DELETE,
    entity: 'bank_group',
  })
  @Roles('policy_admin', 'payroll_manager')
  @ApiOperation({ summary: 'Delete bank group' })
  deleteBankGroup(@Param('id') id: string, @Request() req) {
    return this.bankService.deleteBankGroup(id, req.user.userId);
  }

  // ==================== BANK ACCOUNTS ====================

  @Post('accounts')
  @AuditEvent({
    type: AuditEventType.BANK_ACCOUNT_CREATED,
    action: AuditAction.CREATE,
    entity: 'bank_account',
    captureSnapshots: false,
  })
  @Roles('policy_admin')
  @ApiOperation({ summary: 'Create bank account' })
  createBankAccount(@Body() dto: CreateBankAccountDto, @Request() req) {
    return this.bankService.createBankAccount(dto, req.user.userId);
  }

  @Get('accounts')
  @ApiOperation({ summary: 'Get all bank accounts' })
  findAllBankAccounts(@Query('is_active') isActive?: string) {
    if (isActive === undefined) {
      return this.bankService.findAllBankAccounts();
    }
    return this.bankService.findAllBankAccounts(isActive === 'true');
  }

  @Get('accounts/:id')
  @ApiOperation({ summary: 'Get bank account by ID' })
  findOneBankAccount(@Param('id') id: string) {
    return this.bankService.findOneBankAccount(id);
  }

  @Put('accounts/:id')
  @AuditEvent({
    type: AuditEventType.BANK_ACCOUNT_UPDATED,
    action: AuditAction.UPDATE,
    entity: 'bank_account',
    captureSnapshots: false,
  })
  @Roles('policy_admin', 'payroll_manager')
  @ApiOperation({ summary: 'Update bank account' })
  updateBankAccount(
    @Param('id') id: string,
    @Body() dto: UpdateBankAccountDto,
    @Request() req,
  ) {
    return this.bankService.updateBankAccount(id, dto, req.user.userId);
  }

  @Delete('accounts/:id')
  @AuditEvent({
    type: AuditEventType.BANK_ACCOUNT_DELETED,
    action: AuditAction.DELETE,
    entity: 'bank_account',
    captureSnapshots: false,
  })
  @Roles('policy_admin', 'payroll_manager')
  @ApiOperation({ summary: 'Delete bank account' })
  deleteBankAccount(@Param('id') id: string, @Request() req) {
    return this.bankService.deleteBankAccount(id, req.user.userId);
  }

  // ==================== PAYMENT BATCHES ====================

  @Post('payment-batches')
  @AuditEvent({
    type: AuditEventType.BANK_PAYMENT_BATCH_CREATED,
    action: AuditAction.CREATE,
    entity: 'bank_payment_batch',
  })
  @ApiOperation({ summary: 'Create payment batch from payroll' })
  createPaymentBatch(@Body() dto: CreatePaymentBatchDto, @Request() req) {
    return this.bankService.createPaymentBatch(dto, req.user.userId);
  }

  @Get('payment-batches')
  @ApiOperation({ summary: 'Get all payment batches' })
  findAllPaymentBatches() {
    return this.bankService.findAllPaymentBatches();
  }

  @Get('payment-batches/:id')
  @ApiOperation({ summary: 'Get payment batch by ID' })
  findOnePaymentBatch(@Param('id') id: string) {
    return this.bankService.findOnePaymentBatch(id);
  }

  @Get('payment-batches/:id/transactions')
  @ApiOperation({ summary: 'Get transactions for payment batch' })
  getPaymentBatchTransactions(@Param('id') id: string) {
    return this.bankService.getPaymentBatchTransactions(id);
  }

  @Get('payment-batches/:id/epayment-preview')
  @ApiOperation({ summary: 'Get E-Mandate file data for an Excel-safe preview' })
  getEpaymentExcelPreview(@Param('id') id: string) {
    return this.bankService.getEpaymentExcelPreview(id);
  }

  @Put('payment-batches/:id/status')
  @AuditEvent({
    type: AuditEventType.BANK_PAYMENT_BATCH_STATUS_UPDATED,
    action: AuditAction.UPDATE,
    entity: 'bank_payment_batch',
  })
  @ApiOperation({ summary: 'Update payment batch status' })
  updatePaymentBatchStatus(
    @Param('id') id: string,
    @Body() dto: UpdatePaymentBatchDto,
    @Request() req,
  ) {
    return this.bankService.updatePaymentBatchStatus(id, dto, req.user.userId);
  }

  @Post('payment-batches/:id/generate-file')
  @AuditEvent({
    type: AuditEventType.BANK_PAYMENT_FILE_GENERATED,
    action: AuditAction.PROCESS,
    entity: 'bank_payment_batch',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Generate payment file' })
  generatePaymentFile(@Param('id') id: string, @Request() req) {
    return this.bankService.generatePaymentFile(id, req.user.userId);
  }

  @Post('payment-batches/:id/process')
  @AuditEvent({
    type: AuditEventType.BANK_PAYMENT_BATCH_PROCESSED,
    action: AuditAction.PROCESS,
    entity: 'bank_payment_batch',
    captureSnapshots: false,
  })
  @Roles('policy_admin', 'cashier')
  @ApiOperation({ summary: 'Process payment batch' })
  processPayment(
    @Param('id') id: string,
    @Body() dto: ProcessPaymentDto,
    @Request() req,
  ) {
    return this.bankService.processPayment(id, dto, req.user.userId);
  }

  @Post('payment-batches/:id/approve')
  @AuditEvent({
    type: AuditEventType.BANK_PAYMENT_BATCH_APPROVED,
    action: AuditAction.APPROVE,
    entity: 'bank_payment_batch',
  })
  @ApiOperation({ summary: 'Approve payment batch' })
  approvePaymentBatch(
    @Param('id') id: string,
    @Body() dto: ApprovePaymentDto,
    @Request() req,
  ) {
    return this.bankService.approvePaymentBatch(id, dto, req.user.userId);
  }

  @Post('payment-batches/:id/execute')
  @AuditEvent({
    type: AuditEventType.BANK_PAYMENT_BATCH_EXECUTED,
    action: AuditAction.PROCESS,
    entity: 'bank_payment_batch',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Execute payment batch' })
  executePaymentBatch(@Param('id') id: string, @Body() body: { reference: string }, @Request() req) {
    return this.bankService.executePaymentBatch(id, body.reference, req.user.userId);
  }

  @Post('payment-batches/:id/confirm')
  @AuditEvent({
    type: AuditEventType.BANK_PAYMENT_BATCH_CONFIRMED,
    action: AuditAction.PROCESS,
    entity: 'bank_payment_batch',
  })
  @ApiOperation({ summary: 'Confirm payment batch completion' })
  confirmPaymentBatch(@Param('id') id: string, @Request() req) {
    return this.bankService.confirmPaymentBatch(id, req.user.userId);
  }

  @Post('transactions/:id/retry')
  @AuditEvent({
    type: AuditEventType.BANK_TRANSACTION_RETRY_REQUESTED,
    action: AuditAction.PROCESS,
    entity: 'bank_transaction',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Retry failed transaction' })
  retryFailedTransaction(@Param('id') id: string, @Request() req) {
    return this.bankService.retryFailedTransaction(id, req.user.userId);
  }

  // ==================== BANK STATEMENTS ====================

  @Post('statements')
  @AuditEvent({
    type: AuditEventType.BANK_STATEMENT_UPLOADED,
    action: AuditAction.CREATE,
    entity: 'bank_statement',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Upload bank statement' })
  uploadBankStatement(@Body() dto: CreateBankStatementDto, @Request() req) {
    return this.bankService.uploadBankStatement(dto, req.user.userId);
  }

  @Get('statements')
  @ApiOperation({ summary: 'Get all bank statements' })
  findAllBankStatements() {
    return this.bankService.findAllBankStatements();
  }

  @Get('statements/:id')
  @ApiOperation({ summary: 'Get bank statement by ID' })
  findOneBankStatement(@Param('id') id: string) {
    return this.bankService.findOneBankStatement(id);
  }

  @Get('statements/:id/lines')
  @ApiOperation({ summary: 'Get bank statement lines' })
  getStatementLines(@Param('id') id: string) {
    return this.bankService.getStatementLines(id);
  }

  @Post('statements/:id/parse')
  @AuditEvent({
    type: AuditEventType.BANK_STATEMENT_PARSED,
    action: AuditAction.PROCESS,
    entity: 'bank_statement',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Parse bank statement CSV' })
  parseStatement(
    @Param('id') id: string,
    @Body() dto: ParseStatementDto,
    @Request() req,
  ) {
    return this.bankService.parseStatement(id, dto, req.user.userId);
  }

  // ==================== RECONCILIATION ====================

  @Post('reconciliations')
  @AuditEvent({
    type: AuditEventType.BANK_RECONCILIATION_CREATED,
    action: AuditAction.CREATE,
    entity: 'bank_reconciliation',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Create reconciliation' })
  createReconciliation(@Body() dto: CreateReconciliationDto, @Request() req) {
    return this.bankService.createReconciliation(dto, req.user.userId);
  }

  @Get('reconciliations')
  @ApiOperation({ summary: 'Get all reconciliations' })
  findAllReconciliations() {
    return this.bankService.findAllReconciliations();
  }

  @Get('reconciliations/:id')
  @ApiOperation({ summary: 'Get reconciliation by ID' })
  findOneReconciliation(@Param('id') id: string) {
    return this.bankService.findOneReconciliation(id);
  }

  @Post('reconciliations/:id/auto-match')
  @AuditEvent({
    type: AuditEventType.BANK_RECONCILIATION_AUTO_MATCHED,
    action: AuditAction.PROCESS,
    entity: 'bank_reconciliation',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Auto-match transactions' })
  autoMatchTransactions(@Param('id') id: string, @Request() req) {
    return this.bankService.autoMatchTransactions(id, req.user.userId);
  }

  @Post('reconciliations/manual-match')
  @AuditEvent({
    type: AuditEventType.BANK_TRANSACTION_MATCHED,
    action: AuditAction.PROCESS,
    entity: 'bank_reconciliation',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Manually match transaction' })
  manualMatchTransaction(@Body() dto: ManualMatchDto, @Request() req) {
    return this.bankService.manualMatchTransaction(dto, req.user.userId);
  }

  // ==================== EXCEPTIONS ====================

  @Post('exceptions')
  @AuditEvent({
    type: AuditEventType.BANK_EXCEPTION_CREATED,
    action: AuditAction.CREATE,
    entity: 'bank_exception',
  })
  @ApiOperation({ summary: 'Create payment exception' })
  createException(@Body() dto: CreateExceptionDto, @Request() req) {
    return this.bankService.createException(dto, req.user.userId);
  }

  @Get('exceptions')
  @ApiOperation({ summary: 'Get all exceptions' })
  findAllExceptions() {
    return this.bankService.findAllExceptions();
  }

  @Get('exceptions/:id')
  @ApiOperation({ summary: 'Get exception by ID' })
  findOneException(@Param('id') id: string) {
    return this.bankService.findOneException(id);
  }

  @Put('exceptions/:id/resolve')
  @AuditEvent({
    type: AuditEventType.BANK_EXCEPTION_RESOLVED,
    action: AuditAction.PROCESS,
    entity: 'bank_exception',
  })
  @ApiOperation({ summary: 'Resolve exception' })
  resolveException(
    @Param('id') id: string,
    @Body() dto: ResolveExceptionDto,
    @Request() req,
  ) {
    return this.bankService.resolveException(id, dto, req.user.userId);
  }

  @Put('exceptions/:id/escalate')
  @AuditEvent({
    type: AuditEventType.BANK_EXCEPTION_ESCALATED,
    action: AuditAction.PROCESS,
    entity: 'bank_exception',
  })
  @ApiOperation({ summary: 'Escalate exception' })
  escalateException(
    @Param('id') id: string,
    @Body() dto: EscalateExceptionDto,
    @Request() req,
  ) {
    return this.bankService.escalateException(id, dto, req.user.userId);
  }

  // ==================== STATISTICS ====================

  @Get('stats/dashboard')
  @ApiOperation({ summary: 'Get payment statistics dashboard' })
  getDashboardStats() {
    return this.bankService.getDashboardStats();
  }
}
