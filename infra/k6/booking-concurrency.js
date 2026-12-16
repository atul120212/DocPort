import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const successCount = new Counter('booking_hold_success');
const conflictCount = new Counter('booking_hold_conflict');

export const options = {
  scenarios: {
    race_for_single_slot: {
      executor: 'per-vu-iterations',
      vus: 200,
      iterations: 1,
      maxDuration: '30s',
    },
  },
  thresholds: {
    booking_hold_success: ['count==1'],
    booking_hold_conflict: ['count==199'],
  },
};

const API_BASE = __ENV.API_URL || 'http://localhost:4000/api/v1';
const DOCTOR_CLINIC_ID = __ENV.DOCTOR_CLINIC_ID;
const SLOT_START_UTC = __ENV.SLOT_START_UTC;

export default function () {
  const payload = JSON.stringify({
    doctorClinicId: DOCTOR_CLINIC_ID,
    slotStartUtc: SLOT_START_UTC,
    turnstileToken: 'mock-turnstile-ok',
    source: 'web',
  });

  const res = http.post(`${API_BASE}/appointments/hold`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': `10.10.${Math.floor(__VU / 250)}.${(__VU % 250) + 1}`,
    },
  });

  if (res.status === 201) successCount.add(1);
  if (res.status === 409) conflictCount.add(1);

  check(res, {
    'either 201 or 409': (r) => r.status === 201 || r.status === 409,
  });
}
