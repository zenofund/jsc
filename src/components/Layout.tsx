import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSystemSettings } from '../contexts/SystemSettingsContext';
import { useTheme } from '../contexts/ThemeContext';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import {
  clearPwaInstallPrompt,
  getPwaInstallManagerState,
  getPwaInstallPromptState,
  markPwaInstalled,
  subscribeToPwaInstallManager,
} from '../lib/pwa-install';
import type { BeforeInstallPromptEvent } from '../lib/pwa-install';
import { useToast } from './Toast';
import { NotificationDropdown } from './NotificationDropdown';
import { CUSTOM_REPORTS_ENABLED } from '../lib/feature-flags';
import { hasPermission } from '../lib/permissions';
import { 
  X, User, LogOut, Lock,
  LayoutDashboard, Users, DollarSign, 
  FileText, Settings, TrendingUp, CheckSquare,
  FolderOpen, BarChart3, Moon, Sun, Award, UserCircle, Wallet,
  ChevronDown, ChevronRight, Building2, Calendar, PlusCircle, Table,
  Mail
} from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "./ui/tooltip";

interface LayoutProps {
  children: React.ReactNode;
}

interface NavigationGroup {
  group: string;
  items: NavigationItem[];
  roles: string[];
}

interface NavigationItem {
  name: string;
  icon: any;
  view: string;
  roles: string[];
  permissions?: string[];
  requiredPermissions?: string[];
  permissionGroups?: string[][];
}

function UniqueMenuIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M3.5 5.5H16.5" />
      <path d="M3.5 10H16.5" />
      <path d="M3.5 14.5H10.5" />
    </svg>
  );
}

export function Layout({ children }: LayoutProps) {
  const { user, logout } = useAuth();
  const { settings, loanManagementEnabled, cooperativeManagementEnabled } = useSystemSettings();
  const { theme, toggleTheme } = useTheme();
  const networkStatus = useNetworkStatus();
  const { showToast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  useEffect(() => {
    if (String(user?.role || '').trim().toLowerCase() === 'super_admin') {
      setExpandedGroups((groups) =>
        groups.includes('Config & Settings') ? groups : [...groups, 'Config & Settings'],
      );
    }
  }, [user?.role]);
  const [pwaInstallState, setPwaInstallState] = useState(getPwaInstallManagerState);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const isInstalled = pwaInstallState.isInstalled;
  const deferredPrompt = pwaInstallState.deferredPrompt;
  const installReminderMs = 8 * 60 * 60 * 1000;
  const appVersion = settings?.app_version ? `JSCM v.${settings.app_version}` : 'JSCM v.1.0.1';
  const approvalRoles = React.useMemo(() => {
    const normalizeRole = (role: any) => {
      const r = String(role || '').trim().toLowerCase();
      if (r === 'reviewer') return 'checking';
      if (r === 'approver') return 'cpo';
      return r;
    };
    const workflowRoles = Array.isArray(settings?.approval_workflow)
      ? settings.approval_workflow.map((stage: any) => normalizeRole(stage.role))
      : [];
    return workflowRoles.length > 0
      ? (Array.from(new Set(workflowRoles)) as string[])
      : ['cpo', 'checking', 'auditor'];
  }, [settings?.approval_workflow]);

  const installPromptState = React.useMemo(() => {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

    return getPwaInstallPromptState({
      userAgent: navigator.userAgent,
      isStandalone,
      isInstalled,
      hasDeferredPrompt: Boolean(deferredPrompt),
    });
  }, [deferredPrompt, isInstalled]);

  React.useEffect(() => {
    const unsubscribe = subscribeToPwaInstallManager(setPwaInstallState);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) {
      markPwaInstalled();
      setShowInstallPrompt(false);
    }

    const lastPrompt = Number(localStorage.getItem('pwaInstallPromptLastShown') || '0');
    const shouldAutoShowPrompt = installPromptState.shouldPrompt && Date.now() - lastPrompt >= installReminderMs;

    if (shouldAutoShowPrompt) {
      setShowInstallPrompt(true);
    }

    const intervalId = window.setInterval(() => {
      const nextPrompt = Number(localStorage.getItem('pwaInstallPromptLastShown') || '0');
      if (installPromptState.shouldPrompt && Date.now() - nextPrompt >= installReminderMs) {
        setShowInstallPrompt(true);
      }
    }, 30 * 60 * 1000);

    return () => {
      unsubscribe();
      window.clearInterval(intervalId);
    };
  }, [installPromptState.shouldPrompt, isInstalled, installReminderMs]);

  const handleInstallApp = async () => {
    if (!deferredPrompt) {
      handleDismissInstall();
      return;
    }

    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      localStorage.setItem('pwaInstallPromptLastShown', Date.now().toString());
      if (choice.outcome === 'accepted') {
        markPwaInstalled();
      }
      clearPwaInstallPrompt();
      setShowInstallPrompt(false);
    } catch (error) {
      console.error('Failed to launch the browser install prompt:', error);
      showToast('error', 'Could not start installation. Please use your browser menu to install JSC PMS.');
    }
  };

  const handleDismissInstall = () => {
    localStorage.setItem('pwaInstallPromptLastShown', Date.now().toString());
    setShowInstallPrompt(false);
  };

  const navigationGroups: NavigationGroup[] = [
    {
      group: 'Human Resources',
      roles: ['policy_admin', 'payroll_officer', 'hr_manager'],
      items: [
        {
          name: 'Staff Management',
          icon: Users,
          view: 'staff',
          roles: [],
          permissions: [
            'staff.record.read',
            'staff.record.create',
            'staff.record.import',
          ],
        },
        {
          name: 'Staff Requests',
          icon: CheckSquare,
          view: 'staff-requests',
          roles: [],
          permissions: ['staff.request.read.all'],
        },
        { name: 'Leave Management', icon: Calendar, view: 'leave-management', roles: ['policy_admin', 'payroll_officer', 'hr_manager'] },
        { name: 'Department Management', icon: Building2, view: 'department-management', roles: ['policy_admin', 'payroll_officer', 'hr_manager'] },
        { name: 'Promotions', icon: Award, view: 'promotions', roles: ['policy_admin', 'payroll_officer', 'hr_manager'] },
      ],
    },
    {
      group: 'Payroll Operations',
      roles: ['policy_admin', 'payroll_officer', 'payroll_manager', 'cpo', 'checking', 'auditor', 'payroll_loader'],
      items: [
        { name: 'Payroll Processing', icon: DollarSign, view: 'payroll', roles: [], permissions: ['payroll.batch.read'] },
        { name: 'Staff Adjustments', icon: TrendingUp, view: 'staff-allowances', roles: [], permissions: ['staff.allowance.read', 'staff.deduction.read'], requiredPermissions: ['staff.record.read'] },
        {
          name: 'Adjustment Approvals',
          icon: CheckSquare,
          view: 'staff-adjustment-approvals',
          roles: [],
          permissionGroups: [
            ['staff.allowance.read', 'staff.allowance.status.update'],
            ['staff.deduction.read', 'staff.deduction.status.update'],
          ],
        },
        { name: 'Arrears & Adjustments', icon: TrendingUp, view: 'arrears', roles: [], permissions: ['arrears.read'] },
        { name: 'Payslips', icon: FileText, view: 'payslips', roles: ['*'] },
      ],
    },
    {
      group: 'Financial Services',
      roles: ['policy_admin', 'payroll_officer', 'cashier', 'coop_manager'],
      items: [
        ...(loanManagementEnabled
          ? [{ name: 'Loan Management', icon: Wallet, view: 'loan-management', roles: ['coop_manager'] }]
          : []),
        ...(cooperativeManagementEnabled
          ? [
              { name: 'Cooperative Management', icon: Users, view: 'cooperative-management', roles: ['coop_manager'] },
              { name: 'Cooperative Reports', icon: Building2, view: 'cooperative-reports', roles: ['coop_manager'] },
            ]
          : []),
        { name: 'E-Mandate', icon: Building2, view: 'bank-payments', roles: ['policy_admin', 'payroll_officer', 'cashier'] },
      ],
    },
    {
      group: 'Cooperative Setup',
      roles: ['coop_manager'],
      items: [
        { name: 'Module Activation', icon: Settings, view: 'admin', roles: ['coop_manager'] },
      ],
    },
    {
      group: 'Reporting & Analytics',
      roles: ['policy_admin', 'payroll_officer', 'hr_manager'],
      items: [
        { name: 'Reports', icon: BarChart3, view: 'reports', roles: ['policy_admin', 'payroll_officer', 'hr_manager'] },
        ...(CUSTOM_REPORTS_ENABLED
          ? [
              { name: 'Custom Reports', icon: Table, view: 'reports-list', roles: ['policy_admin', 'payroll_officer', 'hr_manager'] },
              { name: 'Report Builder', icon: PlusCircle, view: 'custom-report-builder', roles: ['policy_admin', 'payroll_officer', 'hr_manager'] },
            ]
          : []),
      ],
    },
    {
      group: 'Config & Settings',
      roles: ['super_admin', 'policy_admin', 'payroll_officer'],
      items: [
        {
          name: 'Payroll Setup',
          icon: FolderOpen,
          view: 'setup',
          roles: [],
          permissionGroups: [
            ['payroll.structure.read'],
            ['payroll.structure.create'],
            ['staff.allowance.catalog.read'],
            ['staff.allowance.catalog.create'],
            ['staff.deduction.catalog.read'],
            ['staff.deduction.catalog.create'],
          ],
        },
        { name: 'Policy Administration', icon: Settings, view: 'admin', roles: ['policy_admin'] },
        { name: 'System Admin', icon: Settings, view: 'admin', roles: ['super_admin'] },
        { name: 'Tax Configuration', icon: DollarSign, view: 'tax-configuration', roles: ['policy_admin'] },
        { name: 'Resend Email Delivery', icon: Mail, view: 'email-delivery', roles: ['super_admin'] },
        { name: 'Audit Log', icon: FileText, view: 'audit-log', roles: ['super_admin'] },
      ],
    },
  ];

  const standaloneNavigation = [
    {
      name: 'Dashboard',
      icon: LayoutDashboard,
      view: String(user?.role || '').trim().toLowerCase() === 'coop_manager' ? 'coop-dashboard' : 'dashboard',
      roles: ['super_admin', 'policy_admin', 'payroll_officer', 'hr_manager', 'cpo', 'checking', 'auditor', 'cashier', 'payroll_loader', 'coop_manager'],
    },
    { name: 'Staff Portal', icon: UserCircle, view: 'staff-portal', roles: ['staff'] },
    { name: 'My Requests', icon: FileText, view: 'staff-request-status', roles: ['staff'] },
    { name: 'Approvals', icon: CheckSquare, view: 'approvals', roles: approvalRoles },
  ];

  const hasAccess = (allowedRoles: string[]) => {
    if (allowedRoles.includes('*')) return true;
    const normalizeRole = (role: any) => {
      const r = String(role || '').trim().toLowerCase();
      if (r === 'reviewer') return 'checking';
      if (r === 'approver') return 'cpo';
      return r;
    };
    const userRole = normalizeRole(user?.role);
    return user && allowedRoles.map(normalizeRole).includes(userRole);
  };

  const canAccessItem = (item: NavigationItem) => {
    const hasAnyPermission = item.permissions?.some((permission) => hasPermission(user, permission)) ?? false;
    const hasAllRequiredPermissions =
      item.requiredPermissions?.every((permission) => hasPermission(user, permission)) ?? true;
    const hasPermissionGroup = item.permissionGroups?.some((group) =>
      group.every((permission) => hasPermission(user, permission)),
    ) ?? false;
    return hasAccess(item.roles) || (hasAnyPermission && hasAllRequiredPermissions) || hasPermissionGroup;
  };

  const hasGroupAccess = (group: NavigationGroup) => {
    // Check if user has access to any item in the group
    return group.items.some(canAccessItem);
  };

  const toggleGroup = (groupName: string) => {
    setExpandedGroups(prev =>
      prev.includes(groupName)
        ? prev.filter(g => g !== groupName)
        : [...prev, groupName]
    );
  };

  const handleNavigate = (view: string) => {
    // Handle special route for notifications
    if (view === '/notifications') {
      (window as any).navigateTo?.('notifications');
    } else {
      (window as any).navigateTo?.(view);
    }
    // Close sidebar on mobile after navigation
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };
  
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Online': return 'text-green-600 dark:text-green-500';
      case 'Offline': return 'text-red-600 dark:text-red-500';
      case 'Slow': return 'text-yellow-600 dark:text-yellow-500';
      default: return 'text-muted-foreground';
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Top Navigation */}
      <header className="bg-card border-b border-border fixed top-0 left-0 right-0 z-30">
        <div className="flex items-center justify-between px-3 sm:px-4 h-14 sm:h-16">
          <div className="flex items-center gap-2 sm:gap-4 flex-1 min-w-0">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 hover:bg-accent rounded-lg flex-shrink-0"
            >
              {sidebarOpen ? <X className="w-5 h-5 text-muted-foreground" /> : <UniqueMenuIcon className="w-5 h-5 text-muted-foreground" />}
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="font-semibold text-foreground text-sm sm:text-base truncate">
                <span className="hidden sm:inline">JSC Payroll Management System</span>
                <span className="sm:hidden">JSC-PMS</span>
              </h1>
              <p className="text-xs text-muted-foreground hidden sm:block">Judicial Service Committee</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <button 
              onClick={toggleTheme}
              className="p-2 hover:bg-accent rounded-lg flex-shrink-0"
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground" />
              ) : (
                <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground" />
              )}
            </button>
            
            <NotificationDropdown onNavigate={handleNavigate} />
            
            <div className="flex items-center gap-2 sm:gap-3 pl-2 sm:pl-4 border-l border-border">
              <div className="text-right hidden md:block">
                <p className="text-sm font-medium text-foreground">{user?.full_name}</p>
                <p className="text-xs text-muted-foreground capitalize">{(user?.role ? user.role : '').replace('_', ' ')}</p>
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="w-8 h-8 sm:w-10 sm:h-10 bg-green-600 dark:bg-green-700 rounded-full flex items-center justify-center flex-shrink-0 cursor-pointer">
                    <User className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{user?.full_name}</p>
                </TooltipContent>
              </Tooltip>
              <button
                onClick={logout}
                className="p-2 hover:bg-accent rounded-lg hidden sm:block"
                title="Logout"
              >
                <LogOut className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Overlay - Covers entire viewport including banner and header */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 top-0 bg-white/10 backdrop-blur-sm z-50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        ></div>
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed top-0 left-0 bottom-0 w-64 sm:w-72 lg:w-64 bg-card border-r border-border transition-transform duration-300 z-[60] lg:z-20 lg:top-14 lg:sm:top-16 shadow-2xl lg:shadow-none ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Mobile Header - Only visible on mobile when sidebar is open */}
        <div className="lg:hidden flex items-center justify-between px-4 py-4 border-b border-border bg-card">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-green-600 dark:bg-green-700 rounded-lg flex items-center justify-center flex-shrink-0">
              <span className="text-white font-bold text-sm">JSC</span>
            </div>
            <div>
              <h2 className="font-semibold text-foreground text-sm">JSC-PMS</h2>
              <p className="text-xs text-muted-foreground">Payroll System</p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="p-2 hover:bg-accent rounded-lg flex-shrink-0"
          >
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>

        <nav className="flex-1 px-3 sm:px-4 py-4 sm:py-6 space-y-1 sm:space-y-2 overflow-y-auto h-[calc(100%-80px)] lg:h-[calc(100%-80px)]">
          {standaloneNavigation.map((item) => {
            if (!canAccessItem(item)) return null;
            const Icon = item.icon;
            
            return (
              <button
                key={item.view}
                onClick={() => handleNavigate(item.view)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-sm text-foreground hover:bg-accent active:bg-accent`}
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span className="whitespace-nowrap">{item.name}</span>
              </button>
            );
          })}

          {navigationGroups.filter((group) => group.items.length > 0).map((group) => {
            if (!hasGroupAccess(group)) return null;
            
            return (
              <div key={group.group}>
                <button
                  aria-expanded={expandedGroups.includes(group.group)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-sm text-foreground hover:bg-accent active:bg-accent`}
                  onClick={() => toggleGroup(group.group)}
                >
                  <span className="flex-1 whitespace-nowrap text-left">{group.group}</span>
                  {expandedGroups.includes(group.group)
                    ? <ChevronDown className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    : <ChevronRight className="w-4 h-4 flex-shrink-0" aria-hidden="true" />}
                </button>
                {expandedGroups.includes(group.group) && (
                  <div className="pl-5">
                    {group.items.map((item) => {
                      if (!canAccessItem(item)) return null;
                      const Icon = item.icon;
                      
                      return (
                        <button
                          key={item.view}
                          onClick={() => handleNavigate(item.view)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-sm text-foreground hover:bg-accent active:bg-accent`}
                        >
                          <Icon className="w-4 h-4 flex-shrink-0" />
                          <span className="whitespace-nowrap">{item.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          
          {/* Mobile Logout Button */}
          <div className="mt-4 border-t border-border pt-4 space-y-1">
            <button
              onClick={() => handleNavigate('change-password')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-sm text-foreground hover:bg-accent active:bg-accent"
            >
              <Lock className="w-4 h-4 flex-shrink-0" />
              <span className="whitespace-nowrap">Change Password</span>
            </button>
            
            <button
              onClick={logout}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-sm text-red-600 dark:text-red-500 hover:bg-red-50 active:bg-red-100 sm:hidden"
            >
              <LogOut className="w-4 h-4 flex-shrink-0" />
              <span className="whitespace-nowrap">Logout</span>
            </button>
          </div>
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-4 border-t border-border bg-muted">
          <div className="text-xs text-muted-foreground">
            <p>System Status: <span className={`${getStatusColor(networkStatus)} font-medium`}>{networkStatus}</span></p>
            <p className="mt-1">{appVersion}</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`pt-14 sm:pt-16 transition-all duration-300 ${
          sidebarOpen ? 'lg:ml-64' : 'lg:ml-0'
        }`}
      >
        <div className="p-3 sm:p-4 md:p-6">
          {children}
        </div>
      </main>
      {showInstallPrompt && !isInstalled && (
        <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-96 z-50">
          <div className="bg-card border border-border rounded-lg shadow-lg p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-foreground">{installPromptState.title}</div>
                <div className="text-xs text-muted-foreground">
                  {installPromptState.message}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDismissInstall}
                  className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  Not now
                </button>
                <button
                  onClick={handleInstallApp}
                  disabled={installPromptState.actionLabel !== 'Install' && !installPromptState.isIOS}
                  className="px-3 py-1.5 text-xs bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
                >
                  {installPromptState.actionLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
