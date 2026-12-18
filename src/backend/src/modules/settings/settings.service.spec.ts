import { SettingsService } from './settings.service';
import { AuditAction, AuditEventType } from '../audit/dto/audit.dto';

describe('SettingsService tax configuration', () => {
  let service: SettingsService;
  let databaseService: { queryOne: jest.Mock; query: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    databaseService = {
      queryOne: jest.fn(),
      query: jest.fn(),
    };
    auditService = { log: jest.fn() };
    service = new SettingsService(databaseService as any, auditService as any);
  });

  it('defaults staff adjustment allowances out of all regular contribution bases', async () => {
    databaseService.queryOne.mockResolvedValue({ tax_configuration: null });

    await expect(service.getTaxConfiguration()).resolves.toMatchObject({
      include_staff_adjustments_in_pension_base: false,
      include_staff_adjustments_in_nhia_base: false,
      include_staff_adjustments_in_nhf_base: false,
    });
  });

  it('preserves existing tax settings while saving configurable contribution-base rules', async () => {
    databaseService.queryOne
      .mockResolvedValueOnce({
        tax_configuration: {
          tax_brackets: [{ min: 0, max: null, rate: 10 }],
          include_staff_adjustments_in_pension_base: false,
        },
      })
      .mockResolvedValueOnce({
        tax_configuration: {
          tax_brackets: [{ min: 0, max: null, rate: 10 }],
          include_staff_adjustments_in_pension_base: true,
          include_staff_adjustments_in_nhia_base: false,
          include_staff_adjustments_in_nhf_base: false,
        },
      });

    await service.updateTaxConfiguration(
      { include_staff_adjustments_in_pension_base: true },
      'user-1',
    );

    expect(databaseService.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE system_settings'),
      [
        expect.objectContaining({
          tax_brackets: [{ min: 0, max: null, rate: 10 }],
          include_staff_adjustments_in_pension_base: true,
          include_staff_adjustments_in_nhia_base: false,
          include_staff_adjustments_in_nhf_base: false,
        }),
      ],
    );
    expect(auditService.log).toHaveBeenCalledWith(expect.objectContaining({
      action: AuditAction.UPDATE,
      newValues: expect.objectContaining({
        include_staff_adjustments_in_pension_base: true,
      }),
    }));
  });
});

describe('SettingsService general settings audit', () => {
  let service: SettingsService;
  let databaseService: { queryOne: jest.Mock; query: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    databaseService = {
      queryOne: jest.fn(),
      query: jest.fn(),
    };
    auditService = { log: jest.fn() };
    service = new SettingsService(databaseService as any, auditService as any);
  });

  it('records approval workflow edits as a focused, typed audit event', async () => {
    const oldWorkflow = [{ stage: 1, role: 'payroll_officer' }];
    const newWorkflow = [
      { stage: 1, role: 'payroll_officer' },
      { stage: 2, role: 'checking' },
    ];
    databaseService.queryOne
      .mockResolvedValueOnce({ value: { approval_workflow: oldWorkflow } })
      .mockResolvedValueOnce({ value: { approval_workflow: newWorkflow } });

    await service.updateSettings(
      { approval_workflow: newWorkflow },
      'policy-admin-1',
    );

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.UPDATE,
        eventType: AuditEventType.APPROVAL_WORKFLOW_UPDATED,
        description: 'Updated approval workflow',
        oldValues: { approval_workflow: oldWorkflow },
        newValues: { approval_workflow: newWorkflow },
      }),
    );
  });

  it('keeps mixed settings edits generic while recording only fields that changed', async () => {
    const oldWorkflow = [{ stage: 1, role: 'payroll_officer' }];
    const newWorkflow = [
      { stage: 1, role: 'payroll_officer' },
      { stage: 2, role: 'checking' },
    ];
    databaseService.queryOne
      .mockResolvedValueOnce({
        value: { approval_workflow: oldWorkflow, payday_day: 25 },
      })
      .mockResolvedValueOnce({
        value: { approval_workflow: newWorkflow, payday_day: 26 },
      });

    await service.updateSettings(
      { approval_workflow: newWorkflow, payday_day: 26 },
      'super-admin-1',
    );

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: AuditEventType.SYSTEM_SETTINGS_UPDATED,
        oldValues: { approval_workflow: oldWorkflow, payday_day: 25 },
        newValues: { approval_workflow: newWorkflow, payday_day: 26 },
      }),
    );
  });
});
