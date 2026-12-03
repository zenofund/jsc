ALTER TABLE staff ADD COLUMN IF NOT EXISTS zone VARCHAR(5);
ALTER TABLE staff ADD COLUMN IF NOT EXISTS qualification VARCHAR(255);
ALTER TABLE staff ADD COLUMN IF NOT EXISTS date_of_first_appointment DATE;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS post_on_first_appointment VARCHAR(255);
ALTER TABLE staff ADD COLUMN IF NOT EXISTS present_appointment VARCHAR(255);
ALTER TABLE staff ADD COLUMN IF NOT EXISTS date_of_present_appointment DATE;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS bank_code VARCHAR(20);
ALTER TABLE staff ADD COLUMN IF NOT EXISTS pit_remittance_state VARCHAR(20) DEFAULT 'FCT';
UPDATE staff SET pit_remittance_state = 'FCT' WHERE pit_remittance_state IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'staff_zone_allowed' AND conrelid = 'staff'::regclass
  ) THEN
    ALTER TABLE staff
      ADD CONSTRAINT staff_zone_allowed
      CHECK (zone IS NULL OR zone IN ('NC', 'NE', 'NW', 'SS', 'SW', 'SE')) NOT VALID;
  END IF;
END $$;

ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS locked_by UUID;
ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;
ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS current_approval_stage INTEGER DEFAULT 0;
ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(100);
ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS payment_executed_by UUID;
ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS payment_executed_at TIMESTAMPTZ;
ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE payroll_batches ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20);

ALTER TABLE payroll_lines ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100);
ALTER TABLE payroll_lines ADD COLUMN IF NOT EXISTS account_number VARCHAR(20);

CREATE TABLE IF NOT EXISTS workflow_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_batch_id UUID NOT NULL,
  stage INTEGER NOT NULL,
  stage_name VARCHAR(255) NOT NULL,
  approver_role VARCHAR(100) NOT NULL,
  approver_id UUID,
  comments TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  action_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workflow_approvals_batch_stage
  ON workflow_approvals(payroll_batch_id, stage);

ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS recipient_name VARCHAR(255);

ALTER TABLE payment_transactions ADD COLUMN IF NOT EXISTS bank_response_code VARCHAR(10);
ALTER TABLE payment_transactions ADD COLUMN IF NOT EXISTS bank_response_message TEXT;
ALTER TABLE payment_transactions ADD COLUMN IF NOT EXISTS transaction_reference VARCHAR(100);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_batch_status
  ON payment_transactions (payment_batch_id, status);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_batch_staff
  ON payment_transactions (payment_batch_id, staff_number);
CREATE INDEX IF NOT EXISTS idx_payment_batches_status_created
  ON payment_batches (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_batches_payroll_batch
  ON payment_batches (payroll_batch_id);
CREATE INDEX IF NOT EXISTS idx_payment_reconciliations_status
  ON payment_reconciliations (status);
CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_statement_matched
  ON bank_statement_lines (bank_statement_id, matched, credit);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM loan_repayments
    WHERE month IS NOT NULL
    GROUP BY disbursement_id, month
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_repayments_disbursement_month_unique
      ON loan_repayments(disbursement_id, month)
      WHERE month IS NOT NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS email_queue (
  id BIGSERIAL PRIMARY KEY,
  email_type VARCHAR(50) NOT NULL,
  payroll_batch_id UUID NOT NULL,
  recipient_email TEXT NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_email_queue_batch_recipient_type
  ON email_queue (payroll_batch_id, LOWER(recipient_email), email_type);
CREATE INDEX IF NOT EXISTS idx_email_queue_pending
  ON email_queue (available_at, id)
  WHERE status IN ('pending', 'processing');
