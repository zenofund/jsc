jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: {
      send: jest.fn().mockResolvedValue({ data: { id: 'resend-id' }, error: null }),
    },
  })),
}));

import { DatabaseService } from '@common/database/database.service';
import { EmailService } from './email.service';
import { PayrollApprovalEmailJob } from './email-queue.service';

describe('EmailService', () => {
  const resendModule = jest.requireMock('resend') as { Resend: jest.Mock };
  const databaseService = { query: jest.fn() };
  let service: EmailService;
  const originalApiKey = process.env.RESEND_API_KEY;
  const originalFromEmail = process.env.RESEND_FROM_EMAIL;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RESEND_API_KEY = 'test-key';
    process.env.RESEND_FROM_EMAIL = 'JSC Payroll <payroll@example.test>';
    databaseService.query.mockResolvedValue([]);
    service = new EmailService(databaseService as unknown as DatabaseService);
  });

  afterAll(() => {
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalApiKey;
    if (originalFromEmail === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = originalFromEmail;
  });

  it('sends only the payroll approval notification through Resend', async () => {
    const job: PayrollApprovalEmailJob = {
      id: '1',
      payroll_batch_id: 'batch-id',
      recipient_email: 'approver@example.test',
      payload: {
        toName: '<Approver>',
        batchName: 'Batch & 1',
        stage: 2,
        stageName: 'Finance',
        frontendUrl: 'https://app.example.test',
      },
      attempts: 1,
      max_attempts: 5,
    };

    await expect(service.sendPayrollApprovalEmail(job)).resolves.toBe(true);

    const resend = resendModule.Resend.mock.results[0].value;
    expect(resend.emails.send).toHaveBeenCalledWith(expect.objectContaining({
      from: 'JSC Payroll <payroll@example.test>',
      to: ['approver@example.test'],
      subject: 'Payroll approval required: Batch & 1',
      html: expect.stringContaining('&lt;Approver&gt;'),
    }));
    const sentEmail = resend.emails.send.mock.calls[0][0];
    expect(sentEmail.html).toContain('role="presentation"');
    expect(sentEmail.html).toContain('PAYROLL BATCH');
    expect(sentEmail.html).toContain('2: Finance');
    expect(sentEmail.html).toContain('href="https://app.example.test/login"');
    expect(databaseService.query).toHaveBeenCalledWith(
      expect.stringContaining("'payroll_approval'"),
      expect.arrayContaining(['approver@example.test']),
    );
  });

  it('does not send if Resend configuration is missing', async () => {
    delete process.env.RESEND_API_KEY;

    await expect(service.sendPayrollApprovalEmail({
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
    })).resolves.toBe(false);

    expect(resendModule.Resend).not.toHaveBeenCalled();
  });
});
