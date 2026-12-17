import { Test, TestingModule } from '@nestjs/testing';
import { DeductionsService } from './deductions.service';
import { DatabaseService } from '@common/database/database.service';

describe('DeductionsService', () => {
  let service: DeductionsService;
  let databaseService: DatabaseService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeductionsService,
        {
          provide: DatabaseService,
          useValue: {
            queryOne: jest.fn(),
            query: jest.fn(),
            transaction: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<DeductionsService>(DeductionsService);
    databaseService = module.get<DatabaseService>(DatabaseService);
  });

  describe('global deduction remittance reporting', () => {
    it('saves the remittance inclusion setting when creating a deduction', async () => {
      (databaseService.queryOne as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'ded-1', include_in_remittance_report: true });

      await service.createGlobalDeduction(
        {
          code: 'NHF',
          name: 'NHF',
          type: 'fixed',
          amount: 100,
          include_in_remittance_report: true,
        },
        'user-1',
      );

      const [query, params] = (databaseService.queryOne as jest.Mock).mock.calls[1];
      expect(query).toContain('include_in_remittance_report');
      expect(params[11]).toBe(true);
    });

    it('updates the remittance inclusion setting without losing the configured deduction', async () => {
      (databaseService.queryOne as jest.Mock)
        .mockResolvedValueOnce({
          id: 'ded-1',
          code: 'NHF',
          include_in_remittance_report: false,
        })
        .mockResolvedValueOnce({ id: 'ded-1', include_in_remittance_report: true });

      await service.updateGlobalDeduction(
        'ded-1',
        { include_in_remittance_report: true },
        'user-1',
      );

      const [query, params] = (databaseService.queryOne as jest.Mock).mock.calls[1];
      expect(query).toContain('include_in_remittance_report = COALESCE($16, include_in_remittance_report)');
      expect(params[15]).toBe(true);
    });

    it('keeps PAYE out of configurable remittance deductions', async () => {
      await expect(
        service.createGlobalDeduction(
          {
            code: 'TAX',
            name: 'PAYE Tax',
            type: 'fixed',
            amount: 100,
            include_in_remittance_report: true,
          },
          'user-1',
        ),
      ).rejects.toThrow('PAYE is managed by the existing tax remittance report');

      expect(databaseService.queryOne).not.toHaveBeenCalled();
    });
  });

  describe('removeGlobalDeduction', () => {
    it('hard deletes the deduction and linked staff deductions from the database', async () => {
      const client = {
        query: jest.fn().mockResolvedValue({}),
      };

      (databaseService.queryOne as jest.Mock).mockResolvedValue({ id: 'ded-1' });
      (databaseService.transaction as jest.Mock).mockImplementation(async (callback) => callback(client));

      const result = await service.removeGlobalDeduction('ded-1', 'user-1');

      expect(databaseService.queryOne).toHaveBeenCalledWith(
        'SELECT id FROM deductions WHERE id = $1',
        ['ded-1'],
      );
      expect(client.query).toHaveBeenNthCalledWith(
        1,
        'DELETE FROM staff_deductions WHERE deduction_id = $1',
        ['ded-1'],
      );
      expect(client.query).toHaveBeenNthCalledWith(
        2,
        'DELETE FROM deductions WHERE id = $1 RETURNING id',
        ['ded-1'],
      );
      expect(result).toEqual({ message: 'Deduction deleted successfully' });
    });
  });

  describe('createStaffDeduction', () => {
    it('creates a custom staff deduction without requiring a payroll setup deduction', async () => {
      (databaseService.queryOne as jest.Mock).mockResolvedValue({ id: 'sd-1' });

      const result = await service.createStaffDeduction(
        {
          staff_id: 'staff-1',
          entry_mode: 'custom',
          deduction_name: 'Staff Recovery',
          deduction_code: 'RECOVERY',
          type: 'fixed',
          amount: 10000,
          effective_from: '2026-07',
          frequency: 'one-time',
        },
        'user-1',
        'policy_admin',
      );

      expect(databaseService.queryOne).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO staff_deductions'),
        [
          'staff-1',
          null,
          'RECOVERY',
          'Staff Recovery',
          'fixed',
          'basic',
          10000,
          null,
          '2026-07-01',
          undefined,
          'one-time',
          'active',
          'user-1',
        ],
      );
      expect(result).toMatchObject({ id: 'sd-1' });
    });

    it('stores configured calculation basis for custom percentage staff deductions', async () => {
      (databaseService.queryOne as jest.Mock).mockResolvedValue({ id: 'sd-2' });

      await service.createStaffDeduction(
        {
          staff_id: 'staff-2',
          entry_mode: 'custom',
          deduction_name: 'Health Plan',
          type: 'percentage',
          calculation_basis: 'gross',
          percentage: 5,
          effective_from: '2026-07',
        },
        'user-2',
        'policy_admin',
      );

      expect(databaseService.queryOne).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO staff_deductions'),
        expect.arrayContaining([
          'staff-2',
          null,
          expect.any(String),
          'Health Plan',
          'percentage',
          'gross',
        ]),
      );
    });

    it('rejects blank amount values for fixed staff deductions', async () => {
      await expect(
        service.createStaffDeduction(
          {
            staff_id: 'staff-3',
            entry_mode: 'custom',
            deduction_name: 'Staff Recovery',
            type: 'fixed',
            amount: '',
            effective_from: '2026-07',
          },
          'user-3',
          'policy_admin',
        ),
      ).rejects.toThrow('Amount is required');
    });
  });

  describe('updateStaffDeduction', () => {
    it('rejects blank amount values when updating a fixed staff deduction', async () => {
      (databaseService.queryOne as jest.Mock).mockResolvedValue({
        id: 'sd-3',
        deduction_id: null,
        custom_deduction_code: 'RECOVERY',
        custom_deduction_name: 'Staff Recovery',
        custom_type: 'fixed',
        custom_calculation_basis: 'basic',
        status: 'active',
      });

      await expect(
        service.updateStaffDeduction(
          'sd-3',
          {
            entry_mode: 'custom',
            deduction_name: 'Staff Recovery',
            type: 'fixed',
            amount: '',
          },
          'user-3',
        ),
      ).rejects.toThrow('Amount is required');
    });
  });
});
