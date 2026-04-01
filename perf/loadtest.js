import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    test_1000_rps: {
      executor: 'constant-arrival-rate',
      rate: 1000,
      timeUnit: '1s',
      duration: '5m',
      preAllocatedVUs: 100,
      maxVUs: 1000,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  const payload = JSON.stringify({
    deviceId: 'esp32-001',
    temp: Math.random() * 30,
    hum: Math.random() * 100,
    timestamp: Date.now(),
  });

  const res = http.post(
    'https://project004-backend2.onrender.com/api/iot/ingest',
    payload,
    { headers: { 'Content-Type': 'application/json' } }
  );

  check(res, {
    'status ok': (r) => r.status === 200 || r.status === 202,
  });
}
