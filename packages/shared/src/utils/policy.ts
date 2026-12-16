import {
  ALLOWED_APPOINTMENT_TRANSITIONS,
  AppointmentStatus,
  DEFAULT_POLICY,
} from '../constants/domain';

export interface PolicySnapshot {
  cancelWindowMinutes: number;
  rescheduleWindowMinutes: number;
  maxReschedules: number;
  advanceDays: number;
  minNoticeMinutes: number;
  holdTtlMinutes: number;
}

export function buildPolicySnapshot(overrides?: Partial<PolicySnapshot>): PolicySnapshot {
  return {
    cancelWindowMinutes: overrides?.cancelWindowMinutes ?? DEFAULT_POLICY.cancelWindowMinutes,
    rescheduleWindowMinutes:
      overrides?.rescheduleWindowMinutes ?? DEFAULT_POLICY.rescheduleWindowMinutes,
    maxReschedules: overrides?.maxReschedules ?? DEFAULT_POLICY.maxReschedules,
    advanceDays: overrides?.advanceDays ?? DEFAULT_POLICY.defaultAdvanceDays,
    minNoticeMinutes: overrides?.minNoticeMinutes ?? DEFAULT_POLICY.defaultMinNoticeMinutes,
    holdTtlMinutes: overrides?.holdTtlMinutes ?? DEFAULT_POLICY.holdTtlMinutes,
  };
}

export function canTransitionAppointmentStatus(
  from: AppointmentStatus,
  to: AppointmentStatus,
): boolean {
  return ALLOWED_APPOINTMENT_TRANSITIONS[from].includes(to);
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  reason?: string;
}

export function evaluatePatientCancelPolicy(params: {
  status: AppointmentStatus;
  slotStartUtc: Date;
  nowUtc: Date;
  policy: PolicySnapshot;
}): PolicyEvaluationResult {
  if (!['HELD', 'PENDING_DOCTOR_ACCEPT', 'CONFIRMED'].includes(params.status)) {
    return { allowed: false, reason: 'APPOINTMENT_STATUS_NOT_CANCELLABLE' };
  }
  if (params.status === 'HELD') {
    return { allowed: true };
  }
  const minutesUntilSlot = (params.slotStartUtc.getTime() - params.nowUtc.getTime()) / 60000;
  if (minutesUntilSlot < params.policy.cancelWindowMinutes) {
    return { allowed: false, reason: 'CANCEL_WINDOW_PASSED' };
  }
  return { allowed: true };
}

export function evaluatePatientReschedulePolicy(params: {
  status: AppointmentStatus;
  slotStartUtc: Date;
  nowUtc: Date;
  rescheduleCount: number;
  policy: PolicySnapshot;
}): PolicyEvaluationResult {
  if (params.status !== 'CONFIRMED') {
    return { allowed: false, reason: 'ONLY_CONFIRMED_CAN_RESCHEDULE' };
  }
  if (params.rescheduleCount >= params.policy.maxReschedules) {
    return { allowed: false, reason: 'MAX_RESCHEDULES_REACHED' };
  }
  const minutesUntilSlot = (params.slotStartUtc.getTime() - params.nowUtc.getTime()) / 60000;
  if (minutesUntilSlot < params.policy.rescheduleWindowMinutes) {
    return { allowed: false, reason: 'RESCHEDULE_WINDOW_PASSED' };
  }
  return { allowed: true };
}
