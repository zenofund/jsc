import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DatabaseService } from '@common/database/database.service';
import { Roles } from '@common/decorators/roles.decorator';
import { RolesGuard } from '@common/guards/roles.guard';

@ApiTags('Email')
@Controller('email')
@UseGuards(RolesGuard)
@ApiBearerAuth()
export class EmailController {
  constructor(private readonly databaseService: DatabaseService) {}

  @Get('logs')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Get email logs (Admin only)' })
  @ApiResponse({ status: 200, description: 'Email logs retrieved' })
  async getEmailLogs() {
    return this.databaseService.query(
      `SELECT id, recipient_email, recipient_name, subject, template_type, status,
              error_message, sent_at, created_at
       FROM email_logs
       ORDER BY created_at DESC
       LIMIT 100`,
    );
  }

  @Get('logs/stats')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Get email statistics (Admin only)' })
  @ApiResponse({ status: 200, description: 'Email statistics retrieved' })
  async getEmailStats() {
    const stats = await this.databaseService.queryOne(
      `SELECT
        COUNT(*) as total_emails,
        COUNT(CASE WHEN status = 'sent' THEN 1 END) as sent_count,
        COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed_count,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) as pending_count,
        COUNT(CASE WHEN created_at > NOW() - INTERVAL '24 hours' THEN 1 END) as last_24h_count,
        COUNT(CASE WHEN created_at > NOW() - INTERVAL '7 days' THEN 1 END) as last_7d_count
       FROM email_logs`,
    );
    const byTemplate = await this.databaseService.query(
      `SELECT template_type, COUNT(*) as count,
              COUNT(CASE WHEN status = 'sent' THEN 1 END) as sent,
              COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed
       FROM email_logs
       GROUP BY template_type
       ORDER BY count DESC`,
    );

    return { ...stats, byTemplate };
  }
}
