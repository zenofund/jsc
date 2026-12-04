import { EmailService } from './email.service';
import { EmailQueueProcessorService } from './email-queue-processor.service';
import { EmailQueueService, PayrollApprovalEmailJob } from './email-queue.service';

describe('EmailQueueProcessorService', () => {
  const emailQueueService = {
    claimBatch: jest.fn(),
    markSent: jest.fn(),
    markFailed: jest.fn(),
  };
  const emailService = {
    sendPayrollApprovalEmail: jest.fn(),
  };
  let processor: EmailQueueProcessorService;

  const job: PayrollApprovalEmailJob = {
    id: '1',
    payroll_batch_id: 'batch-id',
    recipient_email: 'approver@example.test',
    payload: {
      toName: 'Approver',
      batchName: 'P-1',
      stage: 1,
      stageName: 'Review',
      frontendUrl: 'https://app.example.test',
    },
    attempts: 1,
    max_attempts: 5,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emailQueueService.claimBatch.mockResolvedValue([job]);
    emailService.sendPayrollApprovalEmail.mockResolvedValue(true);
    processor = new EmailQueueProcessorService(
      emailQueueService as unknown as EmailQueueService,
      emailService as unknown as EmailService,
    );
  });

  it('claims a bounded batch, sends each email, and marks successful sends', async () => {
    await processor.processPending('batch-id');

    expect(emailQueueService.claimBatch).toHaveBeenCalledWith('batch-id', 20);
    expect(emailService.sendPayrollApprovalEmail).toHaveBeenCalledWith(job);
    expect(emailQueueService.markSent).toHaveBeenCalledWith(job.id);
    expect(emailQueueService.markFailed).not.toHaveBeenCalled();
  });

  it('marks a failed Resend send for retry without throwing', async () => {
    emailService.sendPayrollApprovalEmail.mockResolvedValue(false);

    await expect(processor.processPending('batch-id')).resolves.toBeUndefined();

    expect(emailQueueService.markFailed).toHaveBeenCalledWith(
      job.id,
      job.attempts,
      job.max_attempts,
      'Resend send failed.',
    );
  });

  it('records an unexpected send error as a failed queue attempt', async () => {
    emailService.sendPayrollApprovalEmail.mockRejectedValue(new Error('provider timeout'));

    await expect(processor.processPending('batch-id')).resolves.toBeUndefined();

    expect(emailQueueService.markFailed).toHaveBeenCalledWith(
      job.id,
      job.attempts,
      job.max_attempts,
      'provider timeout',
    );
  });
});
