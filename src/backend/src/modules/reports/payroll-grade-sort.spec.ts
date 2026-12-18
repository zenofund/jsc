import { buildPayrollGradeStepOrderBy, comparePayrollGradeAndStep } from './payroll-grade-sort';

describe('comparePayrollGradeAndStep', () => {
  it('sorts category grades first, then numeric grades and steps descending', () => {
    const staff = [
      { grade_level: 'GL 3', step: 4 },
      { grade_level: 'CAT1', step: 1 },
      { grade_level: 'GL 17', step: 8 },
      { grade_level: 'CAT4', step: 4 },
      { grade_level: 'GL 17', step: 9 },
      { grade_level: 'CAT1', step: 4 },
    ];

    expect(staff.sort(comparePayrollGradeAndStep)).toEqual([
      { grade_level: 'CAT4', step: 4 },
      { grade_level: 'CAT1', step: 4 },
      { grade_level: 'CAT1', step: 1 },
      { grade_level: 'GL 17', step: 9 },
      { grade_level: 'GL 17', step: 8 },
      { grade_level: 'GL 3', step: 4 },
    ]);
  });

  it('uses the same fixed CAT4, CAT1, grade, and step ordering in SQL', () => {
    const orderBy = buildPayrollGradeStepOrderBy('pl.grade_level', 'pl.step', 'pl.staff_number');

    expect(orderBy.indexOf("= 'CAT4'")).toBeLessThan(orderBy.indexOf("= 'CAT1'"));
    expect(orderBy.indexOf("= 'CAT1'")).toBeLessThan(orderBy.indexOf('THEN REGEXP_REPLACE'));
    expect(orderBy).toContain('pl.staff_number ASC NULLS LAST');
  });
});
