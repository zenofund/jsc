import { Controller, Get, Param, Put, Post, Body, Request, Delete } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { DepartmentsService } from './departments.service';
import { AuditEvent } from '@common/decorators/audit-event.decorator';
import { AuditAction, AuditEventType } from '@modules/audit/dto/audit.dto';

@ApiTags('Departments')
@ApiBearerAuth()
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Post()
  @AuditEvent({
    type: AuditEventType.DEPARTMENT_CREATED,
    action: AuditAction.CREATE,
    entity: 'department',
  })
  @ApiOperation({ summary: 'Create department' })
  create(@Body() dto: any, @Request() req) {
    return this.departmentsService.create(dto, req.user?.userId);
  }

  @Get()
  @ApiOperation({ summary: 'Get all departments' })
  findAll() {
    return this.departmentsService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get department by ID' })
  findOne(@Param('id') id: string) {
    return this.departmentsService.findOne(id);
  }

  @Put(':id')
  @AuditEvent({
    type: AuditEventType.DEPARTMENT_UPDATED,
    action: AuditAction.UPDATE,
    entity: 'department',
  })
  @ApiOperation({ summary: 'Update department' })
  update(@Param('id') id: string, @Body() dto: any, @Request() req) {
    return this.departmentsService.update(id, dto, req.user?.userId);
  }

  @Delete(':id')
  @AuditEvent({
    type: AuditEventType.DEPARTMENT_DELETED,
    action: AuditAction.DELETE,
    entity: 'department',
  })
  @ApiOperation({ summary: 'Delete department' })
  remove(@Param('id') id: string, @Request() req) {
    return this.departmentsService.remove(id, req.user?.userId);
  }
}
