import { DatabaseService } from '@common/database/database.service';
import { AuditAction } from './dto/audit.dto';
import { AuditService } from './audit.service';

describe('AuditService sensitive data handling', () => {
  let service: AuditService;
  let databaseService: {
    query: jest.Mock;
    queryOne: jest.Mock;
  };

  beforeEach(() => {
    databaseService = {
      query: jest.fn(),
      queryOne: jest.fn(),
    };
    service = new AuditService(databaseService as unknown as DatabaseService);
  });

  it('redacts sensitive values before storing snapshots', async () => {
    databaseService.queryOne.mockResolvedValue({});

    await service.log({
      action: AuditAction.CREATE,
      entity: 'user',
      newValues: {
        email: 'user@example.test',
        password: 'plain-text-password',
        nested: { access_token: 'access-token' },
      },
    });

    const storedValues = databaseService.queryOne.mock.calls[0][1][6];
    expect(JSON.parse(storedValues)).toEqual({
      email: 'user@example.test',
      password: '[REDACTED]',
      nested: { access_token: '[REDACTED]' },
    });
  });

  it('redacts sensitive values when returning existing audit snapshots', async () => {
    databaseService.queryOne.mockResolvedValueOnce({ total: '1' });
    databaseService.query.mockResolvedValueOnce([
      {
        id: 'event-id',
        old_values: '{"password":"historical-password"}',
        new_values: { email: 'user@example.test', token: 'historical-token' },
      },
    ]);

    const result = await service.findAll({});

    expect(result.data[0]).toMatchObject({
      old_values: { password: '[REDACTED]' },
      new_values: { email: 'user@example.test', token: '[REDACTED]' },
    });
  });
});
