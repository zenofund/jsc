import { Controller, Get, Post, Body, Param, UseGuards, Request } from '@nestjs/common';
import { WorkflowService } from './workflow.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipAudit } from '../../common/decorators/skip-audit.decorator';
import { AuditEvent } from '@common/decorators/audit-event.decorator';
import { AuditAction, AuditEventType } from '@modules/audit/dto/audit.dto';

@Controller('workflow')
@UseGuards(JwtAuthGuard, RolesGuard)
export class WorkflowController {
  constructor(private readonly workflowService: WorkflowService) {}

  @Post('workflows')
  @AuditEvent({
    type: AuditEventType.WORKFLOW_CREATED,
    action: AuditAction.CREATE,
    entity: 'approval_workflow',
  })
  @Roles('policy_admin')
  createWorkflow(@Body() createWorkflowDto: any) {
    return this.workflowService.createWorkflow(createWorkflowDto);
  }

  @Post('steps')
  @AuditEvent({
    type: AuditEventType.WORKFLOW_STEP_ADDED,
    action: AuditAction.CREATE,
    entity: 'approval_workflow_step',
  })
  @Roles('policy_admin')
  addStep(@Body() createStepDto: any) {
    return this.workflowService.addStep(createStepDto);
  }

  @Get('approvals')
  getMyApprovals(@Request() req) {
    return this.workflowService.getApprovalsForUser(req.user.id, req.user.role);
  }

  @Post('approvals/:id/process')
  @SkipAudit()
  processApproval(
    @Param('id') id: string,
    @Body() body: { action: 'approve' | 'reject' | 'return'; comments?: string },
    @Request() req,
  ) {
    return this.workflowService.processApproval(id, req.user.id, body.action, body.comments);
  }
}
