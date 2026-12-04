import { NestFactory } from '@nestjs/core';
import { EmailQueueService } from './modules/email/email-queue.service';
import { EmailService } from './modules/email/email.service';
import { EmailQueueWorkerModule } from './modules/email/email-queue-worker.module';

async function processQueue() {
  const app = await NestFactory.createApplicationContext(EmailQueueWorkerModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
      throw new Error('RESEND_API_KEY and RESEND_FROM_EMAIL must be configured before running the email worker.');
    }
    const payrollBatchId = process.env.PAYROLL_BATCH_ID;
    if (!payrollBatchId) {
      throw new Error('PAYROLL_BATCH_ID must be configured before running the email worker.');
    }

    const queue = app.get(EmailQueueService);
    const emailService = app.get(EmailService);
    const maxJobsPerRun = 20;
    let processedJobs = 0;

    while (processedJobs < maxJobsPerRun) {
      const jobs = await queue.claimBatch(payrollBatchId, Math.min(10, maxJobsPerRun - processedJobs));
      if (jobs.length === 0) break;

      for (const job of jobs) {
        const sent = await emailService.sendPayrollApprovalEmail(job);

        if (sent) {
          await queue.markSent(job.id);
        } else {
          await queue.markFailed(job.id, job.attempts, job.max_attempts, 'Resend send failed.');
        }
        processedJobs += 1;
      }
    }

    console.log(`Processed ${processedJobs} payroll approval email queue item(s).`);
  } finally {
    await app.close();
  }
}

processQueue().catch((error) => {
  console.error('Payroll email queue worker failed:', error);
  process.exitCode = 1;
});
