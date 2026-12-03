import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './components/Toast';
import { ConfirmProvider } from './contexts/ConfirmContext';
import { Toaster } from './components/ui/sonner';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { HRDashboardPage } from './pages/HRDashboardPage';
import { CashierDashboardPage } from './pages/CashierDashboardPage';
import { CooperativeDashboardPage } from './pages/CooperativeDashboardPage';
import { StaffListPage } from './pages/StaffListPage';
import { PayrollPage } from './pages/PayrollPage';
import { ArrearsPage } from './pages/ArrearsPage';
import { ApprovalsPageEnhanced } from './pages/ApprovalsPageEnhanced';
import { StaffRequestStatusPage } from './pages/staff/StaffRequestStatusPage';
import { AuditLogPage } from './pages/admin/AuditLogPage';
import { PayslipsPage } from './pages/PayslipsPage';
import { ReportsPage } from './pages/ReportsPage';
import { PayrollSetupPage } from './pages/PayrollSetupPage';
import { AdminPage } from './pages/AdminPage';
import { PromotionsPage } from './pages/PromotionsPage';
import { StaffPortalPage } from './pages/StaffPortalPage';
import { LoanManagementPage } from './pages/LoanManagementPage';
import { DepartmentManagementPage } from './pages/DepartmentManagementPage';
import { StaffAllowancesPage } from './pages/StaffAllowancesPage';
import { LeaveManagementPage } from './pages/LeaveManagementPage';
import { BankPaymentsPage } from './pages/BankPaymentsPage';
import NotificationsPage from './pages/NotificationsPage';
import { CooperativeReportsPage } from './pages/CooperativeReportsPage';
import { CooperativeManagementPage } from './pages/CooperativeManagementPage';
import CustomReportBuilderPage from './pages/CustomReportBuilderPage';
import ReportsListPage from './pages/ReportsListPage';
import { EmailDeliveryPage } from './pages/EmailDeliveryPage';
import { TaxConfigurationPage } from './pages/admin/TaxConfigurationPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import StaffAdjustmentApprovalPage from './pages/StaffAdjustmentApprovalPage';
import StaffRequestsAdminPage from './pages/StaffRequestsAdminPage';
import { SystemSettingsProvider, useSystemSettings } from './contexts/SystemSettingsContext';
import { CUSTOM_REPORTS_ENABLED } from './lib/feature-flags';

const getDefaultViewForUser = (user: { role?: string | null }) => {
  const role = String(user?.role || '').trim().toLowerCase();
  const normalizedRole = role === 'reviewer' ? 'checking' : role === 'approver' ? 'cpo' : role;

  if (role === 'staff') {
    return 'staff-portal' as const;
  }
  if (role === 'hr_manager') {
    return 'hr-dashboard' as const;
  }
  if (role === 'cashier') {
    return 'cashier-dashboard' as const;
  }
  if (role === 'coop_manager') {
    return 'coop-dashboard' as const;
  }
  if (['checking', 'cpo', 'auditor', 'audit'].includes(normalizedRole)) {
    return 'approvals' as const;
  }
  return 'dashboard' as const;
};

function AppContent() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading JSC Payroll System...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <SystemSettingsProvider>
      <AuthenticatedAppContent user={user} />
    </SystemSettingsProvider>
  );
}

function AuthenticatedAppContent({ user }: { user: any }) {
  const { settings, loanManagementEnabled, cooperativeManagementEnabled } = useSystemSettings();
  const [currentView, setCurrentView] = useState<'dashboard' | 'coop-dashboard' | 'hr-dashboard' | 'cashier-dashboard' | 'staff' | 'staff-portal' | 'staff-request-status' | 'staff-requests' | 'payroll' | 'promotions' | 'arrears' | 'approvals' | 'payslips' | 'reports' | 'setup' | 'admin' | 'loan-management' | 'department-management' | 'staff-allowances' | 'staff-adjustment-approvals' | 'leave-management' | 'bank-payments' | 'notifications' | 'cooperative-reports' | 'cooperative-management' | 'custom-report-builder' | 'reports-list' | 'email-delivery' | 'change-password' | 'audit-log' | 'tax-configuration'>('dashboard');
  const [geoFenceBanner, setGeoFenceBanner] = useState<string | null>(null);

  const normalizeRole = (role: any) => {
    const r = String(role || '').trim().toLowerCase();
    if (r === 'reviewer') return 'checking';
    if (r === 'approver') return 'cpo';
    return r;
  };
  const userRole = normalizeRole(user?.role);
  const isCoopManager = userRole === 'coop_manager';

  // Set initial view based on user role
  useEffect(() => {
    if (user) {
      setCurrentView(getDefaultViewForUser(user));
    }
  }, [user]);

  // Listen for navigation events from Layout
  useEffect(() => {
    const handleNavigation = (event: CustomEvent) => {
      const requestedView = String(event.detail.view || '');
      if (!CUSTOM_REPORTS_ENABLED && ['custom-report-builder', 'reports-list'].includes(requestedView)) {
        setCurrentView('reports');
        return;
      }
      setCurrentView(requestedView as any);
    };

    window.addEventListener('navigate' as any, handleNavigation);
    return () => window.removeEventListener('navigate' as any, handleNavigation);
  }, []);

  useEffect(() => {
    if (!user) return;
    if (user.must_change_password && currentView !== 'change-password') {
      setCurrentView('change-password');
      return;
    }
    if (!user.must_change_password && currentView === 'change-password') {
      setCurrentView(getDefaultViewForUser(user));
    }
  }, [user, currentView]);

  useEffect(() => {
    const coopViews = ['loan-management', 'cooperative-management', 'cooperative-reports'] as const;
    const tryingCoopView = coopViews.includes(currentView as any);

    // 1. Role gate: only Coop Manager can ever see these views
    if (tryingCoopView && !isCoopManager) {
      setCurrentView(getDefaultViewForUser(user));
      return;
    }

    // 2. Feature toggle gate: Coop Manager themselves are blocked if the module is toggled off
    if (currentView === 'loan-management' && !loanManagementEnabled) {
      setCurrentView(getDefaultViewForUser(user));
      return;
    }
    if ((currentView === 'cooperative-management' || currentView === 'cooperative-reports') && !cooperativeManagementEnabled) {
      setCurrentView(getDefaultViewForUser(user));
    }
  }, [cooperativeManagementEnabled, currentView, isCoopManager, loanManagementEnabled, user]);

  useEffect(() => {
    const handleGeoFenceDenied = (event: Event) => {
      const customEvent = event as CustomEvent<{ message?: string }>;
      setGeoFenceBanner(customEvent.detail?.message || 'Access denied: you must be within the office perimeter.');
    };

    window.addEventListener('geo-fencing-denied', handleGeoFenceDenied as EventListener);
    return () => window.removeEventListener('geo-fencing-denied', handleGeoFenceDenied as EventListener);
  }, []);

  // Create custom navigation helper
  useEffect(() => {
    (window as any).navigateTo = (view: string) => {
      if (!CUSTOM_REPORTS_ENABLED && ['custom-report-builder', 'reports-list'].includes(view)) {
        setCurrentView('reports');
        return;
      }
      setCurrentView(view as any);
    };
  }, []);

  useEffect(() => {
    if (!CUSTOM_REPORTS_ENABLED && ['custom-report-builder', 'reports-list'].includes(currentView)) {
      setCurrentView('reports');
    }
  }, [currentView]);

  useEffect(() => {
    const setFavicon = (href: string) => {
      let link = document.querySelector("link[rel='icon']") as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = href;
    };
    if (settings?.organization_logo) {
      setFavicon(settings.organization_logo);
    } else {
      setFavicon('/favicon.svg');
    }
  }, [settings?.organization_logo]);

  return (
    <Layout>
      {geoFenceBanner && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {geoFenceBanner}
        </div>
      )}
      {user.must_change_password ? (
        <ChangePasswordPage />
      ) : (
        <>
      {currentView === 'dashboard' && <DashboardPage />}
      {currentView === 'coop-dashboard' && isCoopManager && <CooperativeDashboardPage />}
      {currentView === 'hr-dashboard' && <HRDashboardPage />}
      {currentView === 'cashier-dashboard' && <CashierDashboardPage />}
      {currentView === 'staff-portal' && <StaffPortalPage />}
      {currentView === 'staff-request-status' && <StaffRequestStatusPage />}
      {currentView === 'staff-requests' && <StaffRequestsAdminPage />}
      {currentView === 'staff' && <StaffListPage />}
      {currentView === 'payroll' && <PayrollPage />}
      {currentView === 'promotions' && <PromotionsPage />}
      {currentView === 'arrears' && <ArrearsPage />}
      {currentView === 'approvals' && <ApprovalsPageEnhanced />}
      {currentView === 'payslips' && <PayslipsPage />}
      {currentView === 'audit-log' && <AuditLogPage />}
      {currentView === 'reports' && <ReportsPage />}
      {currentView === 'setup' && <PayrollSetupPage />}
      {currentView === 'admin' && <AdminPage />}
      {currentView === 'loan-management' && isCoopManager && loanManagementEnabled && <LoanManagementPage />}
      {currentView === 'department-management' && <DepartmentManagementPage />}
      {currentView === 'staff-allowances' && <StaffAllowancesPage />}
      {currentView === 'staff-adjustment-approvals' && <StaffAdjustmentApprovalPage />}
      {currentView === 'leave-management' && <LeaveManagementPage />}
      {currentView === 'bank-payments' && <BankPaymentsPage />}
      {currentView === 'notifications' && <NotificationsPage />}
      {currentView === 'cooperative-reports' && isCoopManager && cooperativeManagementEnabled && <CooperativeReportsPage />}
      {currentView === 'cooperative-management' && isCoopManager && cooperativeManagementEnabled && <CooperativeManagementPage />}
      {currentView === 'custom-report-builder' && <CustomReportBuilderPage />}
      {currentView === 'reports-list' && <ReportsListPage />}
      {currentView === 'email-delivery' && <EmailDeliveryPage />}
      {currentView === 'tax-configuration' && <TaxConfigurationPage />}
      {currentView === 'change-password' && <ChangePasswordPage />}
        </>
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <Router>
      <ErrorBoundary>
          <ThemeProvider>
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  {/* Public Routes - Password Recovery */}
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  
                  {/* Main App Route */}
                  <Route path="*" element={<AppContent />} />
                </Routes>
                <Toaster />
              </ConfirmProvider>
            </ToastProvider>
          </ThemeProvider>
      </ErrorBoundary>
    </Router>
  );
}
