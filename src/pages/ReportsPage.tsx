import React, { useState, useEffect } from 'react';
import { Breadcrumb } from '../components/Breadcrumb';
import { DataTable } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { CompactAmount } from '../components/CompactAmount';
import { useToast } from '../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import { useSystemSettings } from '../contexts/SystemSettingsContext';
import { reportAPI, payrollAPI } from '../lib/api-client';
import { 
  BarChart3, TrendingUp, Users, FileText, 
  Download, Calendar, DollarSign, PieChart, Building2
} from 'lucide-react';
import { PageSkeleton } from '../components/PageLoader';
import { formatCurrency, formatCompactCurrency } from '../utils/format';
import { loadPdfMake } from '../utils/loadPdfMake';
import { exportSpreadsheet } from '../utils/exportSpreadsheet';
import { getVarianceDelta } from '../lib/variance';
import { sortStaffByHierarchy } from '../lib/staff-ordering';

type RemittanceDeductionType = { id: string; code: string; name: string };

export function ReportsPage() {
  const { user } = useAuth();
  const { settings } = useSystemSettings();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'staff' | 'payroll' | 'bank-schedule' | 'variance' | 'remittance'>('staff');
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedBank, setSelectedBank] = useState<any>(null);
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankScheduleGrouping, setBankScheduleGrouping] = useState<'bank' | 'bank_group'>('bank');

  // Filter states
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().substring(0, 7));
  const [month1, setMonth1] = useState(new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().substring(0, 7));
  const [month2, setMonth2] = useState(new Date().toISOString().substring(0, 7));
  const [varianceBankGroup, setVarianceBankGroup] = useState('');
  const [remittanceType, setRemittanceType] = useState('tax');
  const [remittanceDeductions, setRemittanceDeductions] = useState<RemittanceDeductionType[]>([]);
  const [payeScheduleState, setPayeScheduleState] = useState('FCT');
  const [staffDepartment, setStaffDepartment] = useState('');
  const [organizationName, setOrganizationName] = useState('Nigerian Judicial Service Committee');
  const [organizationLogo, setOrganizationLogo] = useState('');
  const scheduleGroupLabel = bankScheduleGrouping === 'bank_group' ? 'Bank Group' : 'Bank';
  const scheduleCollectionLabel = bankScheduleGrouping === 'bank_group' ? 'Groups' : 'Banks';
  const selectedScheduleLabel = selectedBank?.group_label || selectedBank?.bank_name || scheduleGroupLabel;
  const scheduleComponentColumns: Array<{ key: string; label: string }> =
    reportData?.component_columns || [];
  const selectedRemittanceDeductionId = remittanceType.startsWith('deduction:')
    ? remittanceType.slice('deduction:'.length)
    : '';
  const remittanceReportLabel = remittanceType === 'tax'
    ? 'Tax (PAYE)'
    : remittanceType === 'cooperative'
      ? 'Cooperative'
      : remittanceDeductions.find((deduction) => deduction.id === selectedRemittanceDeductionId)?.name || 'Remittance';
  const remittanceFileName = remittanceReportLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'remittance';

  const isCashier = user?.role === 'cashier';

  const toNumber = (value: any) => {
    const num = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
    return Number.isFinite(num) ? num : 0;
  };

  const sumAmountColumn = (lines: any[], key: string) => lines.reduce((sum, line) => {
    const raw = line?.[key];
    const amount = typeof raw === 'number' ? raw : Number(String(raw ?? '').replace(/,/g, ''));
    return sum + (Number.isFinite(amount) ? amount : 0);
  }, 0);

  const formatScheduleGradeLevel = (value: unknown) => {
    const grade = String(value ?? '').trim();
    if (!grade) return '';

    const category = grade.match(/^(?:GL\s*)?CAT\s*(\d+)$/i);
    if (category) return `CAT${category[1]}`;

    const numeric = grade.match(/^(?:GL\s*)?(\d+)$/i);
    return numeric ? `GL ${numeric[1]}` : grade;
  };

  const formatScheduleGradeAndStep = (gradeLevel: unknown, step: unknown) => {
    const grade = formatScheduleGradeLevel(gradeLevel).replace(/^GL\s*/i, '');
    return grade ? `GL ${grade}/${step ?? '-'}` : 'N/A';
  };

  const sortGradeEntriesDesc = (gradeMap: Record<string, number>) => {
    return Object.entries(gradeMap || {}).sort(([gradeA], [gradeB]) => {
      const valA = toNumber(String(gradeA).replace(/[^\d]/g, ''));
      const valB = toNumber(String(gradeB).replace(/[^\d]/g, ''));
      return valB - valA;
    });
  };

  useEffect(() => {
    if (activeTab !== 'remittance') return;

    let isCurrent = true;
    reportAPI.getRemittanceDeductionTypes()
      .then((deductions) => {
        if (isCurrent) setRemittanceDeductions(deductions);
      })
      .catch((error: any) => {
        if (isCurrent) {
          showToast('error', error?.message || 'Failed to load remittance deductions');
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [activeTab, showToast]);

  useEffect(() => {
    if (isCashier && (activeTab === 'staff' || activeTab === 'payroll' || activeTab === 'bank-schedule')) {
      setActiveTab('variance');
      return;
    }
    loadReport();
  }, [activeTab, selectedMonth, month1, month2, varianceBankGroup, remittanceType, staffDepartment, isCashier, bankScheduleGrouping]);

  useEffect(() => {
    if (settings?.organization_name) {
      setOrganizationName(settings.organization_name);
    }
    setOrganizationLogo(settings?.organization_logo || '');
  }, [settings?.organization_logo, settings?.organization_name]);

  const loadReport = async () => {
    setLoading(true);
    try {
      if (activeTab === 'staff') {
        const data = await reportAPI.getStaffReport({
          department: staffDepartment || undefined,
        });

        // Map flat staff data to nested structure if needed
        if (data && Array.isArray(data.staff)) {
          data.staff = data.staff.map((item: any) => {
            if (item.bio_data) return item;
            return {
              id: item.id,
              staff_number: item.staff_number,
              bio_data: {
                first_name: item.first_name,
                last_name: item.surname || item.last_name,
                middle_name: item.other_names || item.middle_name,
                email: item.email,
                phone: item.phone,
              },
              appointment: {
                department: item.department_name || item.department,
                designation: item.designation,
              },
              salary_info: {
                grade_level: item.grade_level,
                step: item.step,
                basic_salary: item.basic_salary,
              },
              status: item.status,
            };
          });
        }
        setReportData(data);
      } else if (activeTab === 'payroll') {
        const data = await reportAPI.getPayrollReport(selectedMonth);
        setReportData(data);
      } else if (activeTab === 'bank-schedule') {
        const data = await reportAPI.getPayrollBankSchedule(selectedMonth, bankScheduleGrouping);
        setReportData(data);
      } else if (activeTab === 'variance') {
        const data = await reportAPI.getVarianceReport(month1, month2, varianceBankGroup || undefined);
        setReportData(data);
      } else if (activeTab === 'remittance') {
        const data = await reportAPI.getRemittanceReport(selectedMonth, remittanceType);
        setReportData(data);
      }
    } catch (error: any) {
        if (error.message?.includes('403') || error.status === 403) {
            showToast('error', 'You do not have permission to view reports.');
         } else {
            showToast('error', 'Failed to load report');
         }
    } finally {
      setLoading(false);
    }
  };

  const getPayeStates = () => {
    const groups = reportData?.grouped_by_state;
    if (remittanceType === 'tax' && Array.isArray(groups) && groups.length > 0) {
      const values = groups
        .map((g: any) => String(g?.state || 'FCT').trim() || 'FCT')
        .filter(Boolean);
      return Array.from(new Set(values));
    }
    return ['FCT', 'Nasarawa', 'Niger'];
  };

  const handleDownloadPayeScheduleExcel = async () => {
    try {
      const state = String(payeScheduleState || 'FCT').trim() || 'FCT';
      const schedule = await reportAPI.getPayeSchedule(selectedMonth, state, 'json');
      const rows = Array.isArray(schedule?.rows)
        ? sortStaffByHierarchy(schedule.rows).map((row: any, index: number) => ({
            sn: index + 1,
            staff_number: row.staff_number,
            staff_name: row.staff_name,
            tax_id: row.tax_id,
            pit_remittance_state: row.pit_remittance_state,
            payroll_month: row.payroll_month,
            paye_amount: row.amount,
          }))
        : [];

      exportSpreadsheet({
        title: `PAYE Schedule - ${String(schedule?.state || state)} (${String(schedule?.month || selectedMonth)})`,
        fileName: `paye_schedule_${state}_${selectedMonth}.xls`,
        meta: [
          { label: 'Organization', value: String(schedule?.organization_name || organizationName) },
          { label: 'Total Staff', value: String(schedule?.total_staff ?? rows.length ?? 0) },
          { label: 'Total Amount', value: String(schedule?.total_amount ?? '') },
          { label: 'Missing Tax ID Count', value: String(schedule?.missing_tax_id_count ?? 0) },
          { label: 'Generated At', value: new Date().toLocaleString() },
        ],
        columns: [
          { key: 'sn', label: 'S/N' },
          { key: 'staff_number', label: 'Staff Number' },
          { key: 'staff_name', label: 'Staff Name' },
          { key: 'tax_id', label: 'Tax ID' },
          { key: 'pit_remittance_state', label: 'PIT State' },
          { key: 'payroll_month', label: 'Payroll Month' },
          { key: 'paye_amount', label: 'PAYE Amount' },
        ],
        rows,
      });
    } catch (error: any) {
      console.error('PAYE Schedule Export Error:', error);
      showToast('error', error?.message || 'Failed to download PAYE schedule');
    }
  };

  const handleExportExcel = () => {
    if (!reportData) {
      showToast('error', 'No data to export');
      return;
    }

    try {
      const formatAmount = (val: number | string | undefined | null) => {
        if (val === undefined || val === null) return '0.00';
        const num = typeof val === 'string' ? parseFloat(val) : val;
        return isNaN(num) ? '0.00' : num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      };

      if (activeTab === 'staff') {
        const totalStaff = reportData.staff?.length || 0;
        const sortedStaff = sortStaffByHierarchy(reportData.staff || []);
        const rows = sortedStaff.map((staff: any) => ({
          staff_number: staff.staff_number,
          first_name: staff.bio_data.first_name,
          last_name: staff.bio_data.last_name,
          department: staff.appointment.department,
          grade_level: staff.salary_info.grade_level,
          step: staff.salary_info.step,
          basic_salary: formatAmount(staff.salary_info.basic_salary),
          status: staff.status,
        }));

        exportSpreadsheet({
          title: 'Staff Report',
          fileName: `staff_report_${new Date().toISOString().split('T')[0]}.xls`,
          meta: [
            { label: 'Organization', value: organizationName },
            { label: 'Total Staff', value: String(totalStaff) },
            ...(staffDepartment ? [{ label: 'Department', value: staffDepartment }] : []),
            { label: 'Generated At', value: new Date().toLocaleString() },
          ],
          columns: [
            { key: 'staff_number', label: 'Staff Number' },
            { key: 'first_name', label: 'First Name' },
            { key: 'last_name', label: 'Last Name' },
            { key: 'department', label: 'Department' },
            { key: 'grade_level', label: 'Grade Level' },
            { key: 'step', label: 'Step' },
            { key: 'basic_salary', label: 'Basic Salary' },
            { key: 'status', label: 'Status' },
          ],
          rows,
        });

      } else if (activeTab === 'payroll') {
        const summaryData = {
            ...reportData.summary,
            total_deductions: reportData.summary?.total_deductions !== undefined 
                ? reportData.summary.total_deductions 
                : (reportData.lines?.reduce((sum: number, line: any) => sum + (line.total_deductions || 0), 0) || 0)
        };
        const rows = sortStaffByHierarchy(reportData.lines || []).map((line: any) => ({
          staff_number: line.staff_number,
          staff_name: line.staff_name,
          basic_salary: formatAmount(line.basic_salary),
          total_allowances: formatAmount(line.total_allowances),
          gross_pay: formatAmount(line.gross_pay),
          total_deductions: formatAmount(line.total_deductions),
          net_pay: formatAmount(line.net_pay),
        }));
        const totalsRow = {
          staff_number: '',
          staff_name: 'TOTAL',
          basic_salary: formatAmount(sumAmountColumn(reportData.lines || [], 'basic_salary')),
          total_allowances: formatAmount(sumAmountColumn(reportData.lines || [], 'total_allowances')),
          gross_pay: formatAmount(sumAmountColumn(reportData.lines || [], 'gross_pay')),
          total_deductions: formatAmount(sumAmountColumn(reportData.lines || [], 'total_deductions')),
          net_pay: formatAmount(sumAmountColumn(reportData.lines || [], 'net_pay')),
        };
        const emptyRow = {
          staff_number: '',
          staff_name: '',
          basic_salary: '',
          total_allowances: '',
          gross_pay: '',
          total_deductions: '',
          net_pay: '',
        };

        exportSpreadsheet({
          title: `Payroll Report - ${selectedMonth}`,
          fileName: `payroll_report_${selectedMonth}.xls`,
          meta: [
            { label: 'Organization', value: organizationName },
            { label: 'Total Staff', value: String(summaryData.total_staff || 0) },
            { label: 'Total Basic Salary', value: formatAmount(summaryData.total_basic) },
            { label: 'Total Gross Pay', value: formatAmount(summaryData.total_gross) },
            { label: 'Total Deductions', value: formatAmount(summaryData.total_deductions) },
            { label: 'Total Net Pay', value: formatAmount(summaryData.total_net) },
            { label: 'Generated At', value: new Date().toLocaleString() },
          ],
          columns: [
            { key: 'staff_number', label: 'Staff Number' },
            { key: 'staff_name', label: 'Staff Name' },
            { key: 'basic_salary', label: 'Basic Salary' },
            { key: 'total_allowances', label: 'Total Allowances' },
            { key: 'gross_pay', label: 'Gross Pay' },
            { key: 'total_deductions', label: 'Total Deductions' },
            { key: 'net_pay', label: 'Net Pay' },
          ],
          rows: [...rows, emptyRow, totalsRow],
        });

      } else if (activeTab === 'bank-schedule') {
        const totals = reportData?.totals || {};
        const scheduleLines = (reportData?.groups || []).flatMap((group: any) =>
          sortStaffByHierarchy(group.lines || []),
        );
        const rows = (reportData?.groups || []).flatMap((group: any) =>
          sortStaffByHierarchy(group.lines || []).map((line: any) => ({
            group_label: group.group_label,
            bank_name: group.bank_name,
            staff_number: line.staff_number,
            staff_name: line.staff_name,
            grade_level: formatScheduleGradeAndStep(line.grade_level, line.step),
            account_number: String(line.account_number ?? '').trim(),
            ...Object.fromEntries(scheduleComponentColumns.map(({ key }) => [
              key,
              formatAmount(line[key] || 0),
            ])),
            gross_pay: formatAmount(line.gross_pay || 0),
            total_deductions: formatAmount(line.total_deductions || 0),
            net_pay: formatAmount(line.net_pay || 0),
          })),
        );
        const emptyRow = {
          group_label: '',
          bank_name: '',
          staff_number: '',
          staff_name: '',
          grade_level: '',
          account_number: '',
          ...Object.fromEntries(scheduleComponentColumns.map(({ key }) => [key, ''])),
          gross_pay: '',
          total_deductions: '',
          net_pay: '',
        };
        const totalsRow = {
          group_label: '',
          bank_name: '',
          staff_number: '',
          staff_name: 'TOTAL',
          grade_level: '',
          account_number: '',
          ...Object.fromEntries(scheduleComponentColumns.map(({ key }) => [
            key,
            formatAmount(sumAmountColumn(scheduleLines, key)),
          ])),
          gross_pay: formatAmount(sumAmountColumn(scheduleLines, 'gross_pay')),
          total_deductions: formatAmount(sumAmountColumn(scheduleLines, 'total_deductions')),
          net_pay: formatAmount(sumAmountColumn(scheduleLines, 'net_pay')),
        };

        exportSpreadsheet({
          title: `Payroll E-Mandate Schedule - ${selectedMonth}`,
          fileName: `payroll_e_mandate_schedule_${bankScheduleGrouping}_${selectedMonth}_${new Date().toISOString().split('T')[0]}.xls`,
          meta: [
            { label: 'Organization', value: organizationName },
            { label: 'Payroll Batch Number', value: reportData.batch?.batch_number || 'Not available' },
            { label: 'Payroll Month', value: reportData.batch?.payroll_month || selectedMonth },
            { label: 'Batch Status', value: String(reportData.batch?.status || 'Not available').replace(/_/g, ' ') },
            { label: `Total ${scheduleCollectionLabel}`, value: String(totals.total_groups || 0) },
            { label: 'Total Staff', value: String(totals.total_staff || 0) },
            { label: 'Total Gross Pay', value: formatAmount(totals.total_gross || 0) },
            { label: 'Total Deductions', value: formatAmount(totals.total_deductions || 0) },
            { label: 'Total Net Pay', value: formatAmount(totals.total_net || 0) },
            { label: bankScheduleGrouping === 'bank_group' ? 'Missing Group Assignments' : 'Missing Bank Details', value: String(bankScheduleGrouping === 'bank_group' ? (totals.missing_group_assignments || 0) : (totals.missing_bank_details || 0)) },
            { label: 'Generated At', value: new Date().toLocaleString() },
          ],
          columns: [
            { key: 'group_label', label: scheduleGroupLabel },
            ...(bankScheduleGrouping === 'bank_group' ? [{ key: 'bank_name', label: 'Bank' }] : []),
            { key: 'staff_number', label: 'Staff Number' },
            { key: 'staff_name', label: 'Staff Name' },
            { key: 'grade_level', label: 'Grade Level' },
            { key: 'account_number', label: 'Account Number' },
            ...scheduleComponentColumns.map(({ key, label }) => ({ key, label })),
            { key: 'gross_pay', label: 'Gross Pay' },
            { key: 'total_deductions', label: 'Deductions' },
            { key: 'net_pay', label: 'Net Pay' },
          ],
          rows: [...rows, emptyRow, totalsRow],
        });
      } else if (activeTab === 'variance') {
        const allowanceColumns = reportData.allowance_columns || [];
        const deductionColumns = reportData.deduction_columns || [];
        const financialFields = [
          ['basic', 'Salary'], ['gross', 'Gross Emoluments'], ['paye', 'Tax This Month'],
          ['deductions', 'Total Deduction'], ['net', 'Net Pay'], ['promotion_arrears', 'Promotion Arrears'],
        ];
        const columns: any[] = [
          { key: 'sn', label: 'S/N' }, { key: 'staff_name', label: 'Employee Name' },
          { key: 'grade_level', label: 'GL' }, { key: 'step', label: 'Step' },
          { key: 'staff_number', label: 'Ref. No' }, { key: 'bank_group', label: 'Bank Group' },
          { key: 'variation_details', label: 'Variation Details' },
        ];
        financialFields.forEach(([key, label]) => {
          columns.push({ key: `${key}_variance`, label: `${label} Difference (${month2} - ${month1})` });
        });
        const componentColumns = [
          ...allowanceColumns.map((item: any) => ({ ...item, kind: 'allowance' })),
          ...deductionColumns.map((item: any) => ({ ...item, kind: 'deduction' })),
        ];
        componentColumns.forEach((item: any) => {
          const prefix = item.kind === 'allowance' ? 'allowance_values' : 'deduction_values';
          columns.push({ key: `${prefix}_variance_${item.key}`, label: `${item.label} Difference (${month2} - ${month1})` });
        });
        const rows = sortStaffByHierarchy(reportData.rows || []).map((row: any) => {
          const exportRow: any = { ...row };
          financialFields.forEach(([key]) => {
            exportRow[`${key}_variance`] = formatAmount(getVarianceDelta(row[`${key}_month2`], row[`${key}_month1`]));
          });
          componentColumns.forEach((item: any) => {
            const source = item.kind === 'allowance' ? 'allowance_values' : 'deduction_values';
            const variance = item.kind === 'allowance' ? 'allowance_variances' : 'deduction_variances';
            const delta = (row[variance] || []).find((entry: any) => entry.key === item.key);
            exportRow[`${source}_variance_${item.key}`] = formatAmount(getVarianceDelta(row[`${source}_month2`]?.[item.key], row[`${source}_month1`]?.[item.key]) || delta?.variance || 0);
          });
          return exportRow;
        });

        exportSpreadsheet({
          title: `Variation Control: ${month1} vs ${month2}`,
          fileName: `variance_report_${month1}_vs_${month2}.xls`,
          meta: [
            { label: 'Organization', value: organizationName },
            { label: 'Bank Group', value: reportData.bank_group_id ? (reportData.bank_groups || []).find((group: any) => String(group.id) === String(reportData.bank_group_id))?.name || reportData.bank_group_id : 'All Bank Groups' },
            { label: `${month1} Batch`, value: reportData.month1?.batch_number || 'Not available' },
            { label: `${month2} Batch`, value: reportData.month2?.batch_number || 'Not available' },
            { label: 'Additions', value: String(reportData.summary?.additions || 0) },
            { label: 'Exits', value: String(reportData.summary?.exits || 0) },
            { label: 'Changed Staff', value: String(reportData.summary?.changed_staff || 0) },
            { label: 'Total Staff Change', value: String(reportData.variance?.staff_change || 0) },
            { label: 'Total Net Pay Change', value: formatAmount(reportData.variance?.amount_change) },
            { label: 'Percentage Change', value: `${(reportData.variance?.percentage_change || 0).toFixed(2)}%` },
            { label: 'Generated At', value: new Date().toLocaleString() },
          ],
          columns,
          rows,
        });

      } else if (activeTab === 'remittance') {
        const groups = Array.isArray(reportData.grouped_by_state) ? reportData.grouped_by_state : null;
        const cooperativeGroups = Array.isArray(reportData.cooperatives) ? reportData.cooperatives : [];
        const rows = Array.isArray(reportData.remittances) ? reportData.remittances : [];
        const totalAmount = remittanceType === 'cooperative'
          ? Number(reportData.total_amount || 0)
          : rows.reduce((sum: number, rem: any) => sum + (rem.amount || 0), 0) || 0;
        const totalStaff = remittanceType === 'cooperative'
          ? Number(reportData.total_staff || 0)
          : rows.length || 0;

        const cooperativeExportRows = cooperativeGroups.flatMap((cooperative: any) =>
          sortStaffByHierarchy(cooperative.remittances || []).map((rem: any) => ({
            cooperative_code: cooperative.cooperative_code,
            cooperative_name: cooperative.cooperative_name,
            staff_number: rem.staff_number,
            staff_name: rem.staff_name,
            contribution_amount: formatAmount(rem.contribution_amount),
            loan_repayment_amount: formatAmount(rem.loan_repayment_amount),
            amount: formatAmount(rem.amount),
          })),
        );
        const taxExportRows = remittanceType === 'tax' && groups
          ? groups.flatMap((group: any) => sortStaffByHierarchy(group.remittances || []))
          : sortStaffByHierarchy(rows);
        const exportRows = remittanceType === 'cooperative'
          ? cooperativeExportRows
          : taxExportRows.map((rem: any) => ({
            pit_remittance_state: remittanceType === 'tax' ? rem.pit_remittance_state || 'FCT' : '',
            staff_number: rem.staff_number,
            staff_name: rem.staff_name,
            amount: formatAmount(rem.amount),
          }));

        exportSpreadsheet({
          title: `${remittanceReportLabel.toUpperCase()} Remittance Report - ${selectedMonth}`,
          fileName: `${remittanceFileName}_remittance_${selectedMonth}.xls`,
          meta: [
            { label: 'Organization', value: organizationName },
            { label: 'Total Staff', value: String(totalStaff) },
            { label: 'Total Amount', value: formatAmount(totalAmount) },
            ...(remittanceType === 'cooperative'
              ? [
                  { label: 'Total Contributions', value: formatAmount(reportData.total_contributions) },
                  { label: 'Total Loan Repayments', value: formatAmount(reportData.total_loan_repayments) },
                ]
              : []),
            ...(remittanceType === 'tax' && groups
              ? groups.map((g: any) => ({
                  label: `PIT State ${String(g.state || 'FCT')}`,
                  value: `Staff: ${String(g.total_staff || 0)}, Amount: ${formatAmount(g.total_amount || 0)}`,
                }))
              : []),
            { label: 'Generated At', value: new Date().toLocaleString() },
          ],
          columns: remittanceType === 'cooperative'
            ? [
                { key: 'cooperative_code', label: 'Cooperative Code' },
                { key: 'cooperative_name', label: 'Cooperative' },
                { key: 'staff_number', label: 'Staff Number' },
                { key: 'staff_name', label: 'Staff Name' },
                { key: 'contribution_amount', label: 'Contributions' },
                { key: 'loan_repayment_amount', label: 'Loan Repayments' },
                { key: 'amount', label: 'Total' },
              ]
            : remittanceType === 'tax'
              ? [
                  { key: 'pit_remittance_state', label: 'PIT Remittance State' },
                  { key: 'staff_number', label: 'Staff Number' },
                  { key: 'staff_name', label: 'Staff Name' },
                  { key: 'amount', label: 'Amount' },
                ]
              : [
                  { key: 'staff_number', label: 'Staff Number' },
                  { key: 'staff_name', label: 'Staff Name' },
                  { key: 'amount', label: 'Amount' },
                ],
          rows: exportRows,
        });
      }
    } catch (error) {
      showToast('error', 'Failed to export report');
      console.error('Report Export Error:', error);
    }
  };

  const handleExportSelectedBankExcel = () => {
    if (!selectedBank) {
      showToast('error', 'No bank selected');
      return;
    }

    try {
      const formatAmount = (val: number | string | undefined | null) => {
        if (val === undefined || val === null) return '0.00';
        const num = typeof val === 'string' ? parseFloat(val) : val;
        return isNaN(num) ? '0.00' : num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      };
      const sortedLines = sortStaffByHierarchy(selectedBank.lines || []);
      const rows = sortedLines.map((line: any) => ({
        bank_name: line.bank_name,
        staff_number: line.staff_number,
        staff_name: line.staff_name,
        grade_level: formatScheduleGradeAndStep(line.grade_level, line.step),
        account_number: String(line.account_number ?? '').trim(),
        ...Object.fromEntries(scheduleComponentColumns.map(({ key }) => [
          key,
          formatAmount(line[key] || 0),
        ])),
        gross_pay: formatAmount(line.gross_pay || 0),
        total_deductions: formatAmount(line.total_deductions || 0),
        net_pay: formatAmount(line.net_pay || 0),
      }));
      const emptyRow = {
        bank_name: '',
        staff_number: '',
        staff_name: '',
        grade_level: '',
        account_number: '',
        ...Object.fromEntries(scheduleComponentColumns.map(({ key }) => [key, ''])),
        gross_pay: '',
        total_deductions: '',
        net_pay: '',
      };
      const totalsRow = {
        bank_name: '',
        staff_number: '',
        staff_name: 'TOTAL',
        grade_level: '',
        account_number: '',
        ...Object.fromEntries(scheduleComponentColumns.map(({ key }) => [
          key,
          formatAmount(sumAmountColumn(sortedLines, key)),
        ])),
        gross_pay: formatAmount(sumAmountColumn(sortedLines, 'gross_pay')),
        total_deductions: formatAmount(sumAmountColumn(sortedLines, 'total_deductions')),
        net_pay: formatAmount(sumAmountColumn(sortedLines, 'net_pay')),
      };

      exportSpreadsheet({
        title: `Payroll E-Mandate Schedule - ${selectedMonth} (${String(selectedScheduleLabel || scheduleGroupLabel)})`,
        fileName: `payroll_e_mandate_schedule_${String(selectedScheduleLabel || scheduleGroupLabel).replace(/\s+/g, '_')}_${selectedMonth}_${new Date().toISOString().split('T')[0]}.xls`,
        meta: [
          { label: 'Organization', value: organizationName },
          { label: scheduleGroupLabel, value: String(selectedScheduleLabel || '') },
          ...(bankScheduleGrouping === 'bank_group' ? [{ label: 'Bank', value: String(selectedBank.bank_name || '') }] : []),
          { label: 'Total Staff', value: String(selectedBank.total_staff || 0) },
          { label: 'Total Gross Pay', value: formatAmount(selectedBank.total_gross || 0) },
          { label: 'Total Deductions', value: formatAmount(selectedBank.total_deductions || 0) },
          { label: 'Total Net Pay', value: formatAmount(selectedBank.total_net || 0) },
          { label: 'Generated At', value: new Date().toLocaleString() },
        ],
        columns: [
          ...(bankScheduleGrouping === 'bank_group' ? [{ key: 'bank_name', label: 'Bank' }] : []),
          { key: 'staff_number', label: 'Staff Number' },
          { key: 'staff_name', label: 'Staff Name' },
          { key: 'grade_level', label: 'Grade Level' },
          { key: 'account_number', label: 'Account Number' },
          ...scheduleComponentColumns.map(({ key, label }) => ({ key, label })),
          { key: 'gross_pay', label: 'Gross Pay' },
          { key: 'total_deductions', label: 'Deductions' },
          { key: 'net_pay', label: 'Net Pay' },
        ],
        rows: [...rows, emptyRow, totalsRow],
      });

      showToast('success', `${scheduleGroupLabel} report exported successfully`);
    } catch (error) {
      showToast('error', `Failed to export ${scheduleGroupLabel.toLowerCase()} report`);
      console.error('Schedule Export Error:', error);
    }
  };

  const handleExportPDF = async () => {
    if (!reportData) {
      showToast('error', 'No data to export');
      return;
    }

    try {
      const formatPDFCurrency = (amount: any) => {
        const val = typeof amount === 'string' ? parseFloat(amount) : amount;
        if (val === undefined || val === null || isNaN(val)) return '₦0.00';
        return '₦' + val.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      };

      const tableLayout = {
        hLineWidth: function (i: number, node: any) { return 0; },
        vLineWidth: function (i: number, node: any) { return 0; },
        paddingLeft: function (i: number, node: any) { return 10; },
        paddingRight: function (i: number, node: any) { return 10; },
        paddingTop: function (i: number, node: any) { return 8; },
        paddingBottom: function (i: number, node: any) { return 8; },
        fillColor: function (i: number, node: any) {
          if (i === 0) return '#008000'; // Green header
          return (i % 2 === 0) ? '#F9FAFB' : null; // Zebra striping
        }
      };

      const baseDocDefinition: any = {
        pageSize: 'A4',
        pageOrientation: 'landscape',
        pageMargins: [20, 20, 20, 20],
        styles: {
          header: { fontSize: 16, bold: true, color: '#008000', alignment: 'center', margin: [0, 0, 0, 5] },
          subheader: { fontSize: 12, alignment: 'center', margin: [0, 0, 0, 2] },
          generated: { fontSize: 10, alignment: 'center', margin: [0, 0, 0, 10], color: '#666666' },
          tableHeader: { bold: true, color: 'white', fontSize: 10 },
          tableCell: { fontSize: 9 },
          tableTotal: { fontSize: 9, bold: true }
        },
        defaultStyle: { fontSize: 10, font: 'Roboto' }
      };

      let docDefinition = { ...baseDocDefinition, content: [] };
      let filename = '';

      // Common Header
      if (organizationLogo) {
        docDefinition.content.push({
          columns: [
            { width: 80, image: organizationLogo, fit: [75, 75] },
            { width: '*', text: organizationName, style: 'header', margin: [0, 20, 0, 0] },
            { width: 80, text: '' }
          ]
        });
      } else {
        docDefinition.content.push({ text: organizationName, style: 'header' });
      }

      if (activeTab === 'staff') {
        // Staff Report PDF
        docDefinition.content.push(
          { text: 'Staff Report', style: 'subheader' },
          { text: `Generated: ${new Date().toLocaleDateString()}`, style: 'generated' }
        );

        const tableBody = [
          [
            { text: 'Staff #', style: 'tableHeader' },
            { text: 'Name', style: 'tableHeader' },
            { text: 'Department', style: 'tableHeader' },
            { text: 'Grade', style: 'tableHeader' },
            { text: 'Step', style: 'tableHeader' },
            { text: 'Basic Salary', style: 'tableHeader', alignment: 'right' },
            { text: 'Status', style: 'tableHeader' }
          ]
        ];

        const sortedStaff = sortStaffByHierarchy(reportData.staff || []);
        sortedStaff.forEach((staff: any) => {
          tableBody.push([
            { text: staff.staff_number || 'N/A', style: 'tableCell' },
            { text: `${staff.bio_data?.first_name || ''} ${staff.bio_data?.last_name || ''}`.trim() || 'N/A', style: 'tableCell' },
            { text: staff.appointment?.department || 'N/A', style: 'tableCell' },
            { text: `GL ${staff.salary_info?.grade_level || 'N/A'}`, style: 'tableCell' },
            { text: staff.salary_info?.step || 'N/A', style: 'tableCell' },
            { text: formatPDFCurrency(staff.salary_info?.basic_salary || 0), style: 'tableCell', alignment: 'right' },
            { text: staff.status || 'N/A', style: 'tableCell' }
          ]);
        });

        docDefinition.content.push({
          table: {
            headerRows: 1,
            widths: ['auto', '*', '*', 'auto', 'auto', 'auto', 'auto'],
            body: tableBody
          },
          layout: tableLayout
        });

        filename = `staff_report_${new Date().toISOString().split('T')[0]}.pdf`;

      } else if (activeTab === 'payroll') {
        // Payroll Report PDF
        docDefinition.content.push(
          { text: `Payroll Report - ${selectedMonth}`, style: 'subheader' },
          { text: `Generated: ${new Date().toLocaleDateString()}`, style: 'generated' }
        );

        // Summary section
        if (reportData.summary) {
          docDefinition.content.push(
            { text: 'Summary', style: 'subheader', alignment: 'left', margin: [0, 10, 0, 5] },
            {
              columns: [
                { text: `Total Staff: ${reportData.summary.total_staff || 0}`, width: '*' },
                { text: `Total Basic: ${formatPDFCurrency(reportData.summary.total_basic || 0)}`, width: '*' },
                { text: `Total Gross: ${formatPDFCurrency(reportData.summary.total_gross || 0)}`, width: '*' },
                { text: `Total Net: ${formatPDFCurrency(reportData.summary.total_net || 0)}`, width: '*' }
              ],
              margin: [0, 0, 0, 10]
            }
          );
        }

        const tableBody = [
          [
            { text: 'Staff #', style: 'tableHeader' },
            { text: 'Name', style: 'tableHeader' },
            { text: 'Basic Salary', style: 'tableHeader', alignment: 'right' },
            { text: 'Allowances', style: 'tableHeader', alignment: 'right' },
            { text: 'Gross Pay', style: 'tableHeader', alignment: 'right' },
            { text: 'Deductions', style: 'tableHeader', alignment: 'right' },
            { text: 'Net Pay', style: 'tableHeader', alignment: 'right' }
          ]
        ];

        const payrollLines = sortStaffByHierarchy(reportData.lines || []);
        payrollLines.forEach((line: any) => {
          tableBody.push([
            { text: line.staff_number || 'N/A', style: 'tableCell' },
            { text: line.staff_name || 'N/A', style: 'tableCell' },
            { text: formatPDFCurrency(line.basic_salary || 0), style: 'tableCell', alignment: 'right' },
            { text: formatPDFCurrency(line.total_allowances || 0), style: 'tableCell', alignment: 'right' },
            { text: formatPDFCurrency(line.gross_pay || 0), style: 'tableCell', alignment: 'right' },
            { text: formatPDFCurrency(line.total_deductions || 0), style: 'tableCell', alignment: 'right' },
            { text: formatPDFCurrency(line.net_pay || 0), style: 'tableCell', alignment: 'right' }
          ]);
        });
        tableBody.push([
          { text: '', style: 'tableTotal' },
          { text: 'TOTAL', style: 'tableTotal' },
          { text: formatPDFCurrency(sumAmountColumn(payrollLines, 'basic_salary')), style: 'tableTotal', alignment: 'right' },
          { text: formatPDFCurrency(sumAmountColumn(payrollLines, 'total_allowances')), style: 'tableTotal', alignment: 'right' },
          { text: formatPDFCurrency(sumAmountColumn(payrollLines, 'gross_pay')), style: 'tableTotal', alignment: 'right' },
          { text: formatPDFCurrency(sumAmountColumn(payrollLines, 'total_deductions')), style: 'tableTotal', alignment: 'right' },
          { text: formatPDFCurrency(sumAmountColumn(payrollLines, 'net_pay')), style: 'tableTotal', alignment: 'right' }
        ]);

        docDefinition.content.push({
          table: {
            headerRows: 1,
            widths: ['auto', '*', 'auto', 'auto', 'auto', 'auto', 'auto'],
            body: tableBody
          },
          layout: tableLayout
        });

        filename = `payroll_report_${selectedMonth}.pdf`;

      } else if (activeTab === 'bank-schedule') {
        docDefinition.content.push(
          { text: `Payroll E-Mandate Schedule (${scheduleGroupLabel}) - ${selectedMonth}`, style: 'subheader' },
          { text: `Generated: ${new Date().toLocaleDateString()}`, style: 'generated' }
        );

        docDefinition.content.push(
          { text: 'Payroll Batch Traceability', style: 'subheader', alignment: 'left', margin: [0, 10, 0, 5] },
          {
            ul: [
              `Batch Number: ${reportData.batch?.batch_number || 'Not available'}`,
              `Payroll Month: ${reportData.batch?.payroll_month || selectedMonth}`,
              `Batch Status: ${String(reportData.batch?.status || 'Not available').replace(/_/g, ' ')}`,
            ],
            margin: [0, 0, 0, 10],
          },
        );

        const totals = reportData?.totals || {};
        docDefinition.content.push(
          { text: 'Summary', style: 'subheader', alignment: 'left', margin: [0, 10, 0, 5] },
          {
            columns: [
              { text: `Total ${scheduleCollectionLabel}: ${totals.total_groups || 0}`, width: '*' },
              { text: `Total Staff: ${totals.total_staff || 0}`, width: '*' },
              { text: `Gross Pay: ${formatPDFCurrency(totals.total_gross || 0)}`, width: '*' },
              { text: `Deductions: ${formatPDFCurrency(totals.total_deductions || 0)}`, width: '*' },
              { text: `Net Pay: ${formatPDFCurrency(totals.total_net || 0)}`, width: '*' },
              { text: bankScheduleGrouping === 'bank_group' ? `Missing Assignments: ${totals.missing_group_assignments || 0}` : `Missing Details: ${totals.missing_bank_details || 0}`, width: '*' },
            ],
            margin: [0, 0, 0, 10],
          },
        );

        (reportData?.groups || []).forEach((group: any, idx: number) => {
          docDefinition.content.push(
            {
              text: `${scheduleGroupLabel}: ${group.group_label}  |  Staff: ${group.total_staff || 0}  |  Gross: ${formatPDFCurrency(group.total_gross || 0)}  |  Deductions: ${formatPDFCurrency(group.total_deductions || 0)}  |  Net: ${formatPDFCurrency(group.total_net || 0)}${bankScheduleGrouping === 'bank_group' ? `  |  Bank: ${group.bank_name || 'Unknown Bank'}` : ''}`,
              style: 'subheader',
              alignment: 'left',
              margin: [0, idx === 0 ? 5 : 12, 0, 5],
            },
          );

          const tableBody = [
            [
              ...(bankScheduleGrouping === 'bank_group' ? [{ text: 'Bank', style: 'tableHeader' }] : []),
              { text: 'Staff #', style: 'tableHeader' },
              { text: 'Name', style: 'tableHeader' },
              { text: 'Grade Level', style: 'tableHeader' },
              { text: 'Account Number', style: 'tableHeader' },
              ...scheduleComponentColumns.map(({ label }) => ({
                text: label,
                style: 'tableHeader',
                alignment: 'right',
              })),
              { text: 'Gross Pay', style: 'tableHeader', alignment: 'right' },
              { text: 'Deductions', style: 'tableHeader', alignment: 'right' },
              { text: 'Net Pay', style: 'tableHeader', alignment: 'right' },
            ],
          ];

          const groupLines = sortStaffByHierarchy(group.lines || []);
          groupLines.forEach((line: any) => {
            tableBody.push([
              ...(bankScheduleGrouping === 'bank_group' ? [{ text: line.bank_name || group.bank_name || 'N/A', style: 'tableCell' }] : []),
              { text: line.staff_number || 'N/A', style: 'tableCell' },
              { text: line.staff_name || 'N/A', style: 'tableCell' },
              { text: formatScheduleGradeAndStep(line.grade_level, line.step), style: 'tableCell' },
              { text: line.account_number || 'N/A', style: 'tableCell' },
              ...scheduleComponentColumns.map(({ key }) => ({
                text: formatPDFCurrency(line[key] || 0),
                style: 'tableCell',
                alignment: 'right',
              })),
              { text: formatPDFCurrency(line.gross_pay || 0), style: 'tableCell', alignment: 'right' },
              { text: formatPDFCurrency(line.total_deductions || 0), style: 'tableCell', alignment: 'right' },
              { text: formatPDFCurrency(line.net_pay || 0), style: 'tableCell', alignment: 'right' },
            ]);
          });
          tableBody.push([
            ...(bankScheduleGrouping === 'bank_group' ? [{ text: '', style: 'tableTotal' }] : []),
            { text: '', style: 'tableTotal' },
            { text: 'TOTAL', style: 'tableTotal' },
            { text: '', style: 'tableTotal' },
            { text: '', style: 'tableTotal' },
            ...scheduleComponentColumns.map(({ key }) => ({
              text: formatPDFCurrency(sumAmountColumn(groupLines, key)),
              style: 'tableTotal',
              alignment: 'right',
            })),
            { text: formatPDFCurrency(sumAmountColumn(groupLines, 'gross_pay')), style: 'tableTotal', alignment: 'right' },
            { text: formatPDFCurrency(sumAmountColumn(groupLines, 'total_deductions')), style: 'tableTotal', alignment: 'right' },
            { text: formatPDFCurrency(sumAmountColumn(groupLines, 'net_pay')), style: 'tableTotal', alignment: 'right' },
          ]);

          docDefinition.content.push({
            table: {
              headerRows: 1,
              widths: [
                ...(bankScheduleGrouping === 'bank_group' ? ['auto'] : []),
                'auto', '*', 'auto', 'auto',
                ...scheduleComponentColumns.map(() => 'auto'),
                'auto', 'auto', 'auto',
              ],
              body: tableBody,
            },
            layout: tableLayout,
          });
        });

        filename = `payroll_e_mandate_schedule_${bankScheduleGrouping}_${selectedMonth}.pdf`;

      } else if (activeTab === 'variance') {
        // Variance Report PDF
        docDefinition.content.push(
          { text: `Variance Report: ${month1} vs ${month2}`, style: 'subheader' },
          { text: `Generated: ${new Date().toLocaleDateString()}`, style: 'generated' }
        );

        const tableBody = [
          [
            { text: 'Metric', style: 'tableHeader' },
            { text: `Difference (${month2} - ${month1})`, style: 'tableHeader', alignment: 'right' }
          ],
          [
            { text: 'Total Staff', style: 'tableCell' },
            { text: (reportData.variance?.staff_change || 0).toString(), style: 'tableCell', alignment: 'right' }
          ],
          [
            { text: 'Total Net Pay', style: 'tableCell' },
            { text: formatPDFCurrency(reportData.variance?.amount_change || 0), style: 'tableCell', alignment: 'right' }
          ],
          [
            { text: 'Percentage Change', style: 'tableCell' },
            { text: `${(reportData.variance?.percentage_change || 0).toFixed(2)}%`, style: 'tableCell', alignment: 'right' }
          ]
        ];

        docDefinition.content.push({
          table: {
            headerRows: 1,
            widths: ['*', 'auto'],
            body: tableBody
          },
          layout: tableLayout
        });

        filename = `variance_report_${month1}_vs_${month2}.pdf`;

      } else if (activeTab === 'remittance') {
        // Remittance Report PDF
        docDefinition.content.push(
          { text: `${remittanceReportLabel.toUpperCase()} Remittance Report - ${selectedMonth}`, style: 'subheader' },
          { text: `Generated: ${new Date().toLocaleDateString()}`, style: 'generated' }
        );

        // Summary
        docDefinition.content.push(
          { text: 'Summary', style: 'subheader', alignment: 'left', margin: [0, 10, 0, 5] },
          {
            columns: [
              { text: `Total Staff: ${reportData.total_staff || 0}`, width: '*' },
              { text: `Total Remittance: ${formatPDFCurrency(reportData.total_amount || 0)}`, width: '*' },
              ...(remittanceType === 'cooperative'
                ? [
                    { text: `Contributions: ${formatPDFCurrency(reportData.total_contributions || 0)}`, width: '*' },
                    { text: `Loan Repayments: ${formatPDFCurrency(reportData.total_loan_repayments || 0)}`, width: '*' },
                  ]
                : []),
            ],
            margin: [0, 0, 0, 10]
          }
        );

        const groups = Array.isArray(reportData.grouped_by_state) ? reportData.grouped_by_state : null;
        const cooperativeGroups = Array.isArray(reportData.cooperatives) ? reportData.cooperatives : [];
        const rows = Array.isArray(reportData.remittances) ? reportData.remittances : [];

        if (remittanceType === 'tax' && groups) {
          groups.forEach((g: any) => {
            docDefinition.content.push(
              { text: `PIT Remittance State: ${g.state || 'FCT'}`, style: 'subheader', alignment: 'left', margin: [0, 10, 0, 4] },
              {
                columns: [
                  { text: `Subtotal Staff: ${g.total_staff || 0}`, width: '*' },
                  { text: `Subtotal Amount: ${formatPDFCurrency(g.total_amount || 0)}`, width: '*' }
                ],
                margin: [0, 0, 0, 6]
              }
            );

            const tableBody = [
              [
                { text: 'Staff Number', style: 'tableHeader' },
                { text: 'Staff Name', style: 'tableHeader' },
                { text: 'Amount', style: 'tableHeader', alignment: 'right' }
              ]
            ];

            (g.remittances || []).forEach((rem: any) => {
              tableBody.push([
                { text: rem.staff_number || 'N/A', style: 'tableCell' },
                { text: rem.staff_name || 'N/A', style: 'tableCell' },
                { text: formatPDFCurrency(rem.amount || 0), style: 'tableCell', alignment: 'right' }
              ]);
            });

            docDefinition.content.push({
              table: {
                headerRows: 1,
                widths: ['auto', '*', 'auto'],
                body: tableBody
              },
              layout: tableLayout
            });
          });
        } else if (remittanceType === 'cooperative') {
          cooperativeGroups.forEach((cooperative: any) => {
            docDefinition.content.push(
              {
                text: `${cooperative.cooperative_name || 'Cooperative'}${cooperative.cooperative_code ? ` (${cooperative.cooperative_code})` : ''}`,
                style: 'subheader',
                alignment: 'left',
                margin: [0, 10, 0, 4],
              },
              {
                columns: [
                  { text: `Staff: ${cooperative.total_staff || 0}`, width: '*' },
                  { text: `Contributions: ${formatPDFCurrency(cooperative.total_contributions || 0)}`, width: '*' },
                  { text: `Loan Repayments: ${formatPDFCurrency(cooperative.total_loan_repayments || 0)}`, width: '*' },
                  { text: `Total: ${formatPDFCurrency(cooperative.total_amount || 0)}`, width: '*' },
                ],
                margin: [0, 0, 0, 6],
              },
            );

            const tableBody = [
              [
                { text: 'Staff Number', style: 'tableHeader' },
                { text: 'Staff Name', style: 'tableHeader' },
                { text: 'Contributions', style: 'tableHeader', alignment: 'right' },
                { text: 'Loan Repayments', style: 'tableHeader', alignment: 'right' },
                { text: 'Total', style: 'tableHeader', alignment: 'right' },
              ],
            ];
            sortStaffByHierarchy(cooperative.remittances || []).forEach((rem: any) => {
              tableBody.push([
                { text: rem.staff_number || 'N/A', style: 'tableCell' },
                { text: rem.staff_name || 'N/A', style: 'tableCell' },
                { text: formatPDFCurrency(rem.contribution_amount || 0), style: 'tableCell', alignment: 'right' },
                { text: formatPDFCurrency(rem.loan_repayment_amount || 0), style: 'tableCell', alignment: 'right' },
                { text: formatPDFCurrency(rem.amount || 0), style: 'tableCell', alignment: 'right' },
              ]);
            });

            docDefinition.content.push({
              table: {
                headerRows: 1,
                widths: ['auto', '*', 'auto', 'auto', 'auto'],
                body: tableBody,
              },
              layout: tableLayout,
            });
          });
        } else {
          const tableBody = [
            [
              ...(remittanceType === 'tax' ? [{ text: 'PIT State', style: 'tableHeader' }] : []),
              { text: 'Staff Number', style: 'tableHeader' },
              { text: 'Staff Name', style: 'tableHeader' },
              { text: 'Amount', style: 'tableHeader', alignment: 'right' }
            ]
          ];

          sortStaffByHierarchy(rows).forEach((rem: any) => {
            tableBody.push([
              ...(remittanceType === 'tax' ? [{ text: rem.pit_remittance_state || 'FCT', style: 'tableCell' }] : []),
              { text: rem.staff_number || 'N/A', style: 'tableCell' },
              { text: rem.staff_name || 'N/A', style: 'tableCell' },
              { text: formatPDFCurrency(rem.amount || 0), style: 'tableCell', alignment: 'right' }
            ]);
          });

          docDefinition.content.push({
            table: {
              headerRows: 1,
              widths: remittanceType === 'tax' ? ['auto', 'auto', '*', 'auto'] : ['auto', '*', 'auto'],
              body: tableBody
            },
            layout: tableLayout
          });
        }

        filename = `${remittanceFileName}_remittance_${selectedMonth}.pdf`;
      }

      // Save PDF
      const pdfMake = await loadPdfMake();
      pdfMake.createPdf(docDefinition).download(filename);
      showToast('success', 'PDF exported successfully');
    } catch (error) {
      showToast('error', 'Failed to export PDF');
      console.error('PDF Export Error:', error);
    }
  };

  const handleExportSelectedBankPDF = async () => {
    if (!selectedBank) {
        showToast('error', `No ${scheduleGroupLabel.toLowerCase()} selected`);
      return;
    }

    try {
      const formatPDFCurrency = (amount: any) => {
        const val = typeof amount === 'string' ? parseFloat(amount) : amount;
        if (val === undefined || val === null || isNaN(val)) return '₦0.00';
        return '₦' + val.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      };

      const tableLayout = {
        hLineWidth: function () { return 0; },
        vLineWidth: function () { return 0; },
        paddingLeft: function () { return 10; },
        paddingRight: function () { return 10; },
        paddingTop: function () { return 8; },
        paddingBottom: function () { return 8; },
        fillColor: function (i: number) {
          if (i === 0) return '#008000';
          return (i % 2 === 0) ? '#F9FAFB' : null;
        }
      };

      const baseDocDefinition: any = {
        pageSize: 'A4',
        pageOrientation: 'landscape',
        pageMargins: [20, 20, 20, 20],
        styles: {
          header: { fontSize: 16, bold: true, color: '#008000', alignment: 'center', margin: [0, 0, 0, 5] },
          subheader: { fontSize: 12, alignment: 'center', margin: [0, 0, 0, 2] },
          generated: { fontSize: 10, alignment: 'center', margin: [0, 0, 0, 10], color: '#666666' },
          tableHeader: { bold: true, color: 'white', fontSize: 10 },
          tableCell: { fontSize: 9 },
          tableTotal: { fontSize: 9, bold: true }
        },
        defaultStyle: { fontSize: 10, font: 'Roboto' }
      };

      const docDefinition: any = { ...baseDocDefinition, content: [] };

      if (organizationLogo) {
        docDefinition.content.push({
          columns: [
            { width: 80, image: organizationLogo, fit: [75, 75] },
            { width: '*', text: organizationName, style: 'header', margin: [0, 20, 0, 0] },
            { width: 80, text: '' }
          ]
        });
      } else {
        docDefinition.content.push({ text: organizationName, style: 'header' });
      }

      docDefinition.content.push(
        { text: `Payroll E-Mandate Schedule (${scheduleGroupLabel}) - ${selectedMonth}`, style: 'subheader' },
        { text: `${scheduleGroupLabel}: ${selectedScheduleLabel}`, style: 'generated' },
        ...(bankScheduleGrouping === 'bank_group' ? [{ text: `Bank: ${selectedBank.bank_name || 'Unknown Bank'}`, style: 'generated' }] : []),
        { text: `Generated: ${new Date().toLocaleDateString()}`, style: 'generated' }
      );

      docDefinition.content.push(
        {
          columns: [
            { text: `Staff: ${selectedBank.total_staff || 0}`, width: '*' },
            { text: `Gross Pay: ${formatPDFCurrency(selectedBank.total_gross || 0)}`, width: '*' },
            { text: `Deductions: ${formatPDFCurrency(selectedBank.total_deductions || 0)}`, width: '*' },
            { text: `Net Pay: ${formatPDFCurrency(selectedBank.total_net || 0)}`, width: '*' },
          ],
          margin: [0, 0, 0, 10],
        }
      );

      const tableBody = [
        [
          ...(bankScheduleGrouping === 'bank_group' ? [{ text: 'Bank', style: 'tableHeader' }] : []),
          { text: 'Staff #', style: 'tableHeader' },
          { text: 'Name', style: 'tableHeader' },
          { text: 'Grade Level', style: 'tableHeader' },
          { text: 'Account Number', style: 'tableHeader' },
          ...scheduleComponentColumns.map(({ label }) => ({
            text: label,
            style: 'tableHeader',
            alignment: 'right',
          })),
          { text: 'Gross Pay', style: 'tableHeader', alignment: 'right' },
          { text: 'Deductions', style: 'tableHeader', alignment: 'right' },
          { text: 'Net Pay', style: 'tableHeader', alignment: 'right' },
        ],
      ];

      const selectedLines = sortStaffByHierarchy(selectedBank.lines || []);
      selectedLines.forEach((line: any) => {
        tableBody.push([
          ...(bankScheduleGrouping === 'bank_group' ? [{ text: line.bank_name || selectedBank.bank_name || 'N/A', style: 'tableCell' }] : []),
          { text: line.staff_number || 'N/A', style: 'tableCell' },
          { text: line.staff_name || 'N/A', style: 'tableCell' },
          { text: formatScheduleGradeAndStep(line.grade_level, line.step), style: 'tableCell' },
          { text: line.account_number || 'N/A', style: 'tableCell' },
          ...scheduleComponentColumns.map(({ key }) => ({
            text: formatPDFCurrency(line[key] || 0),
            style: 'tableCell',
            alignment: 'right',
          })),
          { text: formatPDFCurrency(line.gross_pay || 0), style: 'tableCell', alignment: 'right' },
          { text: formatPDFCurrency(line.total_deductions || 0), style: 'tableCell', alignment: 'right' },
          { text: formatPDFCurrency(line.net_pay || 0), style: 'tableCell', alignment: 'right' },
        ]);
      });
      tableBody.push([
        ...(bankScheduleGrouping === 'bank_group' ? [{ text: '', style: 'tableTotal' }] : []),
        { text: '', style: 'tableTotal' },
        { text: 'TOTAL', style: 'tableTotal' },
        { text: '', style: 'tableTotal' },
        { text: '', style: 'tableTotal' },
        ...scheduleComponentColumns.map(({ key }) => ({
          text: formatPDFCurrency(sumAmountColumn(selectedLines, key)),
          style: 'tableTotal',
          alignment: 'right',
        })),
        { text: formatPDFCurrency(sumAmountColumn(selectedLines, 'gross_pay')), style: 'tableTotal', alignment: 'right' },
        { text: formatPDFCurrency(sumAmountColumn(selectedLines, 'total_deductions')), style: 'tableTotal', alignment: 'right' },
        { text: formatPDFCurrency(sumAmountColumn(selectedLines, 'net_pay')), style: 'tableTotal', alignment: 'right' },
      ]);

      docDefinition.content.push({
        table: {
          headerRows: 1,
          widths: [
            ...(bankScheduleGrouping === 'bank_group' ? ['auto'] : []),
            'auto', '*', 'auto', 'auto',
            ...scheduleComponentColumns.map(() => 'auto'),
            'auto', 'auto', 'auto',
          ],
          body: tableBody,
        },
        layout: tableLayout,
      });

      const filename = `payroll_e_mandate_schedule_${String(selectedScheduleLabel || scheduleGroupLabel).replace(/\s+/g, '_')}_${selectedMonth}.pdf`;
      const pdfMake = await loadPdfMake();
      pdfMake.createPdf(docDefinition).download(filename);

      showToast('success', `${scheduleGroupLabel} PDF exported successfully`);
    } catch (error) {
      showToast('error', `Failed to export ${scheduleGroupLabel.toLowerCase()} PDF`);
      console.error('Schedule PDF Export Error:', error);
    }
  };

  const tabs = isCashier
    ? [
        { id: 'variance', label: 'Variation Report', icon: TrendingUp },
        { id: 'remittance', label: 'Remittance Report', icon: FileText },
      ]
    : [
        { id: 'staff', label: 'Staff Report', icon: Users },
        { id: 'payroll', label: 'Payroll Report', icon: DollarSign },
        { id: 'bank-schedule', label: 'E-Mandate Schedule', icon: Building2 },
        { id: 'variance', label: 'Variation Report', icon: TrendingUp },
        { id: 'remittance', label: 'Remittance Report', icon: FileText },
      ];

  if (loading) {
    return <PageSkeleton mode="table" />;
  }

  return (
    <div>
      <Breadcrumb items={[{ label: 'Reports' }]} />
      
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div className="min-w-0">
          <h1 className="page-title">Reports & Analytics</h1>
          <p className="text-muted-foreground text-sm sm:text-base">Generate and export payroll reports</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-4 py-2 border border-border text-foreground rounded-lg hover:bg-accent"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </button>
          <button
            onClick={handleExportPDF}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
          >
            <FileText className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 border-b border-border">
        <div className="flex gap-4 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-2 border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Staff Report */}
      {activeTab === 'staff' && reportData && (
        <div className="space-y-6">
          {/* Filters */}
          <div className="bg-card rounded-lg border border-border p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm mb-1 text-card-foreground">
                  Department
                </label>
                <select
                  value={staffDepartment}
                  onChange={(e) => setStaffDepartment(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">All Departments</option>
                  {Object.keys(reportData.by_department || {}).map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => {
                    setStaffDepartment('');
                  }}
                  className="px-4 py-2 text-card-foreground hover:bg-accent rounded-lg transition-colors"
                >
                  Clear Filters
                </button>
              </div>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
            <div className="bg-card border border-border rounded-lg p-6">
              <div className="flex items-center justify-between mb-2">
                <Users className="w-8 h-8 text-accent" />
              </div>
              <div className="text-2xl font-semibold text-foreground">{reportData.total}</div>
              <div className="text-sm text-muted-foreground">Active Staff</div>
            </div>

            <div className="bg-card border border-border rounded-lg p-6">
              <div className="flex items-center justify-between mb-2">
                <PieChart className="w-8 h-8 text-green-600 dark:text-green-500" />
              </div>
              <div className="text-2xl font-semibold text-foreground">{Object.keys(reportData.by_department || {}).length}</div>
              <div className="text-sm text-muted-foreground">Departments</div>
            </div>

            <div className="bg-card border border-border rounded-lg p-6">
              <div className="flex items-center justify-between mb-2">
                <BarChart3 className="w-8 h-8 text-primary" />
              </div>
              <div className="text-2xl font-semibold text-foreground">{Object.keys(reportData.by_grade || {}).length}</div>
              <div className="text-sm text-muted-foreground">Grade Levels</div>
            </div>
          </div>

          {/* Distribution Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-card border border-border rounded-lg p-6">
              <h3 className="font-semibold text-card-foreground mb-4">Staff by Department</h3>
              <div className="space-y-3">
                {Object.entries(reportData.by_department || {}).map(([dept, count]) => (
                  <div key={dept}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm text-muted-foreground">{dept}</span>
                      <span className="text-sm font-medium text-foreground">{count as number}</span>
                    </div>
                    <div className="w-full bg-muted/50 rounded-full h-2">
                      <div
                        className="bg-primary h-2 rounded-full"
                        style={{ width: `${((count as number) / reportData.total) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-6">
              <h3 className="font-semibold text-card-foreground mb-4">Staff by Grade Level</h3>
              <div className="space-y-3">
                {sortGradeEntriesDesc(reportData.by_grade || {}).slice(0, 8).map(([grade, count]) => (
                  <div key={grade}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm text-muted-foreground">{grade}</span>
                      <span className="text-sm font-medium text-foreground">{count as number}</span>
                    </div>
                    <div className="w-full bg-muted/50 rounded-full h-2">
                      <div
                        className="bg-green-600 dark:bg-green-500 h-2 rounded-full"
                        style={{ width: `${((count as number) / reportData.total) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Staff List */}
          <div className="bg-card border border-border rounded-lg p-6">
            <h3 className="font-semibold text-card-foreground mb-4">Staff Details</h3>
            {(() => {
              const sortedStaff = sortStaffByHierarchy<any>(reportData.staff || []);
              return (
            <DataTable<any>
              data={sortedStaff}
              columns={[
                { header: 'Staff Number', accessor: 'staff_number' as keyof any, sortable: true },
                { header: 'Name', accessor: (row: any) => `${row.bio_data.first_name} ${row.bio_data.last_name}`, sortable: true },
                { header: 'Department', accessor: (row: any) => row.appointment.department },
                { header: 'Grade Level', accessor: (row: any) => `GL ${row.salary_info.grade_level}` },
                { header: 'Status', accessor: 'status' as keyof any },
              ]}
              searchable
              searchPlaceholder="Search staff..."
            />
              );
            })()}
          </div>
        </div>
      )}

      {/* Payroll Report */}
      {activeTab === 'payroll' && (
        <div className="space-y-6">
          {/* Month Selector */}
          <div className="bg-card rounded-lg border border-border p-4">
            <div className="flex items-center gap-4">
              <Calendar className="w-5 h-5 text-muted-foreground" />
              <div className="flex-1">
                <label className="block text-sm mb-1 text-card-foreground">
                  Select Month
                </label>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full max-w-xs px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>
          </div>

          {reportData && reportData.summary ? (
            <>
              {/* Summary */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Staff</div>
                  <div className="text-2xl font-semibold text-foreground">{reportData.summary.total_staff || 0}</div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Basic Salary</div>
                  <div className="flex flex-col">
                    <span className="text-2xl font-bold text-foreground">{formatCompactCurrency(reportData.summary.total_basic).short}</span>
                    <span className="text-xs text-muted-foreground font-mono">{formatCompactCurrency(reportData.summary.total_basic).full}</span>
                  </div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Gross Pay</div>
                  <div className="flex flex-col">
                    <span className="text-2xl font-bold text-foreground">{formatCompactCurrency(reportData.summary.total_gross).short}</span>
                    <span className="text-xs text-muted-foreground font-mono">{formatCompactCurrency(reportData.summary.total_gross).full}</span>
                  </div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Net Pay</div>
                  <div className="flex flex-col">
                    <span className="text-2xl font-bold text-green-700 dark:text-green-500">{formatCompactCurrency(reportData.summary.total_net).short}</span>
                    <span className="text-xs text-green-600/70 dark:text-green-400/70 font-mono">{formatCompactCurrency(reportData.summary.total_net).full}</span>
                  </div>
                </div>
              </div>

              {/* Payroll Lines */}
              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="font-semibold text-card-foreground mb-4">Payroll Lines - {selectedMonth}</h3>
                <DataTable<any>
                  data={sortStaffByHierarchy<any>(reportData.lines || [])}
                  columns={[
                    { header: 'Staff Number', accessor: 'staff_number' as keyof any },
                    { header: 'Staff Name', accessor: 'staff_name' as keyof any },
                    { header: 'Basic Salary', accessor: (row: any) => formatCurrency(row.basic_salary) },
                    { header: 'Allowances', accessor: (row: any) => formatCurrency(row.total_allowances) },
                    { header: 'Gross Pay', accessor: (row: any) => formatCurrency(row.gross_pay) },
                    { header: 'Deductions', accessor: (row: any) => formatCurrency(row.total_deductions) },
                    { header: 'Net Pay', accessor: (row: any) => formatCurrency(row.net_pay) },
                  ]}
                  searchable
                  searchPlaceholder="Search payroll..."
                />
              </div>

            </>
          ) : (
            <div className="bg-card rounded-lg border border-border p-12 text-center">
              <FileText className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">No payroll data for selected month</p>
            </div>
          )}
        </div>
      )}

      {/* E-Mandate Schedule */}
      {activeTab === 'bank-schedule' && (
        <div className="space-y-6">
          <div className="bg-card rounded-lg border border-border p-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              <div className="flex items-center gap-4">
                <Calendar className="w-5 h-5 text-muted-foreground" />
                <div className="flex-1">
                  <label className="block text-sm mb-1 text-card-foreground">
                    Select Month
                  </label>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="w-full max-w-xs px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm mb-1 text-card-foreground">
                  Group By
                </label>
                <select
                  value={bankScheduleGrouping}
                  onChange={(e) => setBankScheduleGrouping(e.target.value as 'bank' | 'bank_group')}
                  className="w-full max-w-xs px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="bank">Bank</option>
                  <option value="bank_group">Bank Group</option>
                </select>
              </div>
            </div>
          </div>

          {reportData && reportData.groups ? (
            <>
              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="font-semibold text-card-foreground mb-3">Payroll Batch Traceability</h3>
                <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                  <div><dt className="inline text-muted-foreground">Batch Number: </dt><dd className="inline text-foreground">{reportData.batch?.batch_number || 'Not available'}</dd></div>
                  <div><dt className="inline text-muted-foreground">Payroll Month: </dt><dd className="inline text-foreground">{reportData.batch?.payroll_month || selectedMonth}</dd></div>
                  <div><dt className="inline text-muted-foreground">Batch Status: </dt><dd className="inline text-foreground capitalize">{String(reportData.batch?.status || 'Not available').replace(/_/g, ' ')}</dd></div>
                </dl>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6">
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total {scheduleCollectionLabel}</div>
                  <div className="text-2xl font-semibold text-foreground">{reportData.totals?.total_groups || 0}</div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Staff</div>
                  <div className="text-2xl font-semibold text-foreground">{reportData.totals?.total_staff || 0}</div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Gross Pay</div>
                  <div className="flex flex-col">
                    <span className="text-2xl font-bold text-foreground">{formatCompactCurrency(reportData.totals?.total_gross).short}</span>
                    <span className="text-xs text-muted-foreground font-mono">{formatCompactCurrency(reportData.totals?.total_gross).full}</span>
                  </div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Deductions</div>
                  <div className="flex flex-col">
                    <span className="text-2xl font-bold text-foreground">{formatCompactCurrency(reportData.totals?.total_deductions).short}</span>
                    <span className="text-xs text-muted-foreground font-mono">{formatCompactCurrency(reportData.totals?.total_deductions).full}</span>
                  </div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Net Pay</div>
                  <div className="flex flex-col">
                    <span className="text-2xl font-bold text-green-700 dark:text-green-500">{formatCompactCurrency(reportData.totals?.total_net).short}</span>
                    <span className="text-xs text-green-600/70 dark:text-green-400/70 font-mono">{formatCompactCurrency(reportData.totals?.total_net).full}</span>
                  </div>
                </div>
                <div className="bg-card rounded-lg border border-border p-6">
                  <div className="text-sm text-muted-foreground mb-1">{bankScheduleGrouping === 'bank_group' ? 'Missing Group Assignments' : 'Missing Bank Details'}</div>
                  <div className="text-2xl font-semibold text-foreground">{bankScheduleGrouping === 'bank_group' ? (reportData.totals?.missing_group_assignments || 0) : (reportData.totals?.missing_bank_details || 0)}</div>
                </div>
              </div>

              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="font-semibold text-card-foreground mb-4">E-Mandate {scheduleCollectionLabel} - {selectedMonth}</h3>
                <DataTable
                  data={reportData.groups || []}
                  columns={[
                    { header: scheduleGroupLabel, accessor: (row: any) => row.group_label || 'Unknown', sortable: true },
                    ...(bankScheduleGrouping === 'bank_group' ? [{ header: 'Bank', accessor: (row: any) => row.bank_name || 'Unknown', sortable: true }] : []),
                    { header: 'Staff Count', accessor: (row: any) => row.total_staff || 0, sortable: true },
                    { header: 'Gross Pay', accessor: (row: any) => formatCurrency(row.total_gross || 0), sortable: true },
                    { header: 'Deductions', accessor: (row: any) => formatCurrency(row.total_deductions || 0), sortable: true },
                    { header: 'Net Pay', accessor: (row: any) => formatCurrency(row.total_net || 0), sortable: true },
                  ]}
                  onRowClick={(row: any) => {
                    setSelectedBank(row);
                    setShowBankModal(true);
                  }}
                  searchable
                  searchPlaceholder={`Search ${scheduleCollectionLabel.toLowerCase()}...`}
                />
              </div>
            </>
          ) : (
            <div className="bg-card rounded-lg border border-border p-12 text-center">
              <Building2 className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">No payroll E-Mandate schedule for selected month</p>
            </div>
          )}
        </div>
      )}

      {/* Variance Report */}
      {activeTab === 'variance' && (
        <div className="space-y-6">
          {/* Month Selectors */}
          <div className="bg-card rounded-lg border border-border p-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm mb-1 text-card-foreground">
                  Compare Month 1
                </label>
                <input
                  type="month"
                  value={month1}
                  onChange={(e) => setMonth1(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div>
                <label className="block text-sm mb-1 text-card-foreground">
                  With Month 2
                </label>
                <input
                  type="month"
                  value={month2}
                  onChange={(e) => setMonth2(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div>
                <label className="block text-sm mb-1 text-card-foreground">Bank Group</label>
                <select
                  value={varianceBankGroup}
                  onChange={(e) => setVarianceBankGroup(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">All Bank Groups</option>
                  {(reportData?.bank_groups || []).filter((group: any) => group.id).map((group: any) => (
                    <option key={group.id} value={group.id}>{group.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {reportData && (
            <>
              {/* Difference summary */}
              <div className="bg-card rounded-lg border border-border p-6">
                <div className="text-sm text-muted-foreground mb-2">
                  Net Pay Difference ({reportData.month2?.month || month2} - {reportData.month1?.month || month1})
                </div>
                <div className="flex flex-col">
                  <span className={`text-xl font-bold ${(reportData.variance?.amount_change || 0) >= 0 ? 'text-green-700 dark:text-green-500' : 'text-red-700 dark:text-red-500'}`}>
                    {(reportData.variance?.amount_change || 0) >= 0 ? '+' : ''}{formatCompactCurrency(reportData.variance?.amount_change).short}
                  </span>
                  <span className={`text-xs font-mono ${(reportData.variance?.amount_change || 0) >= 0 ? 'text-green-600/70' : 'text-red-600/70'}`}>
                    {formatCompactCurrency(reportData.variance?.amount_change).full}
                  </span>
                </div>
                <div className="text-sm text-muted-foreground mt-1">
                  {(reportData.variance?.percentage_change || 0) >= 0 ? '+' : ''}{(reportData.variance?.percentage_change || 0).toFixed(2)}%
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  ['Additions', reportData.summary?.additions],
                  ['Exits', reportData.summary?.exits],
                  ['Changed Staff', reportData.summary?.changed_staff],
                  ['Unchanged Staff', reportData.summary?.unchanged_staff],
                ].map(([label, value]) => (
                  <div key={String(label)} className="bg-card rounded-lg border border-border p-4">
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <div className="text-xl font-semibold text-foreground mt-1">{value || 0}</div>
                  </div>
                ))}
              </div>

              {(reportData.warnings || []).length > 0 && (
                <div className="bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4 text-sm text-yellow-900 dark:text-yellow-200">
                  {reportData.warnings.map((warning: string) => <div key={warning}>{warning}</div>)}
                </div>
              )}

              {/* Detailed Variance */}
              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="font-semibold text-card-foreground mb-4">Variance Analysis</h3>
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                    <span className="text-foreground">Staff Count Change</span>
                    <span className={`font-medium ${(reportData.variance?.staff_change || 0) >= 0 ? 'text-green-700 dark:text-green-500' : 'text-red-700 dark:text-red-500'}`}>
                      {(reportData.variance?.staff_change || 0) >= 0 ? '+' : ''}{reportData.variance?.staff_change || 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                    <span className="text-foreground">Net Pay Change</span>
                    <span className={`font-medium ${(reportData.variance?.amount_change || 0) >= 0 ? 'text-green-700 dark:text-green-500' : 'text-red-700 dark:text-red-500'}`}>
                      {(reportData.variance?.amount_change || 0) >= 0 ? '+' : ''}{formatCurrency(reportData.variance?.amount_change)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                    <span className="text-foreground">Percentage Change</span>
                    <span className={`font-medium ${(reportData.variance?.percentage_change || 0) >= 0 ? 'text-green-700 dark:text-green-500' : 'text-red-700 dark:text-red-500'}`}>
                      {(reportData.variance?.percentage_change || 0) >= 0 ? '+' : ''}{(reportData.variance?.percentage_change || 0).toFixed(2)}%
                    </span>
                  </div>
                  {[
                    ['Gross Emoluments', reportData.summary?.total_gross],
                    ['Tax This Month', reportData.summary?.total_paye],
                    ['Total Deduction', reportData.summary?.total_deductions],
                    ['Promotion Arrears', { month1: (reportData.rows || []).reduce((sum: number, row: any) => sum + (row.promotion_arrears_month1 || 0), 0), month2: (reportData.rows || []).reduce((sum: number, row: any) => sum + (row.promotion_arrears_month2 || 0), 0), variance: (reportData.rows || []).reduce((sum: number, row: any) => sum + (row.promotion_arrears_variance || 0), 0) }],
                  ].map(([label, values]: any) => (
                    <div key={label} className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                      <span className="text-foreground">{label}</span>
                      <span className="font-medium text-foreground">{formatCurrency(values?.variance || 0)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-card rounded-lg border border-border p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-card-foreground">Employee Variation Control</h3>
                  <span className="text-xs text-muted-foreground">{(reportData.rows || []).length} records</span>
                </div>
                <DataTable
                  data={(reportData.rows || []).map((row: any) => ({
                    ...row,
                    staff_name: row.staff_name || 'Unknown',
                    grade_level: row.grade_level ?? '',
                    step: row.step ?? '',
                    staff_number: row.staff_number || '',
                    bank_group: row.bank_group || 'Unassigned Bank Group',
                    gross_variance: formatCurrency(row.gross_variance || 0),
                    paye_variance: formatCurrency(row.paye_variance || 0),
                    deductions_variance: formatCurrency(row.deductions_variance || 0),
                    net_variance: formatCurrency(row.net_variance || 0),
                  }))}
                  searchable
                  searchPlaceholder="Search employee, ref no, bank group..."
                  itemsPerPage={100}
                  columns={[
                    { header: 'S/N', accessor: 'sn', sortable: true },
                    { header: 'Employee Name', accessor: 'staff_name', sortable: true },
                    { header: 'GL', accessor: 'grade_level', sortable: true },
                    { header: 'Step', accessor: 'step', sortable: true },
                    { header: 'Ref. No', accessor: 'staff_number', sortable: true },
                    { header: 'Bank Group', accessor: 'bank_group', sortable: true },
                    { header: 'Variation Details', accessor: 'variation_details', sortable: true },
                    { header: `Gross Difference (${month2} - ${month1})`, accessor: 'gross_variance', sortable: true },
                    { header: `Tax Difference (${month2} - ${month1})`, accessor: 'paye_variance', sortable: true },
                    { header: `Deduction Difference (${month2} - ${month1})`, accessor: 'deductions_variance', sortable: true },
                    { header: `Net Difference (${month2} - ${month1})`, accessor: 'net_variance', sortable: true },
                  ]}
                />
              </div>

              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="font-semibold text-card-foreground mb-4">Payroll Component Variations</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-muted-foreground">
                        <th className="p-2">Component</th><th className="p-2">Type</th><th className="p-2 text-right">Difference ({month2} - {month1})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...(reportData.allowance_columns || []).map((item: any) => ({ ...item, type: 'Allowance', source: 'allowance_values', varianceSource: 'allowance_variances' })),
                        ...(reportData.deduction_columns || []).map((item: any) => ({ ...item, type: 'Deduction', source: 'deduction_values', varianceSource: 'deduction_variances' }))]
                        .map((item: any) => {
                          const values = (reportData.rows || []).reduce((totals: any, row: any) => {
                            const delta = (row[item.varianceSource] || []).find((entry: any) => entry.key === item.key);
                            const nextValue = row[`${item.source}_month2`]?.[item.key];
                            const previousValue = row[`${item.source}_month1`]?.[item.key];
                            totals.variance += getVarianceDelta(nextValue, previousValue) || delta?.variance || 0;
                            return totals;
                          }, { variance: 0 });
                          return <tr key={`${item.type}-${item.key}`} className="border-b border-border/60"><td className="p-2">{item.label}</td><td className="p-2">{item.type}</td><td className="p-2 text-right font-medium"><CompactAmount amount={values.variance} /></td></tr>;
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <Modal
        isOpen={showBankModal}
        onClose={() => {
          setShowBankModal(false);
          setSelectedBank(null);
        }}
        title={`${selectedScheduleLabel || scheduleGroupLabel} - ${selectedMonth}`}
        size="xl"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={handleExportSelectedBankExcel}
              className="flex items-center gap-2 px-4 py-2 border border-border text-foreground rounded-lg hover:bg-accent"
            >
              <Download className="w-4 h-4" />
              Export {scheduleGroupLabel} Excel
            </button>
            <button
              onClick={handleExportSelectedBankPDF}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
            >
              <FileText className="w-4 h-4" />
              Export {scheduleGroupLabel} PDF
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div className="bg-muted/30 border border-border rounded-lg p-4">
              <div className="text-xs text-muted-foreground mb-1">Staff Count</div>
              <div className="text-lg font-semibold text-foreground">{selectedBank?.total_staff || 0}</div>
            </div>
            <div className="bg-muted/30 border border-border rounded-lg p-4">
              <div className="text-xs text-muted-foreground mb-1">Gross Pay</div>
              <div className="text-lg font-semibold text-foreground">{formatCurrency(selectedBank?.total_gross || 0)}</div>
            </div>
            <div className="bg-muted/30 border border-border rounded-lg p-4">
              <div className="text-xs text-muted-foreground mb-1">Deductions</div>
              <div className="text-lg font-semibold text-foreground">{formatCurrency(selectedBank?.total_deductions || 0)}</div>
            </div>
            <div className="bg-muted/30 border border-border rounded-lg p-4">
              <div className="text-xs text-muted-foreground mb-1">Net Pay</div>
              <div className="text-lg font-semibold text-foreground">{formatCurrency(selectedBank?.total_net || 0)}</div>
            </div>
            <div className="bg-muted/30 border border-border rounded-lg p-4">
              <div className="text-xs text-muted-foreground mb-1">{scheduleGroupLabel}</div>
              <div className="text-lg font-semibold text-foreground">{selectedScheduleLabel || 'N/A'}</div>
            </div>
          </div>

          <DataTable
            data={selectedBank?.lines || []}
            columns={[
              ...(bankScheduleGrouping === 'bank_group' ? [{ header: 'Bank', accessor: 'bank_name' as keyof any, sortable: true }] : []),
              { header: 'Staff Number', accessor: 'staff_number' as keyof any, sortable: true },
              { header: 'Staff Name', accessor: 'staff_name' as keyof any, sortable: true },
              { header: 'Grade Level', accessor: (row: any) => formatScheduleGradeAndStep(row.grade_level, row.step), sortable: true },
              { header: 'Account Number', accessor: 'account_number' as keyof any, sortable: true },
              ...scheduleComponentColumns.map(({ key, label }) => ({
                header: label,
                accessor: (row: any) => formatCurrency(row[key] || 0),
                sortable: true,
              })),
              { header: 'Gross Pay', accessor: (row: any) => formatCurrency(row.gross_pay || 0), sortable: true },
              { header: 'Deductions', accessor: (row: any) => formatCurrency(row.total_deductions || 0), sortable: true },
              { header: 'Net Pay', accessor: (row: any) => formatCurrency(row.net_pay || 0), sortable: true },
            ]}
            searchable
            searchPlaceholder="Search staff..."
          />
        </div>
      </Modal>

      {/* Remittance Report */}
      {activeTab === 'remittance' && (
        <div className="space-y-6">
          {/* Filters */}
          <div className="bg-card rounded-lg border border-border p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm mb-1 text-card-foreground">
                  Select Month
                </label>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div>
                <label className="block text-sm mb-1 text-card-foreground">
                  Remittance Type
                </label>
                <select
                  value={remittanceType}
                  onChange={(e) => setRemittanceType(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="tax">Tax (PAYE)</option>
                  <option value="cooperative">Cooperative</option>
                  {remittanceDeductions.map((deduction) => (
                    <option key={deduction.id} value={`deduction:${deduction.id}`}>
                      {deduction.name} ({deduction.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {remittanceType === 'tax' && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm mb-1 text-card-foreground">
                    Schedule State
                  </label>
                  <select
                    value={payeScheduleState}
                    onChange={(e) => setPayeScheduleState(e.target.value)}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-input-background dark:bg-gray-800 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    {getPayeStates().map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2 flex items-end">
                  <button
                    onClick={handleDownloadPayeScheduleExcel}
                    className="w-full md:w-auto flex items-center justify-center gap-2 px-4 py-2 border border-border text-foreground rounded-lg hover:bg-accent"
                  >
                    <Download className="w-4 h-4" />
                    Download PAYE Schedule (Excel)
                  </button>
                </div>
              </div>
            )}
          </div>

          {reportData ? (
            <>
              {/* Summary */}
              <div className={`grid grid-cols-1 ${remittanceType === 'cooperative' ? 'md:grid-cols-4' : 'md:grid-cols-2'} gap-4`}>
                <div className="bg-card rounded-lg border border-border p-4 sm:p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Staff</div>
                  <div className="text-2xl font-semibold text-foreground">{reportData.total_staff || 0}</div>
                </div>
                {remittanceType === 'cooperative' && (
                  <>
                    <div className="bg-card rounded-lg border border-border p-4 sm:p-6">
                      <div className="text-sm text-muted-foreground mb-1">Total Contributions</div>
                      <div className="text-2xl font-semibold text-foreground">{formatCurrency(reportData.total_contributions || 0)}</div>
                    </div>
                    <div className="bg-card rounded-lg border border-border p-4 sm:p-6">
                      <div className="text-sm text-muted-foreground mb-1">Total Loan Repayments</div>
                      <div className="text-2xl font-semibold text-foreground">{formatCurrency(reportData.total_loan_repayments || 0)}</div>
                    </div>
                  </>
                )}
                <div className="bg-card rounded-lg border border-border p-4 sm:p-6">
                  <div className="text-sm text-muted-foreground mb-1">Total Remittance</div>
                  <div className="text-2xl font-semibold text-blue-700">{formatCurrency(reportData.total_amount)}</div>
                </div>
              </div>

              {/* Remittance Details */}
              <div className="bg-card rounded-lg border border-border p-6">
                <h3 className="font-semibold text-card-foreground mb-4 capitalize">
                  {remittanceReportLabel} Remittance for {selectedMonth}
                </h3>
                {remittanceType === 'cooperative' ? (
                  Array.isArray(reportData.cooperatives) && reportData.cooperatives.length > 0 ? (
                    <div className="space-y-6">
                      {reportData.cooperatives.map((cooperative: any) => (
                        <div key={cooperative.cooperative_id} className="border-t border-border py-4">
                          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 mb-3">
                            <div className="font-semibold text-card-foreground">
                              {cooperative.cooperative_name}
                              {cooperative.cooperative_code ? ` (${cooperative.cooperative_code})` : ''}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              Contributions: {formatCurrency(cooperative.total_contributions || 0)}
                              {' · '}Loan repayments: {formatCurrency(cooperative.total_loan_repayments || 0)}
                              {' · '}Total: {formatCurrency(cooperative.total_amount || 0)}
                            </div>
                          </div>
                          <DataTable<any>
                            data={sortStaffByHierarchy<any>(cooperative.remittances || [])}
                            columns={[
                              { header: 'Staff Number', accessor: 'staff_number' as keyof any },
                              { header: 'Staff Name', accessor: 'staff_name' as keyof any },
                              { header: 'Contributions', accessor: (row: any) => formatCurrency(row.contribution_amount) },
                              { header: 'Loan Repayments', accessor: (row: any) => formatCurrency(row.loan_repayment_amount) },
                              { header: 'Total', accessor: (row: any) => formatCurrency(row.amount) },
                            ]}
                            searchable
                            searchPlaceholder={`Search ${cooperative.cooperative_name} remittances...`}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-center py-8">No cooperative remittances for this month</p>
                  )
                ) : remittanceType === 'tax' && Array.isArray(reportData.grouped_by_state) ? (
                  <div className="space-y-6">
                    {reportData.grouped_by_state.map((g: any) => (
                      <div key={g.state || 'FCT'} className="border-t border-border py-4">
                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 mb-3">
                          <div className="font-semibold text-card-foreground">
                            PAYE (Tax) Remittance - {g.state || 'FCT'}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            Subtotal: {formatCurrency(g.total_amount || 0)} ({g.total_staff || 0} staff)
                          </div>
                        </div>
                        <DataTable<any>
                          data={sortStaffByHierarchy<any>(g.remittances || [])}
                          columns={[
                            { header: 'Staff Number', accessor: 'staff_number' as keyof any },
                            { header: 'Staff Name', accessor: 'staff_name' as keyof any },
                            { header: 'Amount', accessor: (row: any) => formatCurrency(row.amount) },
                          ]}
                          searchable
                          searchPlaceholder="Search PAYE remittances..."
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <DataTable<any>
                    data={sortStaffByHierarchy<any>(reportData.remittances || [])}
                    columns={[
                      ...(remittanceType === 'tax' ? [{ header: 'PIT State', accessor: 'pit_remittance_state' as keyof any }] : []),
                      { header: 'Staff Number', accessor: 'staff_number' as keyof any },
                      { header: 'Staff Name', accessor: 'staff_name' as keyof any },
                      { header: 'Amount', accessor: (row: any) => formatCurrency(row.amount) },
                    ]}
                    searchable
                    searchPlaceholder="Search remittances..."
                  />
                )}
              </div>
            </>
          ) : (
            <div className="bg-card rounded-lg border border-border p-12 text-center">
              <FileText className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">No remittance data for selected month</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
