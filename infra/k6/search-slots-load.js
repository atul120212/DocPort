import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 100 },
    { duration: '30s', target: 500 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const API_BASE = __ENV.API_URL || 'http://localhost:4000/api/v1';

export default function () {
  const searchRes = http.get(`${API_BASE}/search?q=fever&area=ramghat-road`);
  check(searchRes, { 'search 200': (r) => r.status === 200 });
  sleep(0.5);
}
