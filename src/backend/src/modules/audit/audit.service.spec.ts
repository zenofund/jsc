import { DatabaseService } from '@common/database/database.service';
import { AuditAction, AuditEventType } from './dto/audit.dto';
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
      eventType: AuditEventType.PASSWORD_CHANGED,
      newValues: {
        email: 'user@example.test',
        password: 'plain-text-password',
        nested: { access_token: 'access-token' },
      },
    });

    expect(databaseService.queryOne.mock.calls[0][1][5]).toBe(AuditEventType.PASSWORD_CHANGED);
    const storedValues = databaseService.queryOne.mock.calls[0][1][7];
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

  it('surfaces a failed audit insert instead of returning a success-shaped null', async () => {
    databaseService.queryOne.mockRejectedValue(new Error('database unavailable'));

    await expect(
      service.log({
        action: AuditAction.CREATE,
        entity: 'user',
        eventType: AuditEventType.USER_CREATED,
      }),
    ).rejects.toThrow(
      'The audit entry could not be persisted. The requested operation may already have completed.',
    );
  });

  it('rejects an audit insert that returns no persisted row', async () => {
    databaseService.queryOne.mockResolvedValue(null);

    await expect(
      service.log({
        action: AuditAction.CREATE,
        entity: 'user',
        eventType: AuditEventType.USER_CREATED,
      }),
    ).rejects.toThrow(
      'The audit entry could not be persisted. The requested operation may already have completed.',
    );
  });
});
