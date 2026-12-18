import { BadRequestException } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { REPORT_DATA_SOURCES } from './report-data-sources.config';

const deductionId = 'c0a80123-4567-489a-8abc-1234567890ab';

function createService() {
  const service = Object.create(ReportsService.prototype);
  const databaseService = {
    query: jest.fn(),
    queryOne: jest.fn(),
  };

  (service as any).databaseService = databaseService;
  (service as any).dataSources = REPORT_DATA_SOURCES;
  (service as any).relationshipGraph = (service as any).buildRelationshipGraph();
  (service as any).allowedJoinTypes = new Set(['INNER', 'LEFT', 'RIGHT']);
  (service as any).settingsService = {
    getModuleAvailability: jest.fn().mockResolvedValue({
      loan_management_enabled: true,
      cooperative_management_enabled: true,
    }),
  };
  (service as any).logger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  return { service: service as ReportsService, databaseService };
}

describe('ReportsService remittance reporting', () => {
  it('returns payroll report lines in CAT4, CAT1, then descending grade and step order', async () => {
    const { service, databaseService } = createService();
    databaseService.queryOne.mockResolvedValue({
      id: 'batch-1',
      total_staff: 3,
      total_gross: '300',
      total_net: '240',
    });
    databaseService.query.mockResolvedValue([
      { staff_number: 'GL17', first_name: 'Grace', grade_level: '17', step: '9' },
      { staff_number: 'CAT1', first_name: 'Cora', grade_level: 'CAT1', step: '4' },
      { staff_number: 'CAT4', first_name: 'Cathy', grade_level: 'CAT4', step: '4' },
    ]);

    const result = await service.getPayrollReport('2026-01');

    expect(result?.lines.map((line: any) => `${line.grade_level}/${line.step}`)).toEqual([
      'CAT4/4',
      'CAT1/4',
      '17/9',
    ]);
  });

  it('forces hierarchy ordering before configured custom-report sorts', () => {
    const { service } = createService();
    const sql = (service as any).buildSQLQuery({
      fields: [{ table: 'payroll_lines', field: 'staff_number' }],
      orderBy: [{ table: 'payroll_lines', field: 'staff_number', direction: 'ASC' }],
    });

    expect(sql.query.indexOf("= 'CAT4'")).toBeLessThan(sql.query.indexOf('t0.staff_number ASC'));
    expect(sql.query).toContain('LEFT JOIN staff');
  });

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

  it('orders configured remittance rows by the Staff List hierarchy', async () => {
    const { service, databaseService } = createService();
    databaseService.queryOne
      .mockResolvedValueOnce({ id: 'batch-1' })
      .mockResolvedValueOnce({ id: deductionId, code: 'NHF' });
    const deduction = [{ deduction_id: deductionId, code: 'NHF', amount: 100 }];
    databaseService.query.mockResolvedValue([
      { staff_number: 'GL17', first_name: 'Grace', last_name: 'Staff', grade_level: '17', step: '9', deductions: deduction },
      { staff_number: 'CAT1', first_name: 'Cora', last_name: 'Staff', grade_level: 'CAT1', step: '4', deductions: deduction },
      { staff_number: 'CAT4', first_name: 'Cathy', last_name: 'Staff', grade_level: 'CAT4', step: '4', deductions: deduction },
    ]);

    const result = await service.getRemittanceReport('2026-01', `deduction:${deductionId}`);

    expect(result).toHaveProperty('remittances');
    const remittances = Reflect.get(result, 'remittances');
    expect(remittances.map((row: any) => row.staff_number)).toEqual([
      'CAT4',
      'CAT1',
      'GL17',
    ]);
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

  it('reports cooperative contributions and loan repayments by cooperative entity', async () => {
    const { service, databaseService } = createService();
    const cooperativeId = 'c0a80123-4567-489a-8abc-1234567890ab';
    const loanId = 'd0a80123-4567-489a-8abc-1234567890ab';
    databaseService.queryOne.mockResolvedValueOnce({ id: 'batch-1' });
    databaseService.query
      .mockResolvedValueOnce([
        {
          staff_id: 'staff-1',
          staff_number: '001',
          first_name: 'Ada',
          last_name: 'Staff',
          deductions: [
            {
              is_cooperative: true,
              cooperative_id: cooperativeId,
              member_id: 'member-1',
              contribution_type: 'regular',
              amount: 100,
            },
            { code: 'LOAN', loan_disbursement_id: loanId, amount: 50 },
            { code: 'JSC_COOP', name: 'JSC Coop', amount: 25 },
            { code: 'LOAN', loan_disbursement_id: 'e0a80123-4567-489a-8abc-1234567890ab', amount: 40 },
          ],
        },
      ])
      .mockResolvedValueOnce([
        {
          loan_disbursement_id: loanId,
          cooperative_id: cooperativeId,
          cooperative_code: 'JSC',
          cooperative_name: 'JSC Cooperative',
        },
      ])
      .mockResolvedValueOnce([
        { id: cooperativeId, code: 'JSC', name: 'JSC Cooperative' },
      ]);

    const result = await service.getRemittanceReport('2026-01', 'cooperative');

    expect(result).toMatchObject({
      total_staff: 1,
      total_contributions: 100,
      total_loan_repayments: 50,
      total_amount: 150,
      cooperatives: [{
        cooperative_id: cooperativeId,
        cooperative_code: 'JSC',
        cooperative_name: 'JSC Cooperative',
        total_staff: 1,
        total_contributions: 100,
        total_loan_repayments: 50,
        total_amount: 150,
        remittances: [{
          staff_number: '001',
          staff_name: 'Ada Staff',
          contribution_amount: 100,
          loan_repayment_amount: 50,
          amount: 150,
        }],
      }],
    });
    expect(databaseService.query.mock.calls[1][0]).toContain('JOIN loan_types lt ON lt.id = la.loan_type_id');
    expect(databaseService.query.mock.calls[2][0]).toContain('FROM cooperatives');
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
