import { describe, expect, it } from 'vitest';
import {
  type hasAgeOrOptional,
  sharedAgeAndOptional,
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

  it('returns one age when every selected task has that same age', () => {
    const age = {
      assigned: { op: 'AND' as const, conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 60 }] },
    };

    expect(
      sharedAgeAndOptional([
        child('Stories', {
          assigned: {
            op: 'AND',
            conditions: [
              { field: 'userType', op: 'EQUAL', value: 'student' },
              { field: 'ageMonths', op: 'GREATER_THAN', value: 60 },
            ],
          },
        }),
        child('Math', {
          assigned: {
            op: 'OR',
            conditions: [
              { field: 'userType', op: 'EQUAL', value: 'teacher' },
              { field: 'ageMonths', op: 'GREATER_THAN', value: 60 },
            ],
          },
        }),
      ]),
    ).toEqual(age);
  });

  it('treats reordered, numeric-string, and legacy year rules as the same age', () => {
    const shared = {
      assigned: {
        op: 'AND' as const,
        conditions: [
          { field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: 60 },
          { field: 'ageMonths', op: 'LESS_THAN', value: 72 },
        ],
      },
    };

    expect(
      sharedAgeAndOptional([
        child('Stories', {
          assigned: {
            conditions: [
              { field: 'ageMonths', op: 'LESS_THAN', value: '72' },
              { field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: 60 },
            ],
          },
        }),
        child('Math', {
          assigned: { conditions: [{ field: 'age', op: 'EQUAL', value: 5 }] },
        }),
      ]),
    ).toEqual(shared);
  });

  it('returns nothing when the selected tasks do not share one age', () => {
    expect(
      sharedAgeAndOptional([
        child('Stories', { assigned: { conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 60 }] } }),
        child('Math', { assigned: { conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 48 }] } }),
      ]),
    ).toBeNull();
    expect(
      sharedAgeAndOptional([
        child('Stories', { assigned: { conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 60 }] } }),
        child('Math', { assigned: { conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] } }),
      ]),
    ).toBeNull();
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
