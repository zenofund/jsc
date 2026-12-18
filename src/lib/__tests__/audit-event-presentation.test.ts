import { describe, expect, it } from 'vitest';
import { getAuditEventPresentation } from '../audit-event-presentation';

describe('getAuditEventPresentation', () => {
  it('uses the explicit event type instead of the stored HTTP action or entity', () => {
    const presentation = getAuditEventPresentation(
      {
        event_type: 'loan_application_approved',
        action: 'update',
        entity: 'api',
        description: 'PATCH /api/v1/staff/123',
        new_values: { application_number: 'LA-204' },
        user_name: 'Ada Manager',
      },
      '10:54 am WAT',
    );

    expect(presentation).toMatchObject({
      actionLabel: 'Loan application approved',
      recordLabel: 'Loan application',
      summary:
        'Ada Manager approved a loan application: LA-204 at 10:54 am WAT.',
      certainty: 'explicit',
    });
  });

  it('translates a legacy approval only when the route and stored result agree', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'loans',
      entity_id: 'application-204',
      description: 'PATCH /api/v1/loans/applications/application-204/approve',
      new_values: {
        status: 'approved',
        application_number: 'LA-204',
        loan_type_id: 'type-1',
      },
      user_name: 'Ada Manager',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Loan application approved (legacy)',
      summary: 'Ada Manager approved a loan application: LA-204.',
      certainty: 'verified_legacy',
    });
  });

  it('recognizes historical membership creation only when the route and membership snapshot agree', () => {
    const presentation = getAuditEventPresentation({
      action: 'create',
      entity: 'cooperatives',
      entity_id: 'membership-204',
      description: 'POST /api/v1/cooperatives/members',
      new_values: {
        id: 'membership-204',
        staff_id: 'staff-204',
        staff_name: 'Ada Staff',
        cooperative_id: 'coop-1',
        cooperative_name: 'Judicial Cooperative',
        monthly_contribution: 12000,
      },
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Cooperative membership added (legacy)',
      recordLabel: 'Cooperative membership',
      summary:
        'A user added a cooperative membership: Ada Staff in Judicial Cooperative.',
      certainty: 'verified_legacy',
    });
  });

  it('recognizes a legacy global deduction update from the exact route and result record', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'deductions',
      entity_id: 'deduction-204',
      description: 'PATCH /api/v1/deductions/global/deduction-204',
      new_values: {
        id: 'deduction-204',
        code: 'TAXADJ',
        name: 'Tax Adjustment',
        type: 'fixed',
        amount: 0,
      },
      user_name: 'Terry Mash',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Global deduction updated (legacy)',
      recordLabel: 'Global deduction',
      summary:
        'Terry Mash updated a global deduction: TAXADJ — Tax Adjustment.',
      certainty: 'verified_legacy',
    });
  });

  it('recognizes payroll line generation only when route, batch, and result totals agree', () => {
    const presentation = getAuditEventPresentation({
      action: 'create',
      entity: 'payroll',
      entity_id: 'batch-204',
      description:
        'POST /api/v1/payroll/batches/batch-204/generate-lines',
      new_values: {
        batch_id: 'batch-204',
        total_staff: 12,
        total_gross: 240000,
        total_deductions: 32000,
        total_net: 208000,
      },
      user_name: 'Super Hero',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Payroll lines generated (legacy)',
      recordLabel: 'Payroll batch',
      summary: 'Super Hero generated payroll lines.',
      certainty: 'verified_legacy',
    });
  });

  it('recognizes a staff deduction only when the created record has staff and deduction details', () => {
    const presentation = getAuditEventPresentation({
      action: 'create',
      entity: 'deductions',
      entity_id: 'staff-deduction-204',
      description: 'POST /api/v1/deductions/staff',
      new_values: {
        id: 'staff-deduction-204',
        staff_id: 'staff-204',
        staff_name: 'Scholastica Zakari',
        deduction_id: 'deduction-1',
        deduction_code: 'TAXADJ',
        deduction_name: 'Tax Adjustment',
        amount: 8758.03,
      },
      user_name: 'Super Hero',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Deduction added (legacy)',
      recordLabel: 'Staff deduction',
      summary:
        'Super Hero added a staff deduction: TAXADJ — Tax Adjustment for Scholastica Zakari.',
      certainty: 'verified_legacy',
    });
  });

  it('recognizes a legacy login only when the stored actor and user record match', () => {
    const presentation = getAuditEventPresentation({
      action: 'login',
      entity: 'user',
      entity_id: 'user-204',
      user_id: 'user-204',
      description: 'User logged in',
      user_name: 'Super Hero',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Signed in (legacy)',
      summary: 'Super Hero signed in.',
      certainty: 'verified_legacy',
    });
  });

  it('recognizes a legacy approver configuration update only when the recorded workflow changed', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'settings',
      entity_id: 'general_settings',
      description: 'PUT /api/v1/settings',
      old_values: {
        approval_workflow: [{ stage: 1, role: 'payroll_officer' }],
        payday_day: 25,
        tax_zones: [],
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-12-17T10:00:00.000Z',
      },
      new_values: {
        approval_workflow: [
          { stage: 1, role: 'payroll_officer' },
          { stage: 2, role: 'checking' },
        ],
        payday_day: 25,
        tax_zones: [],
      },
      user_name: 'Terry Mash',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Approver configuration updated (legacy)',
      recordLabel: 'Approver configuration',
      summary: 'Terry Mash updated the approval workflow.',
      certainty: 'verified_legacy',
    });
  });

  it('labels a legacy mixed settings change generically instead of calling it an approver-only change', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'settings',
      entity_id: 'general_settings',
      description: 'PUT /api/v1/settings',
      old_values: {
        approval_workflow: [{ stage: 1, role: 'payroll_officer' }],
        payday_day: 25,
      },
      new_values: {
        approval_workflow: [
          { stage: 1, role: 'payroll_officer' },
          { stage: 2, role: 'checking' },
        ],
        payday_day: 26,
      },
    });

    expect(presentation).toMatchObject({
      actionLabel: 'System settings changed (legacy)',
      recordLabel: 'System settings',
      certainty: 'verified_legacy',
    });
  });

  it('recognizes a legacy tax configuration update only from its exact manual audit record', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'system_settings',
      entity_id: 'tax_configuration',
      description: 'Updated tax configuration',
      old_values: {
        include_staff_adjustments_in_pension_base: false,
        include_staff_adjustments_in_nhia_base: false,
        include_staff_adjustments_in_nhf_base: false,
      },
      new_values: {
        include_staff_adjustments_in_pension_base: true,
        include_staff_adjustments_in_nhia_base: false,
        include_staff_adjustments_in_nhf_base: false,
      },
      user_name: 'Terry Mash',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Tax settings changed (legacy)',
      recordLabel: 'Tax settings',
      summary: 'Terry Mash changed tax settings.',
      certainty: 'verified_legacy',
    });
  });

  it('identifies an untyped settings update without inventing which settings changed', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'settings',
      entity_id: null,
      description: 'PUT /api/v1/settings',
      new_values: {
        approval_workflow: [{ stage: 1, role: 'payroll_officer' }],
        payday_day: 25,
      },
      user_name: 'Terry Mash',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'System settings update (legacy)',
      recordLabel: 'System settings',
      summary:
        'Terry Mash submitted a system settings update; exact changed fields were not recorded.',
      detail:
        'Legacy entry — the settings route and after-snapshot were recorded, but no before-snapshot or event type was stored.',
      certainty: 'legacy_uncertain',
      changeKind: 'update',
    });
  });

  it('keeps recent legacy events uncertain when route or result evidence is incomplete', () => {
    const logs = [
      {
        action: 'create',
        entity: 'payroll',
        entity_id: 'batch-204',
        description:
          'POST /api/v1/payroll/batches/batch-204/generate-lines',
        new_values: {
          batch_id: 'batch-204',
          total_staff: 12,
          total_gross: 240000,
          total_deductions: 32000,
        },
      },
      {
        action: 'create',
        entity: 'deductions',
        entity_id: 'staff-deduction-204',
        description: 'POST /api/v1/deductions/staff',
        new_values: {
          id: 'staff-deduction-204',
          staff_id: 'staff-204',
          deduction_id: 'deduction-1',
        },
      },
      {
        action: 'login',
        entity: 'user',
        entity_id: 'user-204',
        user_id: 'another-user',
        description: 'User logged in',
      },
      {
        action: 'update',
        entity: 'settings',
        entity_id: 'general_settings',
        description: 'PUT /api/v1/settings',
        new_values: {
          updated_at: '2026-12-18T13:00:00.000Z',
        },
      },
      {
        action: 'update',
        entity: 'settings',
        entity_id: 'general_settings',
        description: 'PUT /api/v1/settings',
        old_values: {
          approval_workflow: [{ stage: 1, role: 'payroll_officer' }],
        },
        new_values: {
          approval_workflow: [{ stage: 1, role: 'payroll_officer' }],
        },
      },
      {
        action: 'update',
        entity: 'settings',
        entity_id: 'general_settings',
        description: 'PUT /api/v1/payroll/settings',
        old_values: {
          approval_workflow: [{ stage: 1, role: 'payroll_officer' }],
        },
        new_values: {
          approval_workflow: [
            { stage: 1, role: 'payroll_officer' },
            { stage: 2, role: 'checking' },
          ],
        },
      },
      {
        action: 'update',
        entity: 'system_settings',
        entity_id: 'tax_configuration',
        description: 'Updated tax configuration',
        old_values: {
          include_staff_adjustments_in_pension_base: false,
        },
        new_values: {
          include_staff_adjustments_in_pension_base: false,
        },
      },
    ];

    for (const log of logs) {
      expect(getAuditEventPresentation(log).certainty).toBe('legacy_uncertain');
    }
  });

  it('translates a legacy membership status change only when the stored transition proves it', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'cooperative_members',
      entity_id: 'membership-204',
      description: 'PUT /api/v1/cooperatives/members/membership-204',
      old_values: {
        status: 'active',
        staff_id: 'staff-204',
        staff_name: 'Ada Staff',
        cooperative_id: 'coop-1',
        cooperative_name: 'Judicial Cooperative',
      },
      new_values: {
        status: 'suspended',
        staff_id: 'staff-204',
        staff_name: 'Ada Staff',
        cooperative_id: 'coop-1',
        cooperative_name: 'Judicial Cooperative',
      },
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Cooperative membership suspended (legacy)',
      summary:
        'A user suspended a cooperative membership: Ada Staff in Judicial Cooperative.',
      certainty: 'verified_legacy',
    });
  });

  it('keeps legacy membership edits uncertain when the snapshots do not establish the operation', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'cooperative_members',
      entity_id: 'membership-204',
      description: 'PUT /api/v1/cooperatives/members/membership-204',
      old_values: {
        status: 'active',
        staff_id: 'staff-204',
        cooperative_id: 'coop-1',
        monthly_contribution: 10000,
      },
      new_values: {
        status: 'active',
        staff_id: 'staff-204',
        cooperative_id: 'coop-1',
        monthly_contribution: 12000,
      },
    });

    expect(presentation.certainty).toBe('legacy_uncertain');
  });

  it('labels incomplete or conflicting legacy data as uncertain without inferring an action', () => {
    const log = {
      action: 'create',
      entity: 'staff',
      description: 'POST /api/v1/staff',
      new_values: { id: 'staff-204', first_name: 'Ada' },
    };
    const original = structuredClone(log);
    const presentation = getAuditEventPresentation(log);

    expect(presentation).toMatchObject({
      actionLabel: 'Unclassified / uncertain',
      recordLabel: 'Unclassified audit entry',
      summary: 'This audit entry does not establish exactly what happened.',
      certainty: 'legacy_uncertain',
    });
    expect(log).toEqual(original);
  });

  it('does not verify an approval from the previous snapshot when the result is missing', () => {
    const presentation = getAuditEventPresentation({
      action: 'update',
      entity: 'loans',
      entity_id: 'application-204',
      description: 'PATCH /api/v1/loans/applications/application-204/approve',
      old_values: {
        status: 'approved',
        application_number: 'LA-204',
        loan_type_id: 'type-1',
      },
      new_values: {
        application_number: 'LA-204',
        loan_type_id: 'type-1',
      },
    });

    expect(presentation.certainty).toBe('legacy_uncertain');
  });

  it('does not verify legacy creation from old values alone', () => {
    const logs = [
      {
        action: 'create',
        entity: 'loans',
        entity_id: 'application-204',
        description: 'POST /api/v1/loans/applications',
        old_values: {
          application_number: 'LA-204',
          loan_type_id: 'type-1',
          amount_requested: 10000,
        },
      },
      {
        action: 'create',
        entity: 'cooperatives',
        entity_id: 'membership-204',
        description: 'POST /api/v1/cooperatives/members',
        old_values: {
          staff_id: 'staff-204',
          cooperative_id: 'coop-1',
          monthly_contribution: 12000,
        },
      },
      {
        action: 'update',
        entity: 'deductions',
        entity_id: 'deduction-204',
        description: 'PATCH /api/v1/deductions/global/deduction-204',
        old_values: { code: 'TAXADJ', name: 'Tax Adjustment' },
      },
    ];

    for (const log of logs) {
      expect(getAuditEventPresentation(log).certainty).toBe('legacy_uncertain');
    }
  });

  it('attributes an external deduction event to the validated integration', () => {
    const presentation = getAuditEventPresentation({
      event_type: 'external_deduction_created',
      new_values: {
        audit_actor: {
          type: 'integration',
          id: 'api-key-id',
          name: 'Payroll Connector',
        },
      },
    });

    expect(presentation.summary).toBe(
      'Integration Payroll Connector recorded a deduction.',
    );
  });

  it('does not reinterpret an unknown event type using the route', () => {
    const presentation = getAuditEventPresentation({
      event_type: 'future_event_type',
      action: 'delete',
      entity: 'users',
      description: 'DELETE /api/v1/users/123',
    });

    expect(presentation).toMatchObject({
      actionLabel: 'Unrecognized event',
      recordLabel: 'Audit entry',
      certainty: 'unrecognized',
    });
    expect(presentation.summary).not.toContain('deleted');
  });
});
