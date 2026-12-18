const SENSITIVE_AUDIT_KEY =
  /(password|token|secret|authorization|credential|private[_-]?key|api[_-]?key|otp|totp)/i;

export function sanitizeAuditValues(value: any): any {
  if (Array.isArray(value)) {
    return value.map(sanitizeAuditValues);
  }

  if (!value || typeof value !== 'object' || value instanceof Date) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      SENSITIVE_AUDIT_KEY.test(key) ? '[REDACTED]' : sanitizeAuditValues(nestedValue),
    ]),
  );
}
