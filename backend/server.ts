import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { recordHistory, readHistory } from './services/gateway-history.js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// ES module dirname equivalent
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// CRITICAL: Load environment variables BEFORE importing auth.js
// auth.js needs JWT_SECRET from .env to be available
const envCandidates = [
  path.join(__dirname, '.env'),
  path.join(__dirname, '..', '.env'),
  path.join(process.cwd(), '.env'),
  path.join(process.cwd(), 'backend', '.env'),
];

let envLoadedFrom: string | null = null;
for (const candidate of envCandidates) {
  const envResult = dotenv.config({ path: candidate });
  if (!envResult.error) {
    envLoadedFrom = candidate;
    break;
  }
}

if (envLoadedFrom) {
  console.log('[ENV] ✅ [OK] Loaded .env from:', envLoadedFrom);
  console.log('[ENV] JWT_SECRET length:', process.env.JWT_SECRET?.length || 0);
} else {
  console.warn('[ENV] ⚠️ .env file not found in known locations. Using platform environment variables only.');
}

import cookieParser from 'cookie-parser';
import sensorService from './services/sensor.service.js';
import deviceService from './services/device.service.js';
import { PutCommand, QueryCommand, ScanCommand, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { dynamoDb } from './aws/dynamodb.js';
import { randomUUID } from 'crypto';
import { hashPassword, verifyPassword, generateAccessToken, generateRefreshToken, authenticate, AuthRequest, verifyRefreshToken, ACCESS_TOKEN_TTL_MS, REFRESH_TOKEN_TTL_MS } from './middleware/auth.js';
import { sendWelcomeEmail, logNotification, sendPasswordResetEmail, sendAlertEmail } from './services/email.service.js';
import { IoTDataPlaneClient, PublishCommand } from '@aws-sdk/client-iot-data-plane';
import { publishToTopic, updateThingShadow } from './services/iot.service.js';
import { DeviceAccessService, DeviceRole } from './services/device-access.service.js';
import mqtt from 'mqtt';
import { createServer, Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';

// Type Definitions
interface Device {
  deviceId: string;
  name: string;
  type: string;
  status: string;
  location?: string;
  lastUpdate: string;
  value?: number;
  unit?: string;
}

interface Sensor {
  sensorId: string;
  name: string;
  type: string;
  temperature?: number;
  humidity?: number;
  illuminance?: number;
  moisture?: number;
  unit?: string;
  timestamp: string;
  isActive?: boolean;
  location: string;
  value?: number;
  rawValue?: number | string;
  lastUpdate?: string;
  status?: string;
}

interface Database {
  devices: Device[];
  sensors: Sensor[];
  notifications: any[];
  notificationPreferences: Record<string, { emailEnabled: boolean; pushEnabled: boolean; updatedAt: string }>;
}

interface APIResponse<T> {
  success: boolean;
  error?: string;
  message?: string;
  data?: T;
  count?: number;
}

const app: Express = express();
const PORT = parseInt(process.env.PORT || '3001', 10);
const serverStartTime = Date.now(); // Track server startup time for uptime calculation

const defaultFrontendOrigins = 'http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001,https://project004-frontend.onrender.com';
const allowedOrigins = Array.from(new Set([
  process.env.RENDER_EXTERNAL_URL,
  process.env.FRONTEND_ORIGIN,
  process.env.FRONTEND_URL,
  defaultFrontendOrigins,
]
  .filter(Boolean)
  .flatMap((value) => (value as string).split(','))
  .map((origin) => origin.trim())
  .filter(Boolean)));
const allowedOriginSet = new Set(allowedOrigins.map((origin) => origin.replace(/\/+$/, '').toLowerCase()));
const allowedRenderOriginPatterns = [
  /^https:\/\/project004-frontend(?:-[a-z0-9-]+)?\.onrender\.com$/i,
  /^https:\/\/project004-backend2(?:-[a-z0-9-]+)?\.onrender\.com$/i,
];

const normalizeOrigin = (origin: string) => origin.trim().replace(/\/+$/, '').toLowerCase();

const isOriginAllowed = (origin?: string | null): boolean => {
  if (!origin) return true;
  if (!isProduction) return true;

  const normalized = normalizeOrigin(origin);
  if (allowedOriginSet.has(normalized)) return true;

  return allowedRenderOriginPatterns.some((pattern) => pattern.test(normalized));
};

const isProduction = process.env.NODE_ENV === 'production';
const renderForwardEnabled = process.env.ENABLE_RENDER_FORWARD === 'true';
const renderForwardUrl = String(process.env.RENDER_FORWARD_URL || '').trim();
const accessTokenCookie = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' as const : 'lax' as const,
  maxAge: ACCESS_TOKEN_TTL_MS,
  path: '/',
};

const refreshTokenCookie = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' as const : 'lax' as const,
  maxAge: REFRESH_TOKEN_TTL_MS,
  path: '/',
};

const loginAttempts: Record<string, { count: number; firstAttempt: number }> = {};

const DEFAULT_ADMIN_EMAIL = process.env.DEFAULT_ADMIN_EMAIL || 'admin@wsn.com';
const DEFAULT_ADMIN_PASSWORD = process.env.DEFAULT_ADMIN_PASSWORD || 'password123';
const DEFAULT_ADMIN_NAME = process.env.DEFAULT_ADMIN_NAME || 'Admin';

// In-memory mock users store (fallback when no AWS credentials)
const mockUsers = new Map<string, any>();

async function ensureDefaultAdmin() {
  if (process.env.DEFAULT_ADMIN_SEED === 'false') return;
  if (isProduction && process.env.DEFAULT_ADMIN_SEED !== 'true') {
    return;
  }

  const normalizedEmail = DEFAULT_ADMIN_EMAIL.toLowerCase().trim();

  // If AWS credentials not configured, create mock admin user
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
    const userId = randomUUID();
    const passwordHash = await hashPassword(DEFAULT_ADMIN_PASSWORD);
    const createdAt = new Date().toISOString();
    
    mockUsers.set(normalizedEmail, {
      userId,
      email: normalizedEmail,
      name: DEFAULT_ADMIN_NAME,
      role: 'admin',
      passwordHash,
      createdAt,
      updatedAt: createdAt,
    });
    
    // Also add the demo account from UI
    const demoEmail = '66030281@kmitl.ac.th';
    const demoPassword = '123456';
    const demoUserId = randomUUID();
    const demoPasswordHash = await hashPassword(demoPassword);
    
    mockUsers.set(demoEmail, {
      userId: demoUserId,
      email: demoEmail,
      name: 'Demo User',
      role: 'user',
      passwordHash: demoPasswordHash,
      createdAt,
      updatedAt: createdAt,
    });
    
    console.log('[Default Admin] Created mock users (no AWS credentials):');
    console.log(`  - Admin: ${normalizedEmail} / ${DEFAULT_ADMIN_PASSWORD}`);
    console.log(`  - Demo: ${demoEmail} / ${demoPassword}`);
    return;
  }

  // Continue with DynamoDB user creation if credentials available
  let existingUser: any = null;

  try {
    const checkParams = {
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      IndexName: 'EmailIndex',
      KeyConditionExpression: 'email = :email',
      ExpressionAttributeValues: { ':email': normalizedEmail },
      Limit: 1,
    };
    const result = await dynamoDb.send(new QueryCommand(checkParams));
    if (result.Items && result.Items.length > 0) {
      existingUser = result.Items[0];
    }
  } catch (queryError) {
    console.warn('[Default Admin] QueryCommand failed, trying ScanCommand:', queryError);
    try {
      const scanParams = {
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        FilterExpression: 'email = :email',
        ExpressionAttributeValues: { ':email': normalizedEmail },
        Limit: 1,
      };
      const scanResult = await dynamoDb.send(new ScanCommand(scanParams));
      if (scanResult.Items && scanResult.Items.length > 0) {
        existingUser = scanResult.Items[0];
      }
    } catch (scanError) {
      console.warn('[Default Admin] ScanCommand failed:', scanError);
    }
  }

  if (existingUser) {
    return;
  }

  try {
    const userId = randomUUID();
    const createdAt = new Date().toISOString();
    const passwordHash = await hashPassword(DEFAULT_ADMIN_PASSWORD);

    await dynamoDb.send(new PutCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Item: {
        userId,
        email: normalizedEmail,
        name: DEFAULT_ADMIN_NAME,
        role: 'admin',
        passwordHash,
        createdAt,
        updatedAt: createdAt,
      },
    }));

    console.log('[Default Admin] Created admin user:', normalizedEmail);
  } catch (error) {
    console.error('[Default Admin] Failed to create admin user:', error);
  }
}

async function isRegisteredUserEmail(email: string): Promise<boolean> {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return false;

  // Mock users are valid registered users in non-AWS/dev mode.
  if (mockUsers.has(normalizedEmail)) {
    return true;
  }

  try {
    const queryResult = await dynamoDb.send(new QueryCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      IndexName: 'EmailIndex',
      KeyConditionExpression: 'email = :email',
      ExpressionAttributeValues: {
        ':email': normalizedEmail,
      },
      Limit: 1,
    }));

    if ((queryResult.Items?.length || 0) > 0) {
      return true;
    }
  } catch (queryError) {
    // EmailIndex may be missing; fallback to a filtered scan.
    try {
      const scanResult = await dynamoDb.send(new ScanCommand({
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        FilterExpression: 'email = :email',
        ExpressionAttributeValues: {
          ':email': normalizedEmail,
        },
        Limit: 1,
      }));

      if ((scanResult.Items?.length || 0) > 0) {
        return true;
      }
    } catch (scanError) {
      console.warn('[Notifications] Failed to verify email via scan:', scanError);
    }
  }

  return false;
}

function countThaiChars(text: string): number {
  const matches = text.match(/[\u0E00-\u0E7F]/g);
  return matches ? matches.length : 0;
}

function countSuspiciousChars(text: string): number {
  const matches = text.match(/[ÃÂ�α╕Γ≡]/g);
  return matches ? matches.length : 0;
}

function repairMojibakeString(value: string, fieldKey?: string): string {
  if (!value) return value;

  const originalThai = countThaiChars(value);
  const originalSuspicious = countSuspiciousChars(value);

  // Fast path for normal strings.
  if (originalSuspicious === 0) {
    return value;
  }

  try {
    const candidate = Buffer.from(value, 'latin1').toString('utf8');
    const candidateThai = countThaiChars(candidate);
    const candidateSuspicious = countSuspiciousChars(candidate);

    // Prefer candidate only when it clearly recovers readable text.
    const candidateLooksReadableAscii = candidateSuspicious === 0 && /[A-Za-z]/.test(candidate);
    if (candidateThai >= 2 || (originalThai === 0 && candidateLooksReadableAscii)) {
      return candidate;
    }
  } catch {
    // Keep original string if conversion fails.
  }

  const unresolvedSuspicious = countSuspiciousChars(value);
  const unresolvedThai = countThaiChars(value);
  if ((fieldKey === 'error' || fieldKey === 'message') && unresolvedSuspicious >= 3 && unresolvedThai === 0) {
    return fieldKey === 'error'
      ? 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง'
      : 'ระบบแจ้งข้อความไม่สมบูรณ์ กรุณาลองใหม่อีกครั้ง';
  }

  return value;
}

function sanitizeResponseText(payload: any, fieldKey?: string): any {
  if (payload === null || payload === undefined) return payload;

  if (typeof payload === 'string') {
    return repairMojibakeString(payload, fieldKey);
  }

  if (Array.isArray(payload)) {
    return payload.map((item) => sanitizeResponseText(item, fieldKey));
  }

  if (typeof payload === 'object') {
    const out: Record<string, any> = {};
    for (const [key, value] of Object.entries(payload)) {
      out[key] = sanitizeResponseText(value, key);
    }
    return out;
  }

  return payload;
}

// ==================== AWS IoT Data Plane Setup for MQTT Publishing ====================
let iotClient: IoTDataPlaneClient | null = null;

// ==================== MQTT Client Setup for Direct Device Publishing ====================
let mqttClient: mqtt.MqttClient | null = null;
let ioServer: SocketIOServer | null = null;
const mqttFeedbackTopicFilters = (process.env.AWS_IOT_TOPIC_NODE_FEEDBACK || 'feedback,wsn/+/feedback,mac-ohmies/sensor/event')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const fs = await import('fs');
const path_module = await import('path');

function tryReadUtf8File(filePath: string): string | null {
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
  } catch {
    // Ignore and return null.
  }
  return null;
}

function loadBundledAmazonRootCA(): string | null {
  const candidates = [
    path_module.join(__dirname, 'certificates', 'AmazonRootCA1.pem'),
    path_module.join(__dirname, '..', 'certificates', 'AmazonRootCA1.pem'),
    path_module.join(process.cwd(), 'certificates', 'AmazonRootCA1.pem'),
    path_module.join(process.cwd(), 'backend', 'certificates', 'AmazonRootCA1.pem'),
  ];

  for (const filePath of candidates) {
    const content = tryReadUtf8File(filePath);
    if (content && content.includes('BEGIN CERTIFICATE')) {
      console.log(`[MQTT] Using bundled CA file: ${filePath}`);
      return content;
    }
  }

  return null;
}

function mqttTopicMatches(filter: string, topic: string) {
  const escaped = filter
    .split('/')
    .map((segment) => {
      if (segment === '+') return '[^/]+';
      if (segment === '#') return '.*';
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');

  return new RegExp(`^${escaped}$`).test(topic);
}

function isNodeFeedbackTopic(topic: string) {
  return mqttFeedbackTopicFilters.some((filter) => mqttTopicMatches(filter, topic));
}

function broadcastNodeFeedback(topic: string, payload: Record<string, any>) {
  ioServer?.emit('node-feedback', {
    topic,
    payload,
    receivedAt: new Date().toISOString(),
  });
}

async function publishCommandToDevices(topic: string, message: Record<string, any>) {
  const payload = JSON.stringify(message);
  let delivered = false;

  if (mqttClient && mqttClient.connected) {
    await new Promise<void>((resolve, reject) => {
      mqttClient!.publish(topic, payload, { qos: 1 }, (error) => {
        if (error) return reject(error);
        return resolve();
      });
    });
    delivered = true;
  }

  if (iotClient) {
    await iotClient.send(new PublishCommand({
      topic,
      payload: new TextEncoder().encode(payload),
      qos: 1,
    }));
    delivered = true;
  }

  return delivered;
}

async function initializeMqttClient() {
  try {
    const endpoint = process.env.AWS_IOT_ENDPOINT;
    
    if (!endpoint) {
      console.warn('[MQTT] Missing AWS_IOT_ENDPOINT - MQTT disabled');
      return;
    }

    let cert: string, key: string, ca: string;

    const inlineCertVars = ['AWS_IOT_CERT', 'AWS_IOT_KEY', 'AWS_IOT_CA'] as const;
    const pathCertVars = ['AWS_IOT_CERT_PATH', 'AWS_IOT_KEY_PATH', 'AWS_IOT_CA_PATH'] as const;
    const hasInlineCerts = inlineCertVars.every((name) => Boolean(process.env[name]));
    const hasPathCerts = pathCertVars.every((name) => Boolean(process.env[name]));

    // Try to load from environment variables first (for cloud deployment)
    if (hasInlineCerts) {
      console.log('[MQTT] Using certificates from environment variables');
      cert = process.env.AWS_IOT_CERT!.replace(/\\n/g, '\n');
      key = process.env.AWS_IOT_KEY!.replace(/\\n/g, '\n');
      ca = process.env.AWS_IOT_CA!.replace(/\\n/g, '\n');
    } 
    // Fallback to file paths (for local development)
    else if (hasPathCerts) {
      console.log('[MQTT] Using certificates from file paths');
      cert = fs.readFileSync(process.env.AWS_IOT_CERT_PATH!, 'utf8');
      key = fs.readFileSync(process.env.AWS_IOT_KEY_PATH!, 'utf8');
      ca = fs.readFileSync(process.env.AWS_IOT_CA_PATH!, 'utf8');
    } else {
      const missingInline = inlineCertVars.filter((name) => !process.env[name]);
      const missingPath = pathCertVars.filter((name) => !process.env[name]);
      console.warn(
        `[MQTT] No certificates available - MQTT disabled. Missing envs (inline): ${missingInline.join(', ') || 'none'}, (path): ${missingPath.join(', ') || 'none'}`
      );
      return;
    }

    // Prefer bundled AmazonRootCA1 for TLS trust to avoid issuer-chain errors from malformed env CA.
    const useBundledCaByDefault = process.env.AWS_IOT_CA_SOURCE !== 'env';
    if (useBundledCaByDefault) {
      const bundledCa = loadBundledAmazonRootCA();
      if (bundledCa) {
        ca = bundledCa;
      } else {
        console.warn('[MQTT] Bundled AmazonRootCA1.pem not found, using configured AWS_IOT_CA/AWS_IOT_CA_PATH');
      }
    }

    // Connect to AWS IoT Core via MQTT
    mqttClient = mqtt.connect(`mqtts://${endpoint}:8883`, {
      cert: cert,
      key: key,
      ca: ca,
      clientId: process.env.AWS_IOT_CLIENT_ID || `backend-server-${Date.now()}`,
      clean: false,
      keepalive: 60,
      reconnectPeriod: 2000,
    });

    mqttClient.on('connect', () => {
      console.log('[MQTT] ✅ [OK] Connected to AWS IoT Core');
      
      // Subscribe to ESP32 relay status updates and gateway sensor data
      const statusTopic = 'esp32-relay-01/state';
      const heartbeatTopic = 'esp32-relay-01/heartbeat';
      const soilMoistureTopic = 'esp32-relay-01/soil-moisture';
      const sensorDataTopic = process.env.AWS_IOT_TOPIC_SENSOR_DATA || 'esp32-relay-01/sensor/data';
      const sensorEventTopic = process.env.AWS_IOT_TOPIC_SENSOR_EVENT || 'esp32-relay-01/sensor/event';
      const topicsToSubscribe = [statusTopic, heartbeatTopic, soilMoistureTopic, sensorDataTopic, sensorEventTopic, ...mqttFeedbackTopicFilters];
      
      mqttClient!.subscribe(topicsToSubscribe, { qos: 1 }, (err) => {
        if (err) {
          console.error('[MQTT] ❌ [ERR] Subscribe error:', err);
        } else {
          console.log(`[MQTT] 📡 ✅ [OK] Subscribed to: ${topicsToSubscribe.join(', ')}`);
        }
      });
    });

    mqttClient.on('message', async (topic, message) => {
      try {
        console.log(`[MQTT] 📨 [MSG] Message from ${topic}:`, message.toString());
        
        const rawMessage = message.toString();
        let payload: Record<string, any>;

        try {
          payload = JSON.parse(rawMessage);
        } catch {
          payload = { raw: rawMessage };
        }

        if (isNodeFeedbackTopic(topic)) {
          broadcastNodeFeedback(topic, payload);
        }
        
        // Handle gateway sensor data
        const sensorDataTopics = (process.env.AWS_IOT_TOPIC_SENSOR_DATA || 'esp32-relay-01/sensor/data')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        const sensorEventTopic = process.env.AWS_IOT_TOPIC_SENSOR_EVENT || 'esp32-relay-01/sensor/event';
        const isGatewaySensorTopic = sensorDataTopics.includes(topic) || topic.endsWith('/sensor/data');

        if (isGatewaySensorTopic) {
          const enableMqttDynamoPersistence = process.env.MQTT_ENABLE_DYNAMODB_PERSISTENCE !== 'false';
          let deviceId = payload.deviceId as string | undefined;
          if (!deviceId && payload.mac) {
            try {
              const registered = await deviceRegistrationService.registerDevice({
                macAddress: payload.mac,
                ipAddress: 'mqtt',
                type: 'sensor',
              });
              deviceId = registered.deviceId;
            } catch (registerError) {
              console.warn('[MQTT] Device auto-register failed:', registerError);
            }
          }

          if (!deviceId) {
            deviceId = 'esp32-relay-01';
          }

          const timestampMs = typeof payload.timestamp === 'number'
            ? payload.timestamp
            : Date.parse(payload.timestamp || new Date().toISOString());

          // Generate sensorId from MAC address  
          const macAddress = payload.mac_address || payload.mac || deviceId;
          const sensorId = macAddress.replace(/:/g, '').toUpperCase();

          const record = {
            sensorId,  // Add sensorId for DynamoDB SensorData table
            deviceId,
            timestamp: new Date().toISOString(),  // Use server timestamp (Gateway timestamp format varies)
            mac: normalizeMac(payload.mac_address || payload.mac || null),
            temperature: payload.temperature ?? payload.temp ?? null,
            humidity: payload.humidity ?? payload.hum ?? null,
            light: payload.light_intensity ?? payload.light ?? null,
            soil: payload.soil_moisture ?? payload.soil ?? null,
            battery: payload.battery_level ?? payload.bat ?? null,
            rssi: payload.rssi ?? null,
            wifiStrength: payload.wifiStrength ?? null,
            source: 'gateway',
            createdAt: new Date().toISOString(),
          };

          const ingested = ingestGatewayReading(record);
          gatewayReadings.unshift(ingested);
          if (gatewayReadings.length > MAX_GATEWAY_READINGS) {
            gatewayReadings.length = MAX_GATEWAY_READINGS;
          }

          // Optional forwarding: disabled by default to avoid extra internal load under stress.
          if (renderForwardEnabled && renderForwardUrl) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 5000);

            fetch(renderForwardUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(record),
              signal: controller.signal,
            })
              .then((response) => {
                if (!response.ok) {
                  console.warn(`[MQTT] ⚠️ [WARN] Render forward failed: ${response.status}`);
                }
              })
              .catch((forwardError: any) => {
                const reason = forwardError?.name === 'AbortError' ? 'timeout' : forwardError?.message;
                console.warn('[MQTT] ⚠️ [WARN] Could not forward to Render:', reason);
              })
              .finally(() => {
                clearTimeout(timeout);
              });
          }

          if (enableMqttDynamoPersistence) {
            const { queued, queueSize } = sensorService.enqueueSensorData(record);
            if (!queued) {
              console.error('[MQTT] ❌ [ERR] Sensor queue full; dropping gateway sensor data');
            } else if (queueSize % 500 === 0) {
              console.warn(`[MQTT] ⚠️ [WARN] Sensor queue depth is ${queueSize}`);
            }
          } else {
            console.warn('[MQTT] DynamoDB persistence disabled by MQTT_ENABLE_DYNAMODB_PERSISTENCE=false');
          }

          try {
            const createdAt = typeof payload.created_at === 'string'
              ? payload.created_at
              : new Date().toISOString();
            const macAddress = payload.mac_address || payload.mac || deviceId;
            await dynamoDb.send(new PutCommand({
              TableName: 'sensor_log',
              Item: {
                mac_address: macAddress,
                created_at: createdAt,
                temperature: payload.temperature ?? payload.temp ?? null,
                humidity: payload.humidity ?? payload.hum ?? null,
                light_intensity: payload.light_intensity ?? payload.light ?? null,
                soil_moisture: payload.soil_moisture ?? payload.soil ?? null,
                battery_level: payload.battery_level ?? payload.bat ?? null,
                rssi: payload.rssi ?? null,
              },
            }));
            console.log('[MQTT] ✅ [OK] Saved gateway sensor data to sensor_log');
          } catch (logError: any) {
            if (logError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️ [WARN] sensor_log table not found - log not saved');
            } else {
              console.error('[MQTT] ❌ [ERR] sensor_log save error:', logError.message);
            }
          }

          if (deviceId) {
            try {
              await deviceRegistrationService.updateDeviceStatus(deviceId, 'online');
            } catch (statusError) {
              console.warn('[MQTT] Failed to update device status:', statusError);
            }
          }

          void broadcastDeviceSnapshot('mqtt-sensor');

          return;
        }

        if (topic === sensorEventTopic) {
          const deviceId = payload.deviceId || payload.mac || 'esp32-relay-01';
          const timestampMs = typeof payload.timestamp === 'number'
            ? payload.timestamp
            : Date.parse(payload.timestamp || new Date().toISOString());

          const record = {
            deviceId,
            timestamp: Number.isFinite(timestampMs) ? timestampMs : Date.now(),
            mac: payload.mac || null,
            event: payload.event || payload.type || 'event',
            message: payload.message || payload.details || null,
            source: 'gateway',
            createdAt: new Date().toISOString(),
          };

          try {
            await dynamoDb.send(new PutCommand({
              TableName: process.env.DYNAMODB_SENSOR_DATA_TABLE || 'SensorReadings',
              Item: record,
            }));
            console.log('[MQTT] ✅ [OK] Saved gateway event to DynamoDB');
          } catch (dbError: any) {
            if (dbError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️ [WARN] DynamoDB table not found - gateway event not saved');
            } else {
              console.error('[MQTT] ❌ [ERR] DynamoDB save error:', dbError.message);
            }
          }

          return;
        }

        // Handle soil moisture data
        if (topic.includes('/soil-moisture')) {
          console.log('[MQTT] 🌱 [DATA] Received soil moisture data:', payload);
          
          // Convert timestamp to ISO string if it's a number (milliseconds from ESP32)
          let timestampStr = payload.timestamp;
          if (typeof payload.timestamp === 'number') {
            timestampStr = new Date(payload.timestamp * 1000).toISOString();
          } else if (!timestampStr) {
            timestampStr = new Date().toISOString();
          }
          
          // Update in-memory sensor database
          const sensorIndex = db.sensors.findIndex(s => s.sensorId === payload.sensorId);
          if (sensorIndex !== -1) {
            db.sensors[sensorIndex] = {
              ...db.sensors[sensorIndex],
              value: payload.value,
              rawValue: payload.rawValue,
              timestamp: timestampStr,
              lastUpdate: new Date().toISOString(),
              isActive: true,
              status: "active"
            };
            console.log('[MQTT] ✅ [OK] Updated soil moisture sensor:', payload.sensorId, 'value:', payload.value);
          } else {
            // Create new sensor entry
            db.sensors.push({
              sensorId: payload.sensorId,
              name: "Soil Moisture Sensor",
              type: payload.type || "soil_moisture",
              value: payload.value,
              rawValue: payload.rawValue,
              unit: payload.unit || "%",
              status: "active",
              isActive: true,
              location: payload.location || "Garden",
              timestamp: timestampStr,
              lastUpdate: new Date().toISOString()
            });
            console.log('[MQTT] ✅ [OK] Created new soil moisture sensor:', payload.sensorId, 'value:', payload.value);
          }
          
          // Save to DynamoDB (if table exists)
          try {
            await dynamoDb.send(new PutCommand({
              TableName: process.env.DYNAMODB_SENSORS_TABLE || 'Sensors',
              Item: {
                sensorId: payload.sensorId,
                deviceId: 'esp32-relay-01',
                sensorType: payload.type || 'soil_moisture',
                value: payload.value,
                rawValue: payload.rawValue,
                unit: payload.unit || '%',
                location: payload.location || 'Garden',
                timestamp: timestampStr,
                createdAt: new Date().toISOString()
              }
            }));
            console.log('[MQTT] ✅ [OK] Saved soil moisture data to DynamoDB');
          } catch (dbError: any) {
            if (dbError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️ [WARN] DynamoDB table not found - soil moisture data not saved');
            } else {
              console.error('[MQTT] ❌ [ERR] DynamoDB save error:', dbError.message);
            }
          }
        }
        
        // Save ESP32 relay data to DynamoDB
        if (topic.includes('/state') || topic.includes('/heartbeat')) {
          // Convert timestamp to ISO string if it's a number
          let timestampStr = payload.timestamp;
          if (typeof payload.timestamp === 'number') {
            timestampStr = new Date(payload.timestamp * 1000).toISOString();
          } else if (!timestampStr) {
            timestampStr = new Date().toISOString();
          }
          
          const sensorData = {
            sensorId: `${payload.thing_name}_relay_${payload.channel1}_${payload.channel2}`,
            deviceId: payload.thing_name || 'esp32-relay-01',
            sensorType: 'relay_control',
            value: payload.channel1 || 0,
            channel1: payload.channel1 || 0,
            channel2: payload.channel2 || 0,
            timestamp: timestampStr,
            rssi: payload.rssi || null,
            createdAt: new Date().toISOString()
          };
          
          // Save to DynamoDB (if table exists)
          try {
            await dynamoDb.send(new PutCommand({
              TableName: process.env.DYNAMODB_SENSORS_TABLE || 'Sensors',
              Item: sensorData
            }));
            console.log('[MQTT] ✅ [OK] Saved relay data to DynamoDB:', sensorData.sensorId);
          } catch (dbError: any) {
            if (dbError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️ [WARN] DynamoDB table not found - data not saved (create table first)');
            } else {
              console.error('[MQTT] ❌ [ERR] DynamoDB save error:', dbError.message);
            }
          }
          
          // Update relay state from ESP32 feedback
          relayState.relay1 = sensorData.channel1 === 1 ? 'on' : 'off';
          relayState.relay2 = sensorData.channel2 === 1 ? 'on' : 'off';
          relayState.lastUpdate = new Date().toISOString();
          console.log('[MQTT] 🔄 [STATE] Updated relay state from ESP32:', relayState);
          broadcastRelayState();
        }
      } catch (error) {
        console.error('[MQTT] Message processing error:', error);
      }
    });

    mqttClient.on('reconnect', () => {
      console.log('[MQTT] Reconnecting to AWS IoT Core...');
    });

    mqttClient.on('offline', () => {
      console.warn('[MQTT] Offline - will retry');
    });

    mqttClient.on('error', (error) => {
      console.error('[MQTT] Connection error:', error);
    });

    mqttClient.on('disconnect', () => {
      console.log('[MQTT] Disconnected from AWS IoT Core');
    });

    console.log('[MQTT] Client initialized for AWS IoT Core MQTT');
  } catch (error) {
    console.error('[MQTT] Initialization error:', error);
  }
}

async function initializeIoTClient() {
  try {
    const endpoint = process.env.AWS_IOT_ENDPOINT;
    const region = process.env.AWS_IOT_REGION;

    if (!endpoint || !region) {
      console.warn('[IoT] Missing AWS IoT environment variables - IoT publishing disabled');
      return;
    }

    iotClient = new IoTDataPlaneClient({ 
      region: region,
      endpoint: `https://${endpoint}`,
    });

    console.log('[IoT] Client initialized for AWS IoT Data Plane');
  } catch (error) {
    console.error('[IoT] Initialization error:', error);
  }
}

// Initialize clients when server starts
initializeIoTClient().catch((error) => {
  console.error('[IoT] Client initialization error:', error);
});

initializeMqttClient().catch((error) => {
  console.error('[MQTT] Client initialization error:', error);
});

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) return callback(null, true);
    console.warn(`[CORS] Blocked request from origin: ${origin}`);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'device-id', 'Accept', 'Cache-Control'],
  exposedHeaders: ['Set-Cookie'],
  preflightContinue: false,
  optionsSuccessStatus: 204
}));

// Keep trailing slashes for exported page directories.
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') && req.path.endsWith('/')) {
    const query = req.url.slice(req.path.length);
    res.redirect(301, req.path.slice(0, -1) + query);
  } else {
    next();
  }
});

app.use(cookieParser());
app.use(express.json());

// Normalize garbled text in JSON responses to reduce mojibake issues across the app.
app.use((req: Request, res: Response, next: NextFunction) => {
  const originalJson = res.json.bind(res);
  res.json = ((body?: any) => originalJson(sanitizeResponseText(body))) as typeof res.json;
  next();
});

// ==================== Request Logger Middleware ====================
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  const method = req.method;
  const path = req.path;
  const query = Object.keys(req.query).length > 0 ? JSON.stringify(req.query) : '';
  
  console.log(`[API] 📥 [REQ] ${method} ${path} ${query ? '| Query: ' + query : ''}`);
  
  // Capture response end
  res.on('finish', () => {
    const duration = Date.now() - start;
    const status = res.statusCode;
    const statusTag = status >= 200 && status < 300 ? '[OK]' : status >= 400 ? '[ERR]' : '[INFO]';
    const statusEmoji = status >= 200 && status < 300 ? '✅' : status >= 400 ? '❌' : 'ℹ️';
    console.log(`[API] 📤 [RES] ${statusEmoji} ${statusTag} ${method} ${path} | Status: ${status} | Time: ${duration}ms`);
  });
  
  next();
});

// ==================== In-Memory Database ====================
const db: Database = {
  devices: [
    {
      deviceId: "LIGHT_001",
      name: "α╕½α╕Ñα╕¡α╕öα╣äα╕ƒα╕½α╣ëα╕¡α╕çα╕Öα╕▒α╣êα╕çα╣Çα╕Ñα╣êα╕Ö",
      type: "light",
      status: "off",
      lastUpdate: new Date().toISOString(),
      location: "Living Room",
      value: 0,
    },
    {
      deviceId: "LIGHT_002",
      name: "α╕½α╕Ñα╕¡α╕öα╣äα╕ƒα╕½α╣ëα╕¡α╕çα╕Öα╕¡α╕Ö",
      type: "light",
      status: "off",
      lastUpdate: new Date().toISOString(),
      location: "Bedroom",
      value: 0,
    },
    {
      deviceId: "ESP32_001",
      name: "α╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕¡α╕╕α╕ôα╕½α╕áα╕╣α╕íα╕┤",
      type: "sensor",
      status: "on",
      lastUpdate: new Date().toISOString(),
      location: "Living Room",
      value: 25.5,
      unit: "┬░C",
    },
    {
      deviceId: "ESP32_002",
      name: "α╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Ö",
      type: "sensor",
      status: "on",
      lastUpdate: new Date().toISOString(),
      location: "Bedroom",
      value: 65,
      unit: "%",
    },
  ],
  sensors: [
    {
      sensorId: "SENSOR_001",
      name: "α╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕¡α╕╕α╕ôα╕½α╕áα╕╣α╕íα╕┤α╣üα╕Ñα╕░α╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╕¡α╕▓α╕üα╕▓α╕¿",
      type: "temperature_humidity",
      temperature: 28.5,
      humidity: 65,
      unit: "┬░C, %",
      timestamp: new Date().toISOString(),
      isActive: true,
      location: "α╕½α╣ëα╕¡α╕çα╕Öα╕▒α╣êα╕çα╣Çα╕Ñα╣êα╕Ö",
    },
    {
      sensorId: "SENSOR_002",
      name: "α╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕ºα╕▒α╕öα╕äα╕ºα╕▓α╕íα╣Çα╕éα╣ëα╕íα╣üα╕¬α╕ç",
      type: "light",
      illuminance: 450,
      unit: "lux",
      timestamp: new Date().toISOString(),
      isActive: true,
      location: "α╕½α╣ëα╕¡α╕çα╕Öα╕▒α╣êα╕çα╣Çα╕Ñα╣êα╕Ö",
    },
    {
      sensorId: "SOIL_MOISTURE_001",
      name: "α╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕ºα╕▒α╕öα╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╣âα╕Öα╕öα╕┤α╕Ö",
      type: "soil_moisture",
      value: 55,
      moisture: 55,
      unit: "%",
      timestamp: new Date().toISOString(),
      isActive: true,
      location: "α╕¬α╕ºα╕Ö",
      status: "active"
    },
  ],
  notifications: [],
  notificationPreferences: {},
};

const MAX_GATEWAY_READINGS = 200;
const gatewayReadings: Array<Record<string, any>> = [];

const MAX_GATEWAY_DEVICE_SLOTS = 5;
const GATEWAY_LIVE_WINDOW_MS = 45 * 1000;
const GATEWAY_ONLINE_WINDOW_MS = 45 * 1000;
const GATEWAY_NODE_SLOT_MAP = process.env.GATEWAY_NODE_SLOT_MAP || '';

const gatewayMacSlotMap = new Map<string, number>();
const gatewaySlotMacMap = new Map<number, string>();

function normalizeMac(mac: unknown): string {
  if (typeof mac !== 'string') return '';
  const clean = mac.trim().toUpperCase().replace(/-/g, ':');
  return clean;
}

function initStaticGatewaySlots() {
  if (!GATEWAY_NODE_SLOT_MAP) return;

  const entries = GATEWAY_NODE_SLOT_MAP.split(',').map((s) => s.trim()).filter(Boolean);
  for (const entry of entries) {
    const match = entry.match(/(.*):(\d+)$/);
    if (!match) continue;
    const mac = normalizeMac(match[1]);
    const slot = Number.parseInt(match[2], 10);
    if (!mac || slot < 1 || slot > MAX_GATEWAY_DEVICE_SLOTS) continue;
    if (!gatewaySlotMacMap.has(slot)) {
      gatewayMacSlotMap.set(mac, slot);
      gatewaySlotMacMap.set(slot, mac);
    }
  }
}

function getOrAssignGatewaySlot(rawMac: unknown): number | null {
  const mac = normalizeMac(rawMac);
  if (!mac) return null;

  const existing = gatewayMacSlotMap.get(mac);
  if (existing) return existing;

  for (let slot = 1; slot <= MAX_GATEWAY_DEVICE_SLOTS; slot++) {
    if (!gatewaySlotMacMap.has(slot)) {
      gatewayMacSlotMap.set(mac, slot);
      gatewaySlotMacMap.set(slot, mac);
      return slot;
    }
  }

  return null;
}

function ingestGatewayReading(record: Record<string, any>): Record<string, any> {
  const normalizedMac = normalizeMac(record.mac);
  if (normalizedMac) {
    record.mac = normalizedMac;
    getOrAssignGatewaySlot(normalizedMac);
  }

  if (!record.timestamp) {
    record.timestamp = new Date().toISOString();
  }

  recordHistory(record);
  return record;
}

initStaticGatewaySlots();

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  res.cookie('accessToken', accessToken, accessTokenCookie);
  res.cookie('refreshToken', refreshToken, refreshTokenCookie);
}

function clearAuthCookies(res: Response) {
  res.clearCookie('accessToken', { path: '/' });
  res.clearCookie('refreshToken', { path: '/' });
}

function incrementLoginAttempt(key: string) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000; // 10 minutes
  const maxAttempts = 5;
  const entry = loginAttempts[key];

  if (!entry || now - entry.firstAttempt > windowMs) {
    loginAttempts[key] = { count: 1, firstAttempt: now };
    return { blocked: false };
  }

  loginAttempts[key].count += 1;
  if (loginAttempts[key].count > maxAttempts) {
    return { blocked: true };
  }

  return { blocked: false };
}

// ==================== API Routes ====================

// Health Check
app.get('/health', (req: Request, res: Response) => {
  console.log('[Health Check] Request received');
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    env: {
      nodeEnv: process.env.NODE_ENV,
      port: PORT,
      hasJwtSecret: !!process.env.JWT_SECRET,
      hasAwsRegion: !!process.env.AWS_REGION,
    }
  });
});

// Auto-register endpoint for devices (ESP32, etc)
app.post('/api/devices/auto-register', async (req: Request, res: Response) => {
  try {
    const { name, deviceType, ipAddress, macAddress, firmwareVersion } = req.body;
    const clientIp = req.ip || ipAddress;

    console.log(`[Auto-Register] Device connecting: ${name} (${deviceType}) from ${clientIp}`);

    // Generate device ID
    const deviceId = `${deviceType.toUpperCase()}_${(macAddress || clientIp).slice(-6).toUpperCase()}`;
    const now = new Date().toISOString();

    const device = {
      deviceId,
      name: name || `Device ${deviceId}`,
      type: deviceType || 'sensor',
      status: 'online',
      location: 'auto-discovered',
      macAddress: macAddress || 'UNKNOWN',
      ipAddress: clientIp,
      lastUpdate: now,
      registeredAt: now,
      discoveredAt: now,
      firmwareVersion: firmwareVersion || '1.0.0',
    };

    // Save to DynamoDB
    try {
      await dynamoDb.send(
        new PutCommand({
          TableName: process.env.DYNAMODB_DEVICE_STATUS_TABLE || 'DeviceStatus',
          Item: device
        })
      );
      console.log(`[Auto-Register] Γ£à Device registered: ${deviceId}`);
    } catch (dbError: any) {
      console.warn(`[Auto-Register] DynamoDB save warning: ${dbError.message}`);
    }

    void broadcastDeviceSnapshot('auto-register');

    res.status(201).json({
      success: true,
      message: 'Device auto-registered successfully',
      data: {
        deviceId,
        name: device.name,
        type: deviceType,
        status: 'online',
        registeredAt: now,
      }
    });
  } catch (error: any) {
    console.error('[Auto-Register Error]:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== RELAY API (for ESP32 HTTP Polling) ====================
// State storage for 2-channel relay
interface RelayState {
  relay1: 'on' | 'off';
  relay2: 'on' | 'off';
  lastUpdate: string;
}

let relayState: RelayState = {
  relay1: 'off',
  relay2: 'off',
  lastUpdate: new Date().toISOString(),
};

// SSE subscribers for live relay updates
const relaySubscribers = new Set<Response>();

// SSE subscribers for live device updates
const deviceSubscribers = new Set<Response>();

function broadcastRelayState() {
  const payload = `data: ${JSON.stringify(relayState)}\n\n`;
  ioServer?.emit('relay-state', relayState);
  for (const res of relaySubscribers) {
    try {
      if ((res as any).writableEnded) {
        relaySubscribers.delete(res);
        continue;
      }
      res.write(payload);
    } catch (err) {
      relaySubscribers.delete(res);
    }
  }
}

async function broadcastDeviceSnapshot(reason: string) {
  let devices: any[] = [];

  try {
    devices = await deviceRegistrationService.getAllDevices();
  } catch (error) {
    console.warn('[Devices SSE] Failed to fetch device snapshot:', error);
  }

  const message = JSON.stringify({
    reason,
    timestamp: new Date().toISOString(),
    devices,
  });
  const payload = `event: devices\n` + `data: ${message}\n\n`;
  ioServer?.emit('devices-snapshot', {
    reason,
    timestamp: new Date().toISOString(),
    devices,
  });

  for (const res of deviceSubscribers) {
    try {
      if ((res as any).writableEnded) {
        deviceSubscribers.delete(res);
        continue;
      }
      res.write(payload);
    } catch (err) {
      deviceSubscribers.delete(res);
    }
  }
}

// GET relay state (for ESP32 to poll)
app.get('/api/relay/state', (req: Request, res: Response) => {
  res.json(relayState);
});

// SSE stream for realtime relay updates
app.get('/api/relay/stream', (req: Request, res: Response) => {
  // Required SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  // Hint some proxies (like nginx) not to buffer
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  // Recommended: set client retry in case of disconnects
  res.write(`retry: 3000\n`);

  // Send initial state immediately
  res.write(`event: init\n`);
  res.write(`data: ${JSON.stringify(relayState)}\n\n`);

  relaySubscribers.add(res);

  // Heartbeat to keep connection alive through proxies
  const heartbeat = setInterval(() => {
    try {
      if ((res as any).writableEnded) throw new Error('stream ended');
      res.write(`event: keepalive\n`);
      res.write(`data: ping\n\n`);
    } catch {
      clearInterval(heartbeat);
      relaySubscribers.delete(res);
      try { res.end(); } catch {}
    }
  }, 30000);

  req.on('close', () => {
    clearInterval(heartbeat);
    relaySubscribers.delete(res);
    try { res.end(); } catch {}
  });
});

// SSE stream for realtime device updates
app.get('/api/devices/stream', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write('retry: 3000\n');

  try {
    const devices = await deviceRegistrationService.getAllDevices();
    res.write('event: init\n');
    res.write(`data: ${JSON.stringify({
      timestamp: new Date().toISOString(),
      devices,
    })}\n\n`);
  } catch (error) {
    res.write('event: init\n');
    res.write(`data: ${JSON.stringify({
      timestamp: new Date().toISOString(),
      devices: [],
      error: 'Failed to load device list',
    })}\n\n`);
  }

  deviceSubscribers.add(res);

  const heartbeat = setInterval(() => {
    try {
      if ((res as any).writableEnded) throw new Error('stream ended');
      res.write('event: keepalive\n');
      res.write('data: ping\n\n');
    } catch {
      clearInterval(heartbeat);
      deviceSubscribers.delete(res);
      try { res.end(); } catch {}
    }
  }, 30000);

  req.on('close', () => {
    clearInterval(heartbeat);
    deviceSubscribers.delete(res);
    try { res.end(); } catch {}
  });
});
// GET relay history from DynamoDB
app.get('/api/relay/history', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    
    const result = await dynamoDb.send(new QueryCommand({
      TableName: process.env.DYNAMODB_DEVICE_STATUS_TABLE || 'DeviceStatus',
      KeyConditionExpression: 'deviceId = :deviceId',
      ExpressionAttributeValues: {
        ':deviceId': 'relay-module-01',
      },
      ScanIndexForward: false, // α╣Çα╕úα╕╡α╕óα╕çα╕êα╕▓α╕üα╣âα╕½α╕íα╣êα╣äα╕¢α╣Çα╕üα╣êα╕▓
      Limit: limit,
    }));
    res.json({ success: true, data: result.Items || [] });
  } catch (error: any) {
    console.error('[Relay History]:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== Test MQTT Publish (Debug Route) ====================
app.post('/api/test/mqtt-publish', async (req: Request, res: Response) => {
  try {
    const { topic, message } = req.body;

    if (!topic || !message) {
      return res.status(400).json({ error: 'Missing topic or message' });
    }

    console.log(`[Test] Publishing to topic: ${topic}`);
    console.log(`[Test] Message: ${JSON.stringify(message)}`);
    const delivered = await publishCommandToDevices(topic, message);
    if (!delivered) {
      return res.status(500).json({ error: 'No MQTT or IoT client available to publish' });
    }

    console.log(`[Test] Γ£à Published via ${mqttClient?.connected ? 'mqtt (and IoT fallback)' : 'IoT Data Plane'}`);
    return res.json({ success: true, message: 'Published to device(s)' });
  } catch (error: any) {
    console.error('[Test] Publish error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Generic control endpoint for Sensor Nodes
app.post('/api/control', async (req: Request, res: Response) => {
  try {
    const { mac, cmd, pin } = req.body || {};

    if (!mac || typeof mac !== 'string') {
      return res.status(400).json({ success: false, error: 'mac is required' });
    }

    if (![0, 1, 99].includes(Number(cmd))) {
      return res.status(400).json({ success: false, error: 'cmd must be 0, 1, or 99' });
    }

    if (typeof pin !== 'number') {
      return res.status(400).json({ success: false, error: 'pin must be a number' });
    }

    const controlTopics = (process.env.AWS_IOT_TOPIC_CONTROL || 'esp32-relay-01/sensor/control,control')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);

    const commandPayload = {
      mac,
      cmd: Number(cmd),
      pin,
      val: Number(cmd) === 1 ? 1 : 0,
      ts: Date.now(),
    };

    let delivered = false;
    for (const topic of controlTopics) {
      const published = await publishCommandToDevices(topic, commandPayload);
      delivered = delivered || published;
    }

    if (!delivered || controlTopics.length === 0) {
      return res.status(503).json({ success: false, error: 'MQTT publisher is not connected' });
    }

    ioServer?.emit('control-ack', {
      topics: controlTopics,
      payload: commandPayload,
      status: 'published',
      timestamp: new Date().toISOString(),
    });

    return res.json({
      success: true,
      message: 'Command published',
      topics: controlTopics,
      payload: commandPayload,
    });
  } catch (error: any) {
    console.error('[Control API Error]:', error);
    return res.status(500).json({ success: false, error: error.message || 'Failed to control node' });
  }
});

// POST relay control (direct command to ESP32 via AWS IoT Shadow)
app.post('/api/relay/control', async (req: Request, res: Response) => {
  return res.status(410).json({
    success: false,
    error: 'Control system has been removed',
  });
});

// PUT relay state (for web UI to control)
app.put('/api/relay/state', async (req: Request, res: Response) => {
  return res.status(410).json({
    success: false,
    error: 'Control system has been removed',
  });
});

// ==================== USERS API (DynamoDB) ====================
// POST: create user from email
app.post('/api/users', async (req: Request, res: Response) => {
  try {
    const { email, name } = req.body;

    if (!email) {
      return res.status(400).json({ success: false, error: 'email is required' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const userId = randomUUID();
    const now = new Date().toISOString();

    await dynamoDb.send(new PutCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Item: {
        userId,
        email: normalizedEmail,
        name: name || null,
        createdAt: now,
        updatedAt: now,
      },
      ConditionExpression: 'attribute_not_exists(email)', // prevent duplicate email
    }));

    res.status(201).json({
      success: true,
      user: { userId, email: normalizedEmail, name: name || null, createdAt: now },
    });
  } catch (error: any) {
    const isDuplicate = error?.name === 'ConditionalCheckFailedException';
    if (isDuplicate) {
      return res.status(409).json({ success: false, error: 'email already exists' });
    }
    console.error('[Users API Error] create:', error);
    res.status(500).json({ success: false, error: 'Failed to create user', message: error?.message });
  }
});

// GET: find user by email or list (limit 50)
app.get('/api/users', async (req: Request, res: Response) => {
  try {
    const email = (req.query.email as string | undefined)?.trim().toLowerCase();
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);

    if (email) {
      const result = await dynamoDb.send(new QueryCommand({
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        IndexName: 'EmailIndex',
        KeyConditionExpression: 'email = :email',
        ExpressionAttributeValues: { ':email': email },
        Limit: limit,
      }));
      return res.json({ success: true, count: result.Items?.length || 0, users: result.Items || [] });
    }

    // fallback: scan limited items
    const scan = await dynamoDb.send(new ScanCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Limit: limit,
    }));
    res.json({ success: true, count: scan.Items?.length || 0, users: scan.Items || [] });
  } catch (error: any) {
    console.error('[Users API Error] list:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch users', message: error?.message });
  }
});

// ==================== SENSORS API ====================
let sensorFetchWarningShown = false;
async function fetchLatestSensorFromAws(sensorId: string) {
  const tableName = process.env.DYNAMODB_SENSOR_DATA_TABLE || 'SensorData';

  // α╕½α╕▓α╕üα╕óα╕▒α╕çα╣äα╕íα╣êα╣äα╕öα╣ëα╕òα╕▒α╣ëα╕çα╕äα╣êα╕▓α╕üα╕▓α╕úα╣Çα╕èα╕╖α╣êα╕¡α╕íα╕òα╣êα╕¡ AWS α╣âα╕½α╣ëα╕äα╕╖α╕Ö null α╣Çα╕₧α╕╖α╣êα╕¡α╣âα╕èα╣ëα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣âα╕Öα╕½α╕Öα╣êα╕ºα╕óα╕äα╕ºα╕▓α╕íα╕êα╕│
  if (!process.env.AWS_REGION && !process.env.AWS_IOT_REGION) {
    return null;
  }

  try {
    // α╕úα╕¡α╕çα╕úα╕▒α╕Üα╕èα╕╖α╣êα╕¡α╕äα╕╡α╕óα╣îα╕ùα╕╡α╣êα╕¬α╕░α╕üα╕öα╕äα╕Ñα╕▓α╕öα╣Çα╕äα╕Ñα╕╖α╣êα╕¡α╕Ö (sensorld) α╣üα╕Ñα╕░ sensorId
    const keyName = 'sensorId';
    const altKey = 'sensorld';

    const result = await dynamoDb.send(new QueryCommand({
      TableName: tableName,
      // α╕ûα╣ëα╕▓ key α╕½α╕Ñα╕▒α╕üα╣äα╕íα╣êα╕òα╕úα╕ç α╣âα╕½α╣ëα╕Ñα╕¡α╕ç query α╕öα╣ëα╕ºα╕ó altKey α╕£α╣êα╕▓α╕Ö expression attribute name
      KeyConditionExpression: `#pk = :sensorId`,
      ExpressionAttributeNames: {
        '#pk': keyName,
      },
      ExpressionAttributeValues: { ':sensorId': sensorId },
      ScanIndexForward: false, // α╕öα╕╢α╕çα╕òα╕▒α╕ºα╕Ñα╣êα╕▓α╕¬α╕╕α╕ö
      Limit: 1,
    }));

    let item = result.Items?.[0];

    // α╕ûα╣ëα╕▓α╣äα╕íα╣êα╣äα╕öα╣ëα╕£α╕Ñα╕Ñα╕▒α╕₧α╕ÿα╣î α╣âα╕½α╣ëα╕Ñα╕¡α╕ç query α╕öα╣ëα╕ºα╕óα╕èα╕╖α╣êα╕¡α╕äα╕╡α╕óα╣îα╕¬α╕│α╕úα╕¡α╕ç (sensorld)
    if (!item) {
      const altResult = await dynamoDb.send(new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: `#pk = :sensorId`,
        ExpressionAttributeNames: {
          '#pk': altKey,
        },
        ExpressionAttributeValues: { ':sensorId': sensorId },
        ScanIndexForward: false,
        Limit: 1,
      }));
      item = altResult.Items?.[0];
    }

    if (!item) return null;

    const toNumber = (val: any): number | undefined => {
      if (val === undefined || val === null) return undefined;
      const n = Number(val);
      return Number.isFinite(n) ? n : undefined;
    };

    return {
      sensorId: (item as any).sensorId || (item as any).sensorld || sensorId,
      name:
        (item as any).name ||
        (item as any).sensorName ||
        (item as any).deviceName ||
        sensorId,
      type:
        (item as any).type ||
        (item as any).sensorType ||
        (item as any).readingType ||
        'unknown',
      value: toNumber((item as any).value),
      unit: (item as any).unit,
      temperature: toNumber((item as any).temperature),
      humidity: toNumber((item as any).humidity),
      illuminance: toNumber((item as any).light) || toNumber((item as any).illuminance),
      moisture: toNumber((item as any).soilMoisture) || toNumber((item as any).moisture),
      timestamp: (item as any).timestamp || (item as any).time,
      location: (item as any).location,
      isActive: true,
    } satisfies Partial<Sensor>;
  } catch (error: any) {
    const isValidation = typeof error?.name === 'string' && error.name.includes('ValidationException');
    if (isValidation || String(error?.__type || '').includes('ValidationException')) {
      if (!sensorFetchWarningShown) {
        console.warn('[Sensors API] DynamoDB schema does not match sensorId key; skip AWS sensor fetch. Using in-memory data instead.');
        sensorFetchWarningShown = true;
      }
      return null;
    }

    console.error('[Sensors API] AWS fetch error:', error);
    return null;
  }
}

// α╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕ùα╕▒α╣ëα╕çα╕½α╕íα╕ö: α╣âα╕èα╣ëα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕êα╕úα╕┤α╕çα╕êα╕▓α╕ü AWS α╕ûα╣ëα╕▓α╕íα╕╡ α╣äα╕íα╣êα╣Çα╕èα╣êα╕Öα╕Öα╕▒α╣ëα╕Ö fallback α╣Çα╕¢α╣çα╕Ö in-memory
app.get('/api/sensors', async (req: Request, res: Response) => {
  try {
    const sensors = await Promise.all(
      db.sensors.map(async (sensor) => {
        const real = await fetchLatestSensorFromAws(sensor.sensorId);
        if (real) {
          // α╕£α╕¬α╕íα╕úα╕ºα╕íα╕éα╣ëα╕¡α╕íα╕╣α╕Ñ config α╕üα╕▒α╕Üα╕éα╣ëα╕¡α╕íα╕╣α╕Ñ real-time α╕êα╕▓α╕ü AWS
          const merged = { ...sensor, ...real };
          
          // α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Üα╕ºα╣êα╕▓α╣Çα╕¢α╣çα╕Öα╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕¢α╕úα╕░α╣Çα╕áα╕ùα╣äα╕½α╕Ö α╣üα╕Ñα╕░α╣âα╕¬α╣êα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕ùα╕╡α╣êα╣Çα╕½α╕íα╕▓α╕░α╕¬α╕í
          if (sensor.type === 'temperature_humidity') {
            return {
              ...merged,
              temperature: real.temperature || merged.temperature || 28.5,
              humidity: real.humidity || merged.humidity || 65,
            };
          } else if (sensor.type === 'light') {
            return {
              ...merged,
              illuminance: real.illuminance || merged.illuminance || 450,
            };
          } else if (sensor.type === 'soil_moisture') {
            return {
              ...merged,
              moisture: real.moisture || merged.moisture || 55,
            };
          }
          
          return merged;
        }
        return sensor;
      })
    );
    res.json(sensors);
  } catch (error) {
    console.error('[Sensors API] list error:', error);
    res.json(db.sensors);
  }
});

// Temperature graph mock data for dashboard graph
app.get('/api/graph/temperature', (req: Request, res: Response) => {
  const now = Date.now();
  const points = Array.from({ length: 12 }).map((_, idx) => ({
    timestamp: new Date(now - idx * 5 * 60 * 1000).toISOString(),
    temperature: 25 + Math.sin(idx / 2) * 2 + Math.random(),
  })).reverse();

  res.json({
    success: true,
    data: points,
    threshold: { min: 24, max: 30 },
  });
});

// α╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕úα╕▓α╕óα╕òα╕▒α╕º: α╕₧α╕óα╕▓α╕óα╕▓α╕íα╕öα╕╢α╕çα╕êα╕▓α╕ü AWS α╕üα╣êα╕¡α╕Ö α╣üα╕Ñα╣ëα╕ºα╕äα╣êα╕¡α╕ó fallback
app.get('/api/sensors/:sensorId', async (req: Request, res: Response) => {
  try {
    // Handle trailing slash by removing it
    let sensorId = Array.isArray(req.params.sensorId) ? req.params.sensorId[0] : req.params.sensorId;
    sensorId = sensorId.replace(/\/$/, ''); // Remove trailing slash
    
    console.log(`[DEBUG] GET /api/sensors/${sensorId} - Looking for sensor`);
    console.log(`[DEBUG] Database sensors:`, db.sensors.map(s => s.sensorId));
    
    // α╕äα╣ëα╕Öα╕½α╕▓α╣âα╕Öα╕Éα╕▓α╕Öα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕üα╣êα╕¡α╕Ö
    const sensor = db.sensors.find((s) => s.sensorId === sensorId);
    console.log(`[DEBUG] Found sensor:`, sensor ? 'YES' : 'NO');
    
    // α╕ûα╣ëα╕▓α╕₧α╕Ü α╣âα╕½α╣ëα╕¬α╣êα╕çα╕üα╕Ñα╕▒α╕Ü
    if (sensor) {
      return res.json(sensor);
    }

    // α╕ûα╣ëα╕▓α╣äα╕íα╣êα╕₧α╕Ü α╣âα╕½α╣ëα╕Ñα╕¡α╕çα╕öα╕╢α╕çα╕êα╕▓α╕ü AWS
    const fromAws = await fetchLatestSensorFromAws(sensorId);
    if (fromAws) return res.json(fromAws);

    // α╣äα╕íα╣êα╕₧α╕Üα╕ùα╕╡α╣êα╣äα╕½α╕Ö
    return res.status(404).json({ error: 'α╣äα╕íα╣êα╕₧α╕Üα╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣î' });
  } catch (error) {
    console.error('[Sensors API] get error:', error);
    const fallback = db.sensors.find((s) => s.sensorId === (Array.isArray(req.params.sensorId) ? req.params.sensorId[0] : req.params.sensorId));
    if (fallback) return res.json(fallback);
    return res.status(500).json({ error: 'α╣äα╕íα╣êα╕¬α╕▓α╕íα╕▓α╕úα╕ûα╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╣äα╕öα╣ë' });
  }
});

// Receive soil moisture data from ESP32
app.post('/api/sensors/soil-moisture', async (req: Request, res: Response) => {
  try {
    const { sensorId, type, value, rawValue, unit, timestamp, location } = req.body;

    // Validate required fields
    if (!sensorId || !type || value === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: sensorId, type, value',
      });
    }

    // Find or create soil moisture sensor in database
    let sensor = db.sensors.find((s) => s.sensorId === sensorId);
    
    if (!sensor) {
      // Create new sensor entry
      sensor = {
        sensorId,
        name: 'α╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╕äα╕ºα╕▓α╕íα╕èα╕╖α╣ëα╕Öα╣âα╕Öα╕öα╕┤α╕Ö',
        type: 'soil_moisture',
        value,
        unit: unit || '%',
        timestamp: timestamp || new Date().toISOString(),
        location: location || 'Garden',
        moisture: value,
        isActive: true,
      };
      db.sensors.push(sensor);
      console.log(`[Soil Moisture API] New sensor created: ${sensorId}`);
    } else {
      // Update existing sensor
      sensor.value = value;
      sensor.moisture = value;
      sensor.timestamp = timestamp || new Date().toISOString();
      sensor.unit = unit || sensor.unit;
      sensor.location = location || sensor.location;
      sensor.isActive = true;
    }

    // Optionally store in AWS DynamoDB for persistence
    try {
      const command = new PutCommand({
        TableName: process.env.DYNAMODB_SENSOR_DATA_TABLE || 'SensorData',
        Item: {
          sensorId,
          timestamp: new Date().toISOString(),
          type,
          value,
          rawValue: rawValue || null,
          unit: unit || '%',
          location: location || 'Garden',
          dataSource: 'esp32',
        },
      });
      await dynamoDb.send(command);
    } catch (dbError) {
      // Log but don't fail - in-memory database is sufficient for dashboard
      console.log('[Soil Moisture API] DynamoDB storage optional:', dbError);
    }

    // Return success response
    res.json({
      success: true,
      message: 'Soil moisture data received successfully',
      data: {
        sensorId,
        value,
        moisture: value,
        timestamp: sensor.timestamp,
        location: sensor.location,
      },
    });

    console.log(`[Soil Moisture API] Data received - ID: ${sensorId}, Value: ${value}%`);
  } catch (error) {
    console.error('[Soil Moisture API] Error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to process soil moisture data',
    });
  }
});

// ==================== HEALTH CHECK API ====================
app.get('/api/health', async (req: Request, res: Response) => {
  try {
    console.log('[HEALTH] ≡ƒÅÑ Health check request');
    
    // α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Ü DynamoDB connection
    let dynamodbStatus = 'unknown';
    try {
      const result = await dynamoDb.send(new ScanCommand({
        TableName: 'sensor_log',
        Limit: 1,
      }));
      dynamodbStatus = 'connected';
      console.log('[HEALTH] Γ£à DynamoDB connected');
    } catch (error: any) {
      dynamodbStatus = 'error: ' + error.name;
      console.warn('[HEALTH] ΓÜá∩╕Å  DynamoDB error:', error.message);
    }
    
    // α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Ü MQTT connection
    let mqttStatus = 'disconnected';
    if (mqttClient && mqttClient.connected) {
      mqttStatus = 'connected';
      console.log('[HEALTH] Γ£à MQTT connected');
    } else {
      console.warn('[HEALTH] ΓÜá∩╕Å  MQTT not connected');
    }
    
    const response: APIResponse<any> = {
      success: true,
      message: 'Backend is healthy',
      data: {
        status: 'operational',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        services: {
          dynamodb: dynamodbStatus,
          mqtt: mqttStatus,
        },
        environment: {
          node_env: process.env.NODE_ENV || 'development',
          aws_region: process.env.AWS_REGION || 'ap-southeast-1',
          port: PORT,
        },
      },
    };
    
    res.status(200).json(response);
  } catch (error: any) {
    console.error('[HEALTH] Γ¥î Health check error:', error);
    res.status(500).json({
      success: false,
      error: 'Health check failed',
      message: error.message,
    });
  }
});

// ==================== SENSOR LOGS API (DynamoDB sensor_log table) ====================
// API α╕¬α╕│α╕½α╕úα╕▒α╕Üα╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñ sensor logs α╕êα╕▓α╕üα╕òα╕▓α╕úα╕▓α╕ç sensor_log α╕ùα╕╡α╣ê AWS IoT Rule α╣Çα╕éα╕╡α╕óα╕Öα╣Çα╕éα╣ëα╕▓α╣äα╕¢

// GET /api/sensor-logs - α╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñ sensor logs (α╕úα╕¡α╕çα╕úα╕▒α╕Üα╕üα╕▓α╕ú filter α╕òα╕▓α╕í mac_address)
app.get('/api/sensor-logs', async (req: Request, res: Response) => {
  // Disable caching for real-time sensor data
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    const { mac_address, limit = '50', startDate, endDate } = req.query;
    const tableName = 'sensor_log';
    const maxLimit = Math.min(parseInt(limit as string) || 50, 100);
    
    console.log(`[SENSOR-LOGS] ≡ƒöì Querying table: ${tableName}, limit: ${maxLimit}`);
    if (mac_address) console.log(`[SENSOR-LOGS] ≡ƒöÄ Filter by MAC: ${mac_address}`);
    if (startDate || endDate) console.log(`[SENSOR-LOGS] ≡ƒôà Date range: ${startDate} to ${endDate}`);

    // α╕ûα╣ëα╕▓α╕íα╕╡ mac_address α╣âα╕½α╣ë Query α╕öα╣ëα╕ºα╕ó partition key
    if (mac_address) {
      const params: any = {
        TableName: tableName,
        KeyConditionExpression: 'mac_address = :mac',
        ExpressionAttributeValues: {
          ':mac': mac_address,
        },
        ScanIndexForward: false, // α╣Çα╕úα╕╡α╕óα╕çα╕êα╕▓α╕üα╣âα╕½α╕íα╣êα╕¬α╕╕α╕öα╣äα╕¢α╣Çα╕üα╣êα╕▓α╕¬α╕╕α╕ö
        Limit: maxLimit,
      };

      // α╕ûα╣ëα╕▓α╕íα╕╡α╕üα╕▓α╕úα╕üα╕úα╕¡α╕çα╕òα╕▓α╕í date range
      if (startDate || endDate) {
        if (startDate && endDate) {
          params.KeyConditionExpression += ' AND created_at BETWEEN :start AND :end';
          params.ExpressionAttributeValues[':start'] = startDate;
          params.ExpressionAttributeValues[':end'] = endDate;
        } else if (startDate) {
          params.KeyConditionExpression += ' AND created_at >= :start';
          params.ExpressionAttributeValues[':start'] = startDate;
        } else if (endDate) {
          params.KeyConditionExpression += ' AND created_at <= :end';
          params.ExpressionAttributeValues[':end'] = endDate;
        }
      }

      console.log(`[SENSOR-LOGS] ≡ƒÜÇ Executing Query with params:`, JSON.stringify(params, null, 2));
      const result = await dynamoDb.send(new QueryCommand(params));
      console.log(`[SENSOR-LOGS] Γ£à Query success! Found ${result.Items?.length || 0} items`);
      
      return res.json({
        success: true,
        count: result.Items?.length || 0,
        data: result.Items || [],
      });
    }

    console.warn('[SENSOR-LOGS] Missing mac_address filter; rejecting request to avoid table scan');
    return res.status(400).json({
      success: false,
      error: 'mac_address query is required',
      message: 'Please provide mac_address to query sensor logs efficiently.',
    });
  } catch (error: any) {
    console.error('[SENSOR-LOGS] Γ¥î Error:', error.message);
    console.error('[SENSOR-LOGS] Error name:', error.name);
    console.error('[SENSOR-LOGS] Error code:', error.code);
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch sensor logs',
      message: error?.message,
      details: {
        errorName: error?.name,
        errorCode: error?.code,
      },
    });
  }
});

// GET /api/sensor-logs/macs - ดึงรายการ MAC ที่มีอยู่ใน sensor_log สำหรับใช้ใน UI filter
app.get('/api/sensor-logs/macs', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  try {
    const tableName = 'sensor_log';
    const maxLimit = Math.min(parseInt(req.query.limit as string) || 20, 200);
    const uniqueMacs = new Set<string>();
    let lastEvaluatedKey: Record<string, any> | undefined;
    let pageGuard = 0;

    while (uniqueMacs.size < maxLimit && pageGuard < 6) {
      const scanParams: any = {
        TableName: tableName,
        ProjectionExpression: 'mac_address',
        Limit: 200,
      };

      if (lastEvaluatedKey) {
        scanParams.ExclusiveStartKey = lastEvaluatedKey;
      }

      const result = await dynamoDb.send(new ScanCommand(scanParams));
      for (const item of result.Items || []) {
        const mac = String(item?.mac_address || '').trim().toUpperCase();
        if (mac) uniqueMacs.add(mac);
        if (uniqueMacs.size >= maxLimit) break;
      }

      lastEvaluatedKey = result.LastEvaluatedKey as Record<string, any> | undefined;
      pageGuard += 1;
      if (!lastEvaluatedKey) break;
    }

    const data = Array.from(uniqueMacs).sort((a, b) => a.localeCompare(b)).slice(0, maxLimit);
    return res.json({ success: true, count: data.length, data });
  } catch (error: any) {
    console.error('[SENSOR-LOGS-MACS] Error:', error?.message || error);
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch sensor log MAC list',
      message: error?.message,
    });
  }
});

// GET /api/sensor-logs/:mac_address/latest - α╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕Ñα╣êα╕▓α╕¬α╕╕α╕öα╕éα╕¡α╕ç sensor
app.get('/api/sensor-logs/:mac_address/latest', async (req: Request, res: Response) => {
  // Disable caching for real-time sensor data
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    const { mac_address } = req.params;
    const tableName = 'sensor_log';
    
    console.log(`[SENSOR-LATEST] ≡ƒöì Fetching latest for MAC: ${mac_address}`);

    const params = {
      TableName: tableName,
      KeyConditionExpression: 'mac_address = :mac',
      ExpressionAttributeValues: {
        ':mac': mac_address,
      },
      ScanIndexForward: false,
      Limit: 1,
    };

    console.log(`[SENSOR-LATEST] ≡ƒÜÇ Executing Query`);
    const result = await dynamoDb.send(new QueryCommand(params));

    if (result.Items && result.Items.length > 0) {
      console.log(`[SENSOR-LATEST] Γ£à Found latest reading:`, result.Items[0]);
      return res.json({
        success: true,
        data: result.Items[0],
      });
    }

    console.log(`[SENSOR-LATEST] ΓÜá∩╕Å  No data found for MAC: ${mac_address}`);
    return res.status(404).json({
      success: false,
      error: 'No data found for this sensor',
    });
  } catch (error: any) {
    console.error('[SENSOR-LATEST] Γ¥î Error:', error.message);
    console.error('[SENSOR-LATEST] Error name:', error.name);
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch sensor data',
      message: error?.message,
    });
  }
});

// ==================== IoT INGEST API ====================
app.post('/api/iot/ingest', async (req: Request, res: Response) => {
  try {
    const enableIngestPostProcessing = process.env.INGEST_ENABLE_POST_PROCESSING === 'true';
    const {
      deviceId,
      timestamp,
      mac,
      temp,
      hum,
      light,
      soil,
      bat,
      rssi,
      wifiStrength,
    } = req.body || {};

    if (!deviceId) {
      return res.status(400).json({ success: false, error: 'deviceId is required' });
    }

    const timestampMs = typeof timestamp === 'number'
      ? timestamp
      : Date.parse(timestamp || new Date().toISOString());

    // Generate sensorId from MAC address if available, otherwise from deviceId
    const macAddress = mac || deviceId;
    const sensorId = macAddress.replace(/[:-]/g, '').toUpperCase();

    const record = {
      sensorId,  // Add sensorId for DynamoDB SensorData table
      deviceId,
      timestamp: new Date(Number.isFinite(timestampMs) ? timestampMs : Date.now()).toISOString(),
      mac: mac || null,
      temperature: temp ?? null,
      humidity: hum ?? null,
      light: light ?? null,
      soil: soil ?? null,
      battery: bat ?? null,
      rssi: rssi ?? null,
      wifiStrength: wifiStrength ?? null,
      source: 'gateway',
      createdAt: new Date().toISOString(),
    };

    // Enqueue data for batch write (non-blocking)
    // Requirement 5.2: Support ≥1000 requests/second
    const { queued, queueSize } = sensorService.enqueueSensorData(record);
    
    if (!queued) {
      return res.status(503).json({ success: false, error: 'Queue buffer full, please retry' });
    }

    // Return 202 Accepted immediately (data will be written asynchronously).
    // Keep heavy alert processing opt-in for high-throughput ingest.
    if (enableIngestPostProcessing) {
      sensorService.processThresholdAlerts(record).catch(err =>
        console.error('[Post-Processing Error]', err)
      );
    }

    return res.status(202).json({ 
      success: true, 
      message: 'Data accepted for processing',
      queueSize 
    });
  } catch (error: any) {
    console.error('[IoT Ingest Error]:', error);
    return res.status(500).json({ success: false, error: 'Failed to ingest sensor data' });
  }
});

// α╕ƒα╕▒α╕çα╕üα╣îα╕èα╕▒α╕Öα╕öα╕╢α╕çα╕¡α╕╡α╣Çα╕íα╕Ñα╕éα╕¡α╕çα╣Çα╕êα╣ëα╕▓α╕éα╕¡α╕ç device
async function getDeviceOwnerEmail(deviceId: string): Promise<string | null> {
  try {
    // α╕äα╣ëα╕Öα╕½α╕▓ owner α╕êα╕▓α╕ü DeviceAccess table
    const params = {
      TableName: process.env.DYNAMODB_DEVICE_ACCESS_TABLE || 'DeviceAccess',
      IndexName: 'DeviceIdIndex',
      KeyConditionExpression: 'deviceId = :deviceId',
      FilterExpression: '#role = :ownerRole',
      ExpressionAttributeNames: {
        '#role': 'role'
      },
      ExpressionAttributeValues: {
        ':deviceId': deviceId,
        ':ownerRole': 'owner'
      }
    };

    const result = await dynamoDb.send(new QueryCommand(params));
    
    if (result.Items && result.Items.length > 0) {
      const ownerId = result.Items[0].userId;
      
      // α╕öα╕╢α╕çα╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╕£α╕╣α╣ëα╣âα╕èα╣ëα╕êα╕▓α╕ü Users table
      const userParams = {
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        Key: {
          userId: ownerId
        }
      };
      
      const userResult = await dynamoDb.send(new GetCommand(userParams));
      
      if (userResult.Item && userResult.Item.email) {
        return userResult.Item.email;
      }
    }
    
    return null;
  } catch (error) {
    console.error('[Get Device Owner Email Error]:', error);
    return null;
  }
}

// α╕ƒα╕▒α╕çα╕üα╣îα╕èα╕▒α╕Öα╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Üα╕äα╣êα╕▓α╕òα╣êα╕¡ threshold
async function checkThresholdAndCreateAlert(
  deviceId: string,
  sensorType: string,
  value: number,
  userEmail?: string
) {
  try {
    // α╕öα╕╢α╕ç thresholds α╕¬α╕│α╕½α╕úα╕▒α╕Ü device α╕Öα╕╡α╣ë
    let thresholds = await thresholdService.getThresholdsByDevice(deviceId);
    // α╕½α╕▓α╕üα╕óα╕▒α╕çα╣äα╕íα╣êα╕íα╕╡ threshold α╕¬α╕│α╕½α╕úα╕▒α╕Üα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╕Öα╕╡α╣ë α╣âα╕½α╣ëα╕¬α╕úα╣ëα╕▓α╕çα╕äα╣êα╕▓α╣Çα╕úα╕┤α╣êα╕íα╕òα╣ëα╕Öα╕¡α╕▒α╕òα╣éα╕Öα╕íα╕▒α╕òα╕┤
    if (!thresholds || thresholds.length === 0) {
      await thresholdService.ensureDefaultThresholds(deviceId);
      thresholds = await thresholdService.getThresholdsByDevice(deviceId);
    }
    
    // α╕½α╕▓ threshold α╕¬α╕│α╕½α╕úα╕▒α╕Ü sensor type α╕Öα╕╡α╣ë
    const relevantThreshold = thresholds.find(t => t.sensorType === sensorType);
    
    if (!relevantThreshold || !relevantThreshold.enabled) {
      return { alertCreated: false, reason: 'No active threshold' };
    }

    let alertCreated = false;
    let alertMessage = '';
    let alertLevel: 'critical' | 'warning' | 'info' = 'info';
    let thresholdType: 'min' | 'max' | null = null;
    let thresholdValue: number | undefined = undefined;

    const sensorLabelMap: Record<string, string> = {
      temperature: 'อุณหภูมิ',
      humidity: 'ความชื้น',
      light: 'แสง',
      rain: 'ฝน',
      pm25: 'PM2.5',
      soil: 'ความชื้นดิน',
    };
    const sensorLabel = sensorLabelMap[sensorType] || sensorType;

    // α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Üα╕äα╣êα╕▓α╕òα╣êα╕│α╕¬α╕╕α╕ö
    if (relevantThreshold.minValue !== undefined && value < relevantThreshold.minValue) {
      alertCreated = true;
      thresholdType = 'min';
      thresholdValue = relevantThreshold.minValue;
      alertMessage = `อุปกรณ์ ${deviceId}: ${sensorLabel} ต่ำกว่าค่ากำหนด (ค่าปัจจุบัน ${value} < เกณฑ์ต่ำสุด ${relevantThreshold.minValue})`;
      alertLevel = 'warning';
    }

    // α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Üα╕äα╣êα╕▓α╕¬α╕╣α╕çα╕¬α╕╕α╕ö
    if (relevantThreshold.maxValue !== undefined && value > relevantThreshold.maxValue) {
      alertCreated = true;
      thresholdType = 'max';
      thresholdValue = relevantThreshold.maxValue;
      alertMessage = `อุปกรณ์ ${deviceId}: ${sensorLabel} สูงกว่าค่ากำหนด (ค่าปัจจุบัน ${value} > เกณฑ์สูงสุด ${relevantThreshold.maxValue})`;
      alertLevel = 'critical';
    }

    if (alertCreated) {
      // α╕¬α╕úα╣ëα╕▓α╕ç notification
      const notification = {
        id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        deviceId,
        sensorType,
        message: alertMessage,
        level: alertLevel,
        value,
        threshold: relevantThreshold,
        time: new Date().toISOString(),
        isRead: false,
      };

      db.notifications.push(notification);
      console.log(`[Alert Created] ${alertMessage}`);

      // α╕Üα╕▒α╕Öα╕ùα╕╢α╕ü notification α╕Ñα╕çα╣âα╕Ö database (α╕ûα╣ëα╕▓α╕íα╕╡)
      try {
        await logNotification(
          dynamoDb,
          deviceId,
          userEmail || deviceId,
          'alert',
          'sent',
          alertMessage
        );
      } catch (logError) {
        console.warn('[Notification Log] Failed to log:', logError);
      }

      if (relevantThreshold.notifyEmail) {
        let recipientEmail: string | undefined = userEmail || undefined;

        if (!recipientEmail) {
          recipientEmail = (await getDeviceOwnerEmail(deviceId)) || undefined;
        }

        if (!recipientEmail) {
          recipientEmail = process.env.ADMIN_EMAIL || undefined;
        }

        if (recipientEmail) {
          try {
            const problem = thresholdType === 'min' ? 'ต่ำกว่าค่ากำหนด' : 'สูงกว่าค่ากำหนด';
            const details = [
              `อุปกรณ์: ${deviceId}`,
              `เซ็นเซอร์: ${sensorLabel}`,
              `ปัญหา: ${problem}`,
              `ค่าปัจจุบัน: ${value}`,
              `ค่ากำหนด: ${thresholdValue ?? '-'}`,
              `ระดับความรุนแรง: ${alertLevel}`,
              `เวลาแจ้งเตือน: ${new Date().toLocaleString('th-TH')}`,
              `รายละเอียด: ${alertMessage}`,
            ].join('<br/>');

            await sendAlertEmail(
              recipientEmail,
              `[แจ้งเตือน] ${deviceId} - ${sensorLabel} ${problem}`,
              details
            );
            console.log(`[Alert Email] sent to ${recipientEmail}`);
          } catch (emailError) {
            console.error('[Email Alert Error]:', emailError);
          }
        } else {
          console.warn('[Email Alert] No recipient email found (no owner, no ADMIN_EMAIL)');
        }
      }

      return { alertCreated: true, notification };
    }

    return { alertCreated: false, reason: 'Value within threshold' };
  } catch (error) {
    console.error('[Threshold Check Error]:', error);
    return { alertCreated: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

app.post('/api/sensors', async (req: Request, res: Response) => {
  try {
    const { sensorId, deviceId, sensorType, value, userEmail } = req.body;

    const sensorIndex = db.sensors.findIndex((s) => s.sensorId === sensorId);
    if (sensorIndex !== -1) {
      db.sensors[sensorIndex].value = value;
      db.sensors[sensorIndex].timestamp = new Date().toISOString();

      console.log(`[Sensor Update] ${sensorId}: ${value}`);

      // α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Ü threshold α╕ûα╣ëα╕▓α╕íα╕╡ deviceId α╣üα╕Ñα╕░ sensorType
      let thresholdCheckResult = { alertCreated: false };
      if (deviceId && sensorType && typeof value === 'number') {
        // α╕¬α╣êα╕ç userEmail α╣äα╕¢α╕öα╣ëα╕ºα╕ó (α╕ûα╣ëα╕▓α╕íα╕╡)
        thresholdCheckResult = await checkThresholdAndCreateAlert(deviceId, sensorType, value, userEmail);
      }

      res.json({ 
        success: true, 
        sensor: db.sensors[sensorIndex],
        thresholdCheck: thresholdCheckResult
      });
    } else {
      res.status(404).json({ error: "α╣äα╕íα╣êα╕₧α╕Üα╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣î" });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "α╕¡α╕▒α╕¢α╣Çα╕öα╕òα╣Çα╕ïα╣çα╕Öα╣Çα╕ïα╕¡α╕úα╣îα╣äα╕íα╣êα╕¬α╕│α╣Çα╕úα╣çα╕ê" });
  }
});

// ==================== IoT PUBLISH API ====================
app.post('/api/iot/publish', async (req: Request, res: Response) => {
  try {
    const { topic, payload } = req.body;
    if (!topic) {
      return res.status(400).json({ success: false, error: 'topic is required' });
    }

    await publishToTopic(topic, payload ?? {});

    res.json({
      success: true,
      message: 'Command sent to device',
      topic,
      payload,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[API] IoT publish failed', error);
    res.status(500).json({ success: false, error: 'Failed to publish command' });
  }
});

// ==================== IoT SHADOW UPDATE API ====================
app.post('/api/iot/shadow', async (req: Request, res: Response) => {
  try {
    const { thingName, desired } = req.body;
    if (!thingName) {
      return res.status(400).json({ success: false, error: 'thingName is required' });
    }

    const response = await updateThingShadow(thingName, desired ?? {});

    res.json({ success: true, message: 'Shadow updated', thingName, desired, response });
  } catch (error) {
    console.error('[API] IoT shadow update failed', error);
    res.status(500).json({ success: false, error: 'Failed to update shadow' });
  }
});

// ==================== MULTI-USER DEVICE MANAGEMENT API ====================
// Get all devices accessible by current user
app.get('/api/user/devices', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const devices = await DeviceAccessService.getUserDevices(userId);
    
    res.json({
      success: true,
      data: devices,
      count: devices.length
    });
  } catch (error) {
    console.error('[Get User Devices Error]:', error);
    res.status(500).json({ error: 'Failed to fetch devices' });
  }
});

// Control a device (send command via IoT Core)
app.post('/api/devices/:deviceId/control', authenticate, async (req: AuthRequest, res: Response) => {
  return res.status(410).json({
    success: false,
    error: 'Control system has been removed',
  });
});

// Share device with another user
app.post('/api/devices/:deviceId/share', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    const deviceId = Array.isArray(req.params.deviceId) ? req.params.deviceId[0] : req.params.deviceId;
    const { targetUserId, role } = req.body;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (!targetUserId || !role) {
      return res.status(400).json({ error: 'Missing targetUserId or role' });
    }

    // Check if user has share permission
    const hasPermission = await DeviceAccessService.hasPermission(userId, deviceId, 'share');
    if (!hasPermission) {
      return res.status(403).json({ error: 'You do not have permission to share this device' });
    }

    const access = await DeviceAccessService.shareDevice(userId, deviceId, targetUserId, role as DeviceRole);

    res.json({
      success: true,
      message: `Device ${deviceId} shared with user ${targetUserId}`,
      data: access
    });
  } catch (error: any) {
    console.error('[Share Device Error]:', error);
    res.status(500).json({ error: error?.message || 'Failed to share device' });
  }
});

// Get all users who have access to a device
app.get('/api/devices/:deviceId/users', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    const deviceId = Array.isArray(req.params.deviceId) ? req.params.deviceId[0] : req.params.deviceId;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const hasAccess = await DeviceAccessService.hasAccess(userId, deviceId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'You do not have access to this device' });
    }

    const users = await DeviceAccessService.getDeviceUsers(deviceId);

    res.json({
      success: true,
      data: users,
      count: users.length
    });
  } catch (error) {
    console.error('[Get Device Users Error]:', error);
    res.status(500).json({ error: 'Failed to fetch device users' });
  }
});

// Revoke user access to a device
app.delete('/api/devices/:deviceId/users/:targetUserId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    const deviceId = Array.isArray(req.params.deviceId) ? req.params.deviceId[0] : req.params.deviceId;
    const targetUserId = Array.isArray(req.params.targetUserId) ? req.params.targetUserId[0] : req.params.targetUserId;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const hasPermission = await DeviceAccessService.hasPermission(userId, deviceId, 'share');
    if (!hasPermission) {
      return res.status(403).json({ error: 'You do not have permission to revoke access' });
    }

    await DeviceAccessService.revokeAccess(targetUserId, deviceId);

    res.json({
      success: true,
      message: `Access revoked for user ${targetUserId}`
    });
  } catch (error: any) {
    console.error('[Revoke Access Error]:', error);
    res.status(500).json({ error: error?.message || 'Failed to revoke access' });
  }
});

// ==================== WEATHER API ====================
app.get('/api/weather', async (req: Request, res: Response) => {
  try {
    const city = (req.query.city as string) || 'Bangkok';

    const weatherData = {
      city,
      temperature: 28 + Math.random() * 5,
      humidity: 60 + Math.random() * 20,
      description: 'Partly Cloudy',
      windSpeed: 5 + Math.random() * 10,
      feelsLike: 30,
      pressure: 1013,
      visibility: 10,
      uvIndex: 6,
      timestamp: new Date().toISOString(),
    };

    console.log(`[Weather] Fetched data for ${city}`);
    res.json(weatherData);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to fetch weather data" });
  }
});

// ==================== SIMULATOR API ====================
app.post('/api/simulator/start', (req: Request, res: Response) => {
  try {
    const { interval } = req.body || {};

    console.log(`[Simulator] Starting with interval: ${interval || 5000}ms`);

    res.json({
      success: true,
      message: "Simulator started",
      interval: interval || 5000,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to start simulator" });
  }
});

app.post('/api/simulator/stop', (req: Request, res: Response) => {
  console.log('[Simulator] Stopped');
  res.json({ success: true, message: "Simulator stopped" });
});

app.post('/api/simulator/generate', async (req: Request, res: Response) => {
  try {
    const { userEmail } = req.body || {};
    
    for (const sensor of db.sensors) {
      if (sensor.type === 'temperature') {
        sensor.value = 20 + Math.random() * 10;
      } else if (sensor.type === 'humidity') {
        sensor.value = 40 + Math.random() * 40;
      }
      sensor.timestamp = new Date().toISOString();
      
      // α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Ü threshold α╕¬α╕│α╕½α╕úα╕▒α╕Üα╣üα╕òα╣êα╕Ñα╕░ sensor
      const deviceId = sensor.sensorId.split('_')[0] || 'unknown';
      if (sensor.value !== undefined) {
        await checkThresholdAndCreateAlert(deviceId, sensor.type, sensor.value, userEmail);
      }
    }

    console.log('[Simulator] Data generated');
    res.json({
      success: true,
      message: "Sensor data generated",
      sensors: db.sensors,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to generate data" });
  }
});

// ==================== NOTIFICATIONS API ====================
app.get('/api/notifications', (req: Request, res: Response) => {
  res.json(db.notifications);
});

app.post('/api/notifications/email', (req: Request, res: Response) => {
  (async () => {
  try {
    const { to, subject, message } = req.body;

    if (!to || !subject || !message) {
      return res.status(400).json({ success: false, error: 'to, subject, message are required' });
    }

    const normalizedEmail = String(to).toLowerCase().trim();

    const exists = await isRegisteredUserEmail(normalizedEmail);
    if (!exists) {
      return res.status(403).json({
        success: false,
        error: 'Email must belong to a registered user account',
      });
    }

    const pref = db.notificationPreferences[normalizedEmail];

    if (pref && pref.emailEnabled === false) {
      return res.status(200).json({
        success: true,
        skipped: true,
        message: 'Email notifications are disabled for this user',
      });
    }

    const sent = await sendAlertEmail(normalizedEmail, String(subject), String(message));
    if (!sent) {
      return res.status(500).json({ success: false, error: 'Email transport failed' });
    }

    const notification = {
      id: Date.now(),
      to: normalizedEmail,
      subject: String(subject),
      message: String(message),
      status: 'sent',
      timestamp: new Date().toISOString(),
    };

    db.notifications.push(notification);

    console.log(`[Email Notification] To: ${to}, Subject: ${subject}`);

    res.json({
      success: true,
      message: "Email sent successfully",
      transportMode: process.env.EMAIL_USER ? 'smtp' : 'dev-log',
      notification,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to send email" });
  }
  })();
});

app.get('/api/notifications/preferences/:email', (req: Request, res: Response) => {
  (async () => {
  const email = String(req.params.email || '').toLowerCase().trim();
  if (!email) {
    return res.status(400).json({ success: false, error: 'email is required' });
  }

  const exists = await isRegisteredUserEmail(email);
  if (!exists) {
    return res.status(404).json({ success: false, error: 'User email not found' });
  }

  const preference = db.notificationPreferences[email] || {
    emailEnabled: true,
    pushEnabled: false,
    updatedAt: new Date().toISOString(),
  };

  return res.json({ success: true, data: preference });
  })().catch((error) => {
    console.error('[Notification Preferences] get error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch notification preferences' });
  });
});

app.put('/api/notifications/preferences', (req: Request, res: Response) => {
  (async () => {
  const { email, emailEnabled, pushEnabled } = req.body || {};
  const normalizedEmail = String(email || '').toLowerCase().trim();

  if (!normalizedEmail) {
    return res.status(400).json({ success: false, error: 'email is required' });
  }

  const exists = await isRegisteredUserEmail(normalizedEmail);
  if (!exists) {
    return res.status(403).json({
      success: false,
      error: 'Email must belong to a registered user account',
    });
  }

  const preference = {
    emailEnabled: Boolean(emailEnabled),
    pushEnabled: Boolean(pushEnabled),
    updatedAt: new Date().toISOString(),
  };

  db.notificationPreferences[normalizedEmail] = preference;
  return res.json({ success: true, data: preference });
  })().catch((error) => {
    console.error('[Notification Preferences] put error:', error);
    return res.status(500).json({ success: false, error: 'Failed to save notification preferences' });
  });
});

// ==================== THRESHOLDS API ====================
import { thresholdService } from './services/threshold.service.js';
import { deviceRegistrationService } from './services/device-registration.service.js';

// α╕¬α╕úα╣ëα╕▓α╕ç Threshold α╣âα╕½α╕íα╣ê
app.post('/api/thresholds', async (req: Request, res: Response) => {
  try {
    const threshold = await thresholdService.createThreshold(req.body);
    res.json({ success: true, data: threshold });
  } catch (error) {
    console.error('Error creating threshold:', error);
    res.status(500).json({ success: false, error: 'Failed to create threshold' });
  }
});

// α╕öα╕╢α╕ç Thresholds α╕éα╕¡α╕ç Device
app.get('/api/thresholds/device/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = Array.isArray(req.params.deviceId) ? req.params.deviceId[0] : req.params.deviceId;
    const thresholds = await thresholdService.getThresholdsByDevice(deviceId);
    res.json({ success: true, data: thresholds });
  } catch (error) {
    console.error('Error fetching thresholds:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch thresholds' });
  }
});

// α╕öα╕╢α╕ç Threshold α╕òα╕▓α╕í ID
app.get('/api/thresholds/:id', async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const threshold = await thresholdService.getThresholdById(id);
    if (!threshold) {
      return res.status(404).json({ success: false, error: 'Threshold not found' });
    }
    res.json({ success: true, data: threshold });
  } catch (error) {
    console.error('Error fetching threshold:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch threshold' });
  }
});

// α╕¡α╕▒α╕¢α╣Çα╕öα╕ò Threshold
app.put('/api/thresholds/:id', async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const threshold = await thresholdService.updateThreshold(id, req.body);
    res.json({ success: true, data: threshold });
  } catch (error) {
    console.error('Error updating threshold:', error);
    res.status(500).json({ success: false, error: 'Failed to update threshold' });
  }
});

// α╕Ñα╕Ü Threshold
app.delete('/api/thresholds/:id', async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    await thresholdService.deleteThreshold(id);
    res.json({ success: true, message: 'Threshold deleted successfully' });
  } catch (error) {
    console.error('Error deleting threshold:', error);
    res.status(500).json({ success: false, error: 'Failed to delete threshold' });
  }
});

// α╕öα╕╢α╕ç Notifications α╕éα╕¡α╕ç Device
app.get('/api/alerts/device/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = Array.isArray(req.params.deviceId) ? req.params.deviceId[0] : req.params.deviceId;
    const { limit } = req.query;
    let limitValue = 50;
    if (limit && typeof limit === 'string') {
      limitValue = parseInt(limit);
    } else if (Array.isArray(limit) && limit.length > 0 && typeof limit[0] === 'string') {
      limitValue = parseInt(limit[0]);
    }
    const notifications = await thresholdService.getNotificationsByDevice(
      deviceId, 
      limitValue
    );
    res.json({ success: true, data: notifications });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch notifications' });
  }
});

// α╕öα╕╢α╕ç Notifications α╕ùα╕╡α╣êα╕óα╕▒α╕çα╣äα╕íα╣êα╣äα╕öα╣ëα╕¡α╣êα╕▓α╕Ö
app.get('/api/alerts/unread', async (req: Request, res: Response) => {
  try {
    const notifications = await thresholdService.getUnreadNotifications();
    res.json({ success: true, data: notifications, count: notifications.length });
  } catch (error) {
    console.error('Error fetching unread notifications:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch notifications' });
  }
});

// α╕ùα╕│α╣Çα╕äα╕úα╕╖α╣êα╕¡α╕çα╕½α╕íα╕▓α╕óα╕ºα╣êα╕▓α╕¡α╣êα╕▓α╕Öα╣üα╕Ñα╣ëα╕º
app.put('/api/alerts/:id/read', async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    await thresholdService.markNotificationAsRead(id);
    res.json({ success: true, message: 'Notification marked as read' });
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ success: false, error: 'Failed to update notification' });
  }
});

// α╕Ñα╕Ü Notification
app.delete('/api/alerts/:id', async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    await thresholdService.deleteNotification(id);
    res.json({ success: true, message: 'Notification deleted successfully' });
  } catch (error) {
    console.error('Error deleting notification:', error);
    res.status(500).json({ success: false, error: 'Failed to delete notification' });
  }
});

// α╕ùα╕öα╕¬α╕¡α╕Üα╕üα╕▓α╕úα╕¬α╕úα╣ëα╕▓α╕ç alert α╕öα╣ëα╕ºα╕óα╕òα╕Öα╣Çα╕¡α╕ç (test endpoint)
app.post('/api/alerts/test', async (req: Request, res: Response) => {
  try {
    const { deviceId, sensorType, value, message, level, userEmail, forceEmail } = req.body;

    const notification = await thresholdService.createNotification({
      deviceId: deviceId || 'TEST_DEVICE',
      sensorType: sensorType || 'temperature',
      message: message || `Test Alert - value ${(value ?? 0).toString()}`,
      severity: level || 'critical',
      currentValue: typeof value === 'number' ? value : Number(value ?? 0),
      thresholdValue: null,
      thresholdType: null,
    });

    db.notifications.push(notification);
    console.log(`[Test Alert Created] ${notification.message}`);

    const normalizedEmail = String(userEmail || '').trim().toLowerCase();
    let emailSent = false;
    let emailSkippedReason: string | null = null;

    if (normalizedEmail) {
      const exists = await isRegisteredUserEmail(normalizedEmail);
      if (!exists) {
        emailSkippedReason = 'Email is not a registered account';
      } else if (!forceEmail && db.notificationPreferences[normalizedEmail]?.emailEnabled === false) {
        emailSkippedReason = 'Email notifications are disabled';
      } else {
        const issueSummary = level === 'critical' || level === 'error'
          ? 'ค่าผิดปกติระดับรุนแรง'
          : 'ค่าผิดปกติระดับเฝ้าระวัง';
        const detailedMessage = `
          อุปกรณ์: ${notification.deviceId}
          เซ็นเซอร์: ${notification.sensorType}
          ปัญหา: ${issueSummary}
          ค่าปัจจุบัน: ${notification.currentValue}
          ระดับความรุนแรง: ${notification.severity}
          เวลา: ${notification.timestamp}
          รายละเอียด: ${notification.message}
        `;

        emailSent = await sendAlertEmail(
          normalizedEmail,
          `[ทดสอบ] แจ้งเตือนจากอุปกรณ์ ${notification.deviceId}`,
          detailedMessage
        );

        if (!emailSent) {
          emailSkippedReason = 'Email transport failed';
        }
      }
    } else {
      emailSkippedReason = 'No user email provided';
    }

    res.json({
      success: true,
      notification,
      email: {
        recipient: normalizedEmail || null,
        sent: emailSent,
        skippedReason: emailSkippedReason,
        transportMode: process.env.EMAIL_USER ? 'smtp' : 'dev-log',
      },
    });
  } catch (error) {
    console.error('[Test Alert Error]:', error);
    res.status(500).json({ success: false, error: 'Failed to create test alert' });
  }
});

// ==================== DEVICE REGISTRATION API ====================

// α╕Ñα╕çα╕ùα╕░α╣Çα╕Üα╕╡α╕óα╕Öα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╣âα╕½α╕íα╣ê
app.post('/api/devices/register', async (req: Request, res: Response) => {
  try {
    const { macAddress, ipAddress, typeHint, firmwareVersion } = req.body;
    
    if (!macAddress) {
      return res.status(400).json({
        success: false,
        error: 'macAddress is required'
      });
    }

    const device = await deviceRegistrationService.registerDevice({
      macAddress,
      ipAddress: ipAddress || 'unknown',
      type: typeHint || 'sensor',
      firmwareVersion: firmwareVersion || '1.0.0'
    });

    void broadcastDeviceSnapshot('register');

    res.json({
      success: true,
      message: 'Device registered successfully',
      data: device
    });
  } catch (error) {
    console.error('Error registering device:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to register device'
    });
  }
});

// α╕öα╕╢α╕çα╕úα╕▓α╕óα╕üα╕▓α╕úα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╕ùα╕▒α╣ëα╕çα╕½α╕íα╕ö
app.get('/api/devices', async (req: Request, res: Response) => {
  try {
    const devices = await deviceRegistrationService.getAllDevices();
    res.json({
      success: true,
      data: devices
    });
  } catch (error) {
    console.error('Error fetching devices:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch devices'
    });
  }
});

// α╕öα╕╢α╕çα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╕êα╕▓α╕ü ID
app.get('/api/devices/:id', async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const device = await deviceRegistrationService.getDeviceById(id);
    
    if (!device) {
      return res.status(404).json({
        success: false,
        error: 'Device not found'
      });
    }

    res.json({
      success: true,
      data: device
    });
  } catch (error) {
    console.error('Error fetching device:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device'
    });
  }
});

// α╕¡α╕▒α╕¢α╣Çα╕öα╕òα╕èα╕╖α╣êα╕¡α╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣î
app.put('/api/devices/:id/name', async (req: Request, res: Response) => {
  try {
    const { name } = req.body;
    
    if (!name) {
      return res.status(400).json({
        success: false,
        error: 'name is required'
      });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const device = await deviceRegistrationService.updateDeviceName(id, name);

    void broadcastDeviceSnapshot('update-name');
    
    res.json({
      success: true,
      message: 'Device name updated successfully',
      data: device
    });
  } catch (error) {
    console.error('Error updating device name:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update device name'
    });
  }
});

// α╕¡α╕▒α╕¢α╣Çα╕öα╕òα╕¢α╕úα╕░α╣Çα╕áα╕ùα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣î
app.put('/api/devices/:id/type', async (req: Request, res: Response) => {
  try {
    const { deviceType } = req.body;
    
    if (!deviceType) {
      return res.status(400).json({
        success: false,
        error: 'deviceType is required'
      });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const device = await deviceRegistrationService.updateDeviceType(id, deviceType);

    void broadcastDeviceSnapshot('update-type');
    
    res.json({
      success: true,
      message: 'Device type updated successfully',
      data: device
    });
  } catch (error) {
    console.error('Error updating device type:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update device type'
    });
  }
});

// α╕¡α╕▒α╕¢α╣Çα╕öα╕òα╕¬α╕ûα╕▓α╕Öα╕░α╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣î
app.put('/api/devices/:id/status', async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    
    if (!status) {
      return res.status(400).json({
        success: false,
        error: 'status is required'
      });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const device = await deviceRegistrationService.updateDeviceStatus(id, status);

    void broadcastDeviceSnapshot('update-status');
    
    res.json({
      success: true,
      message: 'Device status updated successfully',
      data: device
    });
  } catch (error) {
    console.error('Error updating device status:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update device status'
    });
  }
});

// α╕Ñα╕Üα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣î
app.delete('/api/devices/:id', async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    await deviceRegistrationService.deleteDevice(id);

    void broadcastDeviceSnapshot('delete');
    res.json({
      success: true,
      message: 'Device deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting device:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete device'
    });
  }
});

// ==================== DynamoDB API ====================

// GET: α╕éα╣ëα╕¡α╕íα╕╣α╕Ñ Sensor α╕òα╕▓α╕í deviceId
app.get('/api/sensor/data', async (req: Request, res: Response) => {
  // Disable caching for real-time sensor data
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    const { deviceId, limit } = req.query;

    if (!deviceId) {
      return res.status(400).json({
        success: false,
        error: 'deviceId is required',
      });
    }

    const data = await sensorService.getSensorData(
      deviceId as string,
      parseInt(limit as string) || 20
    );

    res.json({
      success: true,
      deviceId: deviceId,
      count: data.length,
      data: data,
    });
  } catch (error: any) {
    console.error('[API Error] getSensorData:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch sensor data',
      message: error.message,
    });
  }
});

// GET: α╕éα╣ëα╕¡α╕íα╕╣α╕Ñ Sensor α╕ùα╕▒α╣ëα╕çα╕½α╕íα╕ö
app.get('/api/sensor/all', async (req: Request, res: Response) => {
  try {
    const { limit } = req.query;
    const resolvedLimit = parseInt(limit as string) || 50;
    const data = await sensorService.getAllSensorData(resolvedLimit);
    const fallback = data.length > 0
      ? data
      : gatewayReadings.slice(0, resolvedLimit);

    res.json({
      success: true,
      count: fallback.length,
      data: fallback,
    });
  } catch (error: any) {
    console.error('[API Error] getAllSensorData:', error);
    const resolvedLimit = parseInt(req.query.limit as string) || 50;
    const fallback = gatewayReadings.slice(0, resolvedLimit);
    res.json({
      success: true,
      count: fallback.length,
      data: fallback,
      fallback: true,
    });
  }
});

// POST: Receive gateway sensor data (from local backend forward)
app.post('/api/gateway/live', (req: Request, res: Response) => {
  try {
    const record = req.body;

    if (!record || typeof record !== 'object') {
      return res.status(400).json({ error: 'Invalid request body' });
    }

    if (record.mac) {
      record.mac = normalizeMac(record.mac);
    }

    // Add to gateway readings
    const ingested = ingestGatewayReading(record);
    gatewayReadings.unshift(ingested);
    if (gatewayReadings.length > MAX_GATEWAY_READINGS) {
      gatewayReadings.length = MAX_GATEWAY_READINGS;
    }

    console.log('[API] 📥 [REQ] POST /api/gateway/live | Received sensor data from local backend');

    // Also save to DynamoDB in background (but don't wait for it)
    if (ingested.sensorId) {
      sensorService.saveSensorData(ingested as any).catch((error: any) => {
        console.warn('[API] ⚠️ [WARN] DynamoDB save failed in POST handler:', error.message);
      });
    }

    res.json({
      success: true,
      message: 'Sensor data received',
      deviceId: ingested.deviceId,
    });
  } catch (error: any) {
    console.error('[API] ❌ [ERR] POST /api/gateway/live error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// GET: Retrieve Gateway sensor data from MQTT (memory)
app.get('/api/gateway/live', (req: Request, res: Response) => {
  // Disable caching for real-time data
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  const { limit } = req.query;
  const resolvedLimit = parseInt(limit as string) || 50;
  
  // Filter readings by configurable live window
  const liveWindowStart = Date.now() - GATEWAY_LIVE_WINDOW_MS;
  const activeReadings = gatewayReadings.filter(reading => {
    const readingTime = new Date(reading.timestamp).getTime();
    return readingTime > liveWindowStart;
  });
  
  const data = activeReadings.slice(0, resolvedLimit);

  res.json({
    success: true,
    count: data.length,
    data: data,
  });
});

// GET: Retrieve 5 Devices with latest real readings (exclude seed data)
app.get('/api/gateway/devices', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    const now = Date.now();

    // Use only real MQTT readings (exclude seeded demo data)
    const realReadings = gatewayReadings
      .filter((reading) => normalizeMac(reading?.mac) && reading?.source !== 'seed')
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const latestByMac = new Map<string, any>();
    for (const reading of realReadings) {
      const mac = normalizeMac(reading.mac);
      if (!mac) continue;
      if (!latestByMac.has(mac)) {
        latestByMac.set(mac, reading);
      }
      getOrAssignGatewaySlot(mac);
    }

    const finalDevices: any[] = [];
    for (let slot = 1; slot <= MAX_GATEWAY_DEVICE_SLOTS; slot++) {
      const mac = gatewaySlotMacMap.get(slot) || null;
      const latestReading = mac ? latestByMac.get(mac) : null;
      const isOnline = Boolean(
        latestReading?.timestamp &&
        (now - new Date(latestReading.timestamp).getTime()) < GATEWAY_ONLINE_WINDOW_MS
      );

      finalDevices.push({
        deviceId: latestReading?.deviceId || `esp32-${slot.toString().padStart(2, '0')}`,
        name: `โหนด ${slot}`,
        location: `Location ${slot}`,
        mac,
        temperature: isOnline ? (latestReading?.temperature ?? null) : null,
        humidity: isOnline ? (latestReading?.humidity ?? null) : null,
        light: isOnline ? (latestReading?.light ?? null) : null,
        soil: isOnline ? (latestReading?.soil ?? null) : null,
        battery: isOnline ? (latestReading?.battery ?? null) : null,
        rssi: isOnline ? (latestReading?.rssi ?? null) : null,
        timestamp: isOnline ? latestReading?.timestamp : null,
        status: isOnline ? 'online' : 'offline',
      });
    }

    console.log(`[API] /api/gateway/devices - Returning ${finalDevices.length} devices (${finalDevices.filter((d) => d.status === 'online').length} online)`);

    res.json({
      success: true,
      count: finalDevices.length,
      data: finalDevices,
    });
  } catch (error: any) {
    console.error('[API Error] getGatewayDevices:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch devices',
      message: error.message,
    });
  }
});

// ==================== Gateway Status (WiFi, RSSI, Node Count) ====================
app.get('/api/gateway/status', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  
  try {
    const now = Date.now();

    // Get real readings (exclude seed data)
    const realReadings = gatewayReadings
      .filter((reading) => normalizeMac(reading?.mac) && reading?.source !== 'seed')
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    // Count unique online nodes
    const uniqueMacs = new Map<string, any>();
    realReadings.forEach(reading => {
      const mac = normalizeMac(reading.mac);
      if (mac && !uniqueMacs.has(mac)) {
        uniqueMacs.set(mac, reading);
      }
    });

    // Get latest reading for RSSI and WiFi info
    const latestReading = realReadings[0];
    const lastRssi = latestReading?.rssi ?? -50;
    
    // Count online nodes
    let onlineCount = 0;
    uniqueMacs.forEach((reading) => {
      if (reading.timestamp && (now - new Date(reading.timestamp).getTime()) < GATEWAY_ONLINE_WINDOW_MS) {
        onlineCount++;
      }
    });

    // Calculate WiFi quality based on RSSI
    let wifiQuality = 'Unknown';
    let wifiStatus = 'Disconnected';
    
    if (lastRssi > -50) {
      wifiQuality = 'Excellent';
      wifiStatus = 'Connected';
    } else if (lastRssi > -60) {
      wifiQuality = 'Good';
      wifiStatus = 'Connected';
    } else if (lastRssi > -70) {
      wifiQuality = 'Fair';
      wifiStatus = 'Connected';
    } else if (lastRssi > -80) {
      wifiQuality = 'Weak';
      wifiStatus = 'Connected';
    } else {
      wifiQuality = 'Very Weak';
      wifiStatus = 'Poor Connection';
    }

    // Uptime (from server start time)
    const uptime = Math.floor((Date.now() - serverStartTime) / 1000); // seconds
    const uptimeHours = Math.floor(uptime / 3600);
    const uptimeMinutes = Math.floor((uptime % 3600) / 60);
    const uptimeSeconds = uptime % 60;
    const uptimeString = `${uptimeHours}h ${uptimeMinutes}m ${uptimeSeconds}s`;

    console.log('[API] Gateway Status - Online: ' + onlineCount + '/' + uniqueMacs.size + ', RSSI: ' + lastRssi + ' dBm');

    res.json({
      success: true,
      gateway: {
        wifiStatus: wifiStatus,
        wifiQuality: wifiQuality,
        rssi: lastRssi,
        activeNodes: onlineCount,
        totalNodes: MAX_GATEWAY_DEVICE_SLOTS,
        uptime: uptimeString,
        uptimeSeconds: uptime,
        lastUpdate: latestReading?.timestamp || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('[API Error] getGatewayStatus:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch gateway status',
      message: error.message,
    });
  }
});

app.get('/api/gateway/history', (req: Request, res: Response) => {
  const range = req.query.range ?? '24h';
  if (range !== '1h' && range !== '24h' && range !== '7d') {
    return res.status(400).json({ error: 'Expected 1h, 24h or 7d' });
  }
  res.set('Cache-Control', 'no-store');
  return res.json({ success: true, data: readHistory(range) });
});

// ==================== Trends & Analytics Endpoints ====================

// GET: Temperature & Humidity Trends (past 24 hours, hourly averages)
app.get('/api/trends/temperature-humidity', (req: Request, res: Response) => {
  try {
    const hours = parseInt(req.query.hours as string) || 24;
    const deviceId = req.query.deviceId as string || undefined;
    const now = Date.now();
    const msPerHour = 60 * 60 * 1000;
    
    // Create time buckets for each hour
    const trendData: any[] = [];
    
    for (let i = hours - 1; i >= 0; i--) {
      const bucketStart = now - (i + 1) * msPerHour;
      const bucketEnd = now - i * msPerHour;
      
      // Filter readings in this hour, optionally by deviceId
      const readings = gatewayReadings.filter(r => {
        const timestamp = new Date(r.timestamp).getTime();
        const inTimeRange = timestamp >= bucketStart && timestamp < bucketEnd;
        const matchesDevice = !deviceId || r.deviceId === deviceId;
        return inTimeRange && matchesDevice;
      });
      
      if (readings.length > 0) {
        const tempSum = readings.reduce((sum, r) => sum + (r.temperature || 0), 0);
        const humSum = readings.reduce((sum, r) => sum + (r.humidity || 0), 0);
        const avgTemp = tempSum / readings.length;
        const avgHum = humSum / readings.length;
        
        const bucketHour = new Date(bucketEnd);
        trendData.push({
          time: `${String(bucketHour.getHours()).padStart(2, '0')}:00`,
          timestamp: bucketEnd,
          temperature: Math.round(avgTemp * 10) / 10,
          humidity: Math.round(avgHum * 10) / 10,
          pointCount: readings.length,
        });
      }
    }
    
    res.json({
      success: true,
      metric: 'temperature_humidity',
      hours,
      count: trendData.length,
      data: trendData,
    });
  } catch (error: any) {
    console.error('[API Error] getTrendTemperatureHumidity:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch trends',
      message: error.message,
    });
  }
});

// GET: Light Intensity & Soil Moisture Trends (past 24 hours, hourly averages)
app.get('/api/trends/light-soil', (req: Request, res: Response) => {
  try {
    const hours = parseInt(req.query.hours as string) || 24;
    const deviceId = req.query.deviceId as string || undefined;
    const now = Date.now();
    const msPerHour = 60 * 60 * 1000;
    
    const trendData: any[] = [];
    
    for (let i = hours - 1; i >= 0; i--) {
      const bucketStart = now - (i + 1) * msPerHour;
      const bucketEnd = now - i * msPerHour;
      
      const readings = gatewayReadings.filter(r => {
        const timestamp = new Date(r.timestamp).getTime();
        const inTimeRange = timestamp >= bucketStart && timestamp < bucketEnd;
        const matchesDevice = !deviceId || r.deviceId === deviceId;
        return inTimeRange && matchesDevice;
      });
      
      if (readings.length > 0) {
        const lightSum = readings.reduce((sum, r) => sum + (r.light || 0), 0);
        const soilSum = readings.reduce((sum, r) => sum + (r.soil || 0), 0);
        const avgLight = lightSum / readings.length;
        const avgSoil = soilSum / readings.length;
        
        const bucketHour = new Date(bucketEnd);
        trendData.push({
          time: `${String(bucketHour.getHours()).padStart(2, '0')}:00`,
          timestamp: bucketEnd,
          lightIntensity: Math.round(avgLight),
          soilMoisture: Math.round(avgSoil * 10) / 10,
          pointCount: readings.length,
        });
      }
    }
    
    res.json({
      success: true,
      metric: 'light_soil',
      hours,
      count: trendData.length,
      data: trendData,
    });
  } catch (error: any) {
    console.error('[API Error] getTrendLightSoil:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch trends',
      message: error.message,
    });
  }
});

// GET: Battery Level Trends (past 24 hours, hourly averages)
app.get('/api/trends/battery', (req: Request, res: Response) => {
  try {
    const hours = parseInt(req.query.hours as string) || 24;
    const deviceId = req.query.deviceId as string || undefined;
    const now = Date.now();
    const msPerHour = 60 * 60 * 1000;
    
    const trendData: any[] = [];
    
    for (let i = hours - 1; i >= 0; i--) {
      const bucketStart = now - (i + 1) * msPerHour;
      const bucketEnd = now - i * msPerHour;
      
      const readings = gatewayReadings.filter(r => {
        const timestamp = new Date(r.timestamp).getTime();
        const inTimeRange = timestamp >= bucketStart && timestamp < bucketEnd;
        const matchesDevice = !deviceId || r.deviceId === deviceId;
        return inTimeRange && matchesDevice;
      });
      
      if (readings.length > 0) {
        const batterySum = readings.reduce((sum, r) => sum + (r.battery || 0), 0);
        const avgBattery = batterySum / readings.length;
        
        const bucketHour = new Date(bucketEnd);
        trendData.push({
          time: `${String(bucketHour.getHours()).padStart(2, '0')}:00`,
          timestamp: bucketEnd,
          batteryLevel: Math.round(avgBattery * 100) / 100,
          pointCount: readings.length,
        });
      }
    }
    
    res.json({
      success: true,
      metric: 'battery',
      hours,
      count: trendData.length,
      data: trendData,
    });
  } catch (error: any) {
    console.error('[API Error] getTrendBattery:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch trends',
      message: error.message,
    });
  }
});

// GET: System Overview & Stats
app.get('/api/dashboard/overview', (req: Request, res: Response) => {
  try {
    // Get latest readings from each device
    const deviceMap = new Map<string, any>();
    
    gatewayReadings.forEach(reading => {
      const mac = reading.mac || reading.deviceId;
      if (!deviceMap.has(mac) || new Date(reading.timestamp) > new Date(deviceMap.get(mac).timestamp)) {
        deviceMap.set(mac, reading);
      }
    });
    
    const latestReadings = Array.from(deviceMap.values());
    const onlineDevices = latestReadings.filter((r) => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      return new Date(r.timestamp).getTime() > fiveMinutesAgo;
    });
    
    // Calculate averages
    const stats = {
      totalDevices: deviceMap.size,
      onlineDevices: onlineDevices.length,
      offlineDevices: deviceMap.size - onlineDevices.length,
      avgTemperature: latestReadings.length > 0
        ? Math.round((latestReadings.reduce((sum, r) => sum + (r.temperature || 0), 0) / latestReadings.length) * 10) / 10
        : 0,
      avgHumidity: latestReadings.length > 0
        ? Math.round((latestReadings.reduce((sum, r) => sum + (r.humidity || 0), 0) / latestReadings.length) * 10) / 10
        : 0,
      avgLight: latestReadings.length > 0
        ? Math.round(latestReadings.reduce((sum, r) => sum + (r.light || 0), 0) / latestReadings.length)
        : 0,
      avgSoil: latestReadings.length > 0
        ? Math.round((latestReadings.reduce((sum, r) => sum + (r.soil || 0), 0) / latestReadings.length) * 10) / 10
        : 0,
      avgBattery: latestReadings.length > 0
        ? Math.round((latestReadings.reduce((sum, r) => sum + (r.battery || 0), 0) / latestReadings.length) * 100) / 100
        : 0,
      systemStatus: onlineDevices.length > 0 ? 'working' : 'offline',
      statusMessage: onlineDevices.length === deviceMap.size 
        ? 'α╕ùα╕│α╕çα╕▓α╕Öα╕¢α╕üα╕òα╕┤' 
        : onlineDevices.length > 0 
        ? `${onlineDevices.length}/${deviceMap.size} α╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╕¡α╕¡α╕Öα╣äα╕Ñα╕Öα╣î` 
        : 'α╕úα╕░α╕Üα╕Üα╕¡α╕¡α╕ƒα╣äα╕Ñα╕Öα╣î',
    };
    
    res.json({
      success: true,
      data: stats,
    });
  } catch (error: any) {
    console.error('[API Error] getDashboardOverview:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch dashboard overview',
      message: error.message,
    });
  }
});

// GET: Sensor Data α╕òα╕▓α╕íα╕èα╣êα╕ºα╕çα╣Çα╕ºα╕Ñα╕▓
app.get('/api/sensor/timerange', async (req: Request, res: Response) => {
  try {
    const { deviceId, startTime, endTime } = req.query;

    if (!deviceId || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        error: 'deviceId, startTime, and endTime are required',
      });
    }

    const data = await sensorService.getSensorDataByTimeRange(
      deviceId as string,
      parseInt(startTime as string),
      parseInt(endTime as string)
    );

    res.json({
      success: true,
      deviceId: deviceId,
      count: data.length,
      data: data,
    });
  } catch (error: any) {
    console.error('[API Error] getSensorDataByTimeRange:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch sensor data by time range',
      message: error.message,
    });
  }
});

// GET: α╕¬α╕ûα╕▓α╕Öα╕░α╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╕òα╕▓α╕í deviceId
app.get('/api/device/status/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = Array.isArray(req.params.deviceId) ? req.params.deviceId[0] : req.params.deviceId;
    const device = await deviceService.getDeviceStatus(deviceId);

    if (!device) {
      return res.status(404).json({
        success: false,
        error: 'Device not found',
      });
    }

    res.json({
      success: true,
      device: device,
    });
  } catch (error: any) {
    console.error('[API Error] getDeviceStatus:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device status',
      message: error.message,
    });
  }
});

// GET: α╕¬α╕ûα╕▓α╕Öα╕░α╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╕ùα╕▒α╣ëα╕çα╕½α╕íα╕ö
app.get('/api/device/all', async (req: Request, res: Response) => {
  try {
    const devices = await deviceService.getAllDevices();

    res.json({
      success: true,
      count: devices.length,
      devices: devices,
    });
  } catch (error: any) {
    console.error('[API Error] getAllDevices:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch all devices',
      message: error.message,
    });
  }
});

// POST: α╕¡α╕▒α╕¢α╣Çα╕öα╕òα╕¬α╕ûα╕▓α╕Öα╕░α╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣î
app.post('/api/device/update', async (req: Request, res: Response) => {
  try {
    const { deviceId, status, data } = req.body;

    if (!deviceId || !status) {
      return res.status(400).json({
        success: false,
        error: 'deviceId and status are required',
      });
    }

    const updatedDevice = await deviceService.updateDeviceStatus(
      deviceId,
      status,
      data || {}
    );

    res.json({
      success: true,
      message: 'Device status updated',
      device: updatedDevice,
    });
  } catch (error: any) {
    console.error('[API Error] updateDeviceStatus:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update device status',
      message: error.message,
    });
  }
});

// POST: α╕¬α╕úα╣ëα╕▓α╕çα╕¡α╕╕α╕¢α╕üα╕úα╕ôα╣îα╣âα╕½α╕íα╣ê
app.post('/api/device/create', async (req: Request, res: Response) => {
  try {
    const { deviceId, name, type, location } = req.body;

    if (!deviceId || !name || !type) {
      return res.status(400).json({
        success: false,
        error: 'deviceId, name, and type are required',
      });
    }

    const newDevice = await deviceService.createDevice(
      deviceId,
      name,
      type,
      location
    );

    res.status(201).json({
      success: true,
      message: 'Device created successfully',
      device: newDevice,
    });
  } catch (error: any) {
    console.error('[API Error] createDevice:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create device',
      message: error.message,
    });
  }
});

// ==================== Authentication Routes ====================

// Register new user
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'α╕üα╕úα╕╕α╕ôα╕▓α╕úα╕░α╕Üα╕╕α╕¡α╕╡α╣Çα╕íα╕Ñα╣üα╕Ñα╕░α╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Ö' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ error: 'α╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Öα╕òα╣ëα╕¡α╕çα╕íα╕╡α╕¡α╕óα╣êα╕▓α╕çα╕Öα╣ëα╕¡α╕ó 6 α╕òα╕▒α╕ºα╕¡α╕▒α╕üα╕⌐α╕ú' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    // Check if user already exists - try QueryCommand first, fallback to ScanCommand
    let existingUser = null;
    try {
      const checkParams = {
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        IndexName: 'EmailIndex',
        KeyConditionExpression: 'email = :email',
        ExpressionAttributeValues: {
          ':email': normalizedEmail
        }
      };
      const result = await dynamoDb.send(new QueryCommand(checkParams));
      if (result.Items && result.Items.length > 0) {
        existingUser = result.Items[0];
      }
    } catch (queryError) {
      // EmailIndex might not exist, fallback to Scan
      console.warn('[Register] QueryCommand failed, trying ScanCommand:', queryError);
      
      try {
        const scanParams = {
          TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
          FilterExpression: 'email = :email',
          ExpressionAttributeValues: {
            ':email': normalizedEmail
          }
        };

        const scanResult = await dynamoDb.send(new ScanCommand(scanParams));
        if (scanResult.Items && scanResult.Items.length > 0) {
          existingUser = scanResult.Items[0];
        }
      } catch (scanError) {
        console.warn('[Register] Both Query and Scan failed:', scanError);
      }
    }

    if (existingUser) {
      return res.status(400).json({ error: 'α╕¡α╕╡α╣Çα╕íα╕Ñα╕Öα╕╡α╣ëα╕ûα╕╣α╕üα╣âα╕èα╣ëα╕Ñα╕çα╕ùα╕░α╣Çα╕Üα╕╡α╕óα╕Öα╣üα╕Ñα╣ëα╕º' });
    }

    // Hash password
    const passwordHash = await hashPassword(password);
    const userId = randomUUID();
    const role = 'user';
    const createdAt = new Date().toISOString();

    // Generate and store refresh token hash (rotation on login/refresh)
    const accessToken = generateAccessToken({ userId, email: normalizedEmail, role });
    const refreshToken = generateRefreshToken({ userId, email: normalizedEmail, role });
    const refreshTokenHash = await hashPassword(refreshToken);
    const refreshTokenExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

    // Create user in DynamoDB
    const params = {
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Item: {
        userId,
        email: normalizedEmail,
        name: name || '',
        role,
        passwordHash,
        refreshTokenHash,
        refreshTokenExpiresAt,
        createdAt,
        updatedAt: createdAt
      }
    };

    try {
      await dynamoDb.send(new PutCommand(params));
    } catch (putError) {
      console.error('[Register] Failed to create user:', putError);
      return res.status(500).json({ error: 'α╣äα╕íα╣êα╕¬α╕▓α╕íα╕▓α╕úα╕ûα╕¬α╕úα╣ëα╕▓α╕çα╕Üα╕▒α╕ìα╕èα╕╡α╕£α╕╣α╣ëα╣âα╕èα╣ëα╣äα╕öα╣ë α╕üα╕úα╕╕α╕ôα╕▓α╕Ñα╕¡α╕çα╣âα╕½α╕íα╣êα╕¡α╕╡α╕üα╕äα╕úα╕▒α╣ëα╕ç' });
    }

    // Send welcome email notification (non-blocking)
    try {
      sendWelcomeEmail({
        email: email.toLowerCase().trim(),
        name: name || 'α╕£α╕╣α╣ëα╣âα╕èα╣ëα╕çα╕▓α╕Öα╣âα╕½α╕íα╣ê',
        userId
      }).then((emailSent) => {
        // Log notification to DynamoDB
        logNotification(
          dynamoDb,
          userId,
          email.toLowerCase().trim(),
          'welcome',
          emailSent ? 'sent' : 'failed',
          emailSent ? 'α╕¬α╣êα╕çα╕¡α╕╡α╣Çα╕íα╕Ñα╕òα╣ëα╕¡α╕Öα╕úα╕▒α╕Üα╕¬α╕│α╣Çα╕úα╣çα╕ê' : 'α╣äα╕íα╣êα╕¬α╕▓α╕íα╕▓α╕úα╕ûα╕¬α╣êα╕çα╕¡α╕╡α╣Çα╕íα╕Ñα╣äα╕öα╣ë'
        );
      });
    } catch (emailError) {
      console.warn('[Register] Failed to send welcome email:', emailError);
    }

    setAuthCookies(res, accessToken, refreshToken);

    res.status(201).json({
      success: true,
      accessToken,
      user: {
        userId,
        email: normalizedEmail,
        name: name || '',
        role,
        createdAt: params.Item.createdAt
      },
      message: 'α╕Ñα╕çα╕ùα╕░α╣Çα╕Üα╕╡α╕óα╕Öα╕¬α╕│α╣Çα╕úα╣çα╕ê! α╕üα╕úα╕╕α╕ôα╕▓α╕òα╕úα╕ºα╕êα╕¬α╕¡α╕Üα╕¡α╕╡α╣Çα╕íα╕Ñα╕éα╕¡α╕çα╕äα╕╕α╕ô'
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'α╕Ñα╕çα╕ùα╕░α╣Çα╕Üα╕╡α╕óα╕Öα╣äα╕íα╣êα╕¬α╕│α╣Çα╕úα╣çα╕ê' });
  }
});

// Request password reset
app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'กรุณากรอกอีเมล' });
    }

    const normalizedEmail = String(email).toLowerCase().trim();

    // Find user by email using GSI (EmailIndex)
    let user: any = null;
    try {
      const queryParams = {
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        IndexName: 'EmailIndex',
        KeyConditionExpression: 'email = :email',
        ExpressionAttributeValues: {
          ':email': normalizedEmail
        }
      };
      const result = await dynamoDb.send(new QueryCommand(queryParams));
      if (result.Items && result.Items.length > 0) {
        user = result.Items[0];
      }
    } catch (queryError) {
      console.error('[Forgot Password] Query via EmailIndex failed. Ensure GSI "EmailIndex" exists on email.', queryError);
      return res.status(500).json({ error: 'ไม่สามารถดำเนินการได้ กรุณาลองใหม่อีกครั้ง' });
    }

    // Respond success even if not found to avoid user enumeration
    if (!user) {
      return res.json({ success: true, message: 'หากอีเมลถูกต้อง ระบบได้ส่งลิงก์รีเซ็ตรหัสผ่านให้แล้ว' });
    }

    const resetToken = randomUUID();
    const resetTokenHash = await hashPassword(resetToken);
    const resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 minutes

    try {
      await dynamoDb.send(new UpdateCommand({
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        Key: { userId: user.userId },
        UpdateExpression: 'SET resetTokenHash = :hash, resetTokenExpiresAt = :exp, updatedAt = :updatedAt',
        ExpressionAttributeValues: {
          ':hash': resetTokenHash,
          ':exp': resetTokenExpiresAt,
          ':updatedAt': new Date().toISOString(),
        },
      }));
    } catch (updateError) {
      console.error('[Forgot Password] Failed to store reset token:', updateError);
      return res.status(500).json({ error: 'ไม่สามารถสร้างลิงก์รีเซ็ตรหัสผ่านได้' });
    }

    // Send reset email in background so UI responds quickly on free-tier cold starts.
    console.log('[Forgot Password] Queueing reset email to:', normalizedEmail);
    setImmediate(async () => {
      try {
        const firstAttempt = await sendPasswordResetEmail({
          email: normalizedEmail,
          name: user.name || 'ผู้ใช้งาน',
          userId: user.userId,
          token: resetToken,
        });

        if (firstAttempt) {
          console.log('[Forgot Password] Reset email sent successfully');
          return;
        }

        console.warn('[Forgot Password] First send failed, retrying once...');
        await new Promise((resolve) => setTimeout(resolve, 2000));

        const secondAttempt = await sendPasswordResetEmail({
          email: normalizedEmail,
          name: user.name || 'ผู้ใช้งาน',
          userId: user.userId,
          token: resetToken,
        });

        if (secondAttempt) {
          console.log('[Forgot Password] Reset email sent successfully on retry');
        } else {
          console.error('[Forgot Password] Reset email failed after retry');
        }
      } catch (err) {
        console.error('[Forgot Password] Exception sending reset email:', err);
      }
    });

    return res.json({ success: true, message: 'หากอีเมลถูกต้อง ระบบได้ส่งลิงก์รีเซ็ตรหัสผ่านให้แล้ว' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'ไม่สามารถดำเนินการได้ กรุณาลองใหม่อีกครั้ง' });
  }
});

// Reset password
app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
  try {
    const { token, userId, newPassword } = req.body;

    if (!token || !userId || !newPassword) {
      return res.status(400).json({ error: 'α╕éα╣ëα╕¡α╕íα╕╣α╕Ñα╣äα╕íα╣êα╕äα╕úα╕Üα╕ûα╣ëα╕ºα╕Ö' });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'α╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Öα╕òα╣ëα╕¡α╕çα╕íα╕╡α╕¡α╕óα╣êα╕▓α╕çα╕Öα╣ëα╕¡α╕ó 6 α╕òα╕▒α╕ºα╕¡α╕▒α╕üα╕⌐α╕ú' });
    }

    const userResult = await dynamoDb.send(new GetCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Key: { userId },
    }));

    if (!userResult.Item) {
      return res.status(400).json({ error: 'α╕Ñα╕┤α╕çα╕üα╣îα╕úα╕╡α╣Çα╕ïα╣çα╕òα╣äα╕íα╣êα╕ûα╕╣α╕üα╕òα╣ëα╕¡α╕çα╕½α╕úα╕╖α╕¡α╕½α╕íα╕öα╕¡α╕▓α╕óα╕╕' });
    }

    const user = userResult.Item as any;

    if (!user.resetTokenHash || !user.resetTokenExpiresAt) {
      return res.status(400).json({ error: 'α╕Ñα╕┤α╕çα╕üα╣îα╕úα╕╡α╣Çα╕ïα╣çα╕òα╣äα╕íα╣êα╕ûα╕╣α╕üα╕òα╣ëα╕¡α╕çα╕½α╕úα╕╖α╕¡α╕½α╕íα╕öα╕¡α╕▓α╕óα╕╕' });
    }

    if (new Date(user.resetTokenExpiresAt).getTime() < Date.now()) {
      return res.status(400).json({ error: 'α╕Ñα╕┤α╕çα╕üα╣îα╕úα╕╡α╣Çα╕ïα╣çα╕òα╕½α╕íα╕öα╕¡α╕▓α╕óα╕╕α╣üα╕Ñα╣ëα╕º' });
    }

    const tokenValid = await verifyPassword(token, user.resetTokenHash);
    if (!tokenValid) {
      return res.status(400).json({ error: 'α╕Ñα╕┤α╕çα╕üα╣îα╕úα╕╡α╣Çα╕ïα╣çα╕òα╣äα╕íα╣êα╕ûα╕╣α╕üα╕òα╣ëα╕¡α╕çα╕½α╕úα╕╖α╕¡α╕½α╕íα╕öα╕¡α╕▓α╕óα╕╕' });
    }

    const newPasswordHash = await hashPassword(newPassword);

    await dynamoDb.send(new UpdateCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Key: { userId },
      UpdateExpression: 'SET passwordHash = :pwd, updatedAt = :updatedAt REMOVE resetTokenHash, resetTokenExpiresAt',
      ExpressionAttributeValues: {
        ':pwd': newPasswordHash,
        ':updatedAt': new Date().toISOString(),
      },
    }));

    return res.json({ success: true, message: 'α╕úα╕╡α╣Çα╕ïα╣çα╕òα╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Öα╕¬α╕│α╣Çα╕úα╣çα╕êα╣üα╕Ñα╣ëα╕º α╕üα╕úα╕╕α╕ôα╕▓α╣Çα╕éα╣ëα╕▓α╕¬α╕╣α╣êα╕úα╕░α╕Üα╕Üα╣âα╕½α╕íα╣ê' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'α╣äα╕íα╣êα╕¬α╕▓α╕íα╕▓α╕úα╕ûα╕úα╕╡α╣Çα╕ïα╣çα╕òα╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Öα╣äα╕öα╣ë α╕üα╕úα╕╕α╕ôα╕▓α╕Ñα╕¡α╕çα╣âα╕½α╕íα╣êα╕¡α╕╡α╕üα╕äα╕úα╕▒α╣ëα╕ç' });
  }
});

// Login user
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'α╕üα╕úα╕╕α╕ôα╕▓α╕úα╕░α╕Üα╕╕α╕¡α╕╡α╣Çα╕íα╕Ñα╣üα╕Ñα╕░α╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Ö' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const rateKey = `${req.ip || 'unknown'}:${normalizedEmail}`;
    const attempt = incrementLoginAttempt(rateKey);
    if (attempt.blocked) {
      return res.status(429).json({ error: 'α╕₧α╕óα╕▓α╕óα╕▓α╕íα╣Çα╕éα╣ëα╕▓α╕¬α╕╣α╣êα╕úα╕░α╕Üα╕Üα╕½α╕Ñα╕▓α╕óα╕äα╕úα╕▒α╣ëα╕çα╣Çα╕üα╕┤α╕Öα╣äα╕¢ α╕üα╕úα╕╕α╕ôα╕▓α╕úα╕¡α╕¬α╕▒α╕üα╕äα╕úα╕╣α╣êα╣üα╕Ñα╣ëα╕ºα╕Ñα╕¡α╕çα╣âα╕½α╕íα╣êα╕¡α╕╡α╕üα╕äα╕úα╕▒α╣ëα╕ç' });
    }

    // Find user by email - try QueryCommand first, fallback to ScanCommand
    let user = null;
    try {
      const queryParams = {
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        IndexName: 'EmailIndex',
        KeyConditionExpression: 'email = :email',
        ExpressionAttributeValues: {
          ':email': normalizedEmail
        }
      };

      const result = await dynamoDb.send(new QueryCommand(queryParams));
      if (result.Items && result.Items.length > 0) {
        user = result.Items[0];
      }
    } catch (queryError: any) {
      // EmailIndex might not exist, fallback to Scan
      console.warn('[Login] QueryCommand failed, trying ScanCommand');
      
      try {
        const scanParams = {
          TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
          FilterExpression: 'email = :email',
          ExpressionAttributeValues: {
            ':email': normalizedEmail
          }
        };

        const scanResult = await dynamoDb.send(new ScanCommand(scanParams));
        if (scanResult.Items && scanResult.Items.length > 0) {
          user = scanResult.Items[0];
        }
      } catch (scanError: any) {
        // Both DynamoDB methods failed - check mock users
        if (queryError.name === 'UnrecognizedClientException' || scanError.name === 'UnrecognizedClientException') {
          console.log('[Login] DynamoDB unavailable, checking mock users');
          user = mockUsers.get(normalizedEmail) || null;
        } else {
          console.error('[Login] Both Query and Scan failed:', scanError);
        }
      }
    }

    if (!user) {
      return res.status(401).json({ error: 'α╕¡α╕╡α╣Çα╕íα╕Ñα╕½α╕úα╕╖α╕¡α╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Öα╣äα╕íα╣êα╕ûα╕╣α╕üα╕òα╣ëα╕¡α╕ç' });
    }

    // Verify password
    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: 'α╕¡α╕╡α╣Çα╕íα╕Ñα╕½α╕úα╕╖α╕¡α╕úα╕½α╕▒α╕¬α╕£α╣êα╕▓α╕Öα╣äα╕íα╣êα╕ûα╕╣α╕üα╕òα╣ëα╕¡α╕ç' });
    }

    const role = user.role || 'user';

    // Rotate refresh token
    const accessToken = generateAccessToken({ userId: user.userId, email: normalizedEmail, role });
    const refreshToken = generateRefreshToken({ userId: user.userId, email: normalizedEmail, role });
    const refreshTokenHash = await hashPassword(refreshToken);
    const refreshTokenExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

    // Update refresh token in DynamoDB (skip for mock users)
    const isMockUser = mockUsers.has(normalizedEmail);
    if (!isMockUser) {
      try {
        await dynamoDb.send(new UpdateCommand({
          TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
          Key: { userId: user.userId },
          UpdateExpression: 'SET refreshTokenHash = :hash, refreshTokenExpiresAt = :exp, updatedAt = :updatedAt',
          ExpressionAttributeValues: {
            ':hash': refreshTokenHash,
            ':exp': refreshTokenExpiresAt,
            ':updatedAt': new Date().toISOString(),
          },
        }));
      } catch (updateError: any) {
        if (updateError.name !== 'UnrecognizedClientException') {
          console.warn('[Login] Failed to update refresh token:', updateError);
        }
        // Don't fail the entire login, just warn
      }
    } else {
      // Update mock user in memory
      const mockUser = mockUsers.get(normalizedEmail);
      if (mockUser) {
        mockUser.refreshTokenHash = refreshTokenHash;
        mockUser.refreshTokenExpiresAt = refreshTokenExpiresAt;
        mockUser.updatedAt = new Date().toISOString();
      }
    }

    // Log login notification (skip for mock users)
    if (!isMockUser) {
      try {
        logNotification(
          dynamoDb,
          user.userId,
          normalizedEmail,
          'login',
          'sent',
          `User logged in successfully at ${new Date().toLocaleString('th-TH')}`
        );
      } catch (logError: any) {
        if (logError.name !== 'UnrecognizedClientException') {
          console.warn('[Login] Failed to log notification:', logError);
        }
      }
    }

    setAuthCookies(res, accessToken, refreshToken);
    loginAttempts[rateKey] = { count: 0, firstAttempt: Date.now() };

    res.json({
      success: true,
      accessToken,
      user: {
        userId: user.userId,
        email: normalizedEmail,
        name: user.name || '',
        role,
        createdAt: user.createdAt
      },
      message: 'α╣Çα╕éα╣ëα╕▓α╕¬α╕╣α╣êα╕úα╕░α╕Üα╕Üα╕¬α╕│α╣Çα╕úα╣çα╕ê'
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'α╣äα╕íα╣êα╕¬α╕▓α╕íα╕▓α╕úα╕ûα╣Çα╕éα╣ëα╕▓α╕¬α╕╣α╣êα╕úα╕░α╕Üα╕Üα╣äα╕öα╣ë α╕üα╕úα╕╕α╕ôα╕▓α╕Ñα╕¡α╕çα╣âα╕½α╕íα╣êα╕¡α╕╡α╕üα╕äα╕úα╕▒α╣ëα╕ç' });
  }
});

// Refresh access token using refresh token rotation
app.post('/api/auth/refresh', async (req: Request, res: Response) => {
  try {
    const incomingRefresh = (req as any).cookies?.refreshToken || req.body?.refreshToken || req.headers['x-refresh-token'];

    if (!incomingRefresh || typeof incomingRefresh !== 'string') {
      return res.status(401).json({ error: 'No refresh token provided' });
    }

    const decoded = verifyRefreshToken(incomingRefresh);
    if (!decoded) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    // Try to get user from DynamoDB first, fallback to mock users
    let user: any = null;
    let isMockUser = false;
    
    try {
      const userResult = await dynamoDb.send(new GetCommand({
        TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
        Key: { userId: decoded.userId },
      }));

      if (userResult.Item) {
        user = userResult.Item;
      }
    } catch (dbError: any) {
      if (dbError.name === 'UnrecognizedClientException') {
        // Check mock users
        for (const [email, mockUser] of mockUsers.entries()) {
          if (mockUser.userId === decoded.userId) {
            user = mockUser;
            isMockUser = true;
            break;
          }
        }
      } else {
        console.error('[Refresh] Failed to get user:', dbError);
      }
    }

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!user.refreshTokenHash || !user.refreshTokenExpiresAt) {
      return res.status(401).json({ error: 'Refresh token revoked' });
    }

    if (new Date(user.refreshTokenExpiresAt).getTime() < Date.now()) {
      return res.status(401).json({ error: 'Refresh token expired' });
    }

    const tokenMatch = await verifyPassword(incomingRefresh, user.refreshTokenHash);
    if (!tokenMatch) {
      return res.status(401).json({ error: 'Refresh token mismatch' });
    }

    const role = user.role || 'user';
    const accessToken = generateAccessToken({ userId: user.userId, email: user.email, role });
    const refreshToken = generateRefreshToken({ userId: user.userId, email: user.email, role });
    const refreshTokenHash = await hashPassword(refreshToken);
    const refreshTokenExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

    // Update refresh token (DynamoDB or mock users)
    if (!isMockUser) {
      try {
        await dynamoDb.send(new UpdateCommand({
          TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
          Key: { userId: user.userId },
          UpdateExpression: 'SET refreshTokenHash = :hash, refreshTokenExpiresAt = :exp, updatedAt = :updatedAt',
          ExpressionAttributeValues: {
            ':hash': refreshTokenHash,
            ':exp': refreshTokenExpiresAt,
            ':updatedAt': new Date().toISOString(),
          },
        }));
      } catch (updateError: any) {
        if (updateError.name !== 'UnrecognizedClientException') {
          console.error('[Refresh] Failed to update token:', updateError);
        }
      }
    } else {
      // Update mock user
      user.refreshTokenHash = refreshTokenHash;
      user.refreshTokenExpiresAt = refreshTokenExpiresAt;
      user.updatedAt = new Date().toISOString();
    }

    setAuthCookies(res, accessToken, refreshToken);

    res.json({
      success: true,
      accessToken,
      user: {
        userId: user.userId,
        email: user.email,
        role,
        name: user.name || '',
        createdAt: user.createdAt,
      },
      message: 'Token refreshed'
    });
  } catch (error) {
    console.error('Refresh token error:', error);
    res.status(500).json({ error: 'Failed to refresh token' });
  }
});

// Logout and revoke refresh token
app.post('/api/auth/logout', async (req: Request, res: Response) => {
  try {
    const incomingRefresh = (req as any).cookies?.refreshToken || req.body?.refreshToken;
    if (incomingRefresh && typeof incomingRefresh === 'string') {
      const decoded = verifyRefreshToken(incomingRefresh);
      if (decoded?.userId) {
        await dynamoDb.send(new UpdateCommand({
          TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
          Key: { userId: decoded.userId },
          UpdateExpression: 'SET updatedAt = :updatedAt REMOVE refreshTokenHash, refreshTokenExpiresAt',
          ExpressionAttributeValues: {
            ':updatedAt': new Date().toISOString(),
          },
        })).catch(() => {
          // Token revocation failed, continue logout
        });
      }
    }

    clearAuthCookies(res);
    res.json({ success: true, message: 'Logged out' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Failed to logout' });
  }
});

// Get current user (protected route)
app.get('/api/auth/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const params = {
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Key: {
        userId: req.user!.userId
      }
    };

    const result = await dynamoDb.send(new GetCommand(params));

    if (!result.Item) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { passwordHash, refreshTokenHash, refreshTokenExpiresAt, ...user } = result.Item as any;

    res.json({
      success: true,
      user
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// Keep API routes ahead of the Next.js static export.
const webRoot = path.resolve(__dirname, '../../frontend/out');
if (fs.existsSync(path.join(webRoot, 'index.html'))) {
  app.use(express.static(webRoot));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    res.status(404).sendFile(path.join(webRoot, '404.html'));
  });
} else {
  app.get('/', (_req, res) => res.json({ status: 'Backend API Server' }));
}

// ==================== 404 Not Found Handler ====================
app.use((req: Request, res: Response) => {
  console.warn(`[404] ❌ [ERR] Route not found: ${req.method} ${req.path}`);
  res.status(404).json({
    success: false,
    error: 'Route not found',
    path: req.path,
    method: req.method,
    availableEndpoints: {
      health: 'GET /api/health',
      sensorLogs: 'GET /api/sensor-logs?mac_address=XX:XX:XX:XX:XX:XX&limit=50',
      sensorLatest: 'GET /api/sensor-logs/:mac_address/latest',
    },
  });
});

// ==================== Global Error Handler ====================
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error(`[ERROR] ❌ [REQ] ${req.method} ${req.path}`);
  console.error(`[ERROR] Message:`, err.message);
  console.error(`[ERROR] Stack:`, err.stack);
  
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: err.message,
    path: req.path,
  });
});

// ==================== Seed Sample Sensor Data ====================
function seedSampleSensorData() {
  // Generate sample sensor readings for the last 24 hours
  const now = Date.now();
  const oneHourMs = 60 * 60 * 1000;
  const devices = [
    { mac: '1C:DB:D4:C6:77:00', name: 'Node A', location: 'Living Room' },
    { mac: '1C:DB:D4:C6:77:01', name: 'Node B', location: 'Bedroom' },
    { mac: '1C:DB:D4:C6:77:02', name: 'Node C', location: 'Garden' },
    { mac: '1C:DB:D4:C6:77:03', name: 'Node D', location: 'Office' },
    { mac: '1C:DB:D4:C6:77:04', name: 'Node E', location: 'Balcony' },
  ];

  // Generate data points for each device
  devices.forEach((device, deviceIndex) => {
    for (let i = 0; i < 48; i++) { // 48 data points = 2 per hour for 24 hours
      const timestamp = new Date(now - i * 30 * 60 * 1000); // Every 30 minutes

      // Generate realistic sensor values with time-based variation
      const hour = timestamp.getHours();
      const tempBase = 22 + (Math.sin((hour - 6) * Math.PI / 12) * 8); // Vary by time of day
      const temperature = tempBase + (Math.random() - 0.5) * 2;
      
      const humidityBase = 50 + (Math.cos((hour - 6) * Math.PI / 12) * 15);
      const humidity = Math.max(30, Math.min(90, humidityBase + (Math.random() - 0.5) * 5));
      
      const lightBase = hour >= 6 && hour < 22 ? 200 + (Math.sin((hour - 6) * Math.PI / 16) * 300) : 50;
      const light = Math.max(0, lightBase + (Math.random() - 0.5) * 100);
      
      const soilBase = 60 - (Math.floor(i / 4) % 8) * 2; // Gradually decrease over time
      const soil = Math.max(20, Math.min(80, soilBase + (Math.random() - 0.5) * 10));
      
      const batteryBase = 4.0 - (Math.floor(i / 4) * 0.02); // Slowly discharge
      const battery = Math.max(2.5, batteryBase + (Math.random() - 0.5) * 0.1);

      const record = {
        sensorId: device.mac.replace(/:/g, '').toUpperCase(),
        deviceId: `esp32-${String(deviceIndex + 1).padStart(2, '0')}`,
        timestamp: timestamp.toISOString(),
        mac: device.mac,
        temperature: Math.round(temperature * 10) / 10,
        humidity: Math.round(humidity * 10) / 10,
        light: Math.round(light),
        soil: Math.round(soil),
        battery: Math.round(battery * 100) / 100,
        rssi: -40 - Math.random() * 50,
        wifiStrength: Math.round((battery / 4.2) * 100),
        source: 'seed',
        createdAt: timestamp.toISOString(),
      };

      gatewayReadings.push(record);
    }
  });

  // Sort by timestamp descending (newest first)
  gatewayReadings.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Keep only MAX_GATEWAY_READINGS
  if (gatewayReadings.length > MAX_GATEWAY_READINGS) {
    gatewayReadings.length = MAX_GATEWAY_READINGS;
  }

  console.log(`[Seed] ✅ [OK] Initialized ${gatewayReadings.length} sample sensor readings`);
}

// ==================== Start Server ====================
function startSelfPing() {
  const selfPingEnabled = process.env.ENABLE_SELF_PING === 'true';
  if (!selfPingEnabled) {
    return;
  }

  const baseUrl = String(process.env.SELF_PING_URL || process.env.RENDER_EXTERNAL_URL || '').trim();
  if (!baseUrl) {
    console.warn('[Self Ping] ENABLE_SELF_PING=true but SELF_PING_URL/RENDER_EXTERNAL_URL is not set');
    return;
  }

  const intervalMs = parseInt(process.env.SELF_PING_INTERVAL_MS || '240000', 10);
  const healthUrl = `${baseUrl.replace(/\/+$/, '')}/health`;

  console.log(`[Self Ping] Enabled -> ${healthUrl} every ${Math.floor(intervalMs / 1000)}s`);

  const timer = setInterval(async () => {
    try {
      const response = await fetch(healthUrl);
      console.log(`[Self Ping] ${response.status} ${response.statusText}`);
    } catch (error) {
      console.warn('[Self Ping] Request failed:', error);
    }
  }, intervalMs);

  // Allow Node to exit cleanly if this is the only active handle.
  timer.unref();
}

function startServer(port: number, attemptsLeft = 5) {
  const httpServer: HttpServer = createServer(app);

  ioServer = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) return callback(null, true);
        return callback(new Error('Not allowed by CORS'));
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  ioServer.on('connection', (socket) => {
    console.log(`[Socket.io] Client connected: ${socket.id}`);
    socket.emit('relay-state', relayState);
    socket.on('disconnect', () => {
      console.log(`[Socket.io] Client disconnected: ${socket.id}`);
    });
  });

  const srv = httpServer.listen(port, (process.env.BIND_HOST || '0.0.0.0') as any, () => {
    console.log(`[Server] 🚀 Backend API running on port ${port}`);
    console.log(`[Server] 💓 Health check: /health`);
    console.log(`[Server] 🔐 CORS enabled for frontend requests`);
    console.log(`[Server] 🗄️ DynamoDB API endpoints active`);
    console.log(`[Server] 📡 Real-time sensor data: /api/gateway/live`);
    console.log(`[Server] 🔌 Socket.io realtime enabled`);
    startSelfPing();
  });

  srv.on('error', (err: any) => {
    if (err?.code === 'EADDRINUSE' && attemptsLeft > 0) {
      const nextPort = port + 1;
      console.warn(`[Server] Port ${port} in use. Trying ${nextPort}...`);
      startServer(nextPort, attemptsLeft - 1);
    } else {
      console.error('[Server] Failed to start server:', err);
      process.exit(1);
    }
  });

  return srv;
}

await ensureDefaultAdmin();
seedSampleSensorData();
const server = startServer(PORT);

export default app;
