import { describe, expect, it } from 'vitest';
import {
  type hasAgeOrOptional,
  tasksWithAgeOrOptional,
  withAssignmentConditions,
  withoutAgeAndOptional,
} from './assignmentLevelConditions';

const child = (name: string, conditions?: Parameters<typeof hasAgeOrOptional>[0]) => ({
  task: { name },
  variant: { conditions },
});

describe('assignmentLevelConditions', () => {
  it('keeps each task user type and writes the assignment age and optionality', () => {
    const updated = withAssignmentConditions(
      child('Stories', {
        assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
        optional: true,
      }),
      {
        assigned: { op: 'AND', conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 60 }] },
      },
    );

    expect(updated.variant.conditions).toEqual({
      assigned: {
        op: 'AND',
        conditions: [
          { field: 'userType', op: 'EQUAL', value: 'student' },
          { field: 'ageMonths', op: 'GREATER_THAN', value: 60 },
        ],
      },
    });
  });

  it('clears age and optionality and keeps the user type', () => {
    const cleared = withoutAgeAndOptional(
      child('Math', {
        assigned: {
          op: 'OR',
          conditions: [
            { field: 'userType', op: 'EQUAL', value: 'student' },
            { field: 'userType', op: 'EQUAL', value: 'teacher' },
            { field: 'ageMonths', op: 'LESS_THAN', value: 48 },
          ],
        },
        optional: { op: 'AND', conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 36 }] },
      }),
    );

    expect(cleared.variant.conditions).toEqual({
      assigned: {
        op: 'OR',
        conditions: [
          { field: 'userType', op: 'EQUAL', value: 'student' },
          { field: 'userType', op: 'EQUAL', value: 'teacher' },
        ],
      },
    });
  });

  it('writes assignment optionality and drops a task’s own optionality', () => {
    const updated = withAssignmentConditions(
      child('Stories', {
        assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
        optional: { op: 'AND', conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 36 }] },
      }),
      { optional: true },
    );

    expect(updated.variant.conditions).toEqual({
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
      optional: true,
    });
    expect(tasksWithAgeOrOptional([child('Stories', { optional: true })])).toEqual(['Stories']);
  });

  it('lists tasks that already have an age or optionality condition', () => {
    expect(
      tasksWithAgeOrOptional([
        child('Stories', { assigned: { conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 60 }] } }),
        child('Math', { assigned: { conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] } }),
      ]),
    ).toEqual(['Stories']);
  });
});
