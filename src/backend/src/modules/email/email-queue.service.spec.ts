import { EmailQueueService, PayrollApprovalEmailJob } from './email-queue.service';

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

  it('queues approval emails only for the target stage roles within the caller transaction', async () => {
    const client = {
      query: jest.fn().mockResolvedValue({ rows: [{ count: '2' }] }),
    };

    await expect(
      service.enqueuePayrollApprovalEmails('batch-id', 'P-1', 2, 'Finance', ['cpo'], client),
    ).resolves.toBe(2);

    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining("'payroll_approval'"),
      ['batch-id', 'P-1', 2, 'Finance', ['cpo'], 'https://frontend.example'],
    );
    expect(client.query.mock.calls[0][0]).toContain('ON CONFLICT DO NOTHING');
    expect(databaseService.queryOne).not.toHaveBeenCalled();
  });

  it('reserves no more than the remaining rolling 24-hour allowance', async () => {
    const jobs: PayrollApprovalEmailJob[] = [
      {
        id: '1',
        payroll_batch_id: 'batch-id',
        recipient_email: 'approver@example.com',
        payload: {
          toName: 'Approver',
          batchName: 'P-1',
          stage: 1,
          stageName: 'Review',
          frontendUrl: 'https://app.example',
        },
        attempts: 1,
        max_attempts: 5,
      },
    ];
    const client = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ reserved_count: 99 }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: jobs })
        .mockResolvedValueOnce({ rows: [] }),
    };
    databaseService.transaction.mockImplementation((callback) => callback(client));

    await expect(service.claimBatch('batch-id', 10)).resolves.toEqual(jobs);

    expect(client.query).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('AND payroll_batch_id = $1'),
      ['batch-id'],
    );
    expect(client.query).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining('FOR UPDATE SKIP LOCKED'),
      ['batch-id', 1],
    );
    expect(client.query.mock.calls[4][0]).toContain('payroll_batch_id = $1');
    expect(client.query).toHaveBeenNthCalledWith(
      6,
      expect.stringContaining('resend_email_rate_reservations'),
      [['1']],
    );
  });

  it('does not claim email jobs when the rolling 24-hour limit is exhausted', async () => {
    const client = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ reserved_count: 100 }] }),
    };
    databaseService.transaction.mockImplementation((callback) => callback(client));

    await expect(service.claimBatch('batch-id', 10)).resolves.toEqual([]);
    expect(client.query).toHaveBeenCalledTimes(3);
  });
});
