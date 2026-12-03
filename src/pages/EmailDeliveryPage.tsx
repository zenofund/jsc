import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle, Mail, XCircle } from 'lucide-react';
import { emailAPI } from '../lib/api-client';
import { PageSkeleton } from '../components/PageLoader';

interface EmailStats {
  total_emails: number;
  sent_count: number;
  failed_count: number;
  last_24h_count: number;
}

export function EmailDeliveryPage() {
  const [stats, setStats] = useState<EmailStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    emailAPI.getEmailStats()
      .then(setStats)
      .catch((error) => {
        console.error('Failed to load email stats:', error);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <PageSkeleton mode="detail" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
          <Mail className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h1 className="page-title">Resend Email Delivery</h1>
          <p className="text-muted-foreground text-sm">Payroll approval-stage notifications only</p>
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-6 space-y-3">
        <h2 className="text-foreground font-semibold">Delivery policy</h2>
        <p className="text-sm text-muted-foreground">
          Email is sent only to approvers assigned to the current payroll approval stage. Payslip,
          leave, welcome, and password-reset emails are disabled.
        </p>
        <p className="text-sm text-muted-foreground">
          The worker uses Resend and is limited to 100 send attempts in any rolling 24-hour window.
          Failed attempts count toward the limit.
        </p>
        <p className="text-sm text-muted-foreground">
          Resend credentials and the verified sender are managed through Google Cloud configuration,
          not this page.
        </p>
      </div>

      {loadError ? (
        <p role="alert" className="text-sm text-destructive">Email delivery statistics could not be loaded.</p>
      ) : stats ? (
        <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground">Total Emails</p>
            <p className="text-2xl font-bold text-foreground">{stats.total_emails}</p>
            <Mail className="w-6 h-6 text-muted-foreground mt-2" />
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground">Sent Successfully</p>
            <p className="text-2xl font-bold text-green-600">{stats.sent_count}</p>
            <CheckCircle className="w-6 h-6 text-green-600 mt-2" />
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground">Failed</p>
            <p className="text-2xl font-bold text-red-600">{stats.failed_count}</p>
            <XCircle className="w-6 h-6 text-red-600 mt-2" />
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground">Last 24 Hours</p>
            <p className="text-2xl font-bold text-foreground">{stats.last_24h_count}</p>
            <Activity className="w-6 h-6 text-muted-foreground mt-2" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
