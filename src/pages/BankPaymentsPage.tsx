import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { ActionMenuEllipsis } from '../components/ui/action-menu-trigger';
import { Breadcrumb } from '../components/Breadcrumb';
import { DataTable } from '../components/DataTable';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  paymentBatchAPI,
  bankGroupAPI,
  bankAccountAPI,
  bankStatementAPI,
  reconciliationAPI,
  paymentExceptionAPI,
  paymentStatsAPI,
} from '../lib/bankAPI';
import { payrollAPI } from '../lib/api-client';
import type {
  BankGroup,
  PaymentBatch,
  BankStatement,
  PaymentException,
  PayrollBatch,
  BankAccount,
  PaymentTransaction,
} from '../types/entities';
import { NIGERIAN_BANKS } from '../constants/banks';
import {
  DollarSign,
  AlertCircle,
  CheckCircle,
  Download,
  FileSpreadsheet,
  Upload,
  Play,
  CreditCard,
  BarChart3,
  Plus,
  Building2,
  AlertTriangle,
  FileText,
  Users,
} from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { exportSpreadsheet } from '../utils/exportSpreadsheet';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { PageSkeleton } from '../components/PageLoader';

type TabType =
  | 'overview'
  | 'payments'
  | 'reconciliation'
  | 'exceptions'
  | 'bank-accounts'
  | 'bank-groups'
  | 'bulk-assign-bank-group';

type BulkAssignableStaff = {
  id: string;
  staff_number: string;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  bank_name?: string | null;
  bank_code?: string | null;
  bank_group_id?: string | null;
  bank_group_name?: string | null;
  account_number?: string | null;
  account_name?: string | null;
  status?: string | null;
  department_id?: string | null;
  department_name?: string | null;
};

const CASHIER_PAYMENT_BATCH_LAUNCH_KEY = 'cashier-payment-batch-payroll-id';

const readCashierPaymentBatchLaunchId = () => {
  try {
    return typeof window === 'undefined'
      ? ''
      : window.sessionStorage.getItem(CASHIER_PAYMENT_BATCH_LAUNCH_KEY) || '';
  } catch {
    return '';
  }
};

const normalizeBankName = (value: unknown) => String(value ?? '').trim().toLowerCase();
const normalizeBankCode = (value: unknown) => String(value ?? '').trim();

const bankMatchesSelection = (
  record: { bank_name?: string | null; bank_code?: string | null },
  bankCode: string,
  bankName: string,
) => {
  if (!bankCode && !bankName) return true;

  const recordCode = normalizeBankCode(record.bank_code);
  const recordName = normalizeBankName(record.bank_name);
  const targetCode = normalizeBankCode(bankCode);
  const targetName = normalizeBankName(bankName);

  return Boolean(
    (targetCode && recordCode && targetCode === recordCode) ||
    (targetName && recordName && targetName === recordName),
  );
};

const formatStaffName = (staff: BulkAssignableStaff) =>
  [staff.last_name, staff.first_name, staff.middle_name].filter(Boolean).join(' ');

export function BankPaymentsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [launchPayrollBatchId] = useState(readCashierPaymentBatchLaunchId);
  const launchIntentHandled = useRef(false);
  const [activeTab, setActiveTab] = useState<TabType>(() => launchPayrollBatchId ? 'payments' : 'overview');
  const [autoOpenPaymentBatchId, setAutoOpenPaymentBatchId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Data states
  const [stats, setStats] = useState<any>(null);
  const [paymentBatches, setPaymentBatches] = useState<PaymentBatch[]>([]);
  const [bankGroups, setBankGroups] = useState<BankGroup[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [exceptions, setExceptions] = useState<PaymentException[]>([]);
  const [assignableStaff, setAssignableStaff] = useState<BulkAssignableStaff[]>([]);
  const [bulkAssignLoading, setBulkAssignLoading] = useState(false);
  const [selectedBulkBankCode, setSelectedBulkBankCode] = useState('');
  const [selectedBulkBankGroupId, setSelectedBulkBankGroupId] = useState('');
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkCurrentGroupFilter, setBulkCurrentGroupFilter] = useState('all');
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  
  // Modal states
  const [showCreatePaymentModal, setShowCreatePaymentModal] = useState(false);
  const [showBatchDetailsModal, setShowBatchDetailsModal] = useState(false);
  const [showReconciliationModal, setShowReconciliationModal] = useState(false);
  const [showAddBankAccountModal, setShowAddBankAccountModal] = useState(false);
  const [showAddBankGroupModal, setShowAddBankGroupModal] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState<PaymentBatch | null>(null);
  const [batchTransactions, setBatchTransactions] = useState<PaymentTransaction[]>([]);
  
  // Execution Modal state
  const [selectedBatchForExecution, setSelectedBatchForExecution] = useState<PaymentBatch | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);

  // Form states
  const [availablePayrolls, setAvailablePayrolls] = useState<PayrollBatch[]>([]);
  const [newPaymentForm, setNewPaymentForm] = useState({
    payroll_batch_id: '',
    bank_account_id: '',
    payment_method: 'bank_transfer' as PaymentBatch['payment_method'],
    file_format: 'e_mandate' as PaymentBatch['file_format'],
  });

  const [newBankGroupForm, setNewBankGroupForm] = useState({
    group_name: '',
    bank_name: '',
    bank_code: '',
    description: '',
    is_active: true,
  });

  const [newBankAccountForm, setNewBankAccountForm] = useState({
    bank_name: '',
    bank_code: '',
    account_number: '',
    account_name: '',
    account_type: 'salary_disbursement' as BankAccount['account_type'],
    is_active: true,
    api_enabled: false,
  });
  const [showEditBankAccountModal, setShowEditBankAccountModal] = useState(false);
  const [editingBankAccount, setEditingBankAccount] = useState<BankAccount | null>(null);
  const [showEditBankGroupModal, setShowEditBankGroupModal] = useState(false);
  const [editingBankGroup, setEditingBankGroup] = useState<BankGroup | null>(null);
  const [editBankAccountForm, setEditBankAccountForm] = useState({
    account_name: '',
    is_active: true,
  });
  const [editBankGroupForm, setEditBankGroupForm] = useState({
    group_name: '',
    bank_name: '',
    bank_code: '',
    description: '',
    is_active: true,
  });
  const canManageBankAccounts = ['policy_admin', 'payroll_manager'].includes(user?.role || '');
  const canManageBankGroups = canManageBankAccounts;

  useEffect(() => {
    loadData();
  }, [activeTab]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [statsData, batches, groups, accounts, exceptionsData] = await Promise.all([
        paymentStatsAPI.getDashboard(),
        paymentBatchAPI.getAll(),
        bankGroupAPI.getAll(),
        bankAccountAPI.getAll(),
        paymentExceptionAPI.getAll(),
      ]);

      setStats(statsData);
      setPaymentBatches(batches);
      setBankGroups(groups);
      setBankAccounts(accounts);
      setExceptions(exceptionsData);

      // Load approved payrolls for payment creation
      if (activeTab === 'payments') {
        const payrolls = await payrollAPI.getAllPayrollBatches();
        const approved = payrolls.filter((p: PayrollBatch) => 
          (p.status === 'approved' || p.status === 'ready_for_payment') &&
          (p.payment_status !== 'pending' && p.payment_status !== 'processing' && p.payment_status !== 'completed')
        );
        setAvailablePayrolls(approved);

        if (launchPayrollBatchId && !launchIntentHandled.current) {
          launchIntentHandled.current = true;
          try {
            window.sessionStorage.removeItem(CASHIER_PAYMENT_BATCH_LAUNCH_KEY);
          } catch {
            // The in-memory launch intent is still handled if session storage is unavailable.
          }

          const existingBatch = batches.find(
            (batch: PaymentBatch) =>
              batch.payroll_batch_id === launchPayrollBatchId && batch.status !== 'failed',
          );
          const failedBatchExists = batches.some(
            (batch: PaymentBatch) =>
              batch.payroll_batch_id === launchPayrollBatchId && batch.status === 'failed',
          );
          const payrollCanStartBatch = payrolls.some(
            (payroll: PayrollBatch) =>
              payroll.id === launchPayrollBatchId &&
              (payroll.status === 'approved' || payroll.status === 'ready_for_payment') &&
              (payroll.payment_status !== 'processing' && payroll.payment_status !== 'completed') &&
              (payroll.payment_status !== 'pending' || failedBatchExists),
          );

          if (existingBatch) {
            setAutoOpenPaymentBatchId(existingBatch.id);
            showToast(
              'info',
              `Payment batch ${existingBatch.batch_number} already exists. Continue from its available action.`,
            );
          } else if (approved.some((payroll: PayrollBatch) => payroll.id === launchPayrollBatchId) || payrollCanStartBatch) {
            setNewPaymentForm((current) => ({
              ...current,
              payroll_batch_id: launchPayrollBatchId,
            }));
            setShowCreatePaymentModal(true);
          } else {
            showToast('warning', 'This payroll is no longer eligible for a new payment batch.');
          }
        }
      }
    } catch (error) {
      console.error('Error loading bank payments data:', error);
      showToast('error', 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;

    const apiUrl = String(import.meta.env.VITE_API_URL || '').trim();
    let socketBaseUrl = window.location.origin;
    if (apiUrl) {
      try {
        socketBaseUrl = new URL(apiUrl).origin;
      } catch {
        socketBaseUrl = apiUrl.replace(/\/api\/v1\/?$/, '') || window.location.origin;
      }
    }

    const socket: Socket = io(`${socketBaseUrl}/notifications`, {
      auth: { token: localStorage.getItem('jsc_auth_token') || '' },
      transports: ['websocket'],
    });
    socket.on('payroll:updated', (event: { batchId: string; payrollMonth: string; updatedAt: string }) => {
      console.info(`Payroll ${event.payrollMonth} was updated; refreshing E-Mandate data.`);
      void loadData();
    });
    socket.on('connect_error', (error) => {
      console.error('Failed to connect to payroll update events:', error);
    });

    return () => {
      socket.disconnect();
    };
  }, [user, activeTab]);

  const handleCreatePayment = async () => {
    try {
      if (!newPaymentForm.payroll_batch_id) {
        showToast('error', 'Please select a payroll batch');
        return;
      }

      setIsSubmitting(true);
      const batch = await paymentBatchAPI.createFromPayroll(
        newPaymentForm.payroll_batch_id,
        newPaymentForm.bank_account_id || null,
        newPaymentForm.payment_method,
        newPaymentForm.file_format,
        user!.id,
        user!.full_name
      );

      showToast('success', `Payment batch ${batch.batch_number} created successfully`);
      setShowCreatePaymentModal(false);
      resetPaymentForm();
      loadData();
    } catch (error: any) {
      showToast('error', error.message || 'Failed to create payment batch');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGenerateFile = async (batch: PaymentBatch) => {
    try {
      const { content, filename } = await paymentBatchAPI.generatePaymentFile(batch.id);

      // Download file
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);

      showToast('success', 'Payment file generated and downloaded');
      loadData();
    } catch (error: any) {
      showToast('error', error.message || 'Failed to generate payment file');
    }
  };

  const handleDownloadEpaymentExcelPreview = async (batch: PaymentBatch) => {
    try {
      const preview = await paymentBatchAPI.getEpaymentExcelPreview(batch.id);
      if (preview.rows.length === 0) {
        showToast('warning', 'No payment transactions are available to export');
        return;
      }

      const batchFileName = batch.batch_number.replace(/\//g, '-');
      const emptyRow = Object.fromEntries(preview.columns.map(({ key }) => [key, '']));
      const paymentTotal = preview.rows.reduce(
        (sum, row) => sum + (Number(row.payment_amount) || 0),
        0,
      );
      const totalsRow = {
        ...emptyRow,
        beneficiary_name: 'TOTAL',
        payment_amount: Math.round((paymentTotal + Number.EPSILON) * 100) / 100,
      };

      exportSpreadsheet({
        title: `E-Mandate Excel Preview - ${batch.batch_number}`,
        fileName: `E_MANDATE_PREVIEW_${batchFileName}.xls`,
        columns: preview.columns,
        textKeys: preview.columns
          .filter((column) => column.key !== 'payment_amount')
          .map((column) => column.key),
        plain: true,
        rows: [...preview.rows, emptyRow, totalsRow],
      });
      showToast('success', 'Excel preview downloaded with all E-Mandate columns preserved');
    } catch (error: any) {
      showToast('error', error.message || 'Failed to download E-Mandate Excel preview');
    }
  };

  const handleProcessBatch = async (batch: PaymentBatch) => {
    if (!await confirm(`Process payment for ${batch.batch_number}? This will initiate bank transfers.`)) return;

    try {
      await paymentBatchAPI.processPayment(batch.id);
      showToast('success', 'Payment processing initiated');
      loadData();
    } catch (error: any) {
      showToast('error', error.message || 'Failed to process payment');
    }
  };

  const handleExecuteBatch = (batch: PaymentBatch) => {
    setSelectedBatchForExecution(batch);
  };

  const confirmExecuteBatch = async () => {
    if (!selectedBatchForExecution || !paymentReference.trim()) {
      showToast('error', 'Please enter a bank reference number');
      return;
    }

    try {
      setIsExecuting(true);
      await paymentBatchAPI.executePayments(selectedBatchForExecution.id, paymentReference.trim());
      showToast('success', 'Payment executed successfully');

      // Optimistically update local state
      setPaymentBatches(prev => prev.map(b => 
        b.id === selectedBatchForExecution.id 
          ? { ...b, status: 'completed' } 
          : b
      ));

      setSelectedBatchForExecution(null);
      setPaymentReference('');
      
      // Delay reload slightly to ensure backend is consistent
      setTimeout(() => loadData(), 500);
    } catch (error: any) {
      showToast('error', error.message || 'Failed to execute payment');
    } finally {
      setIsExecuting(false);
    }
  };
  const handleViewBatchDetails = async (batch: PaymentBatch) => {
    try {
      const transactions = await paymentBatchAPI.getTransactions(batch.id);
      setBatchTransactions(transactions);
      setSelectedBatch(batch);
      setShowBatchDetailsModal(true);
    } catch (error) {
      showToast('error', 'Failed to load batch details');
    }
  };

  const handleAddBankAccount = async () => {
    try {
      if (!newBankAccountForm.bank_name || !newBankAccountForm.account_number) {
        showToast('error', 'Please fill in required fields');
        return;
      }

      setIsSubmitting(true);
      const payload = {
        bankName: newBankAccountForm.bank_name,
        bankCode: newBankAccountForm.bank_code,
        accountNumber: newBankAccountForm.account_number,
        accountName: newBankAccountForm.account_name,
        accountType: newBankAccountForm.account_type,
        isActive: newBankAccountForm.is_active,
        apiEnabled: newBankAccountForm.api_enabled,
      };

      await bankAccountAPI.create(payload as any, user!.id);
      showToast('success', 'Bank account added successfully');
      setShowAddBankAccountModal(false);
      resetBankAccountForm();
      await loadData();
    } catch (error: any) {
      showToast('error', error.message || 'Failed to add bank account');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddBankGroup = async () => {
    try {
      if (!newBankGroupForm.group_name || !newBankGroupForm.bank_name) {
        showToast('error', 'Please fill in the bank and group name');
        return;
      }

      setIsSubmitting(true);
      await bankGroupAPI.create({
        groupName: newBankGroupForm.group_name,
        bankName: newBankGroupForm.bank_name,
        bankCode: newBankGroupForm.bank_code,
        description: newBankGroupForm.description || undefined,
        isActive: newBankGroupForm.is_active,
      } as any);
      showToast('success', 'Bank group added successfully');
      setShowAddBankGroupModal(false);
      resetBankGroupForm();
      await loadData();
    } catch (error: any) {
      showToast('error', error.message || 'Failed to add bank group');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditBankAccount = (account: BankAccount) => {
    setEditingBankAccount(account);
    setEditBankAccountForm({
      account_name: account.account_name || '',
      is_active: Boolean(account.is_active),
    });
    setShowEditBankAccountModal(true);
  };

  const openEditBankGroup = (group: BankGroup) => {
    setEditingBankGroup(group);
    setEditBankGroupForm({
      group_name: group.group_name || '',
      bank_name: group.bank_name || '',
      bank_code: group.bank_code || '',
      description: group.description || '',
      is_active: Boolean(group.is_active),
    });
    setShowEditBankGroupModal(true);
  };

  const handleUpdateBankAccount = async () => {
    if (!editingBankAccount) return;
    try {
      setIsSubmitting(true);
      await bankAccountAPI.update(editingBankAccount.id, {
        accountName: editBankAccountForm.account_name,
        isActive: editBankAccountForm.is_active,
      } as any);
      showToast('success', 'Bank account updated successfully');
      setShowEditBankAccountModal(false);
      setEditingBankAccount(null);
      const accounts = await bankAccountAPI.getAll();
      setBankAccounts(accounts);
    } catch (error: any) {
      showToast('error', error.message || 'Failed to update bank account');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteBankAccount = async (account: BankAccount) => {
    const ok = await confirm({
      title: 'Delete bank account?',
      message: `Delete ${account.bank_name} - ${account.account_number}? This cannot be undone.`,
    });
    if (!ok) return;
    try {
      setIsSubmitting(true);
      const result = await bankAccountAPI.delete(account.id);
      showToast('success', result?.message || 'Bank account deleted successfully');
      const accounts = await bankAccountAPI.getAll();
      setBankAccounts(accounts);
    } catch (error: any) {
      showToast('error', error.message || 'Failed to delete bank account');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateBankGroup = async () => {
    if (!editingBankGroup) return;
    try {
      setIsSubmitting(true);
      await bankGroupAPI.update(editingBankGroup.id, {
        groupName: editBankGroupForm.group_name,
        bankName: editBankGroupForm.bank_name,
        bankCode: editBankGroupForm.bank_code || undefined,
        description: editBankGroupForm.description || undefined,
        isActive: editBankGroupForm.is_active,
      } as any);
      showToast('success', 'Bank group updated successfully');
      setShowEditBankGroupModal(false);
      setEditingBankGroup(null);
      setBankGroups(await bankGroupAPI.getAll());
    } catch (error: any) {
      showToast('error', error.message || 'Failed to update bank group');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteBankGroup = async (group: BankGroup) => {
    const ok = await confirm({
      title: 'Delete bank group?',
      message: `Delete ${group.group_name} for ${group.bank_name}? This cannot be undone.`,
    });
    if (!ok) return;
    try {
      setIsSubmitting(true);
      const result = await bankGroupAPI.delete(group.id);
      showToast('success', result?.message || 'Bank group deleted successfully');
      setBankGroups(await bankGroupAPI.getAll());
    } catch (error: any) {
      showToast('error', error.message || 'Failed to delete bank group');
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'bank-accounts') {
      // Force refresh bank accounts when tab is active
      bankAccountAPI.getAll().then(setBankAccounts).catch(console.error);
    }
    if (activeTab === 'bank-groups') {
      bankGroupAPI.getAll().then(setBankGroups).catch(console.error);
    }
    if (activeTab === 'bulk-assign-bank-group') {
      setBulkAssignLoading(true);
      bankGroupAPI.getAssignableStaff()
        .then((staff) => setAssignableStaff(Array.isArray(staff) ? staff : []))
        .catch((error) => {
          console.error('Failed to load assignable staff:', error);
          showToast('error', 'Failed to load staff for bulk bank-group assignment');
        })
        .finally(() => setBulkAssignLoading(false));
    }
  }, [activeTab]);

  const selectedBulkBank = NIGERIAN_BANKS.find((bank) => bank.code === selectedBulkBankCode) || null;
  const selectedBulkBankName = selectedBulkBank?.name || '';
  const filteredBulkBankGroups = bankGroups.filter((group) =>
    bankMatchesSelection(group, selectedBulkBankCode, selectedBulkBankName),
  );
  const filteredAssignableStaff = assignableStaff.filter((staff) => {
    if (!bankMatchesSelection(staff, selectedBulkBankCode, selectedBulkBankName)) {
      return false;
    }

    if (bulkCurrentGroupFilter === 'unassigned' && staff.bank_group_id) {
      return false;
    }

    if (bulkCurrentGroupFilter !== 'all' && bulkCurrentGroupFilter !== 'unassigned' && staff.bank_group_id !== bulkCurrentGroupFilter) {
      return false;
    }

    if (!bulkSearch.trim()) {
      return true;
    }

    const haystack = [
      staff.staff_number,
      formatStaffName(staff),
      staff.department_name,
      staff.account_number,
      staff.bank_group_name,
      staff.bank_name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(bulkSearch.trim().toLowerCase());
  });
  const selectedStaffSet = new Set(selectedStaffIds);
  const allFilteredStaffIds = filteredAssignableStaff.map((staff) => staff.id);
  const allFilteredSelected = allFilteredStaffIds.length > 0 && allFilteredStaffIds.every((id) => selectedStaffSet.has(id));
  const selectedBulkBankGroup = bankGroups.find((group) => group.id === selectedBulkBankGroupId) || null;
  const selectedStaffRows = assignableStaff.filter((staff) => selectedStaffSet.has(staff.id));
  const selectedWillChangeCount = selectedBulkBankGroup
    ? selectedStaffRows.filter((staff) =>
        bankMatchesSelection(staff, selectedBulkBankGroup.bank_code || '', selectedBulkBankGroup.bank_name || '')
        && staff.bank_group_id !== selectedBulkBankGroup.id,
      ).length
    : 0;
  const selectedAlreadyAssignedCount = selectedBulkBankGroup
    ? selectedStaffRows.filter((staff) => staff.bank_group_id === selectedBulkBankGroup.id).length
    : 0;
  const selectedInvalidBankCount = selectedBulkBankGroup
    ? selectedStaffRows.filter((staff) =>
        !bankMatchesSelection(staff, selectedBulkBankGroup.bank_code || '', selectedBulkBankGroup.bank_name || ''),
      ).length
    : 0;

  const loadAssignableStaff = async () => {
    setBulkAssignLoading(true);
    try {
      const staff = await bankGroupAPI.getAssignableStaff();
      setAssignableStaff(Array.isArray(staff) ? staff : []);
    } catch (error) {
      console.error('Failed to load assignable staff:', error);
      showToast('error', 'Failed to load staff for bulk bank-group assignment');
    } finally {
      setBulkAssignLoading(false);
    }
  };

  const handleBulkBankChange = (bankCode: string) => {
    setSelectedBulkBankCode(bankCode);
    setSelectedBulkBankGroupId('');
    setBulkCurrentGroupFilter('all');
    setSelectedStaffIds([]);
  };

  const handleToggleBulkStaffSelection = (staffId: string) => {
    setSelectedStaffIds((current) =>
      current.includes(staffId)
        ? current.filter((id) => id !== staffId)
        : [...current, staffId],
    );
  };

  const handleToggleSelectAllFilteredStaff = () => {
    setSelectedStaffIds((current) => {
      if (allFilteredSelected) {
        return current.filter((id) => !allFilteredStaffIds.includes(id));
      }

      return Array.from(new Set([...current, ...allFilteredStaffIds]));
    });
  };

  const handleBulkAssignBankGroup = async () => {
    if (!selectedBulkBankGroupId) {
      showToast('error', 'Select a bank group to assign');
      return;
    }

    if (!selectedStaffIds.length) {
      showToast('error', 'Select at least one staff member');
      return;
    }

    try {
      setIsSubmitting(true);
      const result = await bankGroupAPI.bulkAssignStaff(selectedBulkBankGroupId, selectedStaffIds);
      const skippedMessage = result.skippedCount
        ? ` ${result.skippedCount} skipped (${result.alreadyAssignedCount} already assigned, ${result.invalidBankCount} invalid bank, ${result.inactiveCount || 0} inactive, ${result.notFoundCount} missing).`
        : '';
      showToast('success', `${result.updatedCount} staff assigned to ${result.bankGroupName}.${skippedMessage}`);
      setSelectedStaffIds([]);
      await Promise.all([
        loadAssignableStaff(),
        bankGroupAPI.getAll().then(setBankGroups),
      ]);
    } catch (error: any) {
      showToast('error', error.message || 'Failed to bulk assign bank group');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPaymentForm = () => {
    setNewPaymentForm({
      payroll_batch_id: '',
      bank_account_id: '',
      payment_method: 'bank_transfer',
      file_format: 'e_mandate',
    });
  };

  const resetBankGroupForm = () => {
    setNewBankGroupForm({
      group_name: '',
      bank_name: '',
      bank_code: '',
      description: '',
      is_active: true,
    });
  };

  const resetBankAccountForm = () => {
    setNewBankAccountForm({
      bank_name: '',
      bank_code: '',
      account_number: '',
      account_name: '',
      account_type: 'salary_disbursement',
      is_active: true,
      api_enabled: false,
    });
  };

  const getPaymentStatusBadge = (status: PaymentBatch['status']) => {
    const statusMap: Record<string, { label: string; color: string }> = {
      pending: { label: 'Pending', color: 'bg-yellow-100 text-yellow-800' },
      draft: { label: 'Draft', color: 'bg-gray-100 text-gray-800' },
      pending_approval: { label: 'Pending Approval', color: 'bg-yellow-100 text-yellow-800' },
      approved: { label: 'Approved', color: 'bg-blue-100 text-blue-800' },
      processing: { label: 'Processing', color: 'bg-purple-100 text-purple-800' },
      completed: { label: 'Completed', color: 'bg-green-100 text-green-800' },
      confirmed: { label: 'Confirmed', color: 'bg-teal-100 text-teal-800' },
      failed: { label: 'Failed', color: 'bg-red-100 text-red-800' },
      partially_completed: { label: 'Partially Completed', color: 'bg-orange-100 text-orange-800' },
    };

    const entry = statusMap[status as string] || { label: (String(status).replace(/_/g, ' ').toUpperCase()), color: 'bg-muted text-foreground' };
    return <span className={`px-2 py-1 rounded text-xs font-medium ${entry.color}`}>{entry.label}</span>;
  };

  const paymentColumns = [
    { header: 'Batch Number', accessor: 'batch_number' as keyof PaymentBatch, sortable: true },
    { header: 'Month', accessor: 'payroll_month' as keyof PaymentBatch, sortable: true },
    {
      header: 'Amount',
      accessor: (row: PaymentBatch) => formatCurrency(row.total_amount),
    },
    { header: 'Transactions', accessor: 'total_transactions' as keyof PaymentBatch },
    { header: 'Method', accessor: (row: PaymentBatch) => row.payment_method.replace('_', ' ').toUpperCase() },
    { header: 'Status', accessor: (row: PaymentBatch) => getPaymentStatusBadge(row.status) },
    {
      header: 'Actions',
      accessor: (row: PaymentBatch) => (
        <div onClick={(event) => event.stopPropagation()}>
          <DropdownMenu
            open={autoOpenPaymentBatchId === row.id}
            onOpenChange={(open) => {
              setAutoOpenPaymentBatchId((current) =>
                open ? row.id : current === row.id ? null : current,
              );
            }}
          >
            <DropdownMenuTrigger asChild>
              <ActionMenuEllipsis label={`Actions for payment batch ${row.batch_number}`} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={(event) => {
                  event.stopPropagation();
                  handleViewBatchDetails(row);
                }}
              >
                <FileText className="mr-2 h-4 w-4 text-blue-600" />
                <span>View Details</span>
              </DropdownMenuItem>
              {(row.file_format === 'e_mandate' || row.file_format === 'custom_csv') && (
                <DropdownMenuItem
                  onClick={(event) => {
                    event.stopPropagation();
                    handleDownloadEpaymentExcelPreview(row);
                  }}
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
                  <span>Download Excel Preview</span>
                </DropdownMenuItem>
              )}
              {(row.status === 'draft' || row.status === 'pending_approval' || row.status === 'approved') && !row.file_generated && (
                <DropdownMenuItem
                  onClick={(event) => {
                    event.stopPropagation();
                    handleGenerateFile(row);
                  }}
                >
                  <Download className="mr-2 h-4 w-4 text-green-600" />
                  <span>Generate Payment File</span>
                </DropdownMenuItem>
              )}
              {row.status === 'approved' && (
                <DropdownMenuItem
                  onClick={(event) => {
                    event.stopPropagation();
                    handleProcessBatch(row);
                  }}
                >
                  <Play className="mr-2 h-4 w-4 text-primary" />
                  <span>Process Payment</span>
                </DropdownMenuItem>
              )}
              {row.status === 'processing' && (
                <DropdownMenuItem
                  onClick={(event) => {
                    event.stopPropagation();
                    handleExecuteBatch(row);
                  }}
                >
                  <CheckCircle className="mr-2 h-4 w-4 text-green-600" />
                  <span>Execute Payment</span>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const exceptionColumns = [
    { header: 'Exception #', accessor: 'exception_number' as keyof PaymentException },
    { header: 'Type', accessor: (row: PaymentException) => row.exception_type.replace('_', ' ').toUpperCase() },
    {
      header: 'Severity',
      accessor: (row: PaymentException) => {
        const colors = {
          low: 'bg-gray-100 text-gray-800',
          medium: 'bg-yellow-100 text-yellow-800',
          high: 'bg-orange-100 text-orange-800',
          critical: 'bg-red-100 text-red-800',
        };
        return <span className={`px-2 py-1 rounded text-xs font-medium ${colors[row.severity]}`}>{row.severity.toUpperCase()}</span>;
      },
    },
    { header: 'Description', accessor: 'description' as keyof PaymentException },
    { header: 'Status', accessor: (row: PaymentException) => <StatusBadge status={row.status} /> },
    { header: 'Created', accessor: (row: PaymentException) => new Date(row.created_at).toLocaleDateString() },
  ];

  const bankAccountColumns = [
    { header: 'Bank Name', accessor: 'bank_name' as keyof BankAccount },
    { header: 'Account Number', accessor: 'account_number' as keyof BankAccount },
    { header: 'Account Name', accessor: 'account_name' as keyof BankAccount },
    { header: 'Type', accessor: (row: BankAccount) => row.account_type.replace('_', ' ').toUpperCase() },
    {
      header: 'Status',
      accessor: (row: BankAccount) => (
        <span className={`px-2 py-1 rounded text-xs font-medium ${row.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
          {row.is_active ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    ...(canManageBankAccounts
      ? [{
          header: 'Actions',
          accessor: (row: BankAccount) => (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionMenuEllipsis label={`Open actions for ${row.account_name}`} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => openEditBankAccount(row)}>Edit</DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleDeleteBankAccount(row)} className="text-destructive focus:text-destructive">Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ),
        }]
      : []),
  ];

  const bankGroupColumns = [
    { header: 'Group Name', accessor: 'group_name' as keyof BankGroup },
    { header: 'Bank', accessor: 'bank_name' as keyof BankGroup },
    { header: 'Bank Code', accessor: (row: BankGroup) => row.bank_code || '-' },
    { header: 'Description', accessor: (row: BankGroup) => row.description || '-' },
    {
      header: 'Status',
      accessor: (row: BankGroup) => (
        <span className={`px-2 py-1 rounded text-xs font-medium ${row.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
          {row.is_active ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    ...(canManageBankGroups
      ? [{
          header: 'Actions',
          accessor: (row: BankGroup) => (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionMenuEllipsis label={`Open actions for ${row.group_name}`} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => openEditBankGroup(row)}>Edit</DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleDeleteBankGroup(row)} className="text-destructive focus:text-destructive">Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ),
        }]
      : []),
  ];

  const tabs = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'payments', label: 'Payment Batches', icon: CreditCard },
    { id: 'reconciliation', label: 'Reconciliation', icon: CheckCircle },
    { id: 'exceptions', label: 'Exceptions', icon: AlertTriangle },
    { id: 'bank-groups', label: 'Bank Groups', icon: Building2 },
    { id: 'bulk-assign-bank-group', label: 'Bulk-Assign Bank Group', icon: Users },
    { id: 'bank-accounts', label: 'Bank Accounts', icon: Building2 },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <Breadcrumb items={[{ label: 'E-Mandate & Reconciliation' }]} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6">
        <div className="min-w-0 flex-1">
          <h1 className="page-title">E-Mandate & Reconciliation</h1>
          <p className="text-muted-foreground text-sm sm:text-base">Manage E-Mandate files, bank groups, and payment reconciliation</p>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === 'payments' && (
            <button
              onClick={() => setShowCreatePaymentModal(true)}
              className="bg-primary text-primary-foreground px-3 sm:px-4 py-2 rounded-lg hover:bg-primary/90 active:bg-primary/80 flex items-center gap-2 transition-colors text-sm sm:text-base whitespace-nowrap"
            >
              <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="hidden sm:inline">Create E-Mandate Batch</span>
              <span className="sm:hidden">Create Batch</span>
            </button>
          )}
          {activeTab === 'bank-groups' && canManageBankGroups && (
            <button
              onClick={() => setShowAddBankGroupModal(true)}
              className="bg-primary text-primary-foreground px-3 sm:px-4 py-2 rounded-lg hover:bg-primary/90 active:bg-primary/80 flex items-center gap-2 transition-colors text-sm sm:text-base whitespace-nowrap"
            >
              <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="hidden sm:inline">Add Bank Group</span>
              <span className="sm:hidden">Add Group</span>
            </button>
          )}
          {activeTab === 'bank-accounts' && canManageBankAccounts && (
            <button
              onClick={() => setShowAddBankAccountModal(true)}
              className="bg-primary text-primary-foreground px-3 sm:px-4 py-2 rounded-lg hover:bg-primary/90 active:bg-primary/80 flex items-center gap-2 transition-colors text-sm sm:text-base whitespace-nowrap"
            >
              <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="hidden sm:inline">Add Bank Account</span>
              <span className="sm:hidden">Add Account</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 border-b border-border">
        <div className="flex gap-4 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabType)}
                className={`px-4 py-2 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <PageSkeleton mode="grid" />
      ) : (
        <>
          {/* Overview Tab */}
          {activeTab === 'overview' && stats && (
            <div className="space-y-6">
              {/* Stats Grid */}
              <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-card border border-border rounded-lg p-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Total Amount Processed</span>
                    <DollarSign className="w-5 h-5 text-primary" />
                  </div>
                  <p className="text-2xl font-bold text-foreground">
                  {formatCurrency(stats.total_amount_processed || 0)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">All time</p>
                </div>

                <div className="bg-card border border-border rounded-lg p-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Successful Transactions</span>
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  </div>
                  <p className="text-2xl font-bold text-foreground">{stats.successful_transactions || 0}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {(stats.total_transactions || 0) > 0
                      ? `${(((stats.successful_transactions || 0) / (stats.total_transactions || 1)) * 100).toFixed(1)}% success rate`
                      : 'No transactions'}
                  </p>
                </div>

                <div className="bg-card border border-border rounded-lg p-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Failed Transactions</span>
                    <AlertCircle className="w-5 h-5 text-red-600" />
                  </div>
                  <p className="text-2xl font-bold text-foreground">{stats.failed_transactions || 0}</p>
                  <p className="text-xs text-muted-foreground mt-1">Requires attention</p>
                </div>

                <div className="bg-card border border-border rounded-lg p-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Open Exceptions</span>
                    <AlertTriangle className="w-5 h-5 text-orange-600" />
                  </div>
                  <p className="text-2xl font-bold text-foreground">{stats.open_exceptions || 0}</p>
                  <p className="text-xs text-red-600 mt-1">{stats.critical_exceptions || 0} critical</p>
                </div>
              </div>

              {/* Recent Activity */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-card border border-border rounded-lg p-6">
                  <h3 className="font-semibold text-foreground mb-4">This Month Summary</h3>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Payment Batches</span>
                      <span className="font-medium text-foreground">{stats.this_month_batches || 0}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Amount Processed</span>
                      <span className="font-medium text-foreground">
                        {formatCurrency(stats.this_month_amount || 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Pending Reconciliation</span>
                      <span className="font-medium text-foreground">{stats.reconciliation_pending || 0}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-card border border-border rounded-lg p-6">
                  <h3 className="font-semibold text-foreground mb-4">Payment Status</h3>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Pending Approval</span>
                      <span className="px-2 py-1 bg-yellow-100 text-yellow-800 rounded text-sm">
                        {stats.pending_batches || 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Processing</span>
                      <span className="px-2 py-1 bg-purple-100 text-purple-800 rounded text-sm">
                        {stats.processing_batches || 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Completed</span>
                      <span className="px-2 py-1 bg-green-100 text-green-800 rounded text-sm">
                        {stats.completed_batches || 0}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Payment Batches Tab */}
          {activeTab === 'payments' && (
            <DataTable
              data={paymentBatches}
              columns={paymentColumns}
              searchable
              searchPlaceholder="Search E-Mandate batches..."
            />
          )}

          {/* Reconciliation Tab */}
          {activeTab === 'reconciliation' && (
            <div className="bg-card border border-border rounded-lg p-8 text-center">
              <Upload className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-foreground mb-2">Bank Statement Reconciliation</h3>
              <p className="text-muted-foreground mb-4">
                Upload bank statements to automatically match transactions and identify discrepancies
              </p>
              <button className="bg-primary text-primary-foreground px-6 py-2 rounded-lg hover:bg-primary/90">
                Upload Bank Statement
              </button>
            </div>
          )}

          {/* Exceptions Tab */}
          {activeTab === 'exceptions' && (
            <DataTable
              data={exceptions}
              columns={exceptionColumns}
              searchable
              searchPlaceholder="Search exceptions..."
            />
          )}

          {/* Bank Accounts Tab */}
          {activeTab === 'bank-groups' && (
            <DataTable
              data={bankGroups}
              columns={bankGroupColumns}
              searchable
              searchPlaceholder="Search bank groups..."
            />
          )}

          {activeTab === 'bulk-assign-bank-group' && (
            <div className="space-y-6">
              <div className="bg-card border border-border rounded-lg p-4 sm:p-6 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Bank</label>
                    <select
                      value={selectedBulkBankCode}
                      onChange={(e) => handleBulkBankChange(e.target.value)}
                      className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
                    >
                      <option value="">All Banks</option>
                      {NIGERIAN_BANKS.map((bank) => (
                        <option key={bank.code} value={bank.code}>
                          {bank.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Assign To Bank Group</label>
                    <select
                      value={selectedBulkBankGroupId}
                      onChange={(e) => setSelectedBulkBankGroupId(e.target.value)}
                      className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
                    >
                      <option value="">{selectedBulkBankCode ? 'Select Bank Group' : 'Select Bank First'}</option>
                      {filteredBulkBankGroups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.group_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Current Assignment</label>
                    <select
                      value={bulkCurrentGroupFilter}
                      onChange={(e) => setBulkCurrentGroupFilter(e.target.value)}
                      className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
                    >
                      <option value="all">All Staff</option>
                      <option value="unassigned">Unassigned Only</option>
                      {filteredBulkBankGroups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.group_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Search</label>
                    <input
                      type="text"
                      value={bulkSearch}
                      onChange={(e) => setBulkSearch(e.target.value)}
                      placeholder="Staff no, name, dept, account..."
                      className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    Only staff whose bank matches the selected bank group can be assigned.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" onClick={handleToggleSelectAllFilteredStaff} disabled={!filteredAssignableStaff.length || bulkAssignLoading}>
                      {allFilteredSelected ? 'Clear Filtered' : 'Select All Filtered'}
                    </Button>
                    <Button variant="outline" onClick={() => setSelectedStaffIds([])} disabled={!selectedStaffIds.length}>
                      Clear Selected
                    </Button>
                    <Button onClick={handleBulkAssignBankGroup} isLoading={isSubmitting} disabled={!selectedBulkBankGroupId || !selectedStaffIds.length}>
                      Assign Selected
                    </Button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-card border border-border rounded-lg p-4">
                  <div className="text-sm text-muted-foreground">Filtered Staff</div>
                  <div className="text-2xl font-semibold text-foreground">{filteredAssignableStaff.length}</div>
                </div>
                <div className="bg-card border border-border rounded-lg p-4">
                  <div className="text-sm text-muted-foreground">Selected Staff</div>
                  <div className="text-2xl font-semibold text-foreground">{selectedStaffIds.length}</div>
                </div>
                <div className="bg-card border border-border rounded-lg p-4">
                  <div className="text-sm text-muted-foreground">Will Change</div>
                  <div className="text-2xl font-semibold text-foreground">{selectedWillChangeCount}</div>
                </div>
                <div className="bg-card border border-border rounded-lg p-4">
                  <div className="text-sm text-muted-foreground">Already In Group</div>
                  <div className="text-2xl font-semibold text-foreground">{selectedAlreadyAssignedCount}</div>
                </div>
              </div>

              {selectedBulkBankGroup && (
                <div className="bg-card border border-border rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="font-medium text-foreground">
                      Assigning to {selectedBulkBankGroup.group_name} ({selectedBulkBankGroup.bank_name})
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {selectedWillChangeCount} will change, {selectedAlreadyAssignedCount} already assigned, {selectedInvalidBankCount} from a different bank.
                    </div>
                  </div>
                </div>
              )}

              <div className="bg-card border border-border rounded-lg overflow-hidden">
                {bulkAssignLoading ? (
                  <div className="p-8 text-center text-muted-foreground">Loading staff for bulk assignment...</div>
                ) : !filteredAssignableStaff.length ? (
                  <div className="p-8 text-center text-muted-foreground">No staff match the selected filters.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border">
                      <thead className="bg-muted/40">
                        <tr>
                          <th className="px-4 py-3 text-left">
                            <input
                              type="checkbox"
                              checked={allFilteredSelected}
                              onChange={handleToggleSelectAllFilteredStaff}
                              className="h-4 w-4 rounded border-border"
                            />
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Staff</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Department</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bank</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Account Number</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Current Group</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-card">
                        {filteredAssignableStaff.map((staff) => (
                          <tr key={staff.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3 align-top">
                              <input
                                type="checkbox"
                                checked={selectedStaffSet.has(staff.id)}
                                onChange={() => handleToggleBulkStaffSelection(staff.id)}
                                className="h-4 w-4 rounded border-border"
                              />
                            </td>
                            <td className="px-4 py-3 align-top">
                              <div className="font-medium text-foreground">{formatStaffName(staff)}</div>
                              <div className="text-sm text-muted-foreground">{staff.staff_number}</div>
                            </td>
                            <td className="px-4 py-3 align-top text-sm text-foreground">
                              {staff.department_name || '-'}
                            </td>
                            <td className="px-4 py-3 align-top text-sm text-foreground">
                              <div>{staff.bank_name || '-'}</div>
                              <div className="text-xs text-muted-foreground">{staff.bank_code || '-'}</div>
                            </td>
                            <td className="px-4 py-3 align-top text-sm text-foreground">{staff.account_number || '-'}</td>
                            <td className="px-4 py-3 align-top text-sm text-foreground">{staff.bank_group_name || 'Unassigned'}</td>
                            <td className="px-4 py-3 align-top">
                              <span className="inline-flex rounded-full border border-border px-2 py-1 text-xs font-medium capitalize text-foreground">
                                {String(staff.status || 'unknown').replace(/_/g, ' ')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bank Accounts Tab */}
          {activeTab === 'bank-accounts' && (
            <DataTable
              data={bankAccounts}
              columns={bankAccountColumns}
              searchable
              searchPlaceholder="Search bank accounts..."
            />
          )}
        </>
      )}

      {/* Create Payment Batch Modal */}
      <Modal
        isOpen={showCreatePaymentModal}
        onClose={() => {
          setShowCreatePaymentModal(false);
          resetPaymentForm();
        }}
        title="Create E-Mandate Batch"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowCreatePaymentModal(false);
                resetPaymentForm();
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreatePayment}
              isLoading={isSubmitting}
            >
              Create E-Mandate Batch
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Select Payroll Batch *
            </label>
            <select
              value={newPaymentForm.payroll_batch_id}
              onChange={(e) => setNewPaymentForm({ ...newPaymentForm, payroll_batch_id: e.target.value })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              required
            >
              <option value="">-- Select Payroll --</option>
              {availablePayrolls.map((payroll) => (
                <option key={payroll.id} value={payroll.id}>
                  {payroll.batch_number} - {payroll.month} ({formatCurrency(payroll.total_net)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Payment Method *
            </label>
            <select
              value={newPaymentForm.payment_method}
              onChange={(e) => setNewPaymentForm({ ...newPaymentForm, payment_method: e.target.value as any })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
            >
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
              <option value="cash">Cash</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              File Format *
            </label>
            <select
              value={newPaymentForm.file_format}
              onChange={(e) => setNewPaymentForm({ ...newPaymentForm, file_format: e.target.value as any })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
            >
              <option value="e_mandate">E-Mandate CSV</option>
              <option value="custom_csv">Legacy Standard CSV</option>
              <option value="nibss">NIBSS Format</option>
              <option value="remita">Remita Format</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Source Bank Account (Optional)
            </label>
            <select
              value={newPaymentForm.bank_account_id}
              onChange={(e) => setNewPaymentForm({ ...newPaymentForm, bank_account_id: e.target.value })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
            >
              <option value="">-- Select Bank Account --</option>
              {bankAccounts.filter(a => a.is_active).map((account) => (
                <option key={account.id} value={account.id}>
                  {account.bank_name} - {account.account_number}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>

      {/* Batch Details Modal */}
      <Modal
        isOpen={showBatchDetailsModal}
        onClose={() => {
          setShowBatchDetailsModal(false);
          setSelectedBatch(null);
          setBatchTransactions([]);
        }}
        title={`Payment Batch: ${selectedBatch?.batch_number}`}
        size="lg"
      >
        {selectedBatch && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Status</p>
                <p className="font-medium text-foreground">{getPaymentStatusBadge(selectedBatch.status)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Amount</p>
                <p className="font-medium text-foreground">{formatCurrency(selectedBatch.total_amount)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Transactions</p>
                <p className="font-medium text-foreground">{selectedBatch.total_transactions}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Payment Method</p>
                <p className="font-medium text-foreground">{selectedBatch.payment_method.replace('_', ' ').toUpperCase()}</p>
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <h4 className="font-medium text-foreground mb-2">Transaction Summary</h4>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Successful:</span>
                  <span className="text-sm text-green-600 font-medium">
                    {batchTransactions.filter(t => t.status === 'successful').length}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Failed:</span>
                  <span className="text-sm text-red-600 font-medium">
                    {batchTransactions.filter(t => t.status === 'failed').length}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Pending:</span>
                  <span className="text-sm text-yellow-600 font-medium">
                    {batchTransactions.filter(t => t.status === 'pending').length}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Bank Account Modal */}
      <Modal
        isOpen={showAddBankAccountModal}
        onClose={() => {
          setShowAddBankAccountModal(false);
          resetBankAccountForm();
        }}
        title="Add Bank Account"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowAddBankAccountModal(false);
                resetBankAccountForm();
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddBankAccount}
              isLoading={isSubmitting}
            >
              Add Account
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Bank Name *</label>
            <select
              value={newBankAccountForm.bank_name}
              onChange={(e) => {
                const bank = NIGERIAN_BANKS.find(b => b.name === e.target.value);
                setNewBankAccountForm({
                  ...newBankAccountForm,
                  bank_name: e.target.value,
                  bank_code: bank?.code || '',
                });
              }}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              required
            >
              <option value="">-- Select Bank --</option>
              {NIGERIAN_BANKS.map((bank) => (
                <option key={bank.code} value={bank.name}>
                  {bank.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Account Number *</label>
            <input
              type="text"
              value={newBankAccountForm.account_number}
              onChange={(e) => setNewBankAccountForm({ ...newBankAccountForm, account_number: e.target.value })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              maxLength={10}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Account Name *</label>
            <input
              type="text"
              value={newBankAccountForm.account_name}
              onChange={(e) => setNewBankAccountForm({ ...newBankAccountForm, account_name: e.target.value })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Account Type *</label>
            <select
              value={newBankAccountForm.account_type}
              onChange={(e) => setNewBankAccountForm({ ...newBankAccountForm, account_type: e.target.value as any })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
            >
              <option value="salary_disbursement">Salary Disbursement</option>
              <option value="pension">Pension</option>
              <option value="tax">Tax</option>
              <option value="general">General</option>
            </select>
          </div>
        </div>
      </Modal>

      {/* Add Bank Group Modal */}
      <Modal
        isOpen={showAddBankGroupModal}
        onClose={() => {
          setShowAddBankGroupModal(false);
          resetBankGroupForm();
        }}
        title="Add Bank Group"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowAddBankGroupModal(false);
                resetBankGroupForm();
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button onClick={handleAddBankGroup} isLoading={isSubmitting}>
              Add Group
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Bank *</label>
            <select
              value={newBankGroupForm.bank_name}
              onChange={(e) => {
                const bank = NIGERIAN_BANKS.find((item) => item.name === e.target.value);
                setNewBankGroupForm({
                  ...newBankGroupForm,
                  bank_name: e.target.value,
                  bank_code: bank?.code || '',
                });
              }}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
            >
              <option value="">-- Select Bank --</option>
              {NIGERIAN_BANKS.map((bank) => (
                <option key={bank.code} value={bank.name}>
                  {bank.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Group Name *</label>
            <input
              type="text"
              value={newBankGroupForm.group_name}
              onChange={(e) => setNewBankGroupForm({ ...newBankGroupForm, group_name: e.target.value })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Description</label>
            <textarea
              value={newBankGroupForm.description}
              onChange={(e) => setNewBankGroupForm({ ...newBankGroupForm, description: e.target.value })}
              className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              rows={3}
            />
          </div>
        </div>
      </Modal>

      {/* Edit Bank Account Modal */}
      <Modal
        isOpen={showEditBankAccountModal}
        onClose={() => {
          setShowEditBankAccountModal(false);
          setEditingBankAccount(null);
        }}
        title="Edit Bank Account"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowEditBankAccountModal(false);
                setEditingBankAccount(null);
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button onClick={handleUpdateBankAccount} isLoading={isSubmitting}>
              Save Changes
            </Button>
          </div>
        }
      >
        {editingBankAccount && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Bank Name</label>
              <input
                value={editingBankAccount.bank_name}
                readOnly
                className="w-full px-3 py-2 border border-border bg-muted text-foreground rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Account Number</label>
              <input
                value={editingBankAccount.account_number}
                readOnly
                className="w-full px-3 py-2 border border-border bg-muted text-foreground rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Account Name</label>
              <input
                value={editBankAccountForm.account_name}
                onChange={(e) => setEditBankAccountForm({ ...editBankAccountForm, account_name: e.target.value })}
                className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={editBankAccountForm.is_active}
                onChange={(e) => setEditBankAccountForm({ ...editBankAccountForm, is_active: e.target.checked })}
                className="h-4 w-4"
              />
              <span className="text-sm text-foreground">Active</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Bank Group Modal */}
      <Modal
        isOpen={showEditBankGroupModal}
        onClose={() => {
          setShowEditBankGroupModal(false);
          setEditingBankGroup(null);
        }}
        title="Edit Bank Group"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowEditBankGroupModal(false);
                setEditingBankGroup(null);
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button onClick={handleUpdateBankGroup} isLoading={isSubmitting}>
              Save Changes
            </Button>
          </div>
        }
      >
        {editingBankGroup && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Bank</label>
              <select
                value={editBankGroupForm.bank_name}
                onChange={(e) => {
                  const bank = NIGERIAN_BANKS.find((item) => item.name === e.target.value);
                  setEditBankGroupForm({
                    ...editBankGroupForm,
                    bank_name: e.target.value,
                    bank_code: bank?.code || '',
                  });
                }}
                className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              >
                {NIGERIAN_BANKS.map((bank) => (
                  <option key={bank.code} value={bank.name}>
                    {bank.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Group Name</label>
              <input
                value={editBankGroupForm.group_name}
                onChange={(e) => setEditBankGroupForm({ ...editBankGroupForm, group_name: e.target.value })}
                className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Description</label>
              <textarea
                value={editBankGroupForm.description}
                onChange={(e) => setEditBankGroupForm({ ...editBankGroupForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-lg focus:ring-2 focus:ring-primary"
                rows={3}
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={editBankGroupForm.is_active}
                onChange={(e) => setEditBankGroupForm({ ...editBankGroupForm, is_active: e.target.checked })}
                className="h-4 w-4"
              />
              <span className="text-sm text-foreground">Active</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Payment Execution Modal */}
      {selectedBatchForExecution && (
        <Modal
          isOpen={true}
          title="Execute Payment"
          onClose={() => {
            setSelectedBatchForExecution(null);
            setPaymentReference('');
          }}
        >
          <div className="space-y-4">
            {/* Batch Details */}
            <div className="bg-muted/30 rounded-lg p-4 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Batch Number:</span>
                <span className="font-medium text-foreground">{selectedBatchForExecution.batch_number}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Period:</span>
                <span className="font-medium text-foreground">{selectedBatchForExecution.payroll_month}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Total Transactions:</span>
                <span className="font-medium text-foreground">{selectedBatchForExecution.total_transactions}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-border">
                <span className="text-sm text-muted-foreground">Total Amount:</span>
                <span className="text-lg font-semibold text-primary">
                  {formatCurrency(selectedBatchForExecution.total_amount)}
                </span>
              </div>
            </div>

            {/* Payment Reference Input */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Bank Reference Number <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="e.g., TXN202412240001"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-input-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring text-foreground placeholder:text-muted-foreground"
                  autoFocus
                />
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Enter the transaction reference from your bank system
              </p>
            </div>

            {/* Warning */}
            <div className="bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-200 dark:border-yellow-900/30 rounded-lg p-3 flex gap-3">
              <AlertCircle className="w-5 h-5 text-yellow-600 dark:text-yellow-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-yellow-900 dark:text-yellow-200">Payment Confirmation</p>
                <p className="text-xs text-yellow-700 dark:text-yellow-300 mt-1">
                  This action will mark the payroll as paid and cannot be undone. Please ensure the bank transfer has been completed.
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => {
                  setSelectedBatchForExecution(null);
                  setPaymentReference('');
                }}
                className="flex-1 px-4 py-2.5 bg-muted hover:bg-muted/80 active:bg-muted/60 text-foreground rounded-lg transition-colors"
                disabled={isExecuting}
              >
                Cancel
              </button>
              <button
                onClick={confirmExecuteBatch}
                disabled={isExecuting}
                className="flex-1 px-4 py-2.5 bg-primary hover:bg-primary/90 active:bg-primary/80 text-primary-foreground rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isExecuting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin"></div>
                    Processing...
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    Confirm Payment
                  </>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
