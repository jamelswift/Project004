#ifndef SECRETS_H
#define SECRETS_H

// WiFi Configuration
#define ESP_WIFI_SSID "YOUR_WIFI_SSID"
#define ESP_WIFI_PASS "YOUR_WIFI_PASSWORD"

// MQTT Configuration (AWS IoT Core or other broker)
#define MQTT_BROKER_URI "mqtts://a2zdea8txl0m71-ats.iot.ap-southeast-1.amazonaws.com"
#define MQTT_USERNAME ""
#define MQTT_PASSWORD ""
#define MQTT_CLIENT_ID "esp32-relay-01"
#define MQTT_TOPIC_DATA "esp32-relay-01/sensor/data"
#define MQTT_TOPIC_CONTROL "esp32-relay-01/sensor/control"
#define MQTT_TOPIC_EVENT "esp32-relay-01/sensor/event"

// Supabase Configuration
#define SUPABASE_URL "https://your-project-ref.supabase.co/rest/v1/sensor_logs"
#define SUPABASE_EVENT_URL "https://your-project-ref.supabase.co/rest/v1/event_logs"
#define SUPABASE_KEY "your-supabase-anon-key"
#define DEVICE_SECRET "your-device-secret-token"

// ESP-NOW Configuration
#define ESPNOW_CHANNEL 6 // Must match the gateway Wi-Fi channel
#define ESP_NOW_PMK "pmk1234567890123" // Must be 16 chars
#define ESP_NOW_LMK "lmk1234567890123" // Must be 16 chars

#endif // SECRETS_H
