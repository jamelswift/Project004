/**
 * Sensor Service
 * จัดการข้อมูล Sensor จาก DynamoDB
 */

import { QueryCommand, ScanCommand, PutCommand, BatchWriteCommand } from "@aws-sdk/lib-dynamodb";
import { dynamoDb } from "../aws/dynamodb.js";
import { thresholdService } from "./threshold.service.js";
import { sendAlertEmail } from "./email.service.js";

// Type Definitions
interface SensorData {
  sensorId: string;  // Primary key for DynamoDB
  deviceId: string;
  timestamp: string;  // ISO string format
  temperature?: number;
  humidity?: number;
  value?: number;
  unit?: string;
  status?: string;
  [key: string]: any;
}

interface QueryResponse {
  Items?: SensorData[];
  Count?: number;
  LastEvaluatedKey?: any;
}

const SENSOR_DATA_TABLE = process.env.DYNAMODB_SENSOR_DATA_TABLE || "SensorData";

// Queue configuration for high-throughput ingest (Requirement 5.2)
const SENSOR_WRITE_BATCH_SIZE = 25; // DynamoDB batch limit
const FLUSH_INTERVAL_MS = 75; // Flush every 75ms
const BUFFER_MAX = 300000; // Max items in memory before dropping new requests
const MAX_PARALLEL_BATCH_WRITES = Number(process.env.SENSOR_WRITE_CONCURRENCY || 6);
const ENABLE_FLUSH_DEBUG_LOGS = process.env.SENSOR_FLUSH_DEBUG === "true";
const MAX_BATCH_RETRIES = 3;
const BASE_THROTTLE_COOLDOWN_MS = Number(process.env.SENSOR_THROTTLE_COOLDOWN_MS || 400);

export class SensorService {
  private writeQueue: SensorData[] = [];
  private activeFlushWorkers = 0;
  private flushTimer: NodeJS.Timeout | null = null;
  private throttlePauseUntil = 0;

  constructor() {
    // Start periodic flush worker
    this.scheduleFlush();
  }

  /**
   * Enqueue sensor data for batched write (non-blocking)
   * Returns immediately, data will be written asynchronously
   */
  enqueueSensorData(sensorData: SensorData): { queued: boolean; queueSize: number } {
    if (this.writeQueue.length >= BUFFER_MAX) {
      console.warn('[Sensor Queue] Buffer full, dropping request');
      return { queued: false, queueSize: this.writeQueue.length };
    }

    this.writeQueue.push(sensorData);
    
    // Trigger flush eagerly when a full DynamoDB batch is available.
    if (this.writeQueue.length >= SENSOR_WRITE_BATCH_SIZE) {
      this.startFlushWorkers();
    }

    return { queued: true, queueSize: this.writeQueue.length };
  }

  /**
   * Start as many flush workers as capacity allows.
   */
  private startFlushWorkers(): void {
    while (
      this.activeFlushWorkers < MAX_PARALLEL_BATCH_WRITES &&
      this.writeQueue.length > 0
    ) {
      this.activeFlushWorkers += 1;
      this.flushWriteQueueWorker()
        .catch(err => console.error('[Flush Worker Error]', err))
        .finally(() => {
          this.activeFlushWorkers -= 1;
          if (this.writeQueue.length > 0) {
            this.startFlushWorkers();
          }
        });
    }
  }

  private async flushWriteQueueWorker(): Promise<void> {
    while (this.writeQueue.length > 0) {
      await this.waitForThrottlePause();

      const batch = this.writeQueue.splice(0, SENSOR_WRITE_BATCH_SIZE);
      if (batch.length === 0) {
        return;
      }

      const success = await this.writeBatchWithRetry(batch);
      if (!success) {
        // Put failed batch back at end and let cooldown/timer smooth retries.
        this.writeQueue.push(...batch);
        return;
      }
    }
  }

  private async writeBatchWithRetry(batch: SensorData[]): Promise<boolean> {
    let pendingBatch = batch;

    for (let attempt = 1; attempt <= MAX_BATCH_RETRIES; attempt += 1) {
      const dedupedBatch = this.dedupeByPrimaryKey(pendingBatch);

      if (dedupedBatch.length === 0) {
        return true;
      }

      const requestItems = dedupedBatch.map(item => ({
        PutRequest: { Item: item },
      }));

      try {
        const response = await dynamoDb.send(
          new BatchWriteCommand({
            RequestItems: {
              [SENSOR_DATA_TABLE]: requestItems,
            },
          })
        );

        const unprocessed = response.UnprocessedItems?.[SENSOR_DATA_TABLE] || [];
        if (unprocessed.length === 0) {
          if (ENABLE_FLUSH_DEBUG_LOGS) {
            console.log(`[Sensor Flush] Wrote ${dedupedBatch.length} items`);
          }
          return true;
        }

        pendingBatch = unprocessed
          .map(item => item.PutRequest?.Item as SensorData)
          .filter(Boolean);

        this.pauseForThrottle(attempt);
        await this.sleep(BASE_THROTTLE_COOLDOWN_MS * attempt);
      } catch (error) {
        const maybeThrottle = this.isThrottleError(error);
        if (maybeThrottle) {
          this.pauseForThrottle(attempt);
        }

        if (attempt === MAX_BATCH_RETRIES) {
          console.error('[Sensor Flush Error]', error);
          return false;
        }
        await this.sleep((maybeThrottle ? BASE_THROTTLE_COOLDOWN_MS : 100) * attempt);
      }
    }

    return false;
  }

  private pauseForThrottle(attempt: number): void {
    const jitter = Math.floor(Math.random() * 100);
    const pauseMs = BASE_THROTTLE_COOLDOWN_MS * attempt + jitter;
    const nextAllowed = Date.now() + pauseMs;
    if (nextAllowed > this.throttlePauseUntil) {
      this.throttlePauseUntil = nextAllowed;
    }
  }

  private async waitForThrottlePause(): Promise<void> {
    const waitMs = this.throttlePauseUntil - Date.now();
    if (waitMs > 0) {
      await this.sleep(waitMs);
    }
  }

  private isThrottleError(error: any): boolean {
    return error?.name === 'ProvisionedThroughputExceededException';
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // BatchWrite rejects duplicate keys in a single request, so keep only the latest item per key.
  private dedupeByPrimaryKey(items: SensorData[]): SensorData[] {
    const byKey = new Map<string, SensorData>();

    for (const item of items) {
      const key = `${String(item.sensorId || '')}#${String(item.timestamp || '')}`;
      byKey.set(key, item);
    }

    return Array.from(byKey.values());
  }

  /**
   * Schedule periodic flush of write queue
   */
  private scheduleFlush(): void {
    this.flushTimer = setInterval(() => {
      if (this.writeQueue.length > 0) {
        this.startFlushWorkers();
      }
    }, FLUSH_INTERVAL_MS);
  }

  /**
   * ดึงข้อมูล Sensor ตาม deviceId
   * @param deviceId - รหัสอุปกรณ์ เช่น ESP32_001
   * @param limit - จำนวนข้อมูลที่ต้องการ (default: 20)
   */
  async getSensorData(deviceId: string, limit: number = 20): Promise<SensorData[]> {
    try {
      if (!deviceId) {
        throw new Error("deviceId is required");
      }

      const command = new QueryCommand({
        TableName: SENSOR_DATA_TABLE,
        KeyConditionExpression: "deviceId = :deviceId",
        ExpressionAttributeValues: {
          ":deviceId": deviceId,
        },
        ScanIndexForward: false, // เรียงจากใหม่ไปเก่า (timestamp ล่าสุดก่อน)
        Limit: limit,
      });

      const response = (await dynamoDb.send(command)) as QueryResponse;
      return response.Items || [];
    } catch (error) {
      console.error("[DynamoDB Error] getSensorData:", error);
      throw error;
    }
  }

  /**
   * ดึงข้อมูล Sensor ทั้งหมด (ล่าสุด)
   * @param limit - จำนวนข้อมูล
   */
  async getAllSensorData(limit: number = 50): Promise<SensorData[]> {
    try {
      const command = new ScanCommand({
        TableName: SENSOR_DATA_TABLE,
        Limit: limit,
      });

      const response = (await dynamoDb.send(command)) as QueryResponse;
      return response.Items || [];
    } catch (error) {
      console.error("[DynamoDB Error] getAllSensorData:", error);
      throw error;
    }
  }

  /**
   * ดึงข้อมูล Sensor ตามช่วงเวลา
   * @param deviceId - รหัสอุปกรณ์
   * @param startTime - Unix timestamp (milliseconds)
   * @param endTime - Unix timestamp (milliseconds)
   */
  async getSensorDataByTimeRange(
    deviceId: string,
    startTime: number,
    endTime: number
  ): Promise<SensorData[]> {
    try {
      if (!deviceId || !startTime || !endTime) {
        throw new Error("deviceId, startTime, and endTime are required");
      }

      if (startTime > endTime) {
        throw new Error("startTime must be less than endTime");
      }

      const command = new QueryCommand({
        TableName: SENSOR_DATA_TABLE,
        KeyConditionExpression: "deviceId = :deviceId AND #ts BETWEEN :start AND :end",
        ExpressionAttributeNames: {
          "#ts": "timestamp",
        },
        ExpressionAttributeValues: {
          ":deviceId": deviceId,
          ":start": startTime,
          ":end": endTime,
        },
        ScanIndexForward: false,
      });

      const response = (await dynamoDb.send(command)) as QueryResponse;
      return response.Items || [];
    } catch (error) {
      console.error("[DynamoDB Error] getSensorDataByTimeRange:", error);
      throw error;
    }
  }

  /**
   * ดึงจำนวนข้อมูล Sensor ทั้งหมด
   * @param deviceId - รหัสอุปกรณ์
   */
  async getSensorCount(deviceId: string): Promise<number> {
    try {
      if (!deviceId) {
        throw new Error("deviceId is required");
      }

      const command = new QueryCommand({
        TableName: SENSOR_DATA_TABLE,
        KeyConditionExpression: "deviceId = :deviceId",
        ExpressionAttributeValues: {
          ":deviceId": deviceId,
        },
        Select: "COUNT",
      });

      const response = (await dynamoDb.send(command)) as any;
      return response.Count || 0;
    } catch (error) {
      console.error("[DynamoDB Error] getSensorCount:", error);
      throw error;
    }
  }

  /**
   * บันทึกข้อมูล Sensor และตรวจสอบค่าขีดจำกัด (Post-processing)
   * @param sensorData - ข้อมูลเซ็นเซอร์ที่จะบันทึก
   */
  async saveSensorData(sensorData: SensorData): Promise<{ saved: boolean; alerts?: any[] }> {
    try {
      // บันทึกข้อมูล
      const command = new PutCommand({
        TableName: SENSOR_DATA_TABLE,
        Item: sensorData,
      });
      await dynamoDb.send(command);

      // ตรวจสอบ thresholds สำหรับแต่ละประเภทเซ็นเซอร์
      const alerts: any[] = [];
      const sensorTypes = ["temperature", "humidity", "light", "pm25", "rain"];

      for (const sensorType of sensorTypes) {
        const value = sensorData[sensorType];
        if (value !== undefined && value !== null) {
          const result = await thresholdService.checkThresholds(
            sensorData.deviceId,
            sensorType,
            value
          );

          if (result.violated && result.threshold && result.type) {
            // สร้างข้อความแจ้งเตือน
            const message = thresholdService.generateThresholdMessage(
              sensorData.deviceId,
              sensorType,
              value,
              result.type === "max" ? result.threshold.maxValue! : result.threshold.minValue!,
              result.type
            );

            // กำหนดระดับความรุนแรง
            const severity = thresholdService.determineSeverity(
              value,
              result.type === "max" ? result.threshold.maxValue! : result.threshold.minValue!,
              result.type
            );

            // สร้าง notification
            const alert = await thresholdService.createNotification({
              deviceId: sensorData.deviceId,
              sensorType,
              currentValue: value,
              thresholdValue: result.type === "max" ? result.threshold.maxValue! : result.threshold.minValue!,
              thresholdType: result.type,
              message,
              severity,
            });

            alerts.push(alert);

            // ส่งอีเมลแจ้งเตือนถ้าเปิดใช้งาน
            if (result.threshold.notifyEmail) {
              try {
                await sendAlertEmail(
                  process.env.ADMIN_EMAIL || "admin@iot-system.com",
                  `⚠️ แจ้งเตือนค่าเซ็นเซอร์เกินขีดจำกัด - ${sensorData.deviceId}`,
                  message
                );
              } catch (emailError) {
                console.error("Failed to send email notification:", emailError);
              }
            }

            console.log(`[Threshold Alert] ${message}`);
          }
        }
      }

      return { saved: true, alerts: alerts.length > 0 ? alerts : undefined };
    } catch (error) {
      console.error("[DynamoDB Error] saveSensorData:", error);
      throw error;
    }
  }

  /**
   * Async post-processing of sensor data (threshold check + email alerts)
   * Called separately from main ingest path
   */
  async processThresholdAlerts(sensorData: SensorData): Promise<any[]> {
    try {
      const alerts: any[] = [];
      const sensorTypes = ["temperature", "humidity", "light", "pm25", "rain"];

      for (const sensorType of sensorTypes) {
        const value = sensorData[sensorType];
        if (value !== undefined && value !== null) {
          const result = await thresholdService.checkThresholds(
            sensorData.deviceId,
            sensorType,
            value
          );

          if (result.violated && result.threshold && result.type) {
            const message = thresholdService.generateThresholdMessage(
              sensorData.deviceId,
              sensorType,
              value,
              result.type === "max" ? result.threshold.maxValue! : result.threshold.minValue!,
              result.type
            );

            const severity = thresholdService.determineSeverity(
              value,
              result.type === "max" ? result.threshold.maxValue! : result.threshold.minValue!,
              result.type
            );

            const alert = await thresholdService.createNotification({
              deviceId: sensorData.deviceId,
              sensorType,
              currentValue: value,
              thresholdValue: result.type === "max" ? result.threshold.maxValue! : result.threshold.minValue!,
              thresholdType: result.type,
              message,
              severity,
            });

            alerts.push(alert);

            if (result.threshold.notifyEmail) {
              try {
                await sendAlertEmail(
                  process.env.ADMIN_EMAIL || "admin@iot-system.com",
                  `⚠️ แจ้งเตือนค่าเซ็นเซอร์เกินขีดจำกัด - ${sensorData.deviceId}`,
                  message
                );
              } catch (emailError) {
                console.error("[Email Error]", emailError);
              }
            }

            console.log(`[Threshold Alert] ${message}`);
          }
        }
      }

      return alerts;
    } catch (error) {
      console.error("[Threshold Processing Error]", error);
      return [];
    }
  }
}

export default new SensorService();
