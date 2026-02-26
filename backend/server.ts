import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import sensorService from './services/sensor.service.js';
import deviceService from './services/device.service.js';
import { PutCommand, QueryCommand, ScanCommand, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { dynamoDb } from './aws/dynamodb.js';
import { randomUUID } from 'crypto';
import { hashPassword, verifyPassword, generateAccessToken, generateRefreshToken, authenticate, AuthRequest, verifyRefreshToken, ACCESS_TOKEN_TTL_MS, REFRESH_TOKEN_TTL_MS } from './middleware/auth.js';
import { sendWelcomeEmail, logNotification, sendPasswordResetEmail } from './services/email.service.js';
import { IoTDataPlaneClient, PublishCommand } from '@aws-sdk/client-iot-data-plane';
import { publishToTopic, updateThingShadow } from './services/iot.service.js';
import { DeviceAccessService, DeviceRole } from './services/device-access.service.js';
import mqtt from 'mqtt';

dotenv.config();

// ES module dirname equivalent
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001,https://project004-frontend.onrender.com')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const isProduction = process.env.NODE_ENV === 'production';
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

async function ensureDefaultAdmin() {
  if (isProduction && process.env.DEFAULT_ADMIN_SEED !== 'true') {
    return;
  }

  const normalizedEmail = DEFAULT_ADMIN_EMAIL.toLowerCase().trim();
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

// ==================== AWS IoT Data Plane Setup for MQTT Publishing ====================
let iotClient: IoTDataPlaneClient | null = null;

// ==================== MQTT Client Setup for Direct Device Publishing ====================
let mqttClient: mqtt.MqttClient | null = null;
const fs = await import('fs');
const path_module = await import('path');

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
    const certPath = process.env.AWS_IOT_CERT_PATH;
    const keyPath = process.env.AWS_IOT_KEY_PATH;
    const caPath = process.env.AWS_IOT_CA_PATH;

    if (!endpoint || !certPath || !keyPath || !caPath) {
      console.warn('[MQTT] Missing AWS IoT certificate paths - MQTT publishing disabled');
      return;
    }

    // Read certificates
    const cert = fs.readFileSync(certPath, 'utf8');
    const key = fs.readFileSync(keyPath, 'utf8');
    const ca = fs.readFileSync(caPath, 'utf8');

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
      console.log('[MQTT] ✅ Connected to AWS IoT Core');
      
      // Subscribe to ESP32 relay status updates and gateway sensor data
      const statusTopic = 'esp32-relay-01/state';
      const heartbeatTopic = 'esp32-relay-01/heartbeat';
      const soilMoistureTopic = 'esp32-relay-01/soil-moisture';
      const sensorDataTopic = process.env.AWS_IOT_TOPIC_SENSOR_DATA || 'esp32-relay-01/sensor/data';
      const sensorEventTopic = process.env.AWS_IOT_TOPIC_SENSOR_EVENT || 'esp32-relay-01/sensor/event';
      
      mqttClient!.subscribe([statusTopic, heartbeatTopic, soilMoistureTopic, sensorDataTopic, sensorEventTopic], { qos: 1 }, (err) => {
        if (err) {
          console.error('[MQTT] ❌ Subscribe error:', err);
        } else {
          console.log(`[MQTT] 📡 Subscribed to: ${statusTopic}, ${heartbeatTopic}, ${soilMoistureTopic}, ${sensorDataTopic}, ${sensorEventTopic}`);
        }
      });
    });

    mqttClient.on('message', async (topic, message) => {
      try {
        console.log(`[MQTT] 📩 Message from ${topic}:`, message.toString());
        
        const payload = JSON.parse(message.toString());
        
        // Handle gateway sensor data
        const sensorDataTopics = (process.env.AWS_IOT_TOPIC_SENSOR_DATA || 'esp32-relay-01/sensor/data')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        const sensorEventTopic = process.env.AWS_IOT_TOPIC_SENSOR_EVENT || 'esp32-relay-01/sensor/event';
        const isGatewaySensorTopic = sensorDataTopics.includes(topic) || topic.endsWith('/sensor/data');

        if (isGatewaySensorTopic) {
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
            timestamp: new Date().toISOString(),  // ใช้ server timestamp แทน (Gateway timestamp ไม่ถูกต้อง)
            mac: payload.mac_address || payload.mac || null,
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

          gatewayReadings.unshift(record);
          if (gatewayReadings.length > MAX_GATEWAY_READINGS) {
            gatewayReadings.length = MAX_GATEWAY_READINGS;
          }

          try {
            await sensorService.saveSensorData(record);
            console.log('[MQTT] ✅ Saved gateway sensor data to DynamoDB');
          } catch (dbError: any) {
            if (dbError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️  DynamoDB table not found - gateway data not saved');
            } else {
              console.error('[MQTT] ❌ DynamoDB save error:', dbError.message);
            }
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
            console.log('[MQTT] ✅ Saved gateway sensor data to sensor_log');
          } catch (logError: any) {
            if (logError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️  sensor_log table not found - log not saved');
            } else {
              console.error('[MQTT] ❌ sensor_log save error:', logError.message);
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
            console.log('[MQTT] ✅ Saved gateway event to DynamoDB');
          } catch (dbError: any) {
            if (dbError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️  DynamoDB table not found - gateway event not saved');
            } else {
              console.error('[MQTT] ❌ DynamoDB save error:', dbError.message);
            }
          }

          return;
        }

        // Handle soil moisture data
        if (topic.includes('/soil-moisture')) {
          console.log('[MQTT] 🌱 Received soil moisture data:', payload);
          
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
            console.log('[MQTT] ✅ Updated soil moisture sensor:', payload.sensorId, 'value:', payload.value);
          } else {
            // Create new sensor entry
            db.sensors.push({
              sensorId: payload.sensorId,
              name: "เซ็นเซอร์ความชื้นในดิน",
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
            console.log('[MQTT] ✅ Created new soil moisture sensor:', payload.sensorId, 'value:', payload.value);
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
            console.log('[MQTT] ✅ Saved soil moisture data to DynamoDB');
          } catch (dbError: any) {
            if (dbError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️  DynamoDB table not found - soil moisture data not saved');
            } else {
              console.error('[MQTT] ❌ DynamoDB save error:', dbError.message);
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
            console.log('[MQTT] ✅ Saved relay data to DynamoDB:', sensorData.sensorId);
          } catch (dbError: any) {
            if (dbError.name === 'ResourceNotFoundException') {
              console.warn('[MQTT] ⚠️  DynamoDB table not found - data not saved (create table first)');
            } else {
              console.error('[MQTT] ❌ DynamoDB save error:', dbError.message);
            }
          }
          
          // Update relay state from ESP32 feedback
          relayState.relay1 = sensorData.channel1 === 1 ? 'on' : 'off';
          relayState.relay2 = sensorData.channel2 === 1 ? 'on' : 'off';
          relayState.lastUpdate = new Date().toISOString();
          console.log('[MQTT] 📊 Updated relay state from ESP32:', relayState);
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
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    
    // In development, allow all localhost origins
    if (!isProduction) {
      return callback(null, true);
    }
    
    // Check if origin is allowed
    if (allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Blocked request from origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'device-id', 'Accept'],
  exposedHeaders: ['Set-Cookie'],
  preflightContinue: false,
  optionsSuccessStatus: 204
}));

// Remove trailing slashes from URLs
app.use((req, res, next) => {
  if (req.path !== '/' && req.path.endsWith('/')) {
    const query = req.url.slice(req.path.length);
    res.redirect(301, req.path.slice(0, -1) + query);
  } else {
    next();
  }
});

app.use(cookieParser());
app.use(express.json());

// ==================== Request Logger Middleware ====================
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  const method = req.method;
  const path = req.path;
  const query = Object.keys(req.query).length > 0 ? JSON.stringify(req.query) : '';
  
  console.log(`[API] 📥 ${method} ${path} ${query ? '| Query: ' + query : ''}`);
  
  // Capture response end
  res.on('finish', () => {
    const duration = Date.now() - start;
    const status = res.statusCode;
    const statusEmoji = status >= 200 && status < 300 ? '✅' : status >= 400 ? '❌' : '⚠️';
    console.log(`[API] 📤 ${statusEmoji} ${method} ${path} | Status: ${status} | Time: ${duration}ms`);
  });
  
  next();
});

// ==================== In-Memory Database ====================
const db: Database = {
  devices: [
    {
      deviceId: "LIGHT_001",
      name: "หลอดไฟห้องนั่งเล่น",
      type: "light",
      status: "off",
      lastUpdate: new Date().toISOString(),
      location: "Living Room",
      value: 0,
    },
    {
      deviceId: "LIGHT_002",
      name: "หลอดไฟห้องนอน",
      type: "light",
      status: "off",
      lastUpdate: new Date().toISOString(),
      location: "Bedroom",
      value: 0,
    },
    {
      deviceId: "ESP32_001",
      name: "เซ็นเซอร์อุณหภูมิ",
      type: "sensor",
      status: "on",
      lastUpdate: new Date().toISOString(),
      location: "Living Room",
      value: 25.5,
      unit: "°C",
    },
    {
      deviceId: "ESP32_002",
      name: "เซ็นเซอร์ความชื้น",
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
      name: "เซ็นเซอร์อุณหภูมิและความชื้นอากาศ",
      type: "temperature_humidity",
      temperature: 28.5,
      humidity: 65,
      unit: "°C, %",
      timestamp: new Date().toISOString(),
      isActive: true,
      location: "ห้องนั่งเล่น",
    },
    {
      sensorId: "SENSOR_002",
      name: "เซ็นเซอร์วัดความเข้มแสง",
      type: "light",
      illuminance: 450,
      unit: "lux",
      timestamp: new Date().toISOString(),
      isActive: true,
      location: "ห้องนั่งเล่น",
    },
    {
      sensorId: "SOIL_MOISTURE_001",
      name: "เซ็นเซอร์วัดความชื้นในดิน",
      type: "soil_moisture",
      value: 55,
      moisture: 55,
      unit: "%",
      timestamp: new Date().toISOString(),
      isActive: true,
      location: "สวน",
      status: "active"
    },
  ],
  notifications: [],
};

const MAX_GATEWAY_READINGS = 200;
const gatewayReadings: Array<Record<string, any>> = [];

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
      console.log(`[Auto-Register] ✅ Device registered: ${deviceId}`);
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
      ScanIndexForward: false, // เรียงจากใหม่ไปเก่า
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

    console.log(`[Test] ✅ Published via ${mqttClient?.connected ? 'mqtt (and IoT fallback)' : 'IoT Data Plane'}`);
    return res.json({ success: true, message: 'Published to device(s)' });
  } catch (error: any) {
    console.error('[Test] Publish error:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST relay control (direct command to ESP32 via AWS IoT Shadow)
app.post('/api/relay/control', async (req: Request, res: Response) => {
  try {
    const { relay1, relay2 } = req.body;
    
    if (relay1 === undefined && relay2 === undefined) {
      return res.status(400).json({ error: 'At least one relay must be specified' });
    }

    const thingName = process.env.AWS_IOT_THING_NAME || 'ESP32_RELAY_MOISTURE';
    const shadowTopic = `$aws/things/${thingName}/shadow/update`;
    const controlTopic = `esp32/control/${thingName}`;

    // Update desired state in Thing Shadow
    const shadowPayload = {
      state: {
        desired: {
          ...(relay1 !== undefined && { relay1: relay1 === 'on' || relay1 === true }),
          ...(relay2 !== undefined && { relay2: relay2 === 'on' || relay2 === true }),
          timestamp: new Date().toISOString()
        }
      }
    };

    // Publish to shadow topic
    await publishCommandToDevices(shadowTopic, shadowPayload);
    console.log(`[Relay Control] Shadow update published:`, shadowPayload);

    // Also publish direct control command for backward compatibility
    const controlPayload = {
      ...(relay1 !== undefined && { relay1: relay1 === 'on' || relay1 === true }),
      ...(relay2 !== undefined && { relay2: relay2 === 'on' || relay2 === true }),
      timestamp: new Date().toISOString()
    };

    await publishCommandToDevices(controlTopic, controlPayload);
    console.log(`[Relay Control] Control command published:`, controlPayload);

    // Update in-memory state
    if (relay1 !== undefined) {
      relayState.relay1 = relay1 === 'on' || relay1 === true ? 'on' : 'off';
    }
    if (relay2 !== undefined) {
      relayState.relay2 = relay2 === 'on' || relay2 === true ? 'on' : 'off';
    }
    relayState.lastUpdate = new Date().toISOString();

    // Save to DynamoDB
    try {
      await dynamoDb.send(new PutCommand({
        TableName: process.env.DYNAMODB_DEVICE_STATUS_TABLE || 'DeviceStatus',
        Item: {
          deviceId: 'relay-module-01',
          deviceName: 'ESP32 2-Channel Relay',
          type: 'relay',
          status: relayState.relay1 === 'on' || relayState.relay2 === 'on' ? 'active' : 'idle',
          relay1: relayState.relay1,
          relay2: relayState.relay2,
          lastUpdate: relayState.lastUpdate,
          time: new Date().toISOString(),
        },
      }));
      console.log('[DynamoDB] Relay state saved');
    } catch (dbError: any) {
      console.warn('[DynamoDB]', dbError.message);
    }

    // Notify SSE subscribers
    broadcastRelayState();

    res.json({
      success: true,
      message: 'Command published to device',
      relay1: relay1 !== undefined ? (relayState.relay1 === 'on') : undefined,
      relay2: relay2 !== undefined ? (relayState.relay2 === 'on') : undefined,
      timestamp: relayState.lastUpdate
    });
  } catch (error: any) {
    console.error('[Relay Control Error]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT relay state (for web UI to control)
app.put('/api/relay/state', async (req: Request, res: Response) => {
  try {
    const { relay1, relay2 } = req.body;
    
    if (relay1 !== undefined) {
      relayState.relay1 = relay1 === 'on' || relay1 === true ? 'on' : 'off';
    }
    if (relay2 !== undefined) {
      relayState.relay2 = relay2 === 'on' || relay2 === true ? 'on' : 'off';
    }
    
    relayState.lastUpdate = new Date().toISOString();
    console.log('[Relay Control]', relayState);
    
    const thingName = process.env.AWS_IOT_THING_NAME || 'esp32-relay-01';
    const commandTopic = `${thingName}/command`;

    try {
      if (relay1 !== undefined) {
        const action = relayState.relay1 === 'on' ? 'on' : 'off';
        await publishCommandToDevices(commandTopic, { action, channel: 1 });
        console.log(`[Published] ${commandTopic}: ${action} ch1`);
      }
      if (relay2 !== undefined) {
        const action = relayState.relay2 === 'on' ? 'on' : 'off';
        await publishCommandToDevices(commandTopic, { action, channel: 2 });
        console.log(`[Published] ${commandTopic}: ${action} ch2`);
      }
    } catch (publishError: any) {
      console.error('[Publish Error]', publishError);
    }
    
    // บันทึกลง DynamoDB
    try {
      await dynamoDb.send(new PutCommand({
        TableName: process.env.DYNAMODB_DEVICE_STATUS_TABLE || 'DeviceStatus',
        Item: {
          deviceId: 'relay-module-01',
          deviceName: 'ESP32 2-Channel Relay',
          type: 'relay',
          status: relayState.relay1 === 'on' || relayState.relay2 === 'on' ? 'active' : 'idle',
          relay1: relayState.relay1,
          relay2: relayState.relay2,
          lastUpdate: relayState.lastUpdate,
          time: new Date().toISOString(),
        },
      }));
      console.log('[DynamoDB] Relay state saved');
    } catch (dbError: any) {
      console.error('[DynamoDB Error]', dbError.message);
      // ไม่ throw error เพื่อให้ระบบทำงานต่อได้แม้ DynamoDB fail
    }
    
    // Notify SSE subscribers about the new state
    broadcastRelayState();
    
    res.json({ success: true, state: relayState });
  } catch (error) {
    console.error('[Relay API Error]', error);
    res.status(500).json({ success: false, error: 'Failed to update relay' });
  }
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

  // หากยังไม่ได้ตั้งค่าการเชื่อมต่อ AWS ให้คืน null เพื่อใช้ข้อมูลในหน่วยความจำ
  if (!process.env.AWS_REGION && !process.env.AWS_IOT_REGION) {
    return null;
  }

  try {
    // รองรับชื่อคีย์ที่สะกดคลาดเคลื่อน (sensorld) และ sensorId
    const keyName = 'sensorId';
    const altKey = 'sensorld';

    const result = await dynamoDb.send(new QueryCommand({
      TableName: tableName,
      // ถ้า key หลักไม่ตรง ให้ลอง query ด้วย altKey ผ่าน expression attribute name
      KeyConditionExpression: `#pk = :sensorId`,
      ExpressionAttributeNames: {
        '#pk': keyName,
      },
      ExpressionAttributeValues: { ':sensorId': sensorId },
      ScanIndexForward: false, // ดึงตัวล่าสุด
      Limit: 1,
    }));

    let item = result.Items?.[0];

    // ถ้าไม่ได้ผลลัพธ์ ให้ลอง query ด้วยชื่อคีย์สำรอง (sensorld)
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

// ดึงข้อมูลเซ็นเซอร์ทั้งหมด: ใช้ข้อมูลจริงจาก AWS ถ้ามี ไม่เช่นนั้น fallback เป็น in-memory
app.get('/api/sensors', async (req: Request, res: Response) => {
  try {
    const sensors = await Promise.all(
      db.sensors.map(async (sensor) => {
        const real = await fetchLatestSensorFromAws(sensor.sensorId);
        if (real) {
          // ผสมรวมข้อมูล config กับข้อมูล real-time จาก AWS
          const merged = { ...sensor, ...real };
          
          // ตรวจสอบว่าเป็นเซ็นเซอร์ประเภทไหน และใส่ข้อมูลที่เหมาะสม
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

// ดึงข้อมูลเซ็นเซอร์รายตัว: พยายามดึงจาก AWS ก่อน แล้วค่อย fallback
app.get('/api/sensors/:sensorId', async (req: Request, res: Response) => {
  try {
    // Handle trailing slash by removing it
    let sensorId = Array.isArray(req.params.sensorId) ? req.params.sensorId[0] : req.params.sensorId;
    sensorId = sensorId.replace(/\/$/, ''); // Remove trailing slash
    
    console.log(`[DEBUG] GET /api/sensors/${sensorId} - Looking for sensor`);
    console.log(`[DEBUG] Database sensors:`, db.sensors.map(s => s.sensorId));
    
    // ค้นหาในฐานข้อมูลก่อน
    const sensor = db.sensors.find((s) => s.sensorId === sensorId);
    console.log(`[DEBUG] Found sensor:`, sensor ? 'YES' : 'NO');
    
    // ถ้าพบ ให้ส่งกลับ
    if (sensor) {
      return res.json(sensor);
    }

    // ถ้าไม่พบ ให้ลองดึงจาก AWS
    const fromAws = await fetchLatestSensorFromAws(sensorId);
    if (fromAws) return res.json(fromAws);

    // ไม่พบที่ไหน
    return res.status(404).json({ error: 'ไม่พบเซ็นเซอร์' });
  } catch (error) {
    console.error('[Sensors API] get error:', error);
    const fallback = db.sensors.find((s) => s.sensorId === (Array.isArray(req.params.sensorId) ? req.params.sensorId[0] : req.params.sensorId));
    if (fallback) return res.json(fallback);
    return res.status(500).json({ error: 'ไม่สามารถดึงข้อมูลเซ็นเซอร์ได้' });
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
        name: 'เซ็นเซอร์ความชื้นในดิน',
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
    console.log('[HEALTH] 🏥 Health check request');
    
    // ตรวจสอบ DynamoDB connection
    let dynamodbStatus = 'unknown';
    try {
      const result = await dynamoDb.send(new ScanCommand({
        TableName: 'sensor_log',
        Limit: 1,
      }));
      dynamodbStatus = 'connected';
      console.log('[HEALTH] ✅ DynamoDB connected');
    } catch (error: any) {
      dynamodbStatus = 'error: ' + error.name;
      console.warn('[HEALTH] ⚠️  DynamoDB error:', error.message);
    }
    
    // ตรวจสอบ MQTT connection
    let mqttStatus = 'disconnected';
    if (mqttClient && mqttClient.connected) {
      mqttStatus = 'connected';
      console.log('[HEALTH] ✅ MQTT connected');
    } else {
      console.warn('[HEALTH] ⚠️  MQTT not connected');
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
    console.error('[HEALTH] ❌ Health check error:', error);
    res.status(500).json({
      success: false,
      error: 'Health check failed',
      message: error.message,
    });
  }
});

// ==================== SENSOR LOGS API (DynamoDB sensor_log table) ====================
// API สำหรับดึงข้อมูล sensor logs จากตาราง sensor_log ที่ AWS IoT Rule เขียนเข้าไป

// GET /api/sensor-logs - ดึงข้อมูล sensor logs (รองรับการ filter ตาม mac_address)
app.get('/api/sensor-logs', async (req: Request, res: Response) => {
  // Disable caching for real-time sensor data
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    const { mac_address, limit = '50', startDate, endDate } = req.query;
    const tableName = 'sensor_log';
    const maxLimit = Math.min(parseInt(limit as string) || 50, 100);
    
    console.log(`[SENSOR-LOGS] 🔍 Querying table: ${tableName}, limit: ${maxLimit}`);
    if (mac_address) console.log(`[SENSOR-LOGS] 🔎 Filter by MAC: ${mac_address}`);
    if (startDate || endDate) console.log(`[SENSOR-LOGS] 📅 Date range: ${startDate} to ${endDate}`);

    // ถ้ามี mac_address ให้ Query ด้วย partition key
    if (mac_address) {
      const params: any = {
        TableName: tableName,
        KeyConditionExpression: 'mac_address = :mac',
        ExpressionAttributeValues: {
          ':mac': mac_address,
        },
        ScanIndexForward: false, // เรียงจากใหม่สุดไปเก่าสุด
        Limit: maxLimit,
      };

      // ถ้ามีการกรองตาม date range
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

      console.log(`[SENSOR-LOGS] 🚀 Executing Query with params:`, JSON.stringify(params, null, 2));
      const result = await dynamoDb.send(new QueryCommand(params));
      console.log(`[SENSOR-LOGS] ✅ Query success! Found ${result.Items?.length || 0} items`);
      
      return res.json({
        success: true,
        count: result.Items?.length || 0,
        data: result.Items || [],
      });
    }

    // ถ้าไม่มี mac_address ให้ Scan ทั้งตาราง (ใช้สำหรับดูภาพรวม)
    console.log(`[SENSOR-LOGS] 🔄 No MAC filter, scanning full table`);
    const scanParams = {
      TableName: tableName,
      Limit: maxLimit,
    };

    console.log(`[SENSOR-LOGS] 🚀 Executing Scan`);
    const result = await dynamoDb.send(new ScanCommand(scanParams));
    console.log(`[SENSOR-LOGS] ✅ Scan success! Found ${result.Items?.length || 0} items`);

    const items = result.Items || [];
    const sortedItems = [...items].sort((a: any, b: any) => {
      const timeA = Date.parse(String(a?.created_at ?? '')) || 0;
      const timeB = Date.parse(String(b?.created_at ?? '')) || 0;
      return timeB - timeA;
    });

    return res.json({
      success: true,
      count: items.length,
      data: sortedItems.slice(0, maxLimit),
    });
  } catch (error: any) {
    console.error('[SENSOR-LOGS] ❌ Error:', error.message);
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

// GET /api/sensor-logs/:mac_address/latest - ดึงข้อมูลล่าสุดของ sensor
app.get('/api/sensor-logs/:mac_address/latest', async (req: Request, res: Response) => {
  // Disable caching for real-time sensor data
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    const { mac_address } = req.params;
    const tableName = 'sensor_log';
    
    console.log(`[SENSOR-LATEST] 🔍 Fetching latest for MAC: ${mac_address}`);

    const params = {
      TableName: tableName,
      KeyConditionExpression: 'mac_address = :mac',
      ExpressionAttributeValues: {
        ':mac': mac_address,
      },
      ScanIndexForward: false,
      Limit: 1,
    };

    console.log(`[SENSOR-LATEST] 🚀 Executing Query`);
    const result = await dynamoDb.send(new QueryCommand(params));

    if (result.Items && result.Items.length > 0) {
      console.log(`[SENSOR-LATEST] ✅ Found latest reading:`, result.Items[0]);
      return res.json({
        success: true,
        data: result.Items[0],
      });
    }

    console.log(`[SENSOR-LATEST] ⚠️  No data found for MAC: ${mac_address}`);
    return res.status(404).json({
      success: false,
      error: 'No data found for this sensor',
    });
  } catch (error: any) {
    console.error('[SENSOR-LATEST] ❌ Error:', error.message);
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

    const result = await sensorService.saveSensorData(record);
    return res.json({ success: true, saved: result.saved });
  } catch (error: any) {
    console.error('[IoT Ingest Error]:', error);
    return res.status(500).json({ success: false, error: 'Failed to ingest sensor data' });
  }
});

// ฟังก์ชันดึงอีเมลของเจ้าของ device
async function getDeviceOwnerEmail(deviceId: string): Promise<string | null> {
  try {
    // ค้นหา owner จาก DeviceAccess table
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
      
      // ดึงข้อมูลผู้ใช้จาก Users table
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

// ฟังก์ชันตรวจสอบค่าต่อ threshold
async function checkThresholdAndCreateAlert(
  deviceId: string,
  sensorType: string,
  value: number,
  userEmail?: string
) {
  try {
    // ดึง thresholds สำหรับ device นี้
    let thresholds = await thresholdService.getThresholdsByDevice(deviceId);
    // หากยังไม่มี threshold สำหรับอุปกรณ์นี้ ให้สร้างค่าเริ่มต้นอัตโนมัติ
    if (!thresholds || thresholds.length === 0) {
      await thresholdService.ensureDefaultThresholds(deviceId);
      thresholds = await thresholdService.getThresholdsByDevice(deviceId);
    }
    
    // หา threshold สำหรับ sensor type นี้
    const relevantThreshold = thresholds.find(t => t.sensorType === sensorType);
    
    if (!relevantThreshold || !relevantThreshold.enabled) {
      return { alertCreated: false, reason: 'No active threshold' };
    }

    let alertCreated = false;
    let alertMessage = '';
    let alertLevel: 'critical' | 'warning' | 'info' = 'info';

    // ตรวจสอบค่าต่ำสุด
    if (relevantThreshold.minValue !== undefined && value < relevantThreshold.minValue) {
      alertCreated = true;
      alertMessage = `⚠️ ${sensorType} ต่ำสุด: ค่า ${value} ต่ำกว่า ${relevantThreshold.minValue}`;
      alertLevel = 'warning';
    }

    // ตรวจสอบค่าสูงสุด
    if (relevantThreshold.maxValue !== undefined && value > relevantThreshold.maxValue) {
      alertCreated = true;
      alertMessage = `🚨 ${sensorType} เกินขีดจำกัด: ค่า ${value} เกินกว่า ${relevantThreshold.maxValue}`;
      alertLevel = 'critical';
    }

    if (alertCreated) {
      // สร้าง notification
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

      // บันทึก notification ลงใน database (ถ้ามี)
      try {
        logNotification(
          dynamoDb,
          deviceId,
          deviceId,
          'alert',
          'sent',
          alertMessage
        );
      } catch (logError) {
        console.warn('[Notification Log] Failed to log:', logError);
      }

      // ส่งอีเมลแจ้งเตือนถ้าเปิดใช้งาน
      if (relevantThreshold.notifyEmail) {
        // ถ้าไม่มี userEmail ให้ดึงจาก device owner
        let recipientEmail: string | undefined = userEmail || undefined;
        
        if (!recipientEmail) {
          recipientEmail = (await getDeviceOwnerEmail(deviceId)) || undefined;
        }
        
        // ถ้ายังไม่มี ใช้ ADMIN_EMAIL เป็น fallback
        if (!recipientEmail) {
          recipientEmail = process.env.ADMIN_EMAIL || undefined;
        }
        
        if (recipientEmail) {
          try {
            await sendAlertEmail(
              recipientEmail,
              `🚨 แจ้งเตือน: ${sensorType} เกินขีดจำกัด`,
              `
                <div style="font-family: Arial, sans-serif;">
                  <h2 style="color: #d32f2f;">⚠️ แจ้งเตือนค่าเซ็นเซอร์เกินขีดจำกัด</h2>
                  <div style="background: #fff3cd; padding: 15px; border-left: 4px solid #ff9800; margin: 20px 0;">
                    <p><strong>อุปกรณ์:</strong> ${deviceId}</p>
                    <p><strong>ประเภทเซ็นเซอร์:</strong> ${sensorType}</p>
                    <p><strong>ค่าปัจจุบัน:</strong> ${value}</p>
                    <p><strong>ขีดจำกัดต่ำสุด:</strong> ${relevantThreshold.minValue || '-'}</p>
                    <p><strong>ขีดจำกัดสูงสุด:</strong> ${relevantThreshold.maxValue || '-'}</p>
                    <p><strong>ระดับ:</strong> <span style="color: ${alertLevel === 'critical' ? '#d32f2f' : '#ff9800'};">${alertLevel.toUpperCase()}</span></p>
                  </div>
                  <p style="color: #666; font-size: 14px;">
                    ${alertMessage}
                  </p>
                  <p style="margin-top: 20px;">
                    <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/dashboard/alerts" 
                       style="background: #667eea; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block;">
                      ดูรายละเอียด
                    </a>
                  </p>
                </div>
              `
            );
            console.log(`📧 Alert email sent to ${recipientEmail} (device owner)`);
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

      // ตรวจสอบ threshold ถ้ามี deviceId และ sensorType
      let thresholdCheckResult = { alertCreated: false };
      if (deviceId && sensorType && typeof value === 'number') {
        // ส่ง userEmail ไปด้วย (ถ้ามี)
        thresholdCheckResult = await checkThresholdAndCreateAlert(deviceId, sensorType, value, userEmail);
      }

      res.json({ 
        success: true, 
        sensor: db.sensors[sensorIndex],
        thresholdCheck: thresholdCheckResult
      });
    } else {
      res.status(404).json({ error: "ไม่พบเซ็นเซอร์" });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "อัปเดตเซ็นเซอร์ไม่สำเร็จ" });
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
  try {
    const userId = req.user?.userId;
    const deviceId = Array.isArray(req.params.deviceId) ? req.params.deviceId[0] : req.params.deviceId;
    const { action, value } = req.body;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Check if user has control permission
    const hasPermission = await DeviceAccessService.hasPermission(userId, deviceId, 'control');
    if (!hasPermission) {
      return res.status(403).json({ error: 'คุณไม่มีสิทธิ์ควบคุมอุปกรณ์นี้' });
    }

    // Publish command to IoT Core
    const topic = `${deviceId}/command`;
    const message = { action, value, timestamp: new Date().toISOString() };
    
    const success = await publishToTopic(topic, message);

    if (success) {
      console.log(`[Device Control] User ${userId} sent ${action} to ${deviceId}`);
      
      res.json({
        success: true,
        message: `Command sent to ${deviceId}`,
        data: { deviceId, action, value }
      });
    } else {
      res.status(500).json({ error: 'Failed to send command to device' });
    }
  } catch (error) {
    console.error('[Device Control Error]:', error);
    res.status(500).json({ error: 'Failed to control device' });
  }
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
      
      // ตรวจสอบ threshold สำหรับแต่ละ sensor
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
  try {
    const { to, subject, message } = req.body;

    const notification = {
      id: Date.now(),
      to,
      subject,
      message,
      status: 'sent',
      timestamp: new Date().toISOString(),
    };

    db.notifications.push(notification);

    console.log(`[Email Notification] To: ${to}, Subject: ${subject}`);

    res.json({
      success: true,
      message: "Email sent successfully",
      notification,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to send email" });
  }
});

// ==================== THRESHOLDS API ====================
import { thresholdService } from './services/threshold.service.js';
import { sendAlertEmail } from './services/email.service.js';
import { deviceRegistrationService } from './services/device-registration.service.js';

// สร้าง Threshold ใหม่
app.post('/api/thresholds', async (req: Request, res: Response) => {
  try {
    const threshold = await thresholdService.createThreshold(req.body);
    res.json({ success: true, data: threshold });
  } catch (error) {
    console.error('Error creating threshold:', error);
    res.status(500).json({ success: false, error: 'Failed to create threshold' });
  }
});

// ดึง Thresholds ของ Device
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

// ดึง Threshold ตาม ID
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

// อัปเดต Threshold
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

// ลบ Threshold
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

// ดึง Notifications ของ Device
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

// ดึง Notifications ที่ยังไม่ได้อ่าน
app.get('/api/alerts/unread', async (req: Request, res: Response) => {
  try {
    const notifications = await thresholdService.getUnreadNotifications();
    res.json({ success: true, data: notifications, count: notifications.length });
  } catch (error) {
    console.error('Error fetching unread notifications:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch notifications' });
  }
});

// ทำเครื่องหมายว่าอ่านแล้ว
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

// ลบ Notification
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

// ทดสอบการสร้าง alert ด้วยตนเอง (test endpoint)
app.post('/api/alerts/test', async (req: Request, res: Response) => {
  try {
    const { deviceId, sensorType, value, message, level } = req.body;
    
    const notification = {
      id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      deviceId: deviceId || 'TEST_DEVICE',
      sensorType: sensorType || 'temperature',
      message: message || `🚨 Test Alert - ค่า ${value || 0} เกินขีดจำกัด`,
      level: level || 'critical',
      value: value || 0,
      time: new Date().toISOString(),
      isRead: false,
    };

    db.notifications.push(notification);
    console.log(`[Test Alert Created] ${notification.message}`);

    res.json({ success: true, notification });
  } catch (error) {
    console.error('[Test Alert Error]:', error);
    res.status(500).json({ success: false, error: 'Failed to create test alert' });
  }
});

// ==================== DEVICE REGISTRATION API ====================

// ลงทะเบียนอุปกรณ์ใหม่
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

// ดึงรายการอุปกรณ์ทั้งหมด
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

// ดึงอุปกรณ์จาก ID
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

// อัปเดตชื่ออุปกรณ์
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

// อัปเดตประเภทอุปกรณ์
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

// อัปเดตสถานะอุปกรณ์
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

// ลบอุปกรณ์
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

// GET: ข้อมูล Sensor ตาม deviceId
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

// GET: ข้อมูล Sensor ทั้งหมด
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

// GET: ข้อมูล Gateway แบบสดจาก MQTT (memory)
app.get('/api/gateway/live', (req: Request, res: Response) => {
  // Disable caching for real-time data
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  const { limit } = req.query;
  const resolvedLimit = parseInt(limit as string) || 50;
  
  // Filter readings to only show data from last 8 seconds (sensor sends every ~5s, responsive disconnect)
  const eightSecondsAgo = Date.now() - 8 * 1000;
  const activeReadings = gatewayReadings.filter(reading => {
    const readingTime = new Date(reading.timestamp).getTime();
    return readingTime > eightSecondsAgo;
  });
  
  const data = activeReadings.slice(0, resolvedLimit);

  res.json({
    success: true,
    count: data.length,
    data: data,
  });
});

// GET: ข้อมูล 5 Devices แยกกัน (สำหรับแดชบอร์ด)
app.get('/api/gateway/devices', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  try {
    // Define 5 devices (from seedSampleSensorData)
    const deviceConfigs = [
      { deviceId: 'esp32-01', name: 'Node A', location: 'ห้องนั่งเล่น', mac: '1C:DB:D4:C6:77:00' },
      { deviceId: 'esp32-02', name: 'Node B', location: 'ห้องนอน', mac: '1C:DB:D4:C6:77:01' },
      { deviceId: 'esp32-03', name: 'Node C', location: 'ห้องครัว', mac: '1C:DB:D4:C6:77:02' },
      { deviceId: 'esp32-04', name: 'Node D', location: 'สวน', mac: '1C:DB:D4:C6:77:03' },
      { deviceId: 'esp32-05', name: 'Node E', location: 'บ้านเก็บเครื่องมือ', mac: '1C:DB:D4:C6:77:04' },
    ];

    const devicesData = deviceConfigs.map((config) => {
      // Get latest readings for this device
      const deviceReadings = gatewayReadings.filter(r => 
        r.deviceId === config.deviceId || r.mac === config.mac
      );

      if (deviceReadings.length === 0) {
        return {
          ...config,
          temperature: null,
          humidity: null,
          light: null,
          soil: null,
          battery: null,
          rssi: null,
          timestamp: null,
          status: 'offline'
        };
      }

      const latest = deviceReadings[0];
      return {
        ...config,
        temperature: latest.temperature,
        humidity: latest.humidity,
        light: latest.light,
        soil: latest.soil,
        battery: latest.battery,
        rssi: latest.rssi,
        timestamp: latest.timestamp,
        status: latest.timestamp ? 'online' : 'offline'
      };
    });

    res.json({
      success: true,
      count: devicesData.length,
      data: devicesData,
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
        ? 'ทำงานปกติ' 
        : onlineDevices.length > 0 
        ? `${onlineDevices.length}/${deviceMap.size} อุปกรณ์ออนไลน์` 
        : 'ระบบออฟไลน์',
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

// GET: Sensor Data ตามช่วงเวลา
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

// GET: สถานะอุปกรณ์ตาม deviceId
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

// GET: สถานะอุปกรณ์ทั้งหมด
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

// POST: อัปเดตสถานะอุปกรณ์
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

// POST: สร้างอุปกรณ์ใหม่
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
      return res.status(400).json({ error: 'กรุณาระบุอีเมลและรหัสผ่าน' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร' });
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
      return res.status(400).json({ error: 'อีเมลนี้ถูกใช้ลงทะเบียนแล้ว' });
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
      return res.status(500).json({ error: 'ไม่สามารถสร้างบัญชีผู้ใช้ได้ กรุณาลองใหม่อีกครั้ง' });
    }

    // Send welcome email notification (non-blocking)
    try {
      sendWelcomeEmail({
        email: email.toLowerCase().trim(),
        name: name || 'ผู้ใช้งานใหม่',
        userId
      }).then((emailSent) => {
        // Log notification to DynamoDB
        logNotification(
          dynamoDb,
          userId,
          email.toLowerCase().trim(),
          'welcome',
          emailSent ? 'sent' : 'failed',
          emailSent ? 'ส่งอีเมลต้อนรับสำเร็จ' : 'ไม่สามารถส่งอีเมลได้'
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
      message: 'ลงทะเบียนสำเร็จ! กรุณาตรวจสอบอีเมลของคุณ'
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'ลงทะเบียนไม่สำเร็จ' });
  }
});

// Request password reset
app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'กรุณาระบุอีเมล' });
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

    // Send reset email (non-blocking)
    console.log('[Forgot Password] Sending reset email to:', normalizedEmail);
    sendPasswordResetEmail({
      email: normalizedEmail,
      name: user.name || 'ผู้ใช้งาน',
      userId: user.userId,
      token: resetToken,
    }).then((sent) => {
      if (sent) {
        console.log('[Forgot Password] ✅ Reset email sent successfully');
      } else {
        console.warn('[Forgot Password] ⚠️ Reset email send failed');
      }
    }).catch((err) => console.error('[Forgot Password] ❌ Exception sending reset email:', err));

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
      return res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วน' });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร' });
    }

    const userResult = await dynamoDb.send(new GetCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Key: { userId },
    }));

    if (!userResult.Item) {
      return res.status(400).json({ error: 'ลิงก์รีเซ็ตไม่ถูกต้องหรือหมดอายุ' });
    }

    const user = userResult.Item as any;

    if (!user.resetTokenHash || !user.resetTokenExpiresAt) {
      return res.status(400).json({ error: 'ลิงก์รีเซ็ตไม่ถูกต้องหรือหมดอายุ' });
    }

    if (new Date(user.resetTokenExpiresAt).getTime() < Date.now()) {
      return res.status(400).json({ error: 'ลิงก์รีเซ็ตหมดอายุแล้ว' });
    }

    const tokenValid = await verifyPassword(token, user.resetTokenHash);
    if (!tokenValid) {
      return res.status(400).json({ error: 'ลิงก์รีเซ็ตไม่ถูกต้องหรือหมดอายุ' });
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

    return res.json({ success: true, message: 'รีเซ็ตรหัสผ่านสำเร็จแล้ว กรุณาเข้าสู่ระบบใหม่' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'ไม่สามารถรีเซ็ตรหัสผ่านได้ กรุณาลองใหม่อีกครั้ง' });
  }
});

// Login user
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'กรุณาระบุอีเมลและรหัสผ่าน' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const rateKey = `${req.ip || 'unknown'}:${normalizedEmail}`;
    const attempt = incrementLoginAttempt(rateKey);
    if (attempt.blocked) {
      return res.status(429).json({ error: 'พยายามเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง' });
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
    } catch (queryError) {
      // EmailIndex might not exist, fallback to Scan
      console.warn('[Login] QueryCommand failed, trying ScanCommand:', queryError);
      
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
      } catch (scanError) {
        console.error('[Login] Both Query and Scan failed:', scanError);
      }
    }

    if (!user) {
      return res.status(401).json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    }

    // Verify password
    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    }

    const role = user.role || 'user';

    // Rotate refresh token
    const accessToken = generateAccessToken({ userId: user.userId, email: normalizedEmail, role });
    const refreshToken = generateRefreshToken({ userId: user.userId, email: normalizedEmail, role });
    const refreshTokenHash = await hashPassword(refreshToken);
    const refreshTokenExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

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
    } catch (updateError) {
      console.warn('[Login] Failed to update refresh token:', updateError);
      // Don't fail the entire login, just warn
    }

    // Log login notification
    try {
      logNotification(
        dynamoDb,
        user.userId,
        normalizedEmail,
        'login',
        'sent',
        `User logged in successfully at ${new Date().toLocaleString('th-TH')}`
      );
    } catch (logError) {
      console.warn('[Login] Failed to log notification:', logError);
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
      message: 'เข้าสู่ระบบสำเร็จ'
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง' });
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

    const userResult = await dynamoDb.send(new GetCommand({
      TableName: process.env.DYNAMODB_USERS_TABLE || 'Users',
      Key: { userId: decoded.userId },
    }));

    if (!userResult.Item) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = userResult.Item as any;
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

// ==================== Serve Frontend Static Files ====================
// หมายเหตุ: Frontend รันบน Next.js dev server (port 3001)
// Backend เสิร์ฟเฉพาะ API endpoints เท่านั้น
// ไม่จำเป็นต้องเสิร์ฟ static files จาก backend

// Catch-all route: ส่งกลับข้อมูลเซิร์ฟเวอร์สำหรับ non-API routes
app.get('*', (req: Request, res: Response) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'ไม่พบ API endpoint นี้' });
  }

  const currentPort = req.socket.localPort || PORT;
  
  // ส่งกลับ 200 พร้อมข้อมูลเซิร์ฟเวอร์สำหรับ non-API routes
  res.status(200).json({ 
    status: 'Backend API Server',
    info: 'Frontend รันบน client dev server',
    message: `Backend (port ${currentPort}) เสิร์ฟเฉพาะ API endpoints เท่านั้น`,
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// ==================== 404 Not Found Handler ====================
app.use((req: Request, res: Response) => {
  console.warn(`[404] ❌ Route not found: ${req.method} ${req.path}`);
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
  console.error(`[ERROR] 🔥 ${req.method} ${req.path}`);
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
    { mac: '1C:DB:D4:C6:77:00', name: 'Node A', location: 'ห้องนั่งเล่น' },
    { mac: '1C:DB:D4:C6:77:01', name: 'Node B', location: 'ห้องนอน' },
    { mac: '1C:DB:D4:C6:77:02', name: 'Node C', location: 'ห้องครัว' },
    { mac: '1C:DB:D4:C6:77:03', name: 'Node D', location: 'สวน' },
    { mac: '1C:DB:D4:C6:77:04', name: 'Node E', location: 'บ้านเก็บเครื่องมือ' },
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
        source: 'gateway',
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

  console.log(`[Seed] ✅ Initialized ${gatewayReadings.length} sample sensor readings`);
}

// ==================== Start Server ====================
function startServer(port: number, attemptsLeft = 5) {
  const srv = app.listen(port, '0.0.0.0' as any, () => {
    console.log(`🚀 Backend API running on port ${port}`);
    console.log(`📊 Health check: /health`);
    console.log(`🔌 CORS enabled for frontend requests`);
    console.log(`📡 DynamoDB API endpoints active`);
    console.log(`📈 Real-time sensor data: /api/gateway/live`);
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
