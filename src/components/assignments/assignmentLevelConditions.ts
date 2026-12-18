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

export function sharedAgeAndOptional<T extends { variant: { conditions?: ConditionsStructure } }>(
  variants: T[],
): ConditionsStructure | null {
  const snapshots = variants.map((variant) => ageAndOptionalSnapshot(variant.variant.conditions));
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
