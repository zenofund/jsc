import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '@common/database/database.service';
import { NotificationsGateway } from './notifications.gateway';
import {
  BulkCreateNotificationDto,
  NotificationCategory,
  NotificationPriority,
  NotificationType,
} from './dto/notification.dto';
import { NotificationsService } from './notifications.service';

describe('NotificationsService resource bounds', () => {
  const createService = (query: jest.Mock, clientQuery: jest.Mock, queryOne = jest.fn()) => {
    const databaseService = {
      query,
      queryOne,
      transaction: jest.fn(
        async (callback: (client: { query: jest.Mock }) => Promise<unknown>) =>
          callback({ query: clientQuery }),
      ),
    } as unknown as DatabaseService;
    const configService = { get: jest.fn() } as unknown as ConfigService;
    const gateway = { sendNotification: jest.fn() } as unknown as NotificationsGateway;

    return {
      service: new NotificationsService(databaseService, configService, gateway),
      databaseService,
      clientQuery,
    };
  };

  it('inserts bulk notifications in bounded parameter batches within one transaction', async () => {
    const query = jest.fn();
    const clientQuery = jest.fn().mockResolvedValue({ rows: [] });
    const { service, databaseService } = createService(query, clientQuery);
    const dto: BulkCreateNotificationDto = {
      recipient_ids: Array.from({ length: 1001 }, (_, index) => `user-${index}`),
      type: NotificationType.SYSTEM,
      category: NotificationCategory.INFO,
      title: 'Update',
      message: 'A system update is available.',
    };

    await service.bulkCreate(dto);

    expect(databaseService.transaction).toHaveBeenCalledTimes(1);
    expect(clientQuery).toHaveBeenCalledTimes(2);
    expect(clientQuery.mock.calls.map(([, params]) => params.length)).toEqual([14_000, 14]);
  });

  it('limits concurrent push work to five recipients', async () => {
    let activePushLookups = 0;
    let maxActivePushLookups = 0;
    const query = jest.fn(async () => {
      activePushLookups += 1;
      maxActivePushLookups = Math.max(maxActivePushLookups, activePushLookups);
      await Promise.resolve();
      activePushLookups -= 1;
      return [];
    });
    const clientQuery = jest.fn().mockResolvedValue({ rows: [] });
    const { service } = createService(query, clientQuery);
    const dto: BulkCreateNotificationDto = {
      recipient_ids: Array.from({ length: 12 }, (_, index) => `user-${index}`),
      type: NotificationType.SYSTEM,
      category: NotificationCategory.ACTION_REQUIRED,
      priority: NotificationPriority.HIGH,
      title: 'Action required',
      message: 'Please review this notification.',
    };

    await service.bulkCreate(dto);

    expect(maxActivePushLookups).toBe(5);
  });

  it('returns notification statistics beyond the 100-item list limit', async () => {
    const query = jest.fn();
    const clientQuery = jest.fn();
    const queryOne = jest.fn().mockResolvedValue({
      total: '245',
      unread: '180',
      urgent: '12',
      action_required: '8',
    });
    const { service } = createService(query, clientQuery, queryOne);

    await expect(service.getUserNotificationStats('user-1', 'approver')).resolves.toEqual({
      total: 245,
      unread: 180,
      urgent: 12,
      actionRequired: 8,
    });
    expect(queryOne).toHaveBeenCalledWith(
      expect.stringContaining('COUNT(*) FILTER'),
      ['user-1', 'approver'],
    );
    expect(queryOne.mock.calls[0][0]).not.toContain('LIMIT 100');
  });
});
