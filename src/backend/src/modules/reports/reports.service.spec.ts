import { BadRequestException } from '@nestjs/common';
import { ReportsService } from './reports.service';

const deductionId = 'c0a80123-4567-489a-8abc-1234567890ab';

function createService() {
  const service = Object.create(ReportsService.prototype);
  const databaseService = {
    query: jest.fn(),
    queryOne: jest.fn(),
  };

  (service as any).databaseService = databaseService;
  (service as any).settingsService = {
    getModuleAvailability: jest.fn().mockResolvedValue({
      loan_management_enabled: true,
      cooperative_management_enabled: true,
    }),
  };

  return { service: service as ReportsService, databaseService };
}

describe('ReportsService remittance reporting', () => {
  it('returns only the configured Payroll Setup deductions', async () => {
    const { service, databaseService } = createService();
    const deductions = [{ id: deductionId, code: 'NHF', name: 'NHF' }];
    databaseService.query.mockResolvedValue(deductions);

    await expect(service.getRemittanceDeductionTypes()).resolves.toEqual(deductions);
    expect(databaseService.query).toHaveBeenCalledWith(
      expect.stringContaining('include_in_remittance_report = TRUE'),
    );
    expect(databaseService.query.mock.calls[0][0]).toContain("UPPER(code) <> 'TAX'");
  });

  it('filters configured remittances by deduction ID and exact legacy codes', async () => {
    const { service, databaseService } = createService();
    databaseService.queryOne
      .mockResolvedValueOnce({ id: 'batch-1' })
      .mockResolvedValueOnce({ id: deductionId, code: 'NHF' });
    databaseService.query.mockResolvedValue([
      {
        staff_number: '001',
        first_name: 'Ada',
        last_name: 'Staff',
        deductions: [
          { deduction_id: deductionId, code: 'NHF', amount: 100 },
          { deduction_id: 'b0a80123-4567-489a-8abc-1234567890ab', code: 'NHF', amount: 900 },
          { code: 'NHF', amount: '25.00' },
          { code: 'NHF_MANUAL_ARREARS', amount: 10 },
          { code: 'NHF_OTHER', amount: 500 },
        ],
      },
    ]);

    const result = await service.getRemittanceReport('2026-01', `deduction:${deductionId}`);

    expect(result).toMatchObject({
      total_staff: 1,
      total_amount: 135,
      remittances: [{ staff_number: '001', staff_name: 'Ada Staff', amount: 135 }],
    });
  });

  it('rejects a deduction that is not enabled for remittance reporting', async () => {
    const { service, databaseService } = createService();
    databaseService.queryOne
      .mockResolvedValueOnce({ id: 'batch-1' })
      .mockResolvedValueOnce(null);
    databaseService.query.mockResolvedValue([]);

    await expect(
      service.getRemittanceReport('2026-01', `deduction:${deductionId}`),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps the existing PAYE remittance selection and state grouping', async () => {
    const { service, databaseService } = createService();
    databaseService.queryOne.mockResolvedValueOnce({ id: 'batch-1' });
    databaseService.query.mockResolvedValue([
      {
        staff_number: '001',
        first_name: 'Ada',
        last_name: 'Staff',
        pit_remittance_state: 'FCT',
        deductions: [
          { code: 'TAX', amount: 40 },
          { code: 'HEALTH_TAX_REPAYMENT', name: 'Health Tax Repayment', amount: 20 },
          { code: 'PAYE', remittance_key: 'PAYE', amount: 10 },
        ],
      },
    ]);

    const result = await service.getRemittanceReport('2026-01', 'tax');

    expect(result).toMatchObject({
      total_staff: 1,
      total_amount: 70,
      grouped_by_state: [{ state: 'FCT', total_amount: 70 }],
    });
  });
});
