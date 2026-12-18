import _cloneDeep from 'lodash/cloneDeep';
import _isEqual from 'lodash/isEqual';
import type { Condition, ConditionsStructure } from '@/types/assignmentConditions';

function isAgeField(field: string): boolean {
  return field === 'age' || field === 'ageMonths';
}

function assignedConditions(conditions?: ConditionsStructure): Condition[] {
  return conditions?.assigned?.conditions ?? [];
}

export function ageAndOptionalSnapshot(conditions?: ConditionsStructure): ConditionsStructure {
  const ages = assignedConditions(conditions).filter((condition) => isAgeField(condition.field));
  const snapshot: ConditionsStructure = {};

  if (ages.length > 0) {
    snapshot.assigned = { op: 'AND', conditions: _cloneDeep(ages) };
  }

  if (conditions?.optional !== undefined && conditions.optional !== false) {
    snapshot.optional = _cloneDeep(conditions.optional);
  }

  return snapshot;
}

export function hasAgeOrOptional(conditions?: ConditionsStructure): boolean {
  const snapshot = ageAndOptionalSnapshot(conditions);
  return snapshot.assigned !== undefined || snapshot.optional !== undefined;
}

function legacyAgeInMonths(condition: Condition): Condition[] {
  if (condition.field !== 'age' || condition.value === '') return [condition];

  const year = parseInt(String(condition.value), 10);
  if (Number.isNaN(year)) return [condition];

  const start = year * 12;
  const nextYear = (year + 1) * 12;
  if (condition.op === 'EQUAL') {
    return [
      { field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: start },
      { field: 'ageMonths', op: 'LESS_THAN', value: nextYear },
    ];
  }
  if (condition.op === 'GREATER_THAN_OR_EQUAL') {
    return [{ field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: start }];
  }
  if (condition.op === 'LESS_THAN') {
    return [{ field: 'ageMonths', op: 'LESS_THAN', value: start }];
  }
  if (condition.op === 'GREATER_THAN') {
    return [{ field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: nextYear }];
  }
  if (condition.op === 'LESS_THAN_OR_EQUAL') {
    return [{ field: 'ageMonths', op: 'LESS_THAN', value: nextYear }];
  }
  return [condition];
}

function comparableValue(value: string | number): string | number {
  if (typeof value === 'number') return value;
  const trimmed = value.trim();
  if (trimmed === '') return value;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : value;
}

function canonicalConditions(conditions: Condition[]): Condition[] {
  return conditions
    .flatMap(legacyAgeInMonths)
    .map((condition) => ({
      field: condition.field,
      op: condition.op,
      value: isAgeField(condition.field) ? comparableValue(condition.value) : condition.value,
    }))
    .sort((left, right) =>
      `${left.field}\0${left.op}\0${left.value}`.localeCompare(`${right.field}\0${right.op}\0${right.value}`),
    );
}

function canonicalAgeAndOptional(conditions?: ConditionsStructure): ConditionsStructure {
  const snapshot = ageAndOptionalSnapshot(conditions);
  const canonical: ConditionsStructure = {};
  const ages = snapshot.assigned ? canonicalConditions(snapshot.assigned.conditions) : [];

  if (ages.length > 0) canonical.assigned = { op: 'AND', conditions: ages };

  if (snapshot.optional === true) {
    canonical.optional = true;
  } else if (snapshot.optional && typeof snapshot.optional === 'object') {
    canonical.optional = {
      op: snapshot.optional.op ?? 'AND',
      conditions: canonicalConditions(snapshot.optional.conditions),
    };
  }

  return canonical;
}

export function sharedAgeAndOptional<T extends { variant: { conditions?: ConditionsStructure } }>(
  variants: T[],
): ConditionsStructure | null {
  const snapshots = variants.map((variant) => canonicalAgeAndOptional(variant.variant.conditions));
  const first = snapshots[0];
  if (!first || !hasAgeOrOptional(first)) return null;
  if (!snapshots.every((snapshot) => _isEqual(snapshot, first))) return null;
  return first;
}

export function tasksWithAgeOrOptional<
  T extends { task: { name: string }; variant: { conditions?: ConditionsStructure } },
>(variants: T[]): string[] {
  return variants.filter((variant) => hasAgeOrOptional(variant.variant.conditions)).map((variant) => variant.task.name);
}

function withAssigned(userTypes: Condition[], ages: Condition[]): ConditionsStructure['assigned'] | undefined {
  const conditions = [..._cloneDeep(userTypes), ..._cloneDeep(ages)];
  if (conditions.length === 0) return undefined;

  const isMultipleUserTypes = conditions.length > 1 && conditions.every((condition) => condition.field === 'userType');
  return { op: isMultipleUserTypes ? 'OR' : 'AND', conditions };
}

export function withAssignmentConditions<T extends { variant: { conditions?: ConditionsStructure } }>(
  variant: T,
  assignment: ConditionsStructure,
): T {
  const userTypes = assignedConditions(variant.variant.conditions).filter(
    (condition) => condition.field === 'userType',
  );
  const ages = assignedConditions(assignment).filter((condition) => isAgeField(condition.field));
  const next: ConditionsStructure = {};
  const assigned = withAssigned(userTypes, ages);

  if (assigned) next.assigned = assigned;
  if (assignment.optional !== undefined && assignment.optional !== false) {
    next.optional = _cloneDeep(assignment.optional);
  }

  return { ...variant, variant: { ...variant.variant, conditions: next } };
}

export function withoutAgeAndOptional<T extends { variant: { conditions?: ConditionsStructure } }>(variant: T): T {
  const userTypes = assignedConditions(variant.variant.conditions).filter(
    (condition) => condition.field === 'userType',
  );
  const assigned = withAssigned(userTypes, []);
  const next: ConditionsStructure = {};

  if (assigned) next.assigned = assigned;

  return { ...variant, variant: { ...variant.variant, conditions: next } };
}
