import { Injectable, Logger } from '@nestjs/common';
import { EmailService } from './email.service';
import { EmailQueueService } from './email-queue.service';

@Injectable()
export class EmailQueueProcessorService {
  private readonly logger = new Logger(EmailQueueProcessorService.name);
  private readonly maxJobsPerRun = 20;

  constructor(
    private readonly emailQueueService: EmailQueueService,
    private readonly emailService: EmailService,
  ) {}

  async processPending(payrollBatchId: string): Promise<void> {
    const jobs = await this.emailQueueService.claimBatch(payrollBatchId, this.maxJobsPerRun);

    for (const job of jobs) {
      let sent = false;
      let sendError: string | null = null;

      try {
        sent = await this.emailService.sendPayrollApprovalEmail(job);
      } catch (error) {
        sendError = error instanceof Error ? error.message : String(error);
      }

      if (!sent) {
        await this.markFailed(job, sendError || 'Resend send failed.');
        continue;
      }

      try {
        await this.emailQueueService.markSent(job.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Failed to mark payroll approval email ${job.id} as sent: ${message}`);
        await this.markFailed(job, message);
      }
    }
  }

  private async markFailed(
    job: { id: string; attempts: number; max_attempts: number },
    reason: string,
  ): Promise<void> {
    try {
      await this.emailQueueService.markFailed(
        job.id,
        job.attempts,
        job.max_attempts,
        reason,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to mark payroll approval email ${job.id} as failed: ${message}`);
    }
  }
}
