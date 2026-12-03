import { EmailQueueService, PayrollCompletionEmailJob } from './email-queue.service';

describe('EmailQueueService', () => {
  const databaseService = {
    queryOne: jest.fn(),
    transaction: jest.fn(),
  };
  const configService = {
    get: jest.fn(),
  };
  let service: EmailQueueService;

  beforeEach(() => {
    jest.clearAllMocks();
    configService.get.mockReturnValue('https://frontend.example');
    service = new EmailQueueService(databaseService as any, configService as any);
  });

  it('enqueues completion emails within the caller transaction and returns the inserted count', async () => {
    const client = {
      query: jest.fn().mockResolvedValue({ rows: [{ count: '2' }] }),
    };

    await expect(service.enqueuePayrollCompletionEmails('batch-id', client)).resolves.toBe(2);

    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT DO NOTHING'),
      ['batch-id', 'https://frontend.example'],
    );
    expect(databaseService.queryOne).not.toHaveBeenCalled();
  });

  it('claims only a bounded batch under row locks and returns the claimed jobs', async () => {
    const jobs: PayrollCompletionEmailJob[] = [
      {
        id: '1',
        recipient_email: 'staff@example.com',
        payload: { toName: 'Staff', batchName: 'P-1', month: 'January', year: 2026, frontendUrl: 'https://app.example' },
        attempts: 1,
        max_attempts: 5,
      },
    ];
    const client = {
      query: jest.fn().mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: jobs }),
    };
    databaseService.transaction.mockImplementation((callback) => callback(client));

    await expect(service.claimBatch(10)).resolves.toEqual(jobs);

    expect(databaseService.transaction).toHaveBeenCalledTimes(1);
    expect(client.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('FOR UPDATE SKIP LOCKED'),
      [10],
    );
  });
});
