# Data Processing Requirement 5.2 - Mock and Load Test Guide

This guide demonstrates requirement 5.2:
- Store incoming sensor data in a cloud database.
- Support at least 1,000 operations per second.
- Support at least 50 concurrent users.

## What this project already provides

The ingest endpoint is:
- POST /api/iot/ingest

The endpoint writes to DynamoDB via the sensor service save method.

## Files added for this test

- perf/k6-iot-ingest-5-2.js: k6 scenario configured for 1,000 req/s and 50+ concurrent VUs.
- perf/run-5-2-loadtest.ps1: PowerShell runner that saves a summary JSON.

## Prerequisites

1. Backend is running and connected to DynamoDB.
2. Ingest endpoint is reachable from your machine.
3. k6 is installed.

Install k6 on Windows:

```powershell
winget install k6.k6
```

## Quick run (default target: localhost)

```powershell
./perf/run-5-2-loadtest.ps1
```

## Run with custom API URL

```powershell
./perf/run-5-2-loadtest.ps1 -BaseUrl "https://your-api-domain" -Rate 1000 -Duration "5m"
```

## Expected pass criteria for requirement 5.2

1. Throughput is around or above 1,000 req/s for the full test duration.
2. At least 50 virtual users are active (preAllocatedVUs=50).
3. Error rate remains below 1%.
4. DynamoDB throttling is near zero during the run.
5. New records are visible in the SensorData table.

## Evidence to collect for report submission

1. k6 console summary.
2. JSON summary file generated in perf/summary-5-2-*.json.
3. CloudWatch metrics for DynamoDB:
   - ThrottledRequests
   - SuccessfulRequestLatency
   - ConsumedWriteCapacityUnits
4. Sample records in SensorData table during test window.

## Suggested test flow

1. Start with 200 req/s for 1 minute.
2. Increase to 500 req/s for 2 minutes.
3. Increase to 800 req/s for 3 minutes.
4. Run final validation at 1,000 req/s for 5 minutes.

Example manual command:

```powershell
k6 run -e BASE_URL=http://localhost:3001 -e RATE=1000 -e DURATION=5m --summary-export perf/summary-5-2.json perf/k6-iot-ingest-5-2.js
```
