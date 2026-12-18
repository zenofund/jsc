import { compareStaffByHierarchy, type StaffHierarchyRecord } from '../../../../lib/staff-ordering';

export function comparePayrollGradeAndStep(a: StaffHierarchyRecord, b: StaffHierarchyRecord) {
  return compareStaffByHierarchy(a, b);
}

export function buildPayrollGradeStepOrderBy(
  gradeExpression: string,
  stepExpression: string,
  staffNumberExpression: string,
) {
  const grade = `UPPER(REGEXP_REPLACE(REGEXP_REPLACE(BTRIM(COALESCE((${gradeExpression})::text, '')), '[[:space:]]', '', 'g'), '-', '', 'g'))`;
  const step = `COALESCE(NULLIF(REGEXP_REPLACE(COALESCE((${stepExpression})::text, ''), '[^0-9]', '', 'g'), ''), '0')::numeric`;

  return [
    `CASE WHEN ${grade} = 'CAT4' THEN 0 WHEN ${grade} = 'CAT1' THEN 1 ELSE 2 END ASC`,
    `CASE WHEN ${grade} ~ '^(GL)?[0-9]+$' THEN 0 ELSE 1 END ASC`,
    `CASE WHEN ${grade} ~ '^(GL)?[0-9]+$' THEN REGEXP_REPLACE(${grade}, '^GL', '')::numeric END DESC NULLS LAST`,
    `CASE WHEN ${grade} !~ '^(GL)?[0-9]+$' AND ${grade} ~ '[0-9]+' THEN SUBSTRING(${grade} FROM '[0-9]+')::numeric END DESC NULLS LAST`,
    `${grade} DESC`,
    `${step} DESC`,
    `${staffNumberExpression} ASC NULLS LAST`,
  ].join(', ');
}
