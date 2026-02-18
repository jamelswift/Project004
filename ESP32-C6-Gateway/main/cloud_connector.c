#include "cloud_connector.h" // ไฟล์หัวข้อสำหรับการเชื่อมต่อ Cloud
#include "mqtt_client.h"      // ไลบรารีสำหรับ MQTT Client
#include "esp_log.h"          // ไลบรารีสำหรับการบันทึก Log
#include "cJSON.h"            // ไลบรารีสำหรับจัดการ JSON
#include "esp_crt_bundle.h"   // ไลบรารีสำหรับ Certificate Bundle
#include "order_sent_manager.h" // ไลบรารีสำหรับจัดการคำสั่ง
#include "wifi_manager.h"     // ไลบรารีสำหรับจัดการ Wi-Fi
#include <time.h>             // สำหรับ timestamp
#include <sys/time.h>         // สำหรับ time functions

// Embedded certificates - ประกาศแบบสัญลักษณ์ตัวชี้ข้อมูล
extern uint8_t AmazonRootCA1_pem_start[] asm("_binary_AmazonRootCA1_pem_start");
extern uint8_t AmazonRootCA1_pem_end[] asm("_binary_AmazonRootCA1_pem_end");
extern uint8_t esp32_relay_01_certificate_pem_crt_start[] asm("_binary_esp32_relay_01_certificate_pem_crt_start");
extern uint8_t esp32_relay_01_certificate_pem_crt_end[] asm("_binary_esp32_relay_01_certificate_pem_crt_end");
extern uint8_t esp32_relay_01_private_pem_key_start[] asm("_binary_esp32_relay_01_private_pem_key_start");
extern uint8_t esp32_relay_01_private_pem_key_end[] asm("_binary_esp32_relay_01_private_pem_key_end");

static const char *TAG = "CLOUD"; // แท็กสำหรับการบันทึกข้อมูล Log

static esp_mqtt_client_handle_t client = NULL; // ตัวแปรสำหรับจัดการ MQTT Client

static void mqtt_event_handler(void *handler_args, esp_event_base_t base, int32_t event_id, void *event_data) // ฟังก์ชันจัดการเหตุการณ์ MQTT
{
    esp_mqtt_event_handle_t event = event_data; // แปลงข้อมูลเหตุการณ์รับเข้ามา
    switch ((esp_mqtt_event_id_t)event_id) // ตรวจสอบประเภทเหตุการณ์
    {
    case MQTT_EVENT_CONNECTED: // กรณีเชื่อมต่อสำเร็จ
        ESP_LOGI(TAG, "==========================================");
        ESP_LOGI(TAG, "✅ MQTT Connected to AWS IoT Core!");
        ESP_LOGI(TAG, "🌐 Broker: %s", MQTT_BROKER_URI);
        ESP_LOGI(TAG, "==========================================");
        esp_mqtt_client_subscribe(client, MQTT_TOPIC_CONTROL, 1); // Subscribe to control topic
        ESP_LOGI(TAG, "📡 Subscribed to: %s", MQTT_TOPIC_CONTROL);
        break; // จบการทำงานในเคสนี้
    case MQTT_EVENT_DISCONNECTED: // กรณีการเชื่อมต่อหลุด
        ESP_LOGW(TAG, "==========================================");
        ESP_LOGW(TAG, "❌ MQTT Disconnected from AWS IoT");
        ESP_LOGW(TAG, "🔄 Reconnecting...");
        ESP_LOGW(TAG, "==========================================");
        break; // จบการทำงานในเคสนี้
    case MQTT_EVENT_DATA: // กรณีได้รับข้อมูล
        ESP_LOGI(TAG, "📩 Received: Topic=%.*s, Data=%.*s", 
                 event->topic_len, event->topic, event->data_len, event->data);
        if (strncmp(event->topic, MQTT_TOPIC_CONTROL, event->topic_len) == 0) // ตรวจสอบหัวข้อว่าตรงกับที่ต้องการหรือไม่
        {
            order_process_mqtt_command(event->topic, event->topic_len, event->data, event->data_len); // ประมวลผลคำสั่ง MQTT
        }
        break; // จบการทำงานในเคสนี้
    case MQTT_EVENT_ERROR: // กรณีเกิดข้อผิดพลาด
        ESP_LOGE(TAG, "❌ MQTT Error: type=%d", event->error_handle->error_type);
        if (event->error_handle->error_type == MQTT_ERROR_TYPE_TCP_TRANSPORT) {
            ESP_LOGE(TAG, "   Transport error: 0x%x", event->error_handle->esp_transport_sock_errno);
        }
        break; // จบการทำงานในเคสนี้
    default: // กรณือื่นๆ
        break; // ไม่ทำอะไร
    }
}

void cloud_connector_init(void) // ฟังก์ชันเริ่มต้นการเชื่อมต่อ Cloud
{
    ESP_LOGI(TAG, "🔐 Initializing MQTT with mTLS");
    
    esp_mqtt_client_config_t mqtt_cfg = {
        .broker = {
            .address.uri = MQTT_BROKER_URI,
            .verification = {
                .certificate = (const char *)AmazonRootCA1_pem_start,
                .certificate_len = AmazonRootCA1_pem_end - AmazonRootCA1_pem_start,
            }
        },
        .credentials = {
            .authentication = {
                .certificate = (const char *)esp32_relay_01_certificate_pem_crt_start,
                .certificate_len = esp32_relay_01_certificate_pem_crt_end - esp32_relay_01_certificate_pem_crt_start,
                .key = (const char *)esp32_relay_01_private_pem_key_start,
                .key_len = esp32_relay_01_private_pem_key_end - esp32_relay_01_private_pem_key_start,
            }
        }
    };

    client = esp_mqtt_client_init(&mqtt_cfg);
    esp_mqtt_client_register_event(client, ESP_EVENT_ANY_ID, mqtt_event_handler, client);
    esp_mqtt_client_start(client);
}

void cloud_publish_data(const uint8_t *mac, float temp, float hum, int light, int soil, int bat, int rssi) // ฟังก์ชันส่งข้อมูลไปยัง Cloud
{
    if (client == NULL) // ตรวจสอบว่า Client ถูกสร้างหรือยัง
        return; // ถ้ายังไม่สร้าง ให้จบการทำงาน

    // สร้าง JSON ตาม DynamoDB schema
    cJSON *root = cJSON_CreateObject();
    
    // 1. MAC Address
    char mac_str[18];
    snprintf(mac_str, sizeof(mac_str), "%02X:%02X:%02X:%02X:%02X:%02X",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    cJSON_AddStringToObject(root, "mac_address", mac_str);
    
    // 2. Timestamp (ISO 8601 format)
    time_t now;
    struct tm timeinfo;
    char timestamp[30];
    time(&now);
    gmtime_r(&now, &timeinfo);
    strftime(timestamp, sizeof(timestamp), "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
    cJSON_AddStringToObject(root, "created_at", timestamp);
    
    // 3. Sensor Data (ใช้ชื่อตาม schema)
    cJSON_AddNumberToObject(root, "temperature", (double)((int)(temp * 100 + 0.5)) / 100.0);
    cJSON_AddNumberToObject(root, "humidity", (double)((int)(hum * 100 + 0.5)) / 100.0);
    cJSON_AddNumberToObject(root, "light_intensity", light);
    cJSON_AddNumberToObject(root, "soil_moisture", soil);
    
    // 4. Battery Level (แปลง % เป็น voltage: 100% = 4.2V, 0% = 3.0V)
    double battery_voltage = 3.0 + (bat / 100.0) * 1.2;
    cJSON_AddNumberToObject(root, "battery_level", (double)((int)(battery_voltage * 100 + 0.5)) / 100.0);
    
    // 5. RSSI
    cJSON_AddNumberToObject(root, "rssi", rssi);

    // ส่งข้อมูลไปยัง AWS IoT Core
    char *json_str = cJSON_PrintUnformatted(root);
    
    // Debug log
    ESP_LOGI(TAG, "🔄 Publishing from Node: %s", mac_str);
    
    int msg_id = esp_mqtt_client_publish(client, MQTT_TOPIC_DATA, json_str, 0, 1, 0);

    if (msg_id != -1)
    {
        ESP_LOGI(TAG, "✅ Sent to AWS IoT Core [ID:%d]: %s", msg_id, json_str);
    }
    else
    {
        ESP_LOGE(TAG, "❌ Failed to publish to AWS IoT Core (client not ready)");
    }

    cJSON_Delete(root);
    free(json_str);
}

void cloud_publish_event(const uint8_t *mac, const char *event, int pin, int state) // ฟังก์ชันส่งเหตุการณ์ไปยัง Cloud
{
    if (client == NULL) // ตรวจสอบว่า Client ถูกสร้างหรือยัง
        return; // ถ้ายังไม่สร้าง ให้จบการทำงาน

    cJSON *root = cJSON_CreateObject(); // สร้าง Object JSON ใหม่
    char mac_str[18]; // ตัวแปรเก็บ MAC Address ในรูปแบบสตริง
    snprintf(mac_str, sizeof(mac_str), "%02X:%02X:%02X:%02X:%02X:%02X", // จัดรูปแบบ MAC Address
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]); // นำค่า MAC Address มาใส่

    cJSON_AddStringToObject(root, "mac", mac_str); // เพิ่ม MAC Address ลงใน JSON
    cJSON_AddStringToObject(root, "event", event); // เพิ่มชื่อเหตุการณ์ลงใน JSON
    cJSON_AddNumberToObject(root, "pin", pin); // เพิ่มหมายเลข Pin ลงใน JSON
    cJSON_AddNumberToObject(root, "state", state); // เพิ่มสถานะลงใน JSON

    char *json_str = cJSON_PrintUnformatted(root); // แปลง JSON Object เป็นสตริง
    esp_mqtt_client_publish(client, "mac-ohmies/sensor/event", json_str, 0, 1, 0); // ส่งข้อมูลเหตุการณ์ไปยัง MQTT Broker

    ESP_LOGW(TAG, "🔔 Event Published: %s", json_str); // บันทึก Log ว่าส่งเหตุการณ์สำเร็จ

    cJSON_Delete(root); // ลบ JSON Object เพื่อคืนหน่วยความจำ
    free(json_str); // ลบสตริง JSON เพื่อคืนหน่วยความจำ
}