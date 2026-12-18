import { sanitizeAuditValues } from '../utils/audit-sanitization';

describe('sanitizeAuditValues', () => {
  it('redacts sensitive values recursively while preserving ordinary audit fields', () => {
    expect(
      sanitizeAuditValues({
        email: 'payroll@example.test',
        password: 'plain-text-password',
        password_hash: 'plain-text-password',
        accessToken: 'access-token',
        api_key: 'api-key',
        details: [{ secret: 'private-value', status: 'active' }],
      }),
    ).toEqual({
      email: 'payroll@example.test',
      password: '[REDACTED]',
      password_hash: '[REDACTED]',
      accessToken: '[REDACTED]',
      api_key: '[REDACTED]',
      details: [{ secret: '[REDACTED]', status: 'active' }],
    });
  });
});
