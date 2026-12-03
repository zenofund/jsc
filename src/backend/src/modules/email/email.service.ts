import { Injectable, Logger } from '@nestjs/common';
import { Resend } from 'resend';
import { DatabaseService } from '@common/database/database.service';
import { PayrollApprovalEmailJob } from './email-queue.service';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async sendPayrollApprovalEmail(job: PayrollApprovalEmailJob): Promise<boolean> {
    const { toName, batchName, stageName, stage, frontendUrl } = job.payload;
    const subject = `Payroll approval required: ${batchName}`;
    const html = this.getPayrollApprovalTemplate(toName, batchName, stageName, stage, frontendUrl);
    const text = `Hello ${toName}, payroll batch ${batchName} requires your approval at stage ${stage}: ${stageName}. Sign in to review it.`;
    const metadata = { payrollBatchId: job.payroll_batch_id, approvalStage: stage };

    return this.sendEmail(
      job.recipient_email,
      toName,
      subject,
      html,
      text,
      metadata,
    );
  }

  private async sendEmail(
    to: string,
    toName: string,
    subject: string,
    html: string,
    text: string,
    metadata: Record<string, unknown>,
  ): Promise<boolean> {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!apiKey || !from) {
      const message = 'RESEND_API_KEY and RESEND_FROM_EMAIL must be configured to send payroll approval emails.';
      this.logger.error(message);
      await this.logEmail(to, toName, subject, 'failed', message, metadata);
      return false;
    }

    try {
      const resend = new Resend(apiKey);
      const { data, error } = await resend.emails.send({
        from,
        to: [to],
        subject,
        html,
        text,
      });

      if (error) {
        throw new Error(error.message);
      }

      this.logger.log(`Payroll approval email sent to ${to}: ${data?.id || 'accepted by Resend'}`);
      await this.logEmail(to, toName, subject, 'sent', null, metadata);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to send payroll approval email to ${to}: ${message}`);
      await this.logEmail(to, toName, subject, 'failed', message, metadata);
      return false;
    }
  }

  private async logEmail(
    to: string,
    toName: string,
    subject: string,
    status: 'sent' | 'failed',
    errorMessage: string | null,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.databaseService.query(
        `INSERT INTO email_logs
          (recipient_email, recipient_name, subject, template_type, status, error_message, sent_at, metadata)
         VALUES ($1, $2, $3, 'payroll_approval', $4, $5, $6, $7)`,
        [to, toName || null, subject, status, errorMessage, status === 'sent' ? new Date() : null, JSON.stringify(metadata)],
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to log payroll approval email: ${message}`);
    }
  }

  private getPayrollApprovalTemplate(
    name: string,
    batchName: string,
    stageName: string,
    stage: number,
    frontendUrl: string,
  ): string {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => entities[character]);
    const loginUrl = `${frontendUrl.replace(/\/+$/, '')}/login`;

    return `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <h1 style="color: #008000;">Payroll approval required</h1>
  <p>Hello ${escapeHtml(name)},</p>
  <p>Payroll batch <strong>${escapeHtml(batchName)}</strong> requires your approval.</p>
  <p>Stage ${stage}: ${escapeHtml(stageName)}</p>
  <p><a href="${escapeHtml(loginUrl)}">Sign in to review the payroll batch</a></p>
</body>
</html>`.trim();
  }
}
