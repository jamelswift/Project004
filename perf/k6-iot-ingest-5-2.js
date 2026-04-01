import http from "k6/http";
import { check } from "k6";

// Usage examples:
// k6 run -e BASE_URL=http://localhost:3001 -e RATE=1000 -e DURATION=5m perf/k6-iot-ingest-5-2.js
// k6 run -e BASE_URL=https://api.example.com -e RATE=1000 -e DURATION=5m --summary-export perf/summary-5-2.json perf/k6-iot-ingest-5-2.js

const RATE = Number(__ENV.RATE || 1000);
const DURATION = __ENV.DURATION || "5m";
const BASE_URL = __ENV.BASE_URL || "http://localhost:3001";
const PRE_ALLOCATED_VUS = Number(__ENV.PRE_ALLOCATED_VUS || 100);
const MAX_VUS = Number(__ENV.MAX_VUS || 1200);
const REQUEST_TIMEOUT = __ENV.REQUEST_TIMEOUT || "30s";
const LATENCY_P95_MS = Number(__ENV.LATENCY_P95_MS || 500);
const ENFORCE_P95 = (__ENV.ENFORCE_P95 || "false").toLowerCase() === "true";

const thresholds = {
  // Requirement 5.2 core checks.
  http_req_failed: ["rate<0.01"],
  http_reqs: [`rate>=${RATE}`],
  vus_max: ["value>=50"],
};

if (ENFORCE_P95) {
  // Optional SLO gate; disabled by default because requirement 5.2 does not mandate latency.
  thresholds.http_req_duration = [`p(95)<${LATENCY_P95_MS}`];
}

export const options = {
  scenarios: {
    ingest_5_2: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: DURATION,
      // Override via env vars so wrapper flags control concurrency.
      preAllocatedVUs: PRE_ALLOCATED_VUS,
      maxVUs: MAX_VUS,
    },
  },
  thresholds,
};

export default function () {
  // Spread requests across many device IDs to avoid hot partitions in DynamoDB.
  const index = (__ITER % 500) + 1;
  const now = new Date().toISOString();

  const payload = JSON.stringify({
    deviceId: `GW-${index}`,
    timestamp: now,
    mac: `AA:BB:CC:DD:EE:${String(index % 100).padStart(2, "0")}`,
    soil: Math.floor(Math.random() * 101),
    rssi: -40 - (index % 40),
    wifiStrength: 60 + (index % 40),
  });

  const response = http.post(`${BASE_URL}/api/iot/ingest`, payload, {
    timeout: REQUEST_TIMEOUT,
    headers: {
      "Content-Type": "application/json",
    },
  });

  check(response, {
    "status is 200 or 202": (r) => r.status === 200 || r.status === 202,
    "success is true": (r) => {
      try {
        const body = JSON.parse(r.body || "{}");
        return body.success === true;
      } catch {
        return false;
      }
    },
  });
}
