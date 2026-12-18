import { Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { DatabaseService } from '@common/database/database.service';
import { AuditService } from '../audit/audit.service';
import { AuditAction, AuditEventType } from '../audit/dto/audit.dto';

@Injectable()
export class SettingsService {
  private readonly taxConfigurationDefaults = {
    include_staff_adjustments_in_pension_base: false,
    include_staff_adjustments_in_nhia_base: false,
    include_staff_adjustments_in_nhf_base: false,
  };

  private readonly generalSettingsDefaults = {
    organization_name: 'Judicial Service Committee',
    organization_logo: '',
    payroll_prefix: 'JSC',
    payday_day: 25,
    auto_generate_payslips: true,
    app_version: '1.0.1',
    approval_workflow: [],
    tax_zones: [],
    allowed_grades: [3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17],
    enforce_2fa: false,
    single_session_only: false,
    inactivity_logout_minutes: 30,
    max_failed_login_attempts: 5,
    lockout_minutes: 15,
    geo_fencing_enabled: false,
    office_latitude: null,
    office_longitude: null,
    office_radius_meters: 100,
    allowed_ip_range: '',
    trusted_network_fallback: '',
    loan_management_enabled: true,
    cooperative_management_enabled: true,
  };

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditService: AuditService,
  ) {}

  async getSettings() {
    const result = await this.databaseService.queryOne(
      `SELECT value, updated_at FROM system_settings WHERE key = 'general_settings'`,
    );

    if (result?.value) {
      return {
        ...this.generalSettingsDefaults,
        ...result.value,
        allowed_grades: Array.isArray(result.value.allowed_grades)
          ? result.value.allowed_grades
          : this.generalSettingsDefaults.allowed_grades,
        created_at: new Date().toISOString(),
        updated_at: result.updated_at || new Date().toISOString(),
      };
    }

    return {
      ...this.generalSettingsDefaults,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  async updateSettings(settings: any, userId: string) {
    // Get old settings for audit log
    const oldSettings = await this.getSettings();
    const { created_at: _createdAt, updated_at: _updatedAt, ...existingSettings } = (oldSettings || {}) as Record<string, any>;

    // Extract only the fields we want to save to avoid pollution
    const {
      organization_name,
      organization_logo,
      payroll_prefix,
      payday_day,
      auto_generate_payslips,
      app_version,
      approval_workflow,
      tax_zones,
      allowed_grades,
      enforce_2fa,
      single_session_only,
      inactivity_logout_minutes,
      max_failed_login_attempts,
      lockout_minutes,
      geo_fencing_enabled,
      office_latitude,
      office_longitude,
      office_radius_meters,
      allowed_ip_range,
      trusted_network_fallback,
      loan_management_enabled,
      cooperative_management_enabled,
    } = settings;

    const parseBoolean = (v: any) => {
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return v !== 0;
      if (typeof v === 'string') {
        const s = v.trim().toLowerCase();
        return s === 'true' || s === '1' || s === 'yes' || s === 'on';
      }
      return false;
    };

    const value = {
      ...existingSettings,
      organization_name: organization_name ?? existingSettings.organization_name ?? this.generalSettingsDefaults.organization_name,
      organization_logo: organization_logo ?? existingSettings.organization_logo ?? this.generalSettingsDefaults.organization_logo,
      payroll_prefix: payroll_prefix ?? existingSettings.payroll_prefix ?? this.generalSettingsDefaults.payroll_prefix,
      payday_day: payday_day ?? existingSettings.payday_day ?? this.generalSettingsDefaults.payday_day,
      auto_generate_payslips: parseBoolean(
        auto_generate_payslips ?? existingSettings.auto_generate_payslips ?? this.generalSettingsDefaults.auto_generate_payslips,
      ),
      app_version: app_version ?? existingSettings.app_version ?? this.generalSettingsDefaults.app_version,
      approval_workflow: Array.isArray(approval_workflow)
        ? approval_workflow
        : Array.isArray(existingSettings.approval_workflow)
          ? existingSettings.approval_workflow
          : this.generalSettingsDefaults.approval_workflow,
      tax_zones: Array.isArray(tax_zones)
        ? tax_zones
        : Array.isArray(existingSettings.tax_zones)
          ? existingSettings.tax_zones
          : this.generalSettingsDefaults.tax_zones,
      allowed_grades: Array.isArray(allowed_grades)
        ? allowed_grades
        : Array.isArray(existingSettings.allowed_grades)
          ? existingSettings.allowed_grades
          : [3,4,5,6,7,8,9,10,12,13,14,15,16,17],
      enforce_2fa: parseBoolean(enforce_2fa ?? existingSettings.enforce_2fa ?? this.generalSettingsDefaults.enforce_2fa),
      single_session_only: parseBoolean(single_session_only ?? existingSettings.single_session_only ?? this.generalSettingsDefaults.single_session_only),
      inactivity_logout_minutes: Number.isFinite(Number(inactivity_logout_minutes))
        ? Math.max(0, Number(inactivity_logout_minutes))
        : Number.isFinite(Number(existingSettings.inactivity_logout_minutes))
          ? Math.max(0, Number(existingSettings.inactivity_logout_minutes))
          : 30,
      max_failed_login_attempts: Number.isFinite(Number(max_failed_login_attempts))
        ? Math.max(1, Number(max_failed_login_attempts))
        : Number.isFinite(Number(existingSettings.max_failed_login_attempts))
          ? Math.max(1, Number(existingSettings.max_failed_login_attempts))
          : 5,
      lockout_minutes: Number.isFinite(Number(lockout_minutes))
        ? Math.max(1, Number(lockout_minutes))
        : Number.isFinite(Number(existingSettings.lockout_minutes))
          ? Math.max(1, Number(existingSettings.lockout_minutes))
          : 15,
      geo_fencing_enabled: parseBoolean(
        geo_fencing_enabled ?? existingSettings.geo_fencing_enabled ?? this.generalSettingsDefaults.geo_fencing_enabled,
      ),
      office_latitude: office_latitude !== undefined
        ? (Number.isFinite(Number(office_latitude)) ? Number(office_latitude) : null)
        : existingSettings.office_latitude ?? null,
      office_longitude: office_longitude !== undefined
        ? (Number.isFinite(Number(office_longitude)) ? Number(office_longitude) : null)
        : existingSettings.office_longitude ?? null,
      office_radius_meters: Number.isFinite(Number(office_radius_meters)) && Number(office_radius_meters) > 0
        ? Number(office_radius_meters)
        : Number.isFinite(Number(existingSettings.office_radius_meters)) && Number(existingSettings.office_radius_meters) > 0
          ? Number(existingSettings.office_radius_meters)
          : 100,
      allowed_ip_range: typeof allowed_ip_range === 'string'
        ? allowed_ip_range.trim()
        : typeof existingSettings.allowed_ip_range === 'string'
          ? existingSettings.allowed_ip_range.trim()
          : '',
      trusted_network_fallback: typeof trusted_network_fallback === 'string'
        ? trusted_network_fallback.trim()
        : typeof existingSettings.trusted_network_fallback === 'string'
          ? existingSettings.trusted_network_fallback.trim()
          : '',
      loan_management_enabled: parseBoolean(
        loan_management_enabled ?? existingSettings.loan_management_enabled ?? this.generalSettingsDefaults.loan_management_enabled,
      ),
      cooperative_management_enabled: parseBoolean(
        cooperative_management_enabled
          ?? existingSettings.cooperative_management_enabled
          ?? this.generalSettingsDefaults.cooperative_management_enabled,
      ),
    };

    await this.databaseService.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('general_settings', $1, NOW())
       ON CONFLICT (key) 
       DO UPDATE SET value = $1, updated_at = NOW()`,
      [value],
    );

    const changedKeys = Object.keys(value).filter(
      (key) => !isDeepStrictEqual(existingSettings[key], value[key]),
    );
    const isApprovalWorkflowOnlyChange =
      changedKeys.length === 1 && changedKeys[0] === 'approval_workflow';
    const oldValues = Object.fromEntries(
      changedKeys.map((key) => [key, existingSettings[key]]),
    );
    const newValues = Object.fromEntries(
      changedKeys.map((key) => [key, value[key]]),
    );

    await this.auditService.log({
      userId,
      action: AuditAction.UPDATE,
      entity: 'system_settings',
      entityId: 'general_settings',
      description: isApprovalWorkflowOnlyChange
        ? 'Updated approval workflow'
        : 'Updated system settings',
      eventType: isApprovalWorkflowOnlyChange
        ? AuditEventType.APPROVAL_WORKFLOW_UPDATED
        : AuditEventType.SYSTEM_SETTINGS_UPDATED,
      oldValues,
      newValues,
    });

    return this.getSettings();
  }

  async isFeatureEnabled(featureKey: 'loan_management' | 'cooperative_management') {
    const settings = await this.getSettings();
    if (featureKey === 'loan_management') {
      return settings.loan_management_enabled !== false;
    }
    return settings.cooperative_management_enabled !== false;
  }

  async getModuleAvailability() {
    const settings = await this.getSettings();
    return {
      loan_management_enabled: settings.loan_management_enabled !== false,
      cooperative_management_enabled: settings.cooperative_management_enabled !== false,
    };
  }

  async getTaxConfiguration() {
    const result = await this.databaseService.queryOne(
      `SELECT tax_configuration FROM system_settings WHERE key = 'general_settings'`,
    );
    return {
      ...this.taxConfigurationDefaults,
      ...(result?.tax_configuration || {}),
    };
  }

  async updateTaxConfiguration(config: any, userId: string) {
    const oldConfig = await this.getTaxConfiguration();
    const updatedConfig = {
      ...oldConfig,
      ...(config || {}),
    };
    for (const key of Object.keys(this.taxConfigurationDefaults) as Array<
      keyof typeof this.taxConfigurationDefaults
    >) {
      updatedConfig[key] = updatedConfig[key] === true;
    }

    await this.databaseService.query(
      `UPDATE system_settings 
       SET tax_configuration = $1, updated_at = NOW() 
       WHERE key = 'general_settings'`,
      [updatedConfig],
    );

    // Audit Log
    await this.auditService.log({
      userId,
      action: AuditAction.UPDATE,
      entity: 'system_settings',
      entityId: 'tax_configuration',
      description: 'Updated tax configuration',
      eventType: AuditEventType.TAX_CONFIGURATION_UPDATED,
      oldValues: oldConfig,
      newValues: updatedConfig,
    });

    return this.getTaxConfiguration();
  }
}
