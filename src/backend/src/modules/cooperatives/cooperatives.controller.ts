import { Controller, Get, Post, Put, Delete, Body, Param, Query, Request, BadRequestException, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CooperativesService } from './cooperatives.service';
import { RolesGuard } from '@common/guards/roles.guard';
import { FeatureToggleGuard } from '@common/guards/feature-toggle.guard';
import { Roles } from '@common/decorators/roles.decorator';
import { RequireFeature } from '@common/decorators/require-feature.decorator';
import { NoAdminBypass } from '@common/decorators/no-admin-bypass.decorator';
import { CreateCooperativeDto } from './dto/create-cooperative.dto';
import { AddCooperativeMemberDto } from './dto/add-member.dto';
import { RecordContributionDto } from './dto/record-contribution.dto';
import { CooperativeMigrationImportDto } from './dto/migration-import.dto';
import { SkipAudit } from '../../common/decorators/skip-audit.decorator';
import { AuditEvent } from '@common/decorators/audit-event.decorator';
import { AuditAction, AuditEventType } from '@modules/audit/dto/audit.dto';

@ApiTags('Cooperatives')
@ApiBearerAuth()
@Controller('cooperatives')
@UseGuards(RolesGuard, FeatureToggleGuard)
@Roles('coop_manager')
@NoAdminBypass()
@RequireFeature('cooperative_management')
export class CooperativesController {
  constructor(private readonly cooperativesService: CooperativesService) {}

  // ==================== COOPERATIVES ====================

  @Post()
  @SkipAudit()
  @ApiOperation({ summary: 'Create a new cooperative' })
  createCooperative(@Body() dto: CreateCooperativeDto, @Request() req) {
    return this.cooperativesService.createCooperative(dto, req.user.userId);
  }

  @Get()
  @ApiOperation({ summary: 'Get all cooperatives' })
  findAllCooperatives(@Query('status') status?: string) {
    return this.cooperativesService.findAllCooperatives(status);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get cooperative stats' })
  getCooperativeStats() {
    return this.cooperativesService.getCooperativeStats();
  }

  @Post('migration/import')
  @AuditEvent({
    type: AuditEventType.COOPERATIVE_MIGRATION_IMPORTED,
    action: AuditAction.PROCESS,
    entity: 'cooperative_import',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Batch import cooperative migration data' })
  importMigrationData(@Body() dto: CooperativeMigrationImportDto, @Request() req) {
    return this.cooperativesService.importMigrationData(dto, req.user.userId);
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Get single cooperative stats' })
  getCooperativeStatsById(@Param('id') id: string) {
    return this.cooperativesService.getCooperativeStatsById(id);
  }

  @Get('members')
  @ApiOperation({ summary: 'Get all cooperative members' })
  getAllMembers(
    @Query('staff_id') staffId?: string,
    @Query('cooperative_id') cooperativeId?: string,
    @Query('status') status?: string,
  ) {
    return this.cooperativesService.getAllMembers({ staffId, cooperativeId, status });
  }

  @Get('staff/:staffId/memberships')
  @ApiOperation({ summary: 'Get staff cooperative memberships' })
  getStaffCooperatives(@Param('staffId') staffId: string) {
    return this.cooperativesService.getStaffCooperatives(staffId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get cooperative by ID' })
  findOneCooperative(@Param('id') id: string) {
    return this.cooperativesService.findOneCooperative(id);
  }

  @Put(':id')
  @SkipAudit()
  @ApiOperation({ summary: 'Update cooperative' })
  updateCooperative(@Param('id') id: string, @Body() dto: Partial<CreateCooperativeDto>, @Request() req) {
    return this.cooperativesService.updateCooperative(id, dto, req.user.userId);
  }

  @Delete(':id')
  @AuditEvent({
    type: AuditEventType.COOPERATIVE_DELETED,
    action: AuditAction.DELETE,
    entity: 'cooperative',
  })
  @ApiOperation({ summary: 'Delete cooperative' })
  deleteCooperative(@Param('id') id: string) {
    return this.cooperativesService.deleteCooperative(id);
  }

  // ==================== MEMBERS ====================

  @Post('members')
  @SkipAudit()
  @ApiOperation({ summary: 'Add member to cooperative' })
  addMember(@Body() dto: AddCooperativeMemberDto, @Request() req) {
    return this.cooperativesService.addMember(dto, req.user.userId);
  }

  @Get(':cooperativeId/members')
  @ApiOperation({ summary: 'Get all members of a cooperative' })
  getCooperativeMembers(
    @Param('cooperativeId') cooperativeId: string,
    @Query('status') status?: string,
  ) {
    return this.cooperativesService.getCooperativeMembers(cooperativeId, status);
  }

  @Delete(':cooperativeId/members/:staffId')
  @SkipAudit()
  @ApiOperation({ summary: 'Remove member from cooperative' })
  removeMember(
    @Param('cooperativeId') cooperativeId: string,
    @Param('staffId') staffId: string,
    @Request() req,
  ) {
    return this.cooperativesService.removeMember(cooperativeId, staffId, req.user.userId);
  }

  // ==================== CONTRIBUTIONS ====================

  @Post('contributions')
  @AuditEvent({
    type: AuditEventType.COOPERATIVE_CONTRIBUTION_RECORDED,
    action: AuditAction.PROCESS,
    entity: 'cooperative_contribution',
  })
  @ApiOperation({ summary: 'Record a contribution' })
  recordContribution(@Body() dto: RecordContributionDto, @Request() req) {
    return this.cooperativesService.recordContribution(dto, req.user.userId);
  }

  @Get('contributions/all')
  @ApiOperation({ summary: 'Get all contributions with optional filters' })
  getAllContributions(
    @Query('cooperative_id') cooperativeId?: string,
    @Query('member_id') memberId?: string,
    @Query('staff_id') staffId?: string,
    @Query('contribution_month') contributionMonth?: string
  ) {
    return this.cooperativesService.getAllContributions({
      cooperative_id: cooperativeId,
      member_id: memberId,
      staff_id: staffId,
      contribution_month: contributionMonth
    });
  }

  @Delete('contributions/:id')
  @AuditEvent({
    type: AuditEventType.COOPERATIVE_CONTRIBUTION_DELETED,
    action: AuditAction.DELETE,
    entity: 'cooperative_contribution',
  })
  @ApiOperation({ summary: 'Delete contribution' })
  deleteContribution(@Param('id') id: string, @Request() req) {
    return this.cooperativesService.deleteContribution(id, req.user.userId);
  }

  @Get(':cooperativeId/contributions')
  @ApiOperation({ summary: 'Get contributions for a cooperative' })
  getCooperativeContributions(
    @Param('cooperativeId') cooperativeId: string,
    @Query('month') month?: string,
  ) {
    return this.cooperativesService.getCooperativeContributions(cooperativeId, month);
  }

  @Get('members/:memberId/contributions')
  @ApiOperation({ summary: 'Get member contribution history' })
  getMemberContributions(@Param('memberId') memberId: string) {
    return this.cooperativesService.getMemberContributions(memberId);
  }

  @Get('members/:memberId/statement')
  @ApiOperation({ summary: 'Get member statement' })
  getMemberStatement(@Param('memberId') memberId: string) {
    return this.cooperativesService.getMemberStatement(memberId);
  }

  @Post('withdrawals')
  @AuditEvent({
    type: AuditEventType.COOPERATIVE_WITHDRAWAL_PROCESSED,
    action: AuditAction.PROCESS,
    entity: 'cooperative_contribution',
  })
  @ApiOperation({ summary: 'Process withdrawal' })
  withdraw(@Body() dto: { memberId: string; amount: number; reason?: string }, @Request() req) {
    return this.cooperativesService.withdraw(dto, req.user.userId);
  }

  @Post(':id/dividends')
  @AuditEvent({
    type: AuditEventType.COOPERATIVE_DIVIDENDS_DISTRIBUTED,
    action: AuditAction.PROCESS,
    entity: 'cooperative',
    captureSnapshots: false,
  })
  @ApiOperation({ summary: 'Distribute dividends' })
  distributeDividends(@Param('id') id: string, @Body() dto: { totalAmount: number }, @Request() req) {
    return this.cooperativesService.distributeDividends(id, dto.totalAmount, req.user.userId);
  }

  @Get('members/:id')
  @ApiOperation({ summary: 'Get member by ID' })
  getMemberById(@Param('id') id: string) {
    return this.cooperativesService.getMemberById(id);
  }

  @Put('members/:id')
  @SkipAudit()
  @ApiOperation({ summary: 'Update member details' })
  updateMember(
    @Param('id') id: string,
    @Body() dto: Partial<AddCooperativeMemberDto> & { status?: string, suspension_reason?: string },
    @Request() req,
  ) {
    return this.cooperativesService.updateMember(id, dto, req.user.userId);
  }

  @Delete('members/:id')
  @AuditEvent({
    type: AuditEventType.COOPERATIVE_MEMBERSHIP_REMOVED,
    action: AuditAction.DELETE,
    entity: 'cooperative_member',
  })
  @ApiOperation({ summary: 'Delete member' })
  deleteMember(@Param('id') id: string) {
    return this.cooperativesService.deleteMember(id);
  }
}
