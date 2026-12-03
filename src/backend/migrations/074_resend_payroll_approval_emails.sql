ALTER TABLE email_queue
  ADD COLUMN IF NOT EXISTS approval_stage INTEGER;

DROP INDEX IF EXISTS uq_email_queue_batch_recipient_type;
CREATE UNIQUE INDEX IF NOT EXISTS uq_email_queue_batch_recipient_type_stage
  ON email_queue (
    payroll_batch_id,
    LOWER(recipient_email),
    email_type,
    COALESCE(approval_stage, 0)
  );

UPDATE email_queue
SET status = 'failed',
    locked_until = NULL,
    last_error = 'Email delivery is restricted to payroll approval-stage notifications.',
    updated_at = NOW()
WHERE email_type <> 'payroll_approval'
  AND status IN ('pending', 'processing');

CREATE TABLE IF NOT EXISTS resend_email_rate_reservations (
  id BIGSERIAL PRIMARY KEY,
  email_queue_id BIGINT NOT NULL,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_resend_email_rate_reservations_reserved_at
  ON resend_email_rate_reservations (reserved_at);
