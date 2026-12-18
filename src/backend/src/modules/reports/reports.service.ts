import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Storage } from '@google-cloud/storage';
import { DatabaseService } from '@common/database/database.service';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { SettingsService } from '../settings/settings.service';
import {
  CreateReportTemplateDto,
  UpdateReportTemplateDto,
  ExecuteReportDto,
  ScheduleReportDto,
  ShareReportDto,
  ReportConfigDto,
  ReportFilterDto,
  ReportJoinDto,
  PreviewReportDto,
  FilterOperator,
  DataSource,
  ExportFormat,
} from './dto/report.dto';
import { REPORT_DATA_SOURCES } from './report-data-sources.config';
import { buildPayrollGradeStepOrderBy, comparePayrollGradeAndStep } from './payroll-grade-sort';
import {
  getActivePayrollBankScheduleComponentColumns,
  getPayrollBankScheduleComponents,
} from './payroll-bank-schedule-components';

type RelationshipEdge = NonNullable<DataSource['relationshipGraph']>[number];
type JoinPlanStep = {
  edge: RelationshipEdge;
  joinType: string;
  sourceRef: string;
  targetRef: string;
  targetTable: string;
};

const STAFF_ROW_SOURCE_TABLES = new Set([
  'payroll_lines',
  'loan_applications',
  'loan_disbursements',
  'loan_repayments',
  'cooperative_members',
  'cooperative_contributions',
  'leave_requests',
]);

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);
  private readonly allowedJoinTypes = new Set(['INNER', 'LEFT', 'RIGHT']);
  private readonly allowedSortDirections = new Set(['ASC', 'DESC']);
  private readonly maxReportLimit = 1000;
  private readonly defaultResultPageSize = 100;
  private readonly maxResultPageSize = 100;
  private readonly defaultTemplatePageSize = 100;
  private readonly maxTemplatePageSize = 100;
  private readonly defaultHistoryPageSize = 100;
  private readonly maxHistoryPageSize = 100;
  private readonly maxAsyncExportRows = 10000;
  private readonly maxConcurrentAsyncExports = 1;
  private activeAsyncExports = 0;
  private readonly executionTimeoutMs = 15000;
  private readonly storage = new Storage();
  private readonly validTablePattern = /^[a-z0-9_]+$/i;
  private readonly validFieldPattern = /^[a-z0-9_]+$/i;
  private readonly validAliasPattern = /^[a-z0-9 _()-]+$/i;
  private isTemplateNameUniqueViolation(error: any): boolean {
    const code = String(error?.code || '');
    const constraint = String(error?.constraint || '');
    const message = String(error?.message || '');
    return (
      code === '23505' &&
      (constraint.toLowerCase().includes('unique_template_name') ||
        message.toLowerCase().includes('unique_template_name') ||
        message.toLowerCase().includes('report_templates') ||
        message.toLowerCase().includes('duplicate key value'))
    );
  }
  private readonly dataSources: DataSource[] = REPORT_DATA_SOURCES;
  private readonly relationshipGraph: RelationshipEdge[] = this.buildRelationshipGraph();

  constructor(
    private databaseService: DatabaseService,
    private settingsService: SettingsService,
    private configService: ConfigService,
  ) {}

  private toDeductionsArray(value: any) {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private toPayrollArray(value: any) {
    return this.toDeductionsArray(value);
  }

  private amount(value: any) {
    const parsed = Number(value || 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private parseObject(value: any) {
    if (!value) return {};
    if (typeof value === 'object') return value;
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private async getModuleAvailability() {
    return this.settingsService.getModuleAvailability().catch(() => ({
      loan_management_enabled: true,
      cooperative_management_enabled: true,
    }));
  }

  private isDataSourceBlocked(
    table: string,
    availability: { loan_management_enabled: boolean; cooperative_management_enabled: boolean },
  ) {
    const loanTables = new Set(['loan_types', 'loan_applications', 'loan_disbursements', 'loan_repayments']);
    const cooperativeTables = new Set(['cooperatives', 'cooperative_members', 'cooperative_contributions']);
    if (!availability.loan_management_enabled && loanTables.has(table)) {
      return true;
    }
    if (!availability.cooperative_management_enabled && cooperativeTables.has(table)) {
      return true;
    }
    return false;
  }

  private assertConfigUsesEnabledModules(
    config: ReportConfigDto,
    availability: { loan_management_enabled: boolean; cooperative_management_enabled: boolean },
  ) {
    const blockedTables = Array.from(this.getTablesUsed(config)).filter((table) =>
      this.isDataSourceBlocked(table, availability),
    );

    if (blockedTables.length === 0) {
      return;
    }

    const hasLoanTable = blockedTables.some((table) =>
      ['loan_types', 'loan_applications', 'loan_disbursements', 'loan_repayments'].includes(table),
    );
    const hasCooperativeTable = blockedTables.some((table) =>
      ['cooperatives', 'cooperative_members', 'cooperative_contributions'].includes(table),
    );

    if (hasLoanTable && !availability.loan_management_enabled) {
      throw new BadRequestException('Loan management is currently disabled by admin settings.');
    }

    if (hasCooperativeTable && !availability.cooperative_management_enabled) {
      throw new BadRequestException('Cooperative management is currently disabled by admin settings.');
    }
  }

  // ==================== STANDARD REPORTS ====================

  /**
   * Get Staff Report
   */
  async getStaffReport(filters: { department?: string; status?: string }) {
    const params: any[] = [];
    let whereClause = ` AND s.status = 'active'`;

    if (filters.department) {
      if (filters.department === 'Unassigned') {
        whereClause += ` AND s.department_id IS NULL`;
      } else {
        params.push(filters.department);
        whereClause += ` AND d.name = $${params.length}`;
      }
    }

    const query = `
      SELECT
        s.staff_number,
        s.first_name,
        s.last_name,
        s.status,
        d.name as department,
        s.grade_level,
        s.step,
        s.current_basic_salary as basic_salary
      FROM staff s
      LEFT JOIN departments d ON s.department_id = d.id
      WHERE 1=1 ${whereClause}
      ORDER BY ${buildPayrollGradeStepOrderBy('s.grade_level', 's.step', 's.staff_number')}
    `;

    const staff = await this.databaseService.query(query, params);
    staff.sort(comparePayrollGradeAndStep);

    // Calculate aggregates
    const by_department: Record<string, number> = {};
    const by_grade: Record<string, number> = {};

    staff.forEach((s: any) => {
      const dept = s.department || 'Unassigned';
      const grade = `GL ${s.grade_level || '?'}`;
      
      by_department[dept] = (by_department[dept] || 0) + 1;
      by_grade[grade] = (by_grade[grade] || 0) + 1;
    });

    // Format for frontend
    return {
      total: staff.length,
      by_department,
      by_grade,
      staff: staff.map((s: any) => ({
        staff_number: s.staff_number,
        status: s.status,
        bio_data: { first_name: s.first_name, last_name: s.last_name },
        appointment: { department: s.department || 'Unassigned' },
        salary_info: {
          grade_level: s.grade_level,
          step: s.step,
          basic_salary: parseFloat(s.basic_salary)
        }
      }))
    };
  }

  /**
   * Get Payroll Report
   */
  async getPayrollReport(month: string) {
    try {
      this.logger.log(`Generating payroll report for month: ${month}`);
      
      const batch = await this.databaseService.queryOne(
        `SELECT * FROM payroll_batches WHERE payroll_month = $1 LIMIT 1`,
        [month]
      );

      if (!batch) {
        this.logger.warn(`No payroll batch found for month: ${month}`);
        return null;
      }

      this.logger.log(`Found batch ${batch.id} for month ${month}`);

      const lines = await this.databaseService.query(
        `SELECT pl.*, s.staff_number, s.first_name, s.middle_name, s.last_name,
                COALESCE(pl.grade_level::text, s.grade_level::text) as sort_grade_level,
                COALESCE(pl.step::text, s.step::text) as sort_step
         FROM payroll_lines pl
         JOIN staff s ON pl.staff_id = s.id
         WHERE pl.payroll_batch_id = $1`,
        [batch.id]
      );

      lines.sort((a: any, b: any) => comparePayrollGradeAndStep(
        { grade_level: a.sort_grade_level ?? a.grade_level, step: a.sort_step ?? a.step, staff_number: a.staff_number },
        { grade_level: b.sort_grade_level ?? b.grade_level, step: b.sort_step ?? b.step, staff_number: b.staff_number },
      ));
      this.logger.log(`Found ${lines.length} payroll lines for batch ${batch.id}`);

      return {
        summary: {
          total_staff: batch.total_staff,
          total_basic: parseFloat(batch.total_gross) * 0.7, // Approximation
          total_gross: parseFloat(batch.total_gross),
          total_deductions: parseFloat(batch.total_gross) - parseFloat(batch.total_net),
          total_net: parseFloat(batch.total_net),
        },
        lines: lines.map((l: any) => {
          const basicSalary = parseFloat(l.basic_salary || '0');
          const grossPay = parseFloat(l.gross_pay || '0');
          return {
            staff_number: l.staff_number,
            staff_name: [l.first_name, l.middle_name, l.last_name].filter(Boolean).join(' ').trim(),
            grade_level: l.sort_grade_level ?? l.grade_level,
            step: l.sort_step ?? l.step,
            basic_salary: basicSalary,
            total_allowances: grossPay - basicSalary,
            gross_pay: grossPay,
            total_deductions: parseFloat(l.total_deductions || '0'),
            net_pay: parseFloat(l.net_pay || '0')
          };
        })
      };
    } catch (error) {
      this.logger.error(`Error generating payroll report for ${month}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async getPayrollBankSchedule(month: string, grouping: 'bank' | 'bank_group' = 'bank') {
    const batch = await this.databaseService.queryOne(
      `SELECT * FROM payroll_batches WHERE payroll_month = $1 LIMIT 1`,
      [month],
    );

    if (!batch) {
      return null;
    }

    const rawLines = await this.databaseService.query(
      `SELECT 
        pl.bank_name,
        pl.bank_group_id,
        pl.bank_group_name,
        pl.grade_level,
        pl.step,
        pl.account_number,
        pl.basic_salary,
        pl.allowances,
        pl.deductions,
        pl.gross_pay,
        pl.total_deductions,
        pl.net_pay,
        pl.staff_number,
        pl.staff_name
      FROM payroll_lines pl
      WHERE pl.payroll_batch_id = $1
      ORDER BY pl.bank_name NULLS LAST, pl.bank_group_name NULLS LAST, pl.staff_number ASC`,
      [batch.id],
    );

    const lines = (rawLines || []).map((l: any) => {
      const bankName = String(l.bank_name || '').trim() || 'Unknown Bank';
      const bankGroupName = String(l.bank_group_name || '').trim() || 'Unassigned Bank Group';
      const accountNumber = String(l.account_number || '').trim() || '';
      const toAmount = (value: any) => {
        const amount = typeof value === 'number' ? value : parseFloat(value || '0');
        return Number.isFinite(amount) ? amount : 0;
      };
      return {
        bank_name: bankName,
        bank_group_id: l.bank_group_id || null,
        bank_group_name: bankGroupName,
        grade_level: l.grade_level,
        step: l.step,
        staff_number: l.staff_number,
        staff_name: l.staff_name,
        account_number: accountNumber,
        ...getPayrollBankScheduleComponents(l),
        gross_pay: toAmount(l.gross_pay),
        total_deductions: toAmount(l.total_deductions),
        net_pay: toAmount(l.net_pay),
        has_bank_details: Boolean(bankName && accountNumber),
      };
    });

    const groupMap = new Map<string, any>();
    for (const line of lines) {
      const key = grouping === 'bank_group'
        ? String(line.bank_group_id || line.bank_group_name)
        : line.bank_name;
      const groupLabel = grouping === 'bank_group' ? line.bank_group_name : line.bank_name;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          group_key: key,
          group_label: groupLabel,
          grouping,
          bank_name: line.bank_name,
          bank_group_id: line.bank_group_id,
          bank_group_name: line.bank_group_name,
          total_staff: 0,
          total_gross: 0,
          total_deductions: 0,
          total_net: 0,
          lines: [],
        });
      }
      const entry = groupMap.get(key);
      entry.total_staff += 1;
      entry.total_gross += line.gross_pay;
      entry.total_deductions += line.total_deductions;
      entry.total_net += line.net_pay;
      entry.lines.push(line);
    }

    groupMap.forEach((group) => {
      group.lines.sort(comparePayrollGradeAndStep);
    });

    const groups = Array.from(groupMap.values()).sort((a, b) =>
      String(a.group_label).localeCompare(String(b.group_label), undefined, { sensitivity: 'base' }),
    );

    const uniqueBankCount = new Set(lines.map((line) => line.bank_name)).size;
    const totals = {
      total_groups: groups.length,
      total_banks: uniqueBankCount,
      total_staff: lines.length,
      total_gross: groups.reduce((sum, group) => sum + (group.total_gross || 0), 0),
      total_deductions: groups.reduce((sum, group) => sum + (group.total_deductions || 0), 0),
      total_net: groups.reduce((sum, group) => sum + (group.total_net || 0), 0),
      total_amount: groups.reduce((sum, group) => sum + (group.total_net || 0), 0),
      missing_bank_details: lines.filter((l) => !l.account_number || l.bank_name === 'Unknown Bank').length,
      missing_group_assignments: lines.filter((l) => !l.bank_group_id).length,
    };

    return {
      month,
      grouping,
      batch: {
        id: batch.id,
        batch_number: batch.batch_number,
        payroll_month: batch.payroll_month,
        status: batch.status,
      },
      component_columns: getActivePayrollBankScheduleComponentColumns(rawLines),
      totals,
      groups,
    };
  }

  /**
   * Get Variance Report
   */
  async getVarianceReport(month1: string, month2: string, bankGroupId?: string) {
    const eligibleStatuses = `('approved', 'ready_for_payment', 'paid')`;
    const findBatch = (month: string) => this.databaseService.queryOne(
      `SELECT * FROM payroll_batches
       WHERE payroll_month = $1 AND status IN ${eligibleStatuses}
       ORDER BY CASE status WHEN 'paid' THEN 1 WHEN 'ready_for_payment' THEN 2 ELSE 3 END,
                updated_at DESC NULLS LAST
       LIMIT 1`,
      [month],
    );
    const [batch1, batch2] = await Promise.all([findBatch(month1), findBatch(month2)]);

    const loadLines = async (batch: any) => batch
      ? this.databaseService.query(
        `SELECT pl.*, s.staff_number, s.first_name, s.middle_name, s.last_name,
                COALESCE(pl.bank_group_id, s.bank_group_id) as resolved_bank_group_id,
                COALESCE(NULLIF(pl.bank_group_name, ''), bg.group_name) as resolved_bank_group_name
         FROM payroll_lines pl
         LEFT JOIN staff s ON pl.staff_id = s.id
         LEFT JOIN bank_groups bg ON bg.id = COALESCE(pl.bank_group_id, s.bank_group_id)
         WHERE pl.payroll_batch_id = $1`,
        [batch.id],
      )
      : [];
    const [rawLines1, rawLines2] = await Promise.all([loadLines(batch1), loadLines(batch2)]);
    const promotionRows = await this.databaseService.query(
      `SELECT
         p.staff_id,
         p.old_grade_level,
         p.old_step,
         p.new_grade_level,
         p.new_step,
         p.old_basic_salary,
         p.new_basic_salary,
         COALESCE(p.promotion_date::date, p.effective_date) as promotion_effective_date,
         p.promotion_type,
         p.remarks
       FROM promotions p
       WHERE p.status = 'approved'
         AND COALESCE(p.promotion_date::date, p.effective_date) >= TO_DATE($1 || '-01', 'YYYY-MM-DD')
         AND COALESCE(p.promotion_date::date, p.effective_date) < (TO_DATE($1 || '-01', 'YYYY-MM-DD') + INTERVAL '1 month')
       ORDER BY COALESCE(p.promotion_date::date, p.effective_date) ASC`,
      [month2],
    );
    const allLines = [...rawLines1, ...rawLines2];
    const bankGroups = Array.from(new Map(allLines.map((line: any) => {
      const id = line.resolved_bank_group_id || `name:${line.resolved_bank_group_name || 'unassigned'}`;
      return [String(id), { id: line.resolved_bank_group_id || null, name: line.resolved_bank_group_name || 'Unassigned Bank Group' }];
    })).values()).sort((a: any, b: any) => a.name.localeCompare(b.name));
    const matchesBankGroup = (line: any) => !bankGroupId || String(line.resolved_bank_group_id || '') === String(bankGroupId);
    const lines1 = rawLines1.filter(matchesBankGroup);
    const lines2 = rawLines2.filter(matchesBankGroup);
    const normalize = (line: any) => {
      const allowances = this.toPayrollArray(line.allowances);
      const deductions = this.toPayrollArray(line.deductions);
      const taxDetails = this.parseObject(line.tax_details);
      const allowanceMap: Record<string, number> = {};
      const deductionMap: Record<string, number> = {};
      const allowanceLabels: Record<string, any> = {};
      const deductionLabels: Record<string, any> = {};
      allowances.forEach((item: any) => {
        const code = String(item?.code || item?.name || 'Allowance');
        const key = `allowance:${code}`;
        allowanceMap[key] = (allowanceMap[key] || 0) + this.amount(item?.amount);
        allowanceLabels[key] = { key, code, label: String(item?.name || item?.code || 'Allowance') };
      });
      let paye = 0;
      deductions.forEach((item: any) => {
        const code = String(item?.code || item?.name || 'Deduction');
        const name = String(item?.name || item?.code || 'Deduction');
        const value = this.amount(item?.amount);
        if (['TAX', 'PAYE'].includes(code.toUpperCase()) || String(item?.remittance_key || '').toUpperCase() === 'PAYE' || name.toLowerCase().includes('paye')) {
          paye += value;
        } else {
          const key = `deduction:${code}`;
          deductionMap[key] = (deductionMap[key] || 0) + value;
          deductionLabels[key] = { key, code, label: name };
        }
      });
      paye = paye || this.amount(taxDetails.monthly_tax || taxDetails.total_tax || taxDetails.paye);
      if (!paye) {
        paye = this.amount(taxDetails.regular_monthly_tax) + this.amount(taxDetails.paye_on_promotion_arrears);
      }
      const key = String(line.staff_id || line.staff_number || `${line.first_name}-${line.last_name}`);
      return {
        key,
        staff_id: line.staff_id,
        staff_number: line.staff_number || line.staff_id,
        staff_name: line.staff_name || [line.first_name, line.middle_name, line.last_name].filter(Boolean).join(' ').trim(),
        grade_level: line.grade_level,
        step: line.step,
        bank_group_id: line.resolved_bank_group_id || null,
        bank_group: line.resolved_bank_group_name || 'Unassigned Bank Group',
        basic: this.amount(line.basic_salary),
        gross: this.amount(line.gross_pay),
        deductions: this.amount(line.total_deductions),
        paye,
        net: this.amount(line.net_pay),
        allowances: allowanceMap,
        deductionsByCode: deductionMap,
        allowanceLabels,
        deductionLabels,
        promotionArrears: allowances.filter((item: any) => String(item?.code || '').toUpperCase().includes('ARREAR'))
          .reduce((sum: number, item: any) => sum + this.amount(item?.amount), 0),
      };
    };
    const left = new Map(lines1.map((line: any) => [normalize(line).key, normalize(line)]));
    const right = new Map(lines2.map((line: any) => [normalize(line).key, normalize(line)]));
    const promotionsByStaff = new Map<string, any[]>();
    for (const promotion of promotionRows || []) {
      const key = String(promotion.staff_id || '').trim();
      if (!key) continue;
      promotionsByStaff.set(key, [...(promotionsByStaff.get(key) || []), promotion]);
    }
    const keys = Array.from(new Set([...left.keys(), ...right.keys()]));
    const allowanceColumns = new Map<string, any>();
    const deductionColumns = new Map<string, any>();
    [...left.values(), ...right.values()].forEach((line: any) => {
      Object.values(line.allowanceLabels).forEach((item: any) => allowanceColumns.set(item.key, item));
      Object.values(line.deductionLabels).forEach((item: any) => deductionColumns.set(item.key, item));
    });
    const safeVariance = (currentValue: number | null | undefined, previousValue: number | null | undefined) => {
      if (currentValue == null || previousValue == null) return 0;
      return this.amount(currentValue) - this.amount(previousValue);
    };
    const componentDelta = (a: any, b: any, mapName: string) => {
      const mapA = a?.[mapName] || {};
      const mapB = b?.[mapName] || {};
      return Array.from(new Set([...Object.keys(mapA), ...Object.keys(mapB)])).map((key) => ({
        key,
        month1: this.amount(mapA[key]),
        month2: this.amount(mapB[key]),
        variance: this.amount(mapB[key]) - this.amount(mapA[key]),
      })).filter((item) => item.month1 !== 0 || item.month2 !== 0);
    };
    const formatAmountChange = (amount: number) => {
      const rounded = Math.round(Math.abs(amount) * 100) / 100;
      return `₦${rounded.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    };
    const describeComponentChange = (label: string, variance: number) => {
      if (variance > 0) return `${label} increased by ${formatAmountChange(variance)}`;
      if (variance < 0) return `${label} decreased by ${formatAmountChange(variance)}`;
      return '';
    };
    const rows = keys.map((key, index) => {
      const a: any = left.get(key);
      const b: any = right.get(key);
      const source = b || a;
      const allowanceVariance = componentDelta(a, b, 'allowances');
      const deductionVariance = componentDelta(a, b, 'deductionsByCode');
      const details: string[] = [];
      if (!a) {
        details.push(`Newly included in ${month2} payroll`);
      } else if (!b) {
        details.push(`Not included in ${month2} payroll`);
      } else {
        const staffPromotions = promotionsByStaff.get(String(source.staff_id || '').trim()) || [];
        const gradeChanged = String(a.grade_level ?? '') !== String(b.grade_level ?? '') || String(a.step ?? '') !== String(b.step ?? '');
        if (staffPromotions.length > 0 || gradeChanged) {
          const promotion = staffPromotions[staffPromotions.length - 1];
          if (promotion) {
            details.push(
              `Promotion: GL ${promotion.old_grade_level}/Step ${promotion.old_step} → GL ${promotion.new_grade_level}/Step ${promotion.new_step}`,
            );
          } else {
            details.push(`Grade/step changed: GL ${a.grade_level ?? '-'} / Step ${a.step ?? '-'} → GL ${b.grade_level ?? '-'} / Step ${b.step ?? '-'}`);
          }
        }

        allowanceVariance.forEach((item) => {
          const label = item.key.replace(/^allowance:/, '').replace(/_/g, ' ');
          const change = describeComponentChange(label, item.variance);
          if (change) details.push(change);
        });
        deductionVariance.forEach((item) => {
          const label = item.key.replace(/^deduction:/, '').replace(/_/g, ' ');
          const change = describeComponentChange(label, item.variance);
          if (change) details.push(change);
        });

        const promotionArrearsVariance = this.amount(b.promotionArrears) - this.amount(a.promotionArrears);
        if (promotionArrearsVariance !== 0) {
          const change = describeComponentChange(
            staffPromotions.length > 0 ? 'Promotion arrears' : 'Arrears',
            promotionArrearsVariance,
          );
          if (change) details.push(change);
        }

        const basicVariance = this.amount(b.basic) - this.amount(a.basic);
        if (basicVariance !== 0 && !gradeChanged && staffPromotions.length === 0) {
          const change = describeComponentChange('Basic salary', basicVariance);
          if (change) details.push(change);
        }
      }
      const variance = (field: string) => safeVariance(b?.[field], a?.[field]);
      const hasChange = details.length > 0 ||
        ['basic', 'gross', 'deductions', 'paye', 'net'].some((field) => variance(field) !== 0) ||
        allowanceVariance.some((item) => item.variance !== 0) || deductionVariance.some((item) => item.variance !== 0);
      return {
        sn: index + 1,
        staff_id: source.staff_id,
        staff_number: source.staff_number,
        staff_name: source.staff_name || 'Unknown',
        grade_level: source.grade_level,
        step: source.step,
        bank_group_id: source.bank_group_id,
        bank_group: source.bank_group,
        change_type: !a ? 'new_staff' : !b ? 'exited_staff' : hasChange ? 'changed' : 'unchanged',
        variation_details: details.length ? details.join('; ') : 'No change',
        basic_month1: this.amount(a?.basic), basic_month2: this.amount(b?.basic), basic_variance: variance('basic'),
        gross_month1: this.amount(a?.gross), gross_month2: this.amount(b?.gross), gross_variance: variance('gross'),
        paye_month1: this.amount(a?.paye), paye_month2: this.amount(b?.paye), paye_variance: variance('paye'),
        deductions_month1: this.amount(a?.deductions), deductions_month2: this.amount(b?.deductions), deductions_variance: variance('deductions'),
        net_month1: this.amount(a?.net), net_month2: this.amount(b?.net), net_variance: variance('net'),
        promotion_arrears_month1: this.amount(a?.promotionArrears), promotion_arrears_month2: this.amount(b?.promotionArrears), promotion_arrears_variance: variance('promotionArrears'),
        allowance_values_month1: a?.allowances || {}, allowance_values_month2: b?.allowances || {},
        deduction_values_month1: a?.deductionsByCode || {}, deduction_values_month2: b?.deductionsByCode || {},
        allowance_variances: allowanceVariance, deduction_variances: deductionVariance,
      };
    });
    rows.sort(comparePayrollGradeAndStep);
    rows.forEach((row: any, index) => {
      row.sn = index + 1;
    });
    const total = (field: string) => rows.reduce((sum, row: any) => sum + this.amount(row[field]), 0);
    const summary = {
      additions: rows.filter((row) => row.change_type === 'new_staff').length,
      exits: rows.filter((row) => row.change_type === 'exited_staff').length,
      changed_staff: rows.filter((row) => row.change_type === 'changed').length,
      unchanged_staff: rows.filter((row) => row.change_type === 'unchanged').length,
      total_basic: { month1: total('basic_month1'), month2: total('basic_month2'), variance: total('basic_variance') },
      total_gross: { month1: total('gross_month1'), month2: total('gross_month2'), variance: total('gross_variance') },
      total_paye: { month1: total('paye_month1'), month2: total('paye_month2'), variance: total('paye_variance') },
      total_deductions: { month1: total('deductions_month1'), month2: total('deductions_month2'), variance: total('deductions_variance') },
      total_net: { month1: total('net_month1'), month2: total('net_month2'), variance: total('net_variance') },
    };
    const net1 = summary.total_net.month1;
    const net2 = summary.total_net.month2;
    const hasPreviousData = Boolean(batch1 && lines1.length > 0);
    const amountChange = hasPreviousData ? net2 - net1 : 0;
    const percentageChange = hasPreviousData ? (net1 === 0 ? (net2 === 0 ? 0 : 100) : (amountChange / net1) * 100) : 0;
    return {
      month1: { month: month1, status: batch1?.status || null, batch_number: batch1?.batch_number || null, total_staff: lines1.length, total_basic: summary.total_basic.month1, total_gross: summary.total_gross.month1, total_deductions: summary.total_deductions.month1, total_paye: summary.total_paye.month1, total_net: net1 },
      month2: { month: month2, status: batch2?.status || null, batch_number: batch2?.batch_number || null, total_staff: lines2.length, total_basic: summary.total_basic.month2, total_gross: summary.total_gross.month2, total_deductions: summary.total_deductions.month2, total_paye: summary.total_paye.month2, total_net: net2 },
      variance: { staff_change: hasPreviousData ? lines2.length - lines1.length : 0, amount_change: amountChange, percentage_change: percentageChange },
      summary,
      bank_group_id: bankGroupId || null,
      bank_groups: bankGroups,
      allowance_columns: Array.from(allowanceColumns.values()),
      deduction_columns: Array.from(deductionColumns.values()),
      rows,
      warnings: [!batch1 ? `No approved, ready for payment, or paid batch found for ${month1}` : '', !batch2 ? `No approved, ready for payment, or paid batch found for ${month2}` : ''].filter(Boolean),
    };
  }

  /**
   * Get Remittance Report
   */
  async getRemittanceDeductionTypes() {
    return this.databaseService.query(
      `SELECT id, code, name
       FROM deductions
       WHERE include_in_remittance_report = TRUE
         AND UPPER(code) <> 'TAX'
       ORDER BY name, code`,
    );
  }

  private async getCooperativeRemittanceReport(lines: any[]) {
    const deductionsByLine = (lines || []).map((line) => ({
      line,
      deductions: this.toDeductionsArray(line.deductions),
    }));
    const loanDisbursementIds = Array.from(new Set(
      deductionsByLine.flatMap(({ deductions }) => deductions
        .filter((deduction: any) => deduction?.loan_disbursement_id && !deduction?.cooperative_id)
        .map((deduction: any) => String(deduction.loan_disbursement_id))),
    ));

    const loanEntities = loanDisbursementIds.length > 0
      ? await this.databaseService.query(
          `SELECT ld.id AS loan_disbursement_id, c.id AS cooperative_id,
                  c.code AS cooperative_code, c.name AS cooperative_name
           FROM loan_disbursements ld
           JOIN loan_applications la ON la.id = ld.loan_application_id
           JOIN loan_types lt ON lt.id = la.loan_type_id
           JOIN cooperatives c ON c.id = lt.cooperative_id
           WHERE ld.id = ANY($1::uuid[])`,
          [loanDisbursementIds],
        )
      : [];
    const loanEntityByDisbursement = new Map(
      loanEntities.map((entity: any) => [String(entity.loan_disbursement_id), entity]),
    );
    const cooperativeIds = Array.from(new Set(
      deductionsByLine.flatMap(({ deductions }) => deductions
        .filter((deduction: any) =>
          (deduction?.is_cooperative || deduction?.loan_disbursement_id) && deduction?.cooperative_id,
        )
        .map((deduction: any) => String(deduction.cooperative_id)))
        .concat(loanEntities.map((entity: any) => String(entity.cooperative_id))),
    ));
    const cooperatives = cooperativeIds.length > 0
      ? await this.databaseService.query(
          `SELECT id, code, name
           FROM cooperatives
           WHERE id = ANY($1::uuid[])`,
          [cooperativeIds],
        )
      : [];
    const cooperativeById = new Map(
      cooperatives.map((cooperative: any) => [String(cooperative.id), cooperative]),
    );
    const totalsByCooperative = new Map<string, any>();
    const staffIds = new Set<string>();

    const addRemittance = (
      line: any,
      cooperativeId: string,
      amount: number,
      kind: 'contribution' | 'loan_repayment',
      fallbackEntity?: any,
    ) => {
      if (!cooperativeId || !Number.isFinite(amount) || amount <= 0) return;

      const cooperative = cooperativeById.get(cooperativeId) || fallbackEntity || {};
      if (!totalsByCooperative.has(cooperativeId)) {
        totalsByCooperative.set(cooperativeId, {
          cooperative_id: cooperativeId,
          cooperative_code: cooperative.code || cooperative.cooperative_code || '',
          cooperative_name: cooperative.name || cooperative.cooperative_name || 'Cooperative',
          total_staff: 0,
          total_contributions: 0,
          total_loan_repayments: 0,
          total_amount: 0,
          remittances: new Map(),
        });
      }

      const group = totalsByCooperative.get(cooperativeId);
      const staffId = String(line.staff_id || line.staff_number || '');
      const staffKey = staffId || `${line.first_name || ''}:${line.last_name || ''}`;
      if (!group.remittances.has(staffKey)) {
        group.remittances.set(staffKey, {
          staff_number: line.staff_number,
          staff_name: `${line.first_name || ''} ${line.last_name || ''}`.trim(),
          grade_level: line.grade_level,
          step: line.step,
          contribution_amount: 0,
          loan_repayment_amount: 0,
          amount: 0,
        });
        group.total_staff += 1;
      }

      const remittance = group.remittances.get(staffKey);
      if (kind === 'contribution') {
        remittance.contribution_amount += amount;
        group.total_contributions += amount;
      } else {
        remittance.loan_repayment_amount += amount;
        group.total_loan_repayments += amount;
      }
      remittance.amount += amount;
      group.total_amount += amount;
      if (staffId) staffIds.add(staffId);
    };

    for (const { line, deductions } of deductionsByLine) {
      for (const deduction of deductions) {
        const amount = typeof deduction?.amount === 'number'
          ? deduction.amount
          : parseFloat(deduction?.amount || '0');
        if (deduction?.is_cooperative && deduction?.cooperative_id) {
          addRemittance(line, String(deduction.cooperative_id), amount, 'contribution');
        } else if (deduction?.loan_disbursement_id) {
          const loanEntity = loanEntityByDisbursement.get(String(deduction.loan_disbursement_id));
          const cooperativeId = String(deduction?.cooperative_id || loanEntity?.cooperative_id || '');
          const fallbackEntity = deduction?.cooperative_id
            ? {
                cooperative_id: deduction.cooperative_id,
                cooperative_code: deduction.cooperative_code,
                cooperative_name: deduction.cooperative_name,
              }
            : loanEntity;
          addRemittance(line, cooperativeId, amount, 'loan_repayment', fallbackEntity);
        }
      }
    }

    const cooperativeReports = Array.from(totalsByCooperative.values())
      .map((cooperative) => ({
        ...cooperative,
        remittances: Array.from(cooperative.remittances.values())
          .sort(comparePayrollGradeAndStep),
      }))
      .sort((a, b) => String(a.cooperative_name).localeCompare(b.cooperative_name));

    return {
      total_staff: staffIds.size,
      total_contributions: cooperativeReports.reduce((sum, item) => sum + item.total_contributions, 0),
      total_loan_repayments: cooperativeReports.reduce((sum, item) => sum + item.total_loan_repayments, 0),
      total_amount: cooperativeReports.reduce((sum, item) => sum + item.total_amount, 0),
      cooperatives: cooperativeReports,
    };
  }

  async getRemittanceReport(month: string, type: string) {
    const moduleAvailability = await this.getModuleAvailability();
    const batch = await this.databaseService.queryOne(
      `SELECT * FROM payroll_batches WHERE payroll_month = $1 LIMIT 1`,
      [month]
    );

    if (!batch) return null;

    const lines = await this.databaseService.query(
      `SELECT pl.deductions, s.id as staff_id, s.staff_number, s.first_name, s.last_name,
              COALESCE(pl.grade_level::text, s.grade_level::text) as grade_level,
              COALESCE(pl.step::text, s.step::text) as step,
              COALESCE(s.pit_remittance_state, 'FCT') as pit_remittance_state
       FROM payroll_lines pl
       JOIN staff s ON pl.staff_id = s.id
       WHERE pl.payroll_batch_id = $1`,
      [batch.id]
    );

    const typeLower = String(type || '').toLowerCase();
    if (typeLower === 'cooperative' && !moduleAvailability.cooperative_management_enabled) {
      throw new BadRequestException('Cooperative management is currently disabled by admin settings.');
    }
    if (typeLower === 'cooperative') {
      return this.getCooperativeRemittanceReport(lines || []);
    }

    let configuredDeduction: { id: string; code: string } | null = null;
    if (!['tax', 'pension'].includes(typeLower)) {
      const deductionTypeMatch = String(type || '').match(
        /^deduction:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
      );
      if (!deductionTypeMatch) {
        throw new BadRequestException('Invalid remittance type');
      }

      configuredDeduction = await this.databaseService.queryOne(
        `SELECT id, code
         FROM deductions
         WHERE id = $1
           AND include_in_remittance_report = TRUE
           AND UPPER(code) <> 'TAX'`,
        [deductionTypeMatch[1]],
      );
      if (!configuredDeduction) {
        throw new BadRequestException('This deduction is not configured for the remittance report');
      }
    }

    const remittances = (lines || [])
      .map((l: any) => {
        const deds = this.toDeductionsArray(l.deductions);
        const relevant = deds.filter((d: any) => {
          const name = String(d?.name || '').toLowerCase();
          const code = String(d?.code || '').toUpperCase();
          const remittanceType = String(d?.remittance_type || '').toLowerCase();
          const remittanceKey = String(d?.remittance_key || '').toUpperCase();

          if (configuredDeduction) {
            const deductionId = String(d?.deduction_id || '');
            if (deductionId) {
              return deductionId.toLowerCase() === String(configuredDeduction!.id).toLowerCase();
            }

            const legacyCode = String(d?.code || d?.deduction_code || '');
            return [
              configuredDeduction.code,
              `${configuredDeduction.code}_ARREARS`,
              `${configuredDeduction.code}_MANUAL_ARREARS`,
            ].includes(legacyCode);
          }

          if (typeLower === 'tax') {
            if (code === 'TAX') return true;
            if (remittanceKey === 'PAYE') return true;
            if (remittanceType === 'tax') return true;
            if (d?.is_statutory === true && (name.includes('paye') || name.includes('income tax') || name.includes('tax'))) return true;
            return name.includes('paye') || name.includes('income tax') || name.includes('tax');
          }

          if (typeLower === 'pension') {
            if (remittanceType === 'pension') return true;
            return name.includes('pension');
          }

          return false;
        });

        const amount = relevant.reduce((sum: number, d: any) => {
          const val = typeof d?.amount === 'number' ? d.amount : parseFloat(d?.amount || '0');
          return sum + (Number.isFinite(val) ? val : 0);
        }, 0);

        const pitState = String(l.pit_remittance_state || 'FCT').trim() || 'FCT';

        return {
          staff_number: l.staff_number,
          staff_name: `${l.first_name} ${l.last_name}`.trim(),
          grade_level: l.grade_level,
          step: l.step,
          amount,
          pit_remittance_state: pitState,
        };
      })
      .filter((r: any) => r.amount > 0);

    const total = remittances.reduce((sum: number, r: any) => sum + r.amount, 0);

    if (typeLower === 'tax') {
      const stateOrder = ['FCT', 'Nasarawa', 'Niger'];
      const stateRank = (s: string) => {
        const idx = stateOrder.indexOf(s);
        return idx === -1 ? 999 : idx;
      };

      const sorted = [...remittances].sort((a: any, b: any) => {
        const ar = stateRank(String(a.pit_remittance_state || 'FCT'));
        const br = stateRank(String(b.pit_remittance_state || 'FCT'));
        if (ar !== br) return ar - br;
        const as = String(a.pit_remittance_state || '').localeCompare(String(b.pit_remittance_state || ''), undefined, { sensitivity: 'base' });
        if (as !== 0) return as;
        return comparePayrollGradeAndStep(a, b);
      });

      const groupMap = new Map<string, { state: string; total_staff: number; total_amount: number; remittances: any[] }>();
      for (const row of sorted) {
        const state = String(row.pit_remittance_state || 'FCT').trim() || 'FCT';
        if (!groupMap.has(state)) {
          groupMap.set(state, { state, total_staff: 0, total_amount: 0, remittances: [] });
        }
        const g = groupMap.get(state)!;
        g.total_staff += 1;
        g.total_amount += row.amount || 0;
        g.remittances.push(row);
      }
      groupMap.forEach((group) => group.remittances.sort(comparePayrollGradeAndStep));

      const grouped_by_state = Array.from(groupMap.values()).sort((a, b) => {
        const ar = stateRank(a.state);
        const br = stateRank(b.state);
        if (ar !== br) return ar - br;
        return String(a.state).localeCompare(String(b.state), undefined, { sensitivity: 'base' });
      });

      return {
        total_staff: sorted.length,
        total_amount: total,
        grouped_by_state,
        remittances: grouped_by_state.flatMap((group) => group.remittances),
      };
    }

    remittances.sort(comparePayrollGradeAndStep);
    return {
      total_staff: remittances.length,
      total_amount: total,
      remittances
    };
  }

  async getPayeSchedule(month: string, state?: string) {
    const batch = await this.databaseService.queryOne(
      `SELECT * FROM payroll_batches WHERE payroll_month = $1 LIMIT 1`,
      [month],
    );

    if (!batch) return null;

    const settings = await this.settingsService.getSettings().catch(() => null);
    const organization_name = String(settings?.organization_name || 'Judicial Service Committee');

    const stateFilter = String(state || '').trim();
    const stateLower = stateFilter.toLowerCase();
    const shouldFilterByState = Boolean(stateFilter) && stateLower !== 'all';

    const lines = await this.databaseService.query(
      `SELECT 
        pl.deductions,
        s.staff_number,
        s.first_name,
        s.middle_name,
        s.last_name,
        s.tax_id,
      COALESCE(pl.grade_level::text, s.grade_level::text) as grade_level,
      COALESCE(pl.step::text, s.step::text) as step,
        COALESCE(s.pit_remittance_state, 'FCT') as pit_remittance_state
      FROM payroll_lines pl
      JOIN staff s ON pl.staff_id = s.id
      WHERE pl.payroll_batch_id = $1`,
      [batch.id],
    );

    const rows = (lines || [])
      .map((l: any) => {
        const deds = this.toDeductionsArray(l.deductions);
        const payeItems = deds.filter((d: any) => {
          const code = String(d?.code || '').toUpperCase();
          const remittanceType = String(d?.remittance_type || '').toLowerCase();
          const remittanceKey = String(d?.remittance_key || '').toUpperCase();
          const name = String(d?.name || '').toLowerCase();
          if (code === 'TAX') return true;
          if (remittanceKey === 'PAYE') return true;
          if (remittanceType === 'tax') return true;
          if (d?.is_statutory === true && (name.includes('paye') || name.includes('income tax') || name.includes('tax'))) return true;
          return false;
        });

        const amount = payeItems.reduce((sum: number, d: any) => {
          const val = typeof d?.amount === 'number' ? d.amount : parseFloat(d?.amount || '0');
          return sum + (Number.isFinite(val) ? val : 0);
        }, 0);

        const pitState = String(l.pit_remittance_state || 'FCT').trim() || 'FCT';
        const staffName = [l.first_name, l.middle_name, l.last_name].filter(Boolean).join(' ').trim();
        const taxId = String(l.tax_id || '').trim();

        return {
          staff_number: l.staff_number,
          staff_name: staffName,
          tax_id: taxId,
          grade_level: l.grade_level,
          step: l.step,
          pit_remittance_state: pitState,
          payroll_month: month,
          amount,
        };
      })
      .filter((r: any) => r.amount > 0)
      .filter((r: any) => (shouldFilterByState ? String(r.pit_remittance_state || '').toLowerCase() === stateLower : true))
      .sort(comparePayrollGradeAndStep);

    const validation_errors = rows
      .filter((r: any) => !String(r.tax_id || '').trim())
      .map((r: any) => ({
        staff_number: r.staff_number,
        staff_name: r.staff_name,
        message: 'Missing tax_id',
      }));

    const total_amount = rows.reduce((sum: number, r: any) => sum + (Number(r.amount) || 0), 0);

    return {
      month,
      state: shouldFilterByState ? stateFilter : 'ALL',
      organization_name,
      total_staff: rows.length,
      total_amount,
      missing_tax_id_count: validation_errors.length,
      validation_errors,
      rows,
    };
  }

  async getPayeScheduleCsv(month: string, state?: string) {
    const data = await this.getPayeSchedule(month, state);
    if (!data) return null;

    const csvCell = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csvRow = (vals: any[]) => vals.map(csvCell).join(',') + '\n';

    let csv = '';
    csv += csvRow(['S/N', 'Staff Number', 'Staff Name', 'Tax ID', 'PIT State', 'Payroll Month', 'PAYE Amount']);

    (data.rows || []).forEach((r: any, idx: number) => {
      csv += csvRow([
        idx + 1,
        r.staff_number,
        r.staff_name,
        r.tax_id,
        r.pit_remittance_state,
        r.payroll_month,
        r.amount,
      ]);
    });

    return csv;
  }

  // ==================== DATA SOURCES (Available Tables & Fields) ====================

  /**
   * Get all available data sources for report building
   */
  async getDataSources(): Promise<DataSource[]> {
    const moduleAvailability = await this.getModuleAvailability();
    const visibleSources = this.dataSources.filter(
      (source) => !this.isDataSourceBlocked(source.table, moduleAvailability),
    );

    return visibleSources.map((source) => ({
      ...source,
      relationships: this.getLegacyRelationships(source.table).filter(
        (relationship) => !this.isDataSourceBlocked(relationship.table, moduleAvailability),
      ),
      relationshipGraph: this.getOutgoingEdges(source.table).filter(
        (edge) => !this.isDataSourceBlocked(edge.targetTable, moduleAvailability),
      ),
    }));
  }

  // ==================== REPORT TEMPLATES ====================

  /**
   * Create a new report template
   */
  async createTemplate(dto: CreateReportTemplateDto, userId: string) {
    try {
      this.assertConfigUsesEnabledModules(dto.config, await this.getModuleAvailability());
      // Validate configuration
      this.validateReportConfig(dto.config);

      const template = await this.databaseService.queryOne(
        `INSERT INTO report_templates (
          name, description, category, config, is_public, status, created_by
        ) VALUES ($1, $2, $3, $4, $5, 'active', $6)
        RETURNING *`,
        [
          dto.name,
          dto.description || null,
          dto.category,
          JSON.stringify(dto.config),
          dto.isPublic ?? false,
          userId,
        ],
      );

      this.logger.log(`Report template "${dto.name}" created by user ${userId}`);
      return template;
    } catch (error) {
      if (this.isTemplateNameUniqueViolation(error)) {
        throw new ConflictException('A report template with this name already exists. Please use a different name.');
      }
      this.logger.error(`Error creating template: ${error.message}`);
      throw new BadRequestException(`Failed to create template: ${error.message}`);
    }
  }

  /**
   * Get all report templates (user's own + public + shared)
   */
  async findAllTemplates(userId: string, category?: string, page: number = 1, pageSize: number = this.defaultTemplatePageSize) {
    const userRole = await this.getUserRole(userId);
    const { page: safePage, pageSize: safePageSize, offset } = this.normalizePagination(
      page,
      pageSize,
      this.defaultTemplatePageSize,
      this.maxTemplatePageSize,
    );
    const params: any[] = [userId, userRole];
    const whereConditions = [`rt.status = 'active'`];

    if (category) {
      whereConditions.push(`rt.category = $${params.length + 1}`);
      params.push(category);
    }

    const baseFromWhere = `
      FROM report_templates rt
      LEFT JOIN users u ON rt.created_by = u.id
      LEFT JOIN LATERAL (
        SELECT rs.*
        FROM report_shares rs
        WHERE rs.template_id = rt.id
          AND (rs.shared_with_user_id = $1 OR rs.shared_with_role = $2)
          AND (rs.expires_at IS NULL OR rs.expires_at > NOW())
        ORDER BY CASE WHEN rs.shared_with_user_id = $1 THEN 0 ELSE 1 END, rs.id DESC
        LIMIT 1
      ) rs ON true
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int as execution_count,
          COUNT(*) FILTER (WHERE re.status = 'failed')::int as failed_execution_count,
          MAX(re.executed_at) as last_executed_at,
          ROUND(AVG(re.execution_time_ms))::int as average_execution_time_ms
        FROM report_executions re
        WHERE re.template_id = rt.id
      ) metrics ON true
      WHERE ${whereConditions.join(' AND ')}
    `;

    const totalQuery = `
      SELECT COUNT(*)::int as total
      FROM (
        SELECT DISTINCT rt.id
        ${baseFromWhere}
      ) template_ids
    `;

    const query = `
      SELECT
        rt.*,
        u.full_name as created_by_name,
        CASE 
          WHEN rt.created_by = $1 THEN 'owner'
          WHEN rs.id IS NOT NULL THEN 'shared'
          WHEN rt.is_public = true THEN 'public'
          ELSE 'available'
        END as access_type,
        EXISTS(SELECT 1 FROM report_favorites WHERE template_id = rt.id AND user_id = $1) as is_favorite,
        true as can_view,
        CASE
          WHEN rt.created_by = $1 THEN true
          ELSE COALESCE(rs.can_edit, false)
        END as can_edit,
        true as can_execute,
        CASE
          WHEN rt.created_by = $1 THEN true
          ELSE COALESCE(rs.can_schedule, false)
        END as can_schedule,
        COALESCE(metrics.execution_count, 0) as execution_count,
        COALESCE(metrics.failed_execution_count, 0) as failed_execution_count,
        metrics.last_executed_at,
        COALESCE(metrics.average_execution_time_ms, 0) as average_execution_time_ms
      ${baseFromWhere}
      ORDER BY rt.created_at DESC, rt.id DESC
      LIMIT $${params.length + 1}
      OFFSET $${params.length + 2}
    `;

    try {
      const totalResult = await this.databaseService.queryOne(totalQuery, params);
      const data = await this.databaseService.query(query, [...params, safePageSize, offset]);
      const total = Number(totalResult?.total || 0);
      return {
        data,
        meta: {
          total,
          page: safePage,
          pageSize: safePageSize,
          totalPages: Math.max(Math.ceil(total / safePageSize), 1),
          hasNextPage: offset + safePageSize < total,
        },
      };
    } catch (error) {
      this.logger.error(`Error finding templates: ${error.message}`);
      return {
        data: [],
        meta: {
          total: 0,
          page: safePage,
          pageSize: safePageSize,
          totalPages: 1,
          hasNextPage: false,
        },
      };
    }
  }

  /**
   * Get single report template
   */
  async findOneTemplate(id: string, userId: string) {
    const template = await this.getAccessibleTemplate(id, userId);

    if (!template) {
      throw new NotFoundException('Report template not found or access denied');
    }

    return template;
  }

  /**
   * Update report template
   */
  async updateTemplate(id: string, dto: UpdateReportTemplateDto, userId: string) {
    const template = await this.findOneTemplate(id, userId);

    if (template.created_by !== userId && !template.can_edit) {
      throw new BadRequestException('You do not have permission to edit this report');
    }

    if (dto.config) {
      this.assertConfigUsesEnabledModules(dto.config, await this.getModuleAvailability());
      this.validateReportConfig(dto.config);
    }

    const updates = [];
    const params = [];
    let paramIndex = 1;

    if (dto.name) {
      updates.push(`name = $${paramIndex++}`);
      params.push(dto.name);
    }
    if (dto.description !== undefined) {
      updates.push(`description = $${paramIndex++}`);
      params.push(dto.description);
    }
    if (dto.category) {
      updates.push(`category = $${paramIndex++}`);
      params.push(dto.category);
    }
    if (dto.config) {
      updates.push(`config = $${paramIndex++}`);
      params.push(JSON.stringify(dto.config));
    }
    if (dto.isPublic !== undefined) {
      updates.push(`is_public = $${paramIndex++}`);
      params.push(dto.isPublic);
    }
    if (dto.status) {
      updates.push(`status = $${paramIndex++}`);
      params.push(dto.status);
    }

    updates.push(`updated_by = $${paramIndex++}`, `updated_at = NOW()`);
    params.push(userId);
    params.push(id);

    try {
      const updated = await this.databaseService.queryOne(
        `UPDATE report_templates SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
        params,
      );

      this.logger.log(`Report template ${id} updated by user ${userId}`);
      return updated;
    } catch (error) {
      if (this.isTemplateNameUniqueViolation(error)) {
        throw new ConflictException('A report template with this name already exists. Please use a different name.');
      }
      this.logger.error(`Error updating template: ${error.message}`);
      throw new BadRequestException(`Failed to update template: ${error.message}`);
    }
  }

  /**
   * Delete report template
   */
  async deleteTemplate(id: string, userId: string) {
    const template = await this.findOneTemplate(id, userId);

    if (template.created_by !== userId) {
      throw new BadRequestException('Only the owner can delete this report');
    }

    await this.databaseService.query('DELETE FROM report_templates WHERE id = $1', [id]);

    this.logger.log(`Report template ${id} deleted by user ${userId}`);
    return { message: 'Report template deleted successfully' };
  }

  // ==================== REPORT EXECUTION ====================

  /**
   * Execute report and return data
   */
  async executeReport(dto: ExecuteReportDto, userId: string) {
    const template = await this.findOneTemplate(dto.templateId, userId);

    if (!template.can_execute && template.created_by !== userId) {
      throw new BadRequestException('You do not have permission to execute this report');
    }

    const config = typeof template.config === 'string'
      ? JSON.parse(template.config) 
      : template.config;

    if (dto.runtimeFilters && dto.runtimeFilters.length > 0) {
      config.filters = [...(config.filters || []), ...dto.runtimeFilters];
    }

    this.assertConfigUsesEnabledModules(config, await this.getModuleAvailability());

    const { page, pageSize, offset } = this.normalizePagination(
      dto.page,
      dto.pageSize,
      this.defaultResultPageSize,
      this.maxResultPageSize,
    );

    if ((dto.exportFormat || ExportFormat.JSON) !== ExportFormat.JSON) {
      if (this.activeAsyncExports >= this.maxConcurrentAsyncExports) {
        throw new ServiceUnavailableException('An export is already running on this instance. Please retry shortly.');
      }

      this.activeAsyncExports += 1;
      let executionId: string;
      try {
        const execution = await this.recordExecutionStart(
          dto.templateId,
          userId,
          dto.exportFormat || ExportFormat.CSV,
        );
        executionId = execution.id;
      } catch (error) {
        this.activeAsyncExports -= 1;
        throw error;
      }

      void this.processAsyncExport({
        executionId,
        templateId: dto.templateId,
        templateName: template.name,
        templateCategory: template.category,
        requestedBy: userId,
        exportFormat: dto.exportFormat || ExportFormat.CSV,
        config,
      })
        .catch((error) => {
          this.logger.error(`Async export ${executionId} failed unexpectedly: ${error.message}`);
        })
        .finally(() => {
          this.activeAsyncExports -= 1;
        });

      return {
        template: {
          id: template.id,
          name: template.name,
          category: template.category,
        },
        data: [],
        meta: {
          totalRows: 0,
          returnedRows: 0,
          executionTimeMs: 0,
          executedAt: new Date().toISOString(),
          executedBy: userId,
          page,
          pageSize,
          totalPages: 0,
          hasNextPage: false,
          executionId,
          executionStatus: 'running',
          async: true,
        },
      };
    }

    return this.executeReportConfig({
      config,
      templateId: dto.templateId,
      templateName: template.name,
      templateCategory: template.category,
      userId,
      exportFormat: ExportFormat.JSON,
      page,
      pageSize,
      offset,
      persistExecution: true,
    });
  }

  async previewReport(dto: PreviewReportDto, userId: string) {
    const { page, pageSize, offset } = this.normalizePagination(
      dto.page,
      dto.pageSize,
      this.defaultResultPageSize,
      this.maxResultPageSize,
    );

    this.assertConfigUsesEnabledModules(dto.config, await this.getModuleAvailability());

    return this.executeReportConfig({
      config: dto.config,
      templateId: 'preview',
      templateName: dto.name || 'Preview Report',
      templateCategory: dto.category || 'custom',
      userId,
      exportFormat: ExportFormat.JSON,
      page,
      pageSize,
      offset,
      persistExecution: false,
    });
  }

  private async executeReportConfig(options: {
    config: ReportConfigDto;
    templateId: string;
    templateName: string;
    templateCategory: string;
    userId: string;
    exportFormat: ExportFormat;
    page: number;
    pageSize: number;
    offset: number;
    persistExecution: boolean;
    executionId?: string;
  }) {
    const startTime = Date.now();
    const config = this.applyPaginationToConfig(options.config, options.pageSize, options.offset);
    this.assertConfigUsesEnabledModules(config, await this.getModuleAvailability());
    this.validateReportConfig(config);

    const countQuery = this.buildCountQuery(config);
    const sql = this.buildSQLQuery(config);
    this.logger.log(
      `Executing report config for ${options.templateName} (${options.templateId}) page ${options.page} size ${options.pageSize}`,
    );

    let executionId = options.executionId;
    if (options.persistExecution && !executionId) {
      const execution = await this.recordExecutionStart(options.templateId, options.userId, options.exportFormat);
      executionId = execution.id;
    }

    try {
      const totalResult = await this.withTimeout(
        this.databaseService.queryOne(countQuery.query, countQuery.params),
        this.executionTimeoutMs,
        'Report execution timed out while counting rows.',
      );
      const totalRows = Number(totalResult?.total || 0);

      const data = await this.withTimeout(
        this.databaseService.query(sql.query, sql.params),
        this.executionTimeoutMs,
        'Report execution timed out while fetching rows.',
      );
      const executionTime = Date.now() - startTime;

      if (executionId) {
        await this.recordExecutionCompletion(executionId, {
          totalRows,
          executionTimeMs: executionTime,
        });
      }

      this.logger.log(
        `Report ${options.templateId} completed with ${totalRows} rows in ${executionTime}ms`,
      );

      return {
        template: {
          id: options.templateId,
          name: options.templateName,
          category: options.templateCategory,
        },
        data,
        meta: {
          totalRows,
          returnedRows: data.length,
          executionTimeMs: executionTime,
          executedAt: new Date().toISOString(),
          executedBy: options.userId,
          page: options.page,
          pageSize: options.pageSize,
          totalPages: Math.max(Math.ceil(totalRows / options.pageSize), 1),
          hasNextPage: options.offset + options.pageSize < totalRows,
          executionId,
          executionStatus: executionId ? 'completed' : 'preview',
          async: false,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown execution error';
      if (executionId) {
        await this.recordExecutionFailure(executionId, message, Date.now() - startTime);
      }
      this.logger.error(`Report execution failed for template ${options.templateId}: ${message}`);
      throw new BadRequestException(
        message.includes('timed out')
          ? message
          : 'Report execution failed. Please review the selected fields, joins, and filters.',
      );
    }
  }

  private buildCountQuery(config: ReportConfigDto) {
    const countConfig: ReportConfigDto = {
      ...config,
      limit: undefined,
      offset: undefined,
    };
    const baseQuery = this.buildSQLQuery(countConfig);
    return {
      query: `SELECT COUNT(*)::int as total FROM (${baseQuery.query}) report_rows`,
      params: baseQuery.params,
    };
  }

  private normalizePagination(
    page?: number,
    pageSize?: number,
    defaultPageSize: number = this.defaultResultPageSize,
    maxPageSize: number = this.maxResultPageSize,
  ) {
    const safePage = Number.isInteger(page) && Number(page) > 0 ? Number(page) : 1;
    const parsedPageSize = Number.isInteger(pageSize) && Number(pageSize) > 0 ? Number(pageSize) : defaultPageSize;
    const safePageSize = Math.min(parsedPageSize, maxPageSize);
    return {
      page: safePage,
      pageSize: safePageSize,
      offset: (safePage - 1) * safePageSize,
    };
  }

  private applyPaginationToConfig(config: ReportConfigDto, limit: number, offset: number): ReportConfigDto {
    return {
      ...config,
      fields: [...config.fields],
      filters: config.filters ? [...config.filters] : undefined,
      joins: config.joins ? [...config.joins] : undefined,
      groupBy: config.groupBy ? [...config.groupBy] : undefined,
      orderBy: config.orderBy ? [...config.orderBy] : undefined,
      limit,
      offset,
    };
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
    let timeoutHandle: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timeoutHandle = setTimeout(() => reject(new Error(message)), timeoutMs);
        }),
      ]);
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  private async recordExecutionStart(templateId: string, userId: string, exportFormat: ExportFormat) {
    return this.databaseService.queryOne(
      `INSERT INTO report_executions (
        template_id, execution_type, status, export_format, executed_by
      ) VALUES ($1, 'manual', 'running', $2, $3)
      RETURNING *`,
      [templateId, exportFormat, userId],
    );
  }

  private async recordExecutionCompletion(
    executionId: string,
    updates: { totalRows: number; executionTimeMs: number; filePath?: string },
  ) {
    return this.databaseService.query(
      `UPDATE report_executions
       SET status = 'completed',
           total_rows = $2,
           execution_time_ms = $3,
           file_path = COALESCE($4, file_path),
           completed_at = NOW()
       WHERE id = $1`,
      [executionId, updates.totalRows, updates.executionTimeMs, updates.filePath || null],
    );
  }

  private async recordExecutionFailure(executionId: string, errorMessage: string, executionTimeMs?: number) {
    return this.databaseService.query(
      `UPDATE report_executions
       SET status = 'failed',
           error_message = $2,
           execution_time_ms = COALESCE($3, execution_time_ms),
           completed_at = NOW()
       WHERE id = $1`,
      [executionId, errorMessage.slice(0, 2000), executionTimeMs || null],
    );
  }

  private async processAsyncExport(options: {
    executionId: string;
    templateId: string;
    templateName: string;
    templateCategory: string;
    requestedBy: string;
    exportFormat: ExportFormat;
    config: ReportConfigDto;
  }) {
    const startedAt = Date.now();
    try {
      this.validateReportConfig(options.config);
      const countQuery = this.buildCountQuery(options.config);
      const totalResult = await this.withTimeout(
        this.databaseService.queryOne(countQuery.query, countQuery.params),
        this.executionTimeoutMs,
        'Export preparation timed out while counting rows.',
      );
      const totalRows = Number(totalResult?.total || 0);

      if (totalRows > this.maxAsyncExportRows) {
        throw new Error(`Export exceeds the maximum async row limit of ${this.maxAsyncExportRows}.`);
      }

      const { filePath } = await this.writeExportFile(
        options.executionId,
        options.templateName,
        options.exportFormat,
        options.config,
        totalRows,
      );

      await this.recordExecutionCompletion(options.executionId, {
        totalRows,
        executionTimeMs: Date.now() - startedAt,
        filePath,
      });
      this.logger.log(`Async export ${options.executionId} completed for template ${options.templateId}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown export error';
      await this.recordExecutionFailure(options.executionId, message, Date.now() - startedAt);
      this.logger.error(`Async export ${options.executionId} failed: ${message}`);
    }
  }

  private async writeExportFile(
    executionId: string,
    templateName: string,
    exportFormat: ExportFormat,
    config: ReportConfigDto,
    totalRows: number,
  ) {
    const extension =
      exportFormat === ExportFormat.PDF ? 'pdf' : exportFormat === ExportFormat.EXCEL ? 'xls' : 'csv';
    const safeName = templateName.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'report';
    const objectName = `reports/${safeName}-${executionId}.${extension}`;
    const bucket = this.storage.bucket(this.exportBucketName);
    const file = bucket.file(objectName);
    let contentType: string;

    if (exportFormat === ExportFormat.PDF) {
      const rows = await this.fetchExportPage(config, Math.max(1, Math.min(totalRows, 40)), 0);
      await file.save(Buffer.from(this.generateSimplePdf(rows, templateName), 'binary'), {
        resumable: false,
        metadata: { contentType: 'application/pdf' },
      });
      contentType = 'application/pdf';
    } else if (exportFormat === ExportFormat.EXCEL) {
      contentType = 'application/vnd.ms-excel';
      await pipeline(
        Readable.from(this.generateExcelHtmlChunks(config, totalRows, templateName)),
        file.createWriteStream({
          resumable: false,
          metadata: { contentType },
        }),
      );
    } else {
      contentType = 'text/csv; charset=utf-8';
      await pipeline(
        Readable.from(this.generateCsvChunks(config, totalRows)),
        file.createWriteStream({
          resumable: false,
          metadata: { contentType },
        }),
      );
    }

    return { filePath: `gs://${bucket.name}/${objectName}`, contentType };
  }

  private get exportBucketName(): string {
    const bucketName = this.configService.get<string>('REPORT_EXPORT_BUCKET')?.trim();
    if (!bucketName) {
      throw new ServiceUnavailableException('Report export storage is not configured.');
    }
    return bucketName;
  }

  async openExportFile(filePath: string) {
    const prefix = `gs://${this.exportBucketName}/`;
    if (!filePath.startsWith(prefix)) {
      throw new NotFoundException('The generated export file could not be found');
    }
    const objectName = filePath.slice(prefix.length);
    if (!objectName || objectName.split('/').includes('..')) {
      throw new NotFoundException('The generated export file could not be found');
    }
    const file = this.storage.bucket(this.exportBucketName).file(objectName);
    const [exists] = await file.exists();
    if (!exists) {
      throw new NotFoundException('The generated export file could not be found');
    }
    return file.createReadStream();
  }

  private async fetchExportPage(config: ReportConfigDto, limit: number, offset: number) {
    const sql = this.buildSQLQuery({ ...config, limit, offset });
    return this.withTimeout(
      this.databaseService.query(sql.query, sql.params),
      this.executionTimeoutMs,
      'Export generation timed out while fetching rows.',
    );
  }

  private async *readExportRows(config: ReportConfigDto, totalRows: number) {
    const pageSize = 500;
    for (let offset = 0; offset < totalRows; offset += pageSize) {
      const limit = Math.min(pageSize, totalRows - offset);
      const rows = await this.fetchExportPage(config, limit, offset);
      if (rows.length === 0) break;
      yield rows;
      if (rows.length < limit) break;
    }
  }

  private async *generateCsvChunks(config: ReportConfigDto, totalRows: number) {
    let headers: string[] | undefined;
    for await (const rows of this.readExportRows(config, totalRows)) {
      if (!headers) {
        headers = Object.keys(rows[0]);
        yield `${headers.join(',')}\n`;
      }
      const escapeCell = (value: any) => `"${String(value ?? '').replace(/"/g, '""')}"`;
      yield `${rows
        .map((row) => headers!.map((header) => escapeCell(row[header])).join(','))
        .join('\n')}\n`;
    }
  }

  private escapeHtml(value: unknown): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private async *generateExcelHtmlChunks(config: ReportConfigDto, totalRows: number, title: string) {
    yield `<html><body><h1>${this.escapeHtml(title)}</h1>`;
    let hasRows = false;
    let headers: string[] = [];

    for await (const rows of this.readExportRows(config, totalRows)) {
      if (!hasRows) {
        hasRows = true;
        headers = Object.keys(rows[0]);
        yield `<table border="1"><thead><tr>${headers
          .map((header) => `<th>${this.escapeHtml(header)}</th>`)
          .join('')}</tr></thead><tbody>`;
      }
      for (const row of rows) {
        yield `<tr>${headers
          .map((header) => `<td>${this.escapeHtml(row[header])}</td>`)
          .join('')}</tr>`;
      }
    }

    yield hasRows ? '</tbody></table></body></html>' : '<p>No data available.</p></body></html>';
  }

  private generateSimplePdf(rows: Record<string, any>[], title: string) {
    const headers = rows[0] ? Object.keys(rows[0]) : [];
    const lines = [title, '', headers.join(' | '), ...rows.map((row) => headers.map((header) => String(row[header] ?? '')).join(' | '))];
    const escapedLines = lines.map((line) => line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'));
    const textCommands = escapedLines
      .slice(0, 40)
      .map((line, index) => `BT /F1 10 Tf 50 ${780 - index * 16} Td (${line.slice(0, 110)}) Tj ET`)
      .join('\n');
    const stream = `${textCommands}\n`;
    const objects = [
      `1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj`,
      `2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj`,
      `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj`,
      `4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`,
      `5 0 obj << /Length ${stream.length} >> stream\n${stream}endstream endobj`,
    ];
    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((object) => {
      offsets.push(pdf.length);
      pdf += `${object}\n`;
    });
    const xrefStart = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((offset) => {
      pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    return pdf;
  }


  /**
   * Build SQL query from report configuration
   */
  private buildSQLQuery(config: ReportConfigDto): { query: string; params: any[] } {
    const params: any[] = [];
    let paramIndex = 1;
    const baseTable = config.fields[0].table;
    const tablesUsed = this.getTablesUsed(config);
    const hasStaffRows = tablesUsed.has('staff') ||
      Array.from(tablesUsed).some((table) => STAFF_ROW_SOURCE_TABLES.has(table));
    const hasAggregates = (config.groupBy?.length || 0) > 0 ||
      config.fields.some((field) => Boolean(field.aggregate));
    if (hasStaffRows && !hasAggregates) {
      tablesUsed.add('staff');
    }
    const { fromClause, tableRefs } = this.resolveJoinPlan(baseTable, tablesUsed, config.joins || []);

    // Build SELECT clause
    const selectFields = config.fields
      .filter(f => f.visible !== false)
      .map(f => {
        const fieldRef = this.buildFieldReference(tableRefs, f.table, f.field);
        if (f.aggregate) {
          return `${f.aggregate}(${fieldRef}) AS "${f.alias || f.field}"`;
        }
        return `${fieldRef} AS "${f.alias || f.field}"`;
      })
      .join(', ');

    // Build WHERE clause
    let whereClause = '';
    if (config.filters && config.filters.length > 0) {
      const conditions = config.filters.map(f => {
        const fieldRef = this.buildFieldReference(tableRefs, f.table, f.field);
        
        switch (f.operator) {
          case FilterOperator.IS_NULL:
            return `${fieldRef} IS NULL`;
          case FilterOperator.IS_NOT_NULL:
            return `${fieldRef} IS NOT NULL`;
          case FilterOperator.IN: {
            const inPlaceholders = f.values!.map(() => `$${paramIndex++}`).join(', ');
            params.push(...f.values!);
            return `${fieldRef} IN (${inPlaceholders})`;
          }
          case FilterOperator.NOT_IN: {
            const notInPlaceholders = f.values!.map(() => `$${paramIndex++}`).join(', ');
            params.push(...f.values!);
            return `${fieldRef} NOT IN (${notInPlaceholders})`;
          }
          case FilterOperator.BETWEEN: {
            const startPlaceholder = `$${paramIndex++}`;
            const endPlaceholder = `$${paramIndex++}`;
            params.push(f.values![0], f.values![1]);
            return `${fieldRef} BETWEEN ${startPlaceholder} AND ${endPlaceholder}`;
          }
          case FilterOperator.LIKE:
            params.push(`%${f.value}%`);
            return `${fieldRef} ILIKE $${paramIndex++}`;
          default:
            params.push(f.value);
            return `${fieldRef} ${f.operator} $${paramIndex++}`;
        }
      });
      
      whereClause = `WHERE ${conditions.join(' AND ')}`;
    }

    // Build GROUP BY clause
    let groupByClause = '';
    if (config.groupBy && config.groupBy.length > 0) {
      const groupFields = config.groupBy
        .map(g => this.buildFieldReference(tableRefs, g.table, g.field))
        .join(', ');
      groupByClause = `GROUP BY ${groupFields}`;
    }

    // Build ORDER BY clause
    let orderByClause = '';
    const orderFields: string[] = [];
    if (hasStaffRows && !hasAggregates) {
      const staffRef = tableRefs.get('staff');
      const payrollLinesRef = tableRefs.get('payroll_lines');
      const gradeRef = payrollLinesRef
        ? `COALESCE(${payrollLinesRef}.grade_level::text, ${staffRef}.grade_level::text)`
        : `${staffRef}.grade_level::text`;
      const stepRef = payrollLinesRef
        ? `COALESCE(${payrollLinesRef}.step::text, ${staffRef}.step::text)`
        : `${staffRef}.step::text`;
      const staffNumberRef = `${staffRef}.staff_number`;

      orderFields.push(buildPayrollGradeStepOrderBy(gradeRef, stepRef, staffNumberRef));
    }
    if (config.orderBy && config.orderBy.length > 0) {
      orderFields.push(...config.orderBy
        .map(o => `${this.buildFieldReference(tableRefs, o.table, o.field)} ${String(o.direction).toUpperCase()}`)
      );
    }
    if (orderFields.length > 0) {
      orderByClause = `ORDER BY ${orderFields.join(', ')}`;
    }

    // Build LIMIT/OFFSET clause
    let limitClause = '';
    if (config.limit !== undefined) {
      limitClause = `LIMIT $${paramIndex++}`;
      params.push(config.limit);
      if (config.offset !== undefined) {
        limitClause += ` OFFSET $${paramIndex++}`;
        params.push(config.offset);
      }
    }

    // Combine all clauses
    const query = `
      SELECT ${selectFields}
      FROM ${fromClause}
      ${whereClause}
      ${groupByClause}
      ${orderByClause}
      ${limitClause}
    `.trim();

    return { query, params };
  }

  /**
   * Validate report configuration
   */
  private validateReportConfig(config: ReportConfigDto) {
    if (!config) {
      throw new BadRequestException('Report configuration is required');
    }

    if (!config.fields || config.fields.length === 0) {
      throw new BadRequestException('Report must have at least one field');
    }

    const baseTable = config.fields[0].table;
    this.assertKnownTable(baseTable);

    const visibleFields = config.fields.filter((field) => field.visible !== false);
    if (visibleFields.length === 0) {
      throw new BadRequestException('Report must have at least one visible field');
    }
    const tablesUsed = this.getTablesUsed(config);

    for (const field of config.fields) {
      this.assertReportField(field.table, field.field, 'field selection');
      if (field.aggregate && !this.getDataSourceField(field.table, field.field)?.isAggregatable) {
        throw new BadRequestException(`Field ${field.table}.${field.field} cannot be aggregated`);
      }
      if (field.alias && !this.validAliasPattern.test(field.alias)) {
        throw new BadRequestException(`Invalid alias for ${field.table}.${field.field}`);
      }
    }

    for (const filter of config.filters || []) {
      this.assertReportField(filter.table, filter.field, 'filter');
      if (!this.getDataSourceField(filter.table, filter.field)?.isFilterable) {
        throw new BadRequestException(`Field ${filter.table}.${filter.field} cannot be filtered`);
      }
      this.validateFilter(filter);
    }

    for (const groupBy of config.groupBy || []) {
      this.assertReportField(groupBy.table, groupBy.field, 'group by');
    }

    for (const orderBy of config.orderBy || []) {
      this.assertReportField(orderBy.table, orderBy.field, 'order by');
      if (!this.allowedSortDirections.has(String(orderBy.direction || '').toUpperCase())) {
        throw new BadRequestException(`Invalid sort direction for ${orderBy.table}.${orderBy.field}`);
      }
    }

    if (config.limit !== undefined) {
      if (!Number.isInteger(config.limit) || config.limit < 1 || config.limit > this.maxReportLimit) {
        throw new BadRequestException(`Limit must be an integer between 1 and ${this.maxReportLimit}`);
      }
    }

    if (config.offset !== undefined) {
      if (!Number.isInteger(config.offset) || config.offset < 0) {
        throw new BadRequestException('Offset must be a non-negative integer');
      }
    }

    const joinedTables = Array.from(tablesUsed).filter((table) => table !== baseTable);
    if (config.joins && config.joins.length > 0) {
      const configuredJoinTables = new Set<string>();
      for (const join of config.joins) {
        this.assertKnownTable(join.table);
        const normalizedJoinType = String(join.type || '').toUpperCase();
        if (!this.allowedJoinTypes.has(normalizedJoinType)) {
          throw new BadRequestException(`Invalid join type for ${join.table}`);
        }
        if (join.alias && !this.validAliasPattern.test(join.alias)) {
          throw new BadRequestException(`Invalid join alias for ${join.table}`);
        }
        const joinSource = join.fromTable || baseTable;
        this.assertKnownTable(joinSource);
        if (join.onField || join.joinField) {
          if (!join.onField || !join.joinField) {
            throw new BadRequestException(`Join ${joinSource} -> ${join.table} must provide both onField and joinField when using legacy direct join config`);
          }
          if (!this.validFieldPattern.test(join.onField) || !this.validFieldPattern.test(join.joinField)) {
            throw new BadRequestException(`Invalid join fields for ${join.table}`);
          }
          const directEdge = this.getDirectEdge(joinSource, join.table);
          if (!directEdge || directEdge.localKey !== join.onField || directEdge.remoteKey !== join.joinField) {
            throw new BadRequestException(`Join from ${joinSource} to ${join.table} is not allowed`);
          }
        } else if (join.fromTable && !this.getDirectEdge(joinSource, join.table)) {
          throw new BadRequestException(`Join from ${joinSource} to ${join.table} is not allowed`);
        } else if (!join.fromTable && !this.findRelationshipPath(baseTable, join.table)) {
          throw new BadRequestException(`Join path from ${baseTable} to ${join.table} is not allowed`);
        }
        configuredJoinTables.add(join.table);
      }

      const missingJoinTables = joinedTables.filter((table) => !configuredJoinTables.has(table));
      if (missingJoinTables.length > 0) {
        const unresolved = missingJoinTables.filter((table) => !this.findRelationshipPath(baseTable, table));
        if (unresolved.length > 0) {
          throw new BadRequestException(`Missing join configuration for: ${unresolved.join(', ')}`);
        }
      }
    } else {
      const missingJoinTables = joinedTables.filter((table) => !this.findRelationshipPath(baseTable, table));
      if (missingJoinTables.length > 0) {
        throw new BadRequestException(`Missing join configuration for: ${missingJoinTables.join(', ')}`);
      }
    }

    const hasAggregate = visibleFields.some((field) => Boolean(field.aggregate));
    if (hasAggregate) {
      const groupBySet = new Set((config.groupBy || []).map((group) => `${group.table}.${group.field}`));
      const ungroupedFields = visibleFields
        .filter((field) => !field.aggregate)
        .filter((field) => !groupBySet.has(`${field.table}.${field.field}`))
        .map((field) => `${field.table}.${field.field}`);

      if (ungroupedFields.length > 0) {
        throw new BadRequestException(
          `Grouped reports must include all non-aggregated visible fields in groupBy: ${ungroupedFields.join(', ')}`,
        );
      }
    }

    return true;
  }

  // ==================== REPORT SCHEDULES ====================

  /**
   * Schedule a report
   */
  async scheduleReport(dto: ScheduleReportDto, userId: string) {
    const template = await this.findOneTemplate(dto.templateId, userId);

    if (!template.can_schedule && template.created_by !== userId) {
      throw new BadRequestException('You do not have permission to schedule this report');
    }

    const schedule = await this.databaseService.queryOne(
      `INSERT INTO report_schedules (
        template_id, schedule_type, cron_expression, time_of_day,
        day_of_week, day_of_month, recipients, export_format, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        dto.templateId,
        dto.scheduleType,
        dto.cronExpression || null,
        dto.timeOfDay || null,
        dto.dayOfWeek || null,
        dto.dayOfMonth || null,
        JSON.stringify(dto.recipients || []),
        dto.exportFormat || 'pdf',
        userId,
      ],
    );

    this.logger.log(`Report schedule created for template ${dto.templateId}`);
    return schedule;
  }

  /**
   * Get all schedules for a template
   */
  async getReportSchedules(templateId: string, userId: string) {
    await this.findOneTemplate(templateId, userId); // Check access

    return this.databaseService.query(
      `SELECT * FROM report_schedules WHERE template_id = $1 ORDER BY created_at DESC`,
      [templateId],
    );
  }

  // ==================== REPORT SHARING ====================

  /**
   * Share a report with user or role
   */
  async shareReport(dto: ShareReportDto, userId: string) {
    const template = await this.findOneTemplate(dto.templateId, userId);

    if (template.created_by !== userId) {
      throw new BadRequestException('Only the owner can share this report');
    }

    if (!dto.sharedWithUserId && !dto.sharedWithRole) {
      throw new BadRequestException('Must specify either userId or role to share with');
    }

    if ((dto.canView ?? true) === false && ((dto.canEdit ?? false) || (dto.canExecute ?? false) || (dto.canSchedule ?? false))) {
      throw new BadRequestException('Reports cannot grant edit, execute, or schedule permission without view access');
    }

    const share = await this.databaseService.queryOne(
      `INSERT INTO report_shares (
        template_id, shared_with_user_id, shared_with_role,
        can_view, can_edit, can_execute, can_schedule,
        shared_by, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (template_id, shared_with_user_id) 
      DO UPDATE SET
        can_view = EXCLUDED.can_view,
        can_edit = EXCLUDED.can_edit,
        can_execute = EXCLUDED.can_execute,
        can_schedule = EXCLUDED.can_schedule
      RETURNING *`,
      [
        dto.templateId,
        dto.sharedWithUserId || null,
        dto.sharedWithRole || null,
        dto.canView ?? true,
        dto.canEdit ?? false,
        dto.canExecute ?? true,
        dto.canSchedule ?? false,
        userId,
        dto.expiresAt || null,
      ],
    );

    this.logger.log(`Report ${dto.templateId} shared by user ${userId}`);
    return share;
  }

  // ==================== FAVORITES ====================

  /**
   * Add report to favorites
   */
  async addToFavorites(templateId: string, userId: string) {
    await this.findOneTemplate(templateId, userId); // Check access

    await this.databaseService.queryOne(
      `INSERT INTO report_favorites (template_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (template_id, user_id) DO NOTHING`,
      [templateId, userId],
    );

    return { message: 'Report added to favorites' };
  }

  /**
   * Remove report from favorites
   */
  async removeFromFavorites(templateId: string, userId: string) {
    await this.databaseService.query(
      `DELETE FROM report_favorites WHERE template_id = $1 AND user_id = $2`,
      [templateId, userId],
    );

    return { message: 'Report removed from favorites' };
  }

  /**
   * Get user's favorite reports
   */
  async getFavorites(userId: string) {
    try {
      const userRole = await this.getUserRole(userId);
      return await this.databaseService.query(
        `SELECT rt.*, u.full_name as created_by_name
         FROM report_favorites rf
         JOIN report_templates rt ON rf.template_id = rt.id
         LEFT JOIN users u ON rt.created_by = u.id
         LEFT JOIN LATERAL (
           SELECT rs.*
           FROM report_shares rs
           WHERE rs.template_id = rt.id
             AND (rs.shared_with_user_id = $1 OR rs.shared_with_role = $2)
             AND (rs.expires_at IS NULL OR rs.expires_at > NOW())
           ORDER BY CASE WHEN rs.shared_with_user_id = $1 THEN 0 ELSE 1 END, rs.id DESC
           LIMIT 1
         ) rs ON true
         WHERE rf.user_id = $1
           AND rt.status = 'active'
           AND (rt.created_by = $1 OR rt.is_public = true OR (rs.id IS NOT NULL AND rs.can_view = true))
         ORDER BY rf.created_at DESC`,
        [userId, userRole],
      );
    } catch (error) {
      this.logger.error(`Error finding favorites: ${error.message}`);
      return []; // Return empty array on error
    }
  }

  // ==================== REPORT EXECUTION HISTORY ====================

  /**
   * Get execution history for a template
   */
  async getExecutionHistory(templateId: string, userId: string, page: number = 1, pageSize: number = this.defaultHistoryPageSize) {
    await this.findOneTemplate(templateId, userId); // Check access
    const { page: safePage, pageSize: safePageSize, offset } = this.normalizePagination(
      page,
      pageSize,
      this.defaultHistoryPageSize,
      this.maxHistoryPageSize,
    );

    const totalResult = await this.databaseService.queryOne(
      `SELECT COUNT(*)::int as total
       FROM report_executions
       WHERE template_id = $1`,
      [templateId],
    );

    const data = await this.databaseService.query(
      `SELECT 
        re.*,
        u.full_name as executed_by_name
       FROM report_executions re
       LEFT JOIN users u ON re.executed_by = u.id
       WHERE re.template_id = $1
       ORDER BY re.executed_at DESC
       LIMIT $2
       OFFSET $3`,
      [templateId, safePageSize, offset],
    );

    const total = Number(totalResult?.total || 0);
    return {
      data,
      meta: {
        total,
        page: safePage,
        pageSize: safePageSize,
        totalPages: Math.max(Math.ceil(total / safePageSize), 1),
        hasNextPage: offset + safePageSize < total,
      },
    };
  }

  async getExecutionById(executionId: string, userId: string) {
    const execution = await this.databaseService.queryOne(
      `SELECT re.*, rt.name as template_name, rt.category as template_category
       FROM report_executions re
       LEFT JOIN report_templates rt ON re.template_id = rt.id
       WHERE re.id = $1`,
      [executionId],
    );

    if (!execution) {
      throw new NotFoundException('Execution not found');
    }

    if (execution.template_id) {
      await this.findOneTemplate(execution.template_id, userId);
    } else if (execution.executed_by !== userId) {
      throw new BadRequestException('You do not have permission to access this execution');
    }

    return execution;
  }

  private getDataSourceMap() {
    return new Map(this.dataSources.map((source) => [source.table, source]));
  }

  private getTablesUsed(config: ReportConfigDto) {
    return new Set<string>([
      ...config.fields.map((field) => field.table),
      ...(config.filters || []).map((filter) => filter.table),
      ...(config.groupBy || []).map((group) => group.table),
      ...(config.orderBy || []).map((order) => order.table),
    ]);
  }

  private buildRelationshipGraph(): RelationshipEdge[] {
    const relationships: RelationshipEdge[] = [];
    const addEdge = (
      sourceTable: string,
      targetTable: string,
      localKey: string,
      remoteKey: string,
      label: string,
      joinTypes: string[] = ['LEFT', 'INNER'],
      defaultJoinType = 'LEFT',
    ) => {
      relationships.push({
        sourceTable,
        targetTable,
        localKey,
        remoteKey,
        joinTypes,
        defaultJoinType,
        label,
      });
    };

    addEdge('staff', 'departments', 'department_id', 'id', 'Staff Department');
    addEdge('departments', 'staff', 'id', 'department_id', 'Department Staff');
    addEdge('users', 'staff', 'staff_id', 'id', 'User Staff');
    addEdge('staff', 'users', 'id', 'staff_id', 'Staff User');

    addEdge('payroll_lines', 'payroll_batches', 'payroll_batch_id', 'id', 'Payroll Line Batch');
    addEdge('payroll_batches', 'payroll_lines', 'id', 'payroll_batch_id', 'Payroll Batch Lines');
    addEdge('payroll_lines', 'staff', 'staff_id', 'id', 'Payroll Line Staff');
    addEdge('staff', 'payroll_lines', 'id', 'staff_id', 'Staff Payroll Lines');

    addEdge('loan_applications', 'staff', 'staff_id', 'id', 'Loan Applicant');
    addEdge('staff', 'loan_applications', 'id', 'staff_id', 'Staff Loan Applications');
    addEdge('loan_applications', 'loan_types', 'loan_type_id', 'id', 'Application Loan Type');
    addEdge('loan_types', 'loan_applications', 'id', 'loan_type_id', 'Loan Type Applications');
    addEdge('loan_types', 'cooperatives', 'cooperative_id', 'id', 'Loan Type Cooperative');
    addEdge('cooperatives', 'loan_types', 'id', 'cooperative_id', 'Cooperative Loan Types');

    addEdge('loan_disbursements', 'loan_applications', 'loan_application_id', 'id', 'Disbursement Application');
    addEdge('loan_applications', 'loan_disbursements', 'id', 'loan_application_id', 'Application Disbursements');
    addEdge('loan_disbursements', 'staff', 'staff_id', 'id', 'Disbursement Staff');
    addEdge('staff', 'loan_disbursements', 'id', 'staff_id', 'Staff Disbursements');
    addEdge('loan_disbursements', 'payroll_batches', 'payroll_batch_id', 'id', 'Disbursement Payroll Batch');
    addEdge('payroll_batches', 'loan_disbursements', 'id', 'payroll_batch_id', 'Payroll Batch Disbursements');
    addEdge('loan_disbursements', 'users', 'disbursed_by', 'id', 'Disbursed By User');
    addEdge('users', 'loan_disbursements', 'id', 'disbursed_by', 'User Loan Disbursements');

    addEdge('loan_repayments', 'loan_disbursements', 'disbursement_id', 'id', 'Repayment Disbursement');
    addEdge('loan_disbursements', 'loan_repayments', 'id', 'disbursement_id', 'Disbursement Repayments');
    addEdge('loan_repayments', 'staff', 'staff_id', 'id', 'Repayment Staff');
    addEdge('staff', 'loan_repayments', 'id', 'staff_id', 'Staff Loan Repayments');
    addEdge('loan_repayments', 'payroll_batches', 'payroll_batch_id', 'id', 'Repayment Payroll Batch');
    addEdge('payroll_batches', 'loan_repayments', 'id', 'payroll_batch_id', 'Payroll Batch Loan Repayments');
    addEdge('loan_repayments', 'users', 'recorded_by', 'id', 'Recorded By User');
    addEdge('users', 'loan_repayments', 'id', 'recorded_by', 'User Loan Repayments');

    addEdge('leave_requests', 'staff', 'staff_id', 'id', 'Leave Request Staff');
    addEdge('staff', 'leave_requests', 'id', 'staff_id', 'Staff Leave Requests');
    addEdge('leave_requests', 'leave_types', 'leave_type_id', 'id', 'Leave Request Type');
    addEdge('leave_types', 'leave_requests', 'id', 'leave_type_id', 'Leave Type Requests');

    addEdge('cooperative_members', 'cooperatives', 'cooperative_id', 'id', 'Member Cooperative');
    addEdge('cooperatives', 'cooperative_members', 'id', 'cooperative_id', 'Cooperative Members');
    addEdge('cooperative_members', 'staff', 'staff_id', 'id', 'Member Staff');
    addEdge('staff', 'cooperative_members', 'id', 'staff_id', 'Staff Cooperative Memberships');

    addEdge('cooperative_contributions', 'cooperatives', 'cooperative_id', 'id', 'Contribution Cooperative');
    addEdge('cooperatives', 'cooperative_contributions', 'id', 'cooperative_id', 'Cooperative Contributions');
    addEdge('cooperative_contributions', 'cooperative_members', 'member_id', 'id', 'Contribution Member');
    addEdge('cooperative_members', 'cooperative_contributions', 'id', 'member_id', 'Member Contributions');
    addEdge('cooperative_contributions', 'payroll_batches', 'payroll_batch_id', 'id', 'Contribution Payroll Batch');
    addEdge('payroll_batches', 'cooperative_contributions', 'id', 'payroll_batch_id', 'Payroll Batch Contributions');

    addEdge('audit_trail', 'users', 'user_id', 'id', 'Audit User');
    addEdge('users', 'audit_trail', 'id', 'user_id', 'User Audit Entries');

    return relationships;
  }

  private getOutgoingEdges(table: string) {
    return this.relationshipGraph.filter((edge) => edge.sourceTable === table);
  }

  private getLegacyRelationships(table: string) {
    return this.getOutgoingEdges(table).map((edge) => ({
      table: edge.targetTable,
      field: edge.localKey,
      foreignKey: edge.remoteKey,
      label: edge.label,
      joinTypes: edge.joinTypes,
    }));
  }

  private assertKnownTable(table: string) {
    if (!table || !this.validTablePattern.test(table)) {
      throw new BadRequestException(`Invalid table name: ${table}`);
    }

    if (!this.getDataSourceMap().has(table)) {
      throw new BadRequestException(`Unknown table: ${table}`);
    }
  }

  private getDataSourceField(table: string, field: string) {
    this.assertKnownTable(table);

    if (!field || !this.validFieldPattern.test(field)) {
      throw new BadRequestException(`Invalid field name: ${field}`);
    }

    return this.getDataSourceMap().get(table)?.fields.find((sourceField) => sourceField.field === field);
  }

  private assertReportField(table: string, field: string, usage: string) {
    if (!this.getDataSourceField(table, field)) {
      throw new BadRequestException(`Unknown field ${table}.${field} used in ${usage}`);
    }
  }

  private getDirectEdge(sourceTable: string, targetTable: string) {
    return this.relationshipGraph.find(
      (edge) => edge.sourceTable === sourceTable && edge.targetTable === targetTable,
    );
  }

  private findRelationshipPath(sourceTable: string, targetTable: string) {
    if (sourceTable === targetTable) {
      return [] as RelationshipEdge[];
    }

    const queue: Array<{ table: string; path: RelationshipEdge[] }> = [{ table: sourceTable, path: [] }];
    const visited = new Set<string>([sourceTable]);

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const edge of this.getOutgoingEdges(current.table)) {
        if (visited.has(edge.targetTable)) {
          continue;
        }
        const nextPath = [...current.path, edge];
        if (edge.targetTable === targetTable) {
          return nextPath;
        }
        visited.add(edge.targetTable);
        queue.push({ table: edge.targetTable, path: nextPath });
      }
    }

    return null;
  }

  private resolveJoinPlan(baseTable: string, tablesUsed: Set<string>, joins: ReportJoinDto[]) {
    const primaryTableRefs = new Map<string, string>([[baseTable, 't0']]);
    const joinSteps: JoinPlanStep[] = [];
    const requestedJoins = new Map<string, ReportJoinDto>();
    joins.forEach((join) => {
      if (!requestedJoins.has(join.table)) {
        requestedJoins.set(join.table, join);
      }
    });

    let aliasCounter = 1;
    const getOrCreatePrimaryRef = (table: string) => {
      if (!primaryTableRefs.has(table)) {
        primaryTableRefs.set(table, `t${aliasCounter++}`);
      }
      return primaryTableRefs.get(table)!;
    };
    const stepBySignature = new Map<string, JoinPlanStep>();
    const requiredTables = Array.from(new Set([
      ...Array.from(tablesUsed).filter((table) => table !== baseTable),
      ...requestedJoins.keys(),
    ]));

    for (const targetTable of requiredTables) {
      const explicitJoin = requestedJoins.get(targetTable);
      const path = this.resolvePathForTable(baseTable, targetTable, explicitJoin);

      path.forEach((edge, index) => {
        const sourceRef = getOrCreatePrimaryRef(edge.sourceTable);
        const isFinalEdge = index === path.length - 1;
        const requestedJoinType = explicitJoin ? String(explicitJoin.type || '').toUpperCase() : '';
        const joinType = isFinalEdge && this.allowedJoinTypes.has(requestedJoinType)
          ? requestedJoinType
          : edge.defaultJoinType;
        const signature = `${sourceRef}:${edge.sourceTable}.${edge.localKey}->${edge.targetTable}.${edge.remoteKey}`;
        const existingStep = stepBySignature.get(signature);

        if (existingStep) {
          if (existingStep.joinType !== 'LEFT' && joinType === 'LEFT') {
            existingStep.joinType = 'LEFT';
          }
          return;
        }

        const targetRef = getOrCreatePrimaryRef(edge.targetTable);
        const step: JoinPlanStep = {
          edge,
          joinType,
          sourceRef,
          targetRef,
          targetTable: edge.targetTable,
        };
        joinSteps.push(step);
        stepBySignature.set(signature, step);
      });
    }

    const fromClause = [
      `${baseTable} ${primaryTableRefs.get(baseTable)}`,
      ...joinSteps.map(
        (step) =>
          `${step.joinType} JOIN ${step.targetTable} ${step.targetRef} ON ${step.sourceRef}.${step.edge.localKey} = ${step.targetRef}.${step.edge.remoteKey}`,
      ),
    ].join(' ');

    return { fromClause, tableRefs: primaryTableRefs };
  }

  private resolvePathForTable(baseTable: string, targetTable: string, explicitJoin?: ReportJoinDto) {
    if (targetTable === baseTable) {
      return [] as RelationshipEdge[];
    }

    if (explicitJoin?.fromTable) {
      const prefixPath =
        explicitJoin.fromTable === baseTable ? [] : this.findRelationshipPath(baseTable, explicitJoin.fromTable);
      const directEdge = this.getDirectEdge(explicitJoin.fromTable, targetTable);
      if (!directEdge || !prefixPath) {
        throw new BadRequestException(`Join path from ${baseTable} to ${targetTable} is not allowed`);
      }
      return [...prefixPath, directEdge];
    }

    if (explicitJoin?.onField && explicitJoin.joinField) {
      const directEdge = this.getDirectEdge(baseTable, targetTable);
      if (
        !directEdge ||
        directEdge.localKey !== explicitJoin.onField ||
        directEdge.remoteKey !== explicitJoin.joinField
      ) {
        throw new BadRequestException(`Join path from ${baseTable} to ${targetTable} is not allowed`);
      }
      return [directEdge];
    }

    const inferredPath = this.findRelationshipPath(baseTable, targetTable);
    if (!inferredPath) {
      throw new BadRequestException(`Join path from ${baseTable} to ${targetTable} is not allowed`);
    }
    return inferredPath;
  }

  private buildFieldReference(tableRefs: Map<string, string>, table: string, field: string) {
    const tableRef = tableRefs.get(table);
    if (!tableRef) {
      throw new BadRequestException(`Missing table reference for ${table}.${field}`);
    }
    return `${tableRef}.${field}`;
  }

  private validateFilter(filter: ReportFilterDto) {
    switch (filter.operator) {
      case FilterOperator.IS_NULL:
      case FilterOperator.IS_NOT_NULL:
        return;
      case FilterOperator.IN:
      case FilterOperator.NOT_IN:
        if (!Array.isArray(filter.values) || filter.values.length === 0) {
          throw new BadRequestException(`Filter ${filter.table}.${filter.field} requires one or more values`);
        }
        return;
      case FilterOperator.BETWEEN:
        if (!Array.isArray(filter.values) || filter.values.length !== 2) {
          throw new BadRequestException(`Filter ${filter.table}.${filter.field} requires exactly two values for BETWEEN`);
        }
        return;
      default:
        if (filter.value === undefined || filter.value === null || filter.value === '') {
          throw new BadRequestException(`Filter ${filter.table}.${filter.field} requires a value`);
        }
    }
  }

  private async getUserRole(userId: string) {
    const user = await this.databaseService.queryOne(`SELECT role FROM users WHERE id = $1`, [userId]);
    if (!user?.role) {
      throw new NotFoundException('User context not found');
    }
    return user.role;
  }

  private async getAccessibleTemplate(id: string, userId: string) {
    const userRole = await this.getUserRole(userId);

    return this.databaseService.queryOne(
      `SELECT
        rt.*,
        u.full_name as created_by_name,
        CASE
          WHEN rt.created_by = $2 THEN 'owner'
          WHEN rs.id IS NOT NULL THEN 'shared'
          WHEN rt.is_public = true THEN 'public'
          ELSE 'available'
        END as access_type,
        true as can_view,
        CASE
          WHEN rt.created_by = $2 THEN true
          ELSE COALESCE(rs.can_edit, false)
        END as can_edit,
        true as can_execute,
        CASE
          WHEN rt.created_by = $2 THEN true
          ELSE COALESCE(rs.can_schedule, false)
        END as can_schedule
      FROM report_templates rt
      LEFT JOIN users u ON rt.created_by = u.id
      LEFT JOIN LATERAL (
        SELECT rs.*
        FROM report_shares rs
        WHERE rs.template_id = rt.id
          AND (rs.shared_with_user_id = $2 OR rs.shared_with_role = $3)
          AND (rs.expires_at IS NULL OR rs.expires_at > NOW())
        ORDER BY CASE WHEN rs.shared_with_user_id = $2 THEN 0 ELSE 1 END, rs.id DESC
        LIMIT 1
      ) rs ON true
      WHERE rt.id = $1
        AND rt.status = 'active'`,
      [id, userId, userRole],
    );
  }
}
