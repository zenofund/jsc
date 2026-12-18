export interface StaffHierarchyRecord {
  grade_level?: unknown;
  step?: unknown;
  staff_number?: unknown;
  salary_info?: {
    grade_level?: unknown;
    step?: unknown;
  } | null;
}

export const normalizeGrade = (value: unknown) =>
  String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '');

const getNumericGrade = (grade: string) => {
  if (/^\d+$/.test(grade)) return Number(grade);
  if (/^GL\d+$/i.test(grade)) return Number(grade.replace(/^GL/i, ''));
  return null;
};

const toStepNumber = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const digits = String(value || '').match(/\d+/g)?.join('');
  return digits ? Number(digits) : 0;
};

export function compareStaffByHierarchy(a: StaffHierarchyRecord, b: StaffHierarchyRecord) {
  const aGrade = normalizeGrade(a.salary_info?.grade_level ?? a.grade_level);
  const bGrade = normalizeGrade(b.salary_info?.grade_level ?? b.grade_level);
  const categoryPriority = (grade: string) => grade === 'CAT4' ? 0 : grade === 'CAT1' ? 1 : 2;
  const aPriority = categoryPriority(aGrade);
  const bPriority = categoryPriority(bGrade);
  if (aPriority !== bPriority) return aPriority - bPriority;

  const aNum = getNumericGrade(aGrade);
  const bNum = getNumericGrade(bGrade);
  if (aNum !== null || bNum !== null) {
    if (aNum === null) return 1;
    if (bNum === null) return -1;
    if (aNum !== bNum) return bNum - aNum;
  } else {
    const alphaCmp = bGrade.localeCompare(aGrade, undefined, { numeric: true, sensitivity: 'base' });
    if (alphaCmp !== 0) return alphaCmp;
  }

  const stepDiff = toStepNumber(b.salary_info?.step ?? b.step) - toStepNumber(a.salary_info?.step ?? a.step);
  if (stepDiff !== 0) return stepDiff;
  return String(a.staff_number || '').localeCompare(
    String(b.staff_number || ''),
    undefined,
    { numeric: true, sensitivity: 'base' },
  );
}

export function sortStaffByHierarchy<T extends StaffHierarchyRecord>(rows: T[] | null | undefined): T[] {
  return [...(rows || [])].sort(compareStaffByHierarchy);
}
