import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '@common/database/database.service';

export interface PayrollCompletionEmailJob {
  id: string;
  recipient_email: string;
  payload: {
    toName: string;
    batchName: string;
    month: string;
    year: number;
    frontendUrl: string;
  };
  attempts: number;
  max_attempts: number;
}

@Injectable()
export class EmailQueueService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {}

  async enqueuePayrollCompletionEmails(batchId: string, client?: any): Promise<number> {
    const query = `WITH inserted AS (
         INSERT INTO email_queue (email_type, payroll_batch_id, recipient_email, payload)
         SELECT
           'payroll_completion',
           pb.id,
           s.email,
           jsonb_build_object(
             'toName', pl.staff_name,
             'batchName', pb.batch_number,
             'month', CASE split_part(pb.payroll_month, '-', 2)
               WHEN '01' THEN 'January'
               WHEN '02' THEN 'February'
               WHEN '03' THEN 'March'
               WHEN '04' THEN 'April'
               WHEN '05' THEN 'May'
               WHEN '06' THEN 'June'
               WHEN '07' THEN 'July'
               WHEN '08' THEN 'August'
               WHEN '09' THEN 'September'
               WHEN '10' THEN 'October'
               WHEN '11' THEN 'November'
               WHEN '12' THEN 'December'
             END,
             'year', split_part(pb.payroll_month, '-', 1)::integer,
             'frontendUrl', $2
           )
         FROM payroll_batches pb
         JOIN payroll_lines pl ON pl.payroll_batch_id = pb.id
         JOIN staff s ON s.id = pl.staff_id
         WHERE pb.id = $1
           AND s.email IS NOT NULL
           AND pb.payroll_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
         ON CONFLICT DO NOTHING
         RETURNING id
       )
       SELECT COUNT(*)::text AS count FROM inserted`;
    const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:5173';
    const params = [batchId, frontendUrl];
    const result = client
      ? (await client.query(query, params)).rows[0]
      : await this.databaseService.queryOne<{ count: string }>(query, params);
    return Number(result?.count || 0);
  }

  async claimBatch(limit = 10): Promise<PayrollCompletionEmailJob[]> {
    return this.databaseService.transaction(async (client) => {
      await client.query(
        `UPDATE email_queue
         SET status = 'failed',
             locked_until = NULL,
             last_error = COALESCE(last_error, 'Worker lease expired after the final attempt.'),
             updated_at = NOW()
         WHERE status = 'processing'
           AND locked_until <= NOW()
           AND attempts >= max_attempts`,
      );

      const { rows } = await client.query(
        `WITH candidates AS (
           SELECT id
           FROM email_queue
           WHERE email_type = 'payroll_completion'
             AND attempts < max_attempts
             AND (
               (status = 'pending' AND available_at <= NOW())
               OR (status = 'processing' AND locked_until <= NOW())
             )
           ORDER BY available_at, id
           FOR UPDATE SKIP LOCKED
           LIMIT $1
         )
         UPDATE email_queue q
         SET status = 'processing',
             attempts = q.attempts + 1,
             locked_until = NOW() + INTERVAL '15 minutes',
             updated_at = NOW()
         FROM candidates
         WHERE q.id = candidates.id
         RETURNING q.id, q.recipient_email, q.payload, q.attempts, q.max_attempts`,
        [limit],
      );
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
