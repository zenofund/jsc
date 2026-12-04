import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '@common/database/database.service';

export interface PayrollApprovalEmailJob {
  id: string;
  payroll_batch_id: string;
  recipient_email: string;
  payload: {
    toName: string;
    batchName: string;
    stage: number;
    stageName: string;
    frontendUrl: string;
  };
  attempts: number;
  max_attempts: number;
}

@Injectable()
export class EmailQueueService {
  private readonly maxAttemptsPer24Hours = 100;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {}

  async enqueuePayrollApprovalEmails(
    batchId: string,
    batchName: string,
    stage: number,
    stageName: string,
    roleAliases: string[],
    client?: any,
  ): Promise<number> {
    const query = `WITH inserted AS (
         INSERT INTO email_queue (
           email_type, payroll_batch_id, approval_stage, recipient_email, payload
         )
         SELECT
           'payroll_approval',
           pb.id,
           $3,
           u.email,
           jsonb_build_object(
             'toName', u.full_name,
             'batchName', $2,
             'stage', $3,
             'stageName', $4,
             'frontendUrl', $6
           )
         FROM payroll_batches pb
         JOIN users u ON LOWER(u.role) = ANY($5::text[])
         WHERE pb.id = $1
           AND u.email IS NOT NULL
           AND BTRIM(u.email) <> ''
         ON CONFLICT DO NOTHING
         RETURNING id
       )
       SELECT COUNT(*)::text AS count FROM inserted`;
    const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:5173';
    const params = [batchId, batchName, stage, stageName, roleAliases, frontendUrl];
    const result = client
      ? (await client.query(query, params)).rows[0]
      : await this.databaseService.queryOne<{ count: string }>(query, params);
    return Number(result?.count || 0);
  }

  async claimBatch(payrollBatchId: string, limit = 10): Promise<PayrollApprovalEmailJob[]> {
    const batchLimit = Math.max(0, Math.min(20, Math.trunc(limit)));
    if (batchLimit === 0) return [];

    return this.databaseService.transaction(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('resend-email-rate-limit'))`);
      await client.query(
        `DELETE FROM resend_email_rate_reservations
         WHERE reserved_at < NOW() - INTERVAL '24 hours'`,
      );
      const { rows: usageRows } = await client.query(
        `SELECT COUNT(*)::integer AS reserved_count
         FROM resend_email_rate_reservations
         WHERE reserved_at >= NOW() - INTERVAL '24 hours'`,
      );
      const remaining = this.maxAttemptsPer24Hours - Number(usageRows[0]?.reserved_count || 0);
      if (remaining <= 0) return [];

      await client.query(
        `UPDATE email_queue
         SET status = 'failed',
             locked_until = NULL,
             last_error = COALESCE(last_error, 'Worker lease expired after the final attempt.'),
             updated_at = NOW()
         WHERE email_type = 'payroll_approval'
           AND payroll_batch_id = $1
           AND status = 'processing'
           AND locked_until <= NOW()
           AND attempts >= max_attempts`,
        [payrollBatchId],
      );

      const { rows } = await client.query(
        `WITH candidates AS (
           SELECT id
           FROM email_queue
           WHERE email_type = 'payroll_approval'
             AND payroll_batch_id = $1
             AND attempts < max_attempts
             AND (
               (status = 'pending' AND available_at <= NOW())
               OR (status = 'processing' AND locked_until <= NOW())
             )
           ORDER BY available_at, id
           FOR UPDATE SKIP LOCKED
           LIMIT $2
         )
         UPDATE email_queue q
         SET status = 'processing',
             attempts = q.attempts + 1,
             locked_until = NOW() + INTERVAL '15 minutes',
             updated_at = NOW()
         FROM candidates
         WHERE q.id = candidates.id
         RETURNING q.id, q.payroll_batch_id, q.recipient_email, q.payload, q.attempts, q.max_attempts`,
        [payrollBatchId, Math.min(batchLimit, remaining)],
      );

      if (rows.length > 0) {
        await client.query(
          `INSERT INTO resend_email_rate_reservations (email_queue_id)
           SELECT UNNEST($1::bigint[])`,
          [rows.map((job) => job.id)],
        );
      }

      return rows;
    });
  }

  async markSent(id: string): Promise<void> {
    await this.databaseService.query(
      `UPDATE email_queue
       SET status = 'sent', sent_at = NOW(), locked_until = NULL, last_error = NULL, updated_at = NOW()
       WHERE id = $1 AND status = 'processing'`,
      [id],
    );
  }

  async markFailed(id: string, attempts: number, maxAttempts: number, error: string): Promise<void> {
    await this.databaseService.query(
      `UPDATE email_queue
       SET status = CASE WHEN $2 >= $3 THEN 'failed' ELSE 'pending' END,
           available_at = CASE
             WHEN $2 >= $3 THEN available_at
             ELSE NOW() + (LEAST(3600, 60 * POWER(2, LEAST($2 - 1, 6)))::text || ' seconds')::interval
           END,
           locked_until = NULL,
           last_error = $4,
           updated_at = NOW()
       WHERE id = $1 AND status = 'processing'`,
      [id, attempts, maxAttempts, error.slice(0, 2000)],
    );
  }
}
