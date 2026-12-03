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
    const safeLoginUrl = escapeHtml(loginUrl);

    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Payroll approval required</title>
</head>
<body style="margin:0; padding:0; background-color:#f3f4f6; font-family:Arial, Helvetica, sans-serif; color:#17211b;">
  <div style="display:none; max-height:0; overflow:hidden; opacity:0;">
    ${escapeHtml(batchName)} is waiting for your review at approval stage ${stage}: ${escapeHtml(stageName)}.
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6; padding:32px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%; max-width:600px; background-color:#ffffff; border:1px solid #e5e7eb; border-radius:12px; overflow:hidden;">
          <tr>
            <td style="padding:22px 32px; background-color:#008000;">
              <p style="margin:0; color:#ffffff; font-size:16px; font-weight:700; letter-spacing:0.3px;">JSC Payroll</p>
              <p style="margin:5px 0 0; color:#e7f5e7; font-size:12px;">APPROVAL NOTIFICATION</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 10px; color:#008000; font-size:12px; font-weight:700; letter-spacing:1px;">ACTION REQUIRED</p>
              <h1 style="margin:0 0 16px; color:#17211b; font-size:24px; line-height:1.3;">Payroll approval needed</h1>
              <p style="margin:0 0 22px; color:#4b5563; font-size:15px; line-height:1.6;">Hello ${escapeHtml(name)}, a payroll batch is waiting for your review.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px; background-color:#f8faf8; border:1px solid #e5e7eb; border-radius:8px;">
                <tr>
                  <td style="padding:16px 18px 8px; color:#6b7280; font-size:11px; font-weight:700; letter-spacing:0.7px;">PAYROLL BATCH</td>
                </tr>
                <tr>
                  <td style="padding:0 18px 16px; color:#17211b; font-size:16px; font-weight:700;">${escapeHtml(batchName)}</td>
                </tr>
                <tr>
                  <td style="padding:12px 18px; border-top:1px solid #e5e7eb;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="color:#6b7280; font-size:13px;">Approval stage</td>
                        <td align="right" style="color:#166534; font-size:13px; font-weight:700;">${stage}: ${escapeHtml(stageName)}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
                <tr>
                  <td align="center" bgcolor="#008000" style="border-radius:6px;">
                    <a href="${safeLoginUrl}" style="display:inline-block; padding:13px 22px; border:1px solid #008000; border-radius:6px; color:#ffffff; font-size:14px; font-weight:700; text-decoration:none;">Sign in to review</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0; color:#6b7280; font-size:13px; line-height:1.6;">Sign in to the JSC Payroll system to review this batch and record your decision. If the button doesn't work, use this link:<br><a href="${safeLoginUrl}" style="color:#006600; word-break:break-all;">${safeLoginUrl}</a></p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px; border-top:1px solid #e5e7eb; color:#6b7280; font-size:12px; line-height:1.5;">
              This notification was sent because you are an approver for this payroll stage.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
  }
}
