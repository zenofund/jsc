import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '@common/database/database.service';
import { AuditService } from '@modules/audit/audit.service';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';

describe('AuthService Super Admin permission boundaries', () => {
  let authService: AuthService;
  let databaseService: {
    queryOne: jest.Mock;
    query: jest.Mock;
    transaction: jest.Mock;
  };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    databaseService = {
      queryOne: jest.fn(),
      query: jest.fn(),
      transaction: jest.fn(),
    };
    auditService = { log: jest.fn() };
    authService = new AuthService(
      databaseService as unknown as DatabaseService,
      {} as JwtService,
      auditService as unknown as AuditService,
    );
  });

  it('does not imply password-reset email delivery is available', async () => {
    await expect(authService.requestPasswordReset('user@example.test')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(databaseService.queryOne).not.toHaveBeenCalled();
  });

  it('rejects policy-level permissions assigned to the current Super Admin account', async () => {
    databaseService.queryOne.mockResolvedValue({
      id: 'super-admin-id',
      role: 'super_admin',
      email: 'admin@example.test',
      full_name: 'Platform Admin',
      permissions: [],
      department_id: null,
      staff_id: null,
      status: 'active',
    });
    databaseService.query
      .mockResolvedValueOnce([{ permission_key: 'payroll.batch.read' }]);

    await expect(
      authService.updateUser(
        'super-admin-id',
        { permissions: ['payroll.batch.read'] },
        'super-admin-id',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(databaseService.transaction).not.toHaveBeenCalled();
  });

  it('rejects payslip permissions even though the catalog groups them under profile', async () => {
    databaseService.queryOne.mockResolvedValue({
      id: 'super-admin-id',
      role: 'super_admin',
      email: 'admin@example.test',
      full_name: 'Platform Admin',
      permissions: [],
      department_id: null,
      staff_id: null,
      status: 'active',
    });
    databaseService.query.mockResolvedValueOnce([{ permission_key: 'payslip.read' }]);

    await expect(
      authService.updateUser(
        'super-admin-id',
        { permissions: ['payslip.read'] },
        'super-admin-id',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(databaseService.transaction).not.toHaveBeenCalled();
  });

  it('rejects changing the current Super Admin account role', async () => {
    databaseService.queryOne.mockResolvedValue({
      id: 'super-admin-id',
      role: 'super_admin',
    });

    await expect(
      authService.updateUser(
        'super-admin-id',
        { role: 'policy_admin' },
        'super-admin-id',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(databaseService.transaction).not.toHaveBeenCalled();
  });

  it('records before and after values for user updates', async () => {
    const previousUser = {
      id: 'user-id',
      email: 'old@example.test',
      full_name: 'Old Name',
      role: 'payroll_loader',
      permissions: [],
      department_id: null,
      staff_id: null,
      status: 'active',
    };
    const updatedUser = { ...previousUser, role: 'payroll_officer' };
    databaseService.queryOne.mockResolvedValue(previousUser);
    databaseService.transaction.mockImplementation(async (callback: any) =>
      callback({
        query: jest.fn().mockResolvedValue({ rows: [updatedUser] }),
      }),
    );

    await authService.updateUser('user-id', { role: 'payroll_officer' }, 'admin-id');

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        oldValues: previousUser,
        newValues: updatedUser,
      }),
    );
  });
});
