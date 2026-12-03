import { NestFactory } from '@nestjs/core';
import { EmailQueueService, PayrollCompletionEmailJob } from './modules/email/email-queue.service';
import { EmailService } from './modules/email/email.service';
import { EmailQueueWorkerModule } from './modules/email/email-queue-worker.module';

async function processQueue() {
  const app = await NestFactory.createApplicationContext(EmailQueueWorkerModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const queue = app.get(EmailQueueService);
    const emailService = app.get(EmailService);
    const maxJobsPerRun = 20;
    let processedJobs = 0;

    while (processedJobs < maxJobsPerRun) {
      const jobs = await queue.claimBatch(Math.min(10, maxJobsPerRun - processedJobs));
      if (jobs.length === 0) break;

      for (const job of jobs as PayrollCompletionEmailJob[]) {
        const { toName, batchName, month, year, frontendUrl } = job.payload;
        const sent = await emailService.sendPayrollCompletionEmail(
          job.recipient_email,
          toName,
          batchName,
          month,
          year,
          frontendUrl,
        );

        if (sent) {
          await queue.markSent(job.id);
        } else {
          await queue.markFailed(job.id, job.attempts, job.max_attempts, 'SMTP send failed.');
        }
        processedJobs += 1;
      }
    }

    console.log(`Processed ${processedJobs} payroll email queue item(s).`);
  } finally {
    await app.close();
  }
}

processQueue().catch((error) => {
  console.error('Payroll email queue worker failed:', error);
  process.exitCode = 1;
});
