#include "cloud_connector.h" // ไฟล์หัวข้อสำหรับการเชื่อมต่อ Cloud
#include "mqtt_client.h"      // ไลบรารีสำหรับ MQTT Client
#include <string.h>            // สำหรับ strlen
#include "esp_log.h"          // ไลบรารีสำหรับการบันทึก Log
#include "cJSON.h"            // ไลบรารีสำหรับจัดการ JSON
#include "esp_crt_bundle.h"   // ไลบรารีสำหรับ Certificate Bundle
#include "order_sent_manager.h" // ไลบรารีสำหรับจัดการคำสั่ง
#include "wifi_manager.h"     // ไลบรารีสำหรับจัดการ Wi-Fi
#include "esp_timer.h"        // สำหรับเวลา timestamp

static const char *TAG = "CLOUD"; // แท็กสำหรับการบันทึกข้อมูล Log

static esp_mqtt_client_handle_t client = NULL; // ตัวแปรสำหรับจัดการ MQTT Client

extern const char aws_root_ca_pem_start[] asm("_binary_AmazonRootCA1_pem_start");
extern const char aws_root_ca_pem_end[] asm("_binary_AmazonRootCA1_pem_end");
extern const char aws_device_cert_pem_start[] asm("_binary_esp32_relay_01_certificate_pem_crt_start");
extern const char aws_device_cert_pem_end[] asm("_binary_esp32_relay_01_certificate_pem_crt_end");
extern const char aws_device_key_pem_start[] asm("_binary_esp32_relay_01_private_pem_key_start");
extern const char aws_device_key_pem_end[] asm("_binary_esp32_relay_01_private_pem_key_end");

static void mqtt_event_handler(void *handler_args, esp_event_base_t base, int32_t event_id, void *event_data) // ฟังก์ชันจัดการเหตุการณ์ MQTT
{
    esp_mqtt_event_handle_t event = event_data; // แปลงข้อมูลเหตุการณ์รับเข้ามา
    switch ((esp_mqtt_event_id_t)event_id) // ตรวจสอบประเภทเหตุการณ์
    {
    case MQTT_EVENT_CONNECTED: // กรณีเชื่อมต่อสำเร็จ
        ESP_LOGI(TAG, "✅ MQTT Connected"); // บันทึก Log ว่าเชื่อมต่อสำเร็จ
        esp_mqtt_client_subscribe(client, MQTT_TOPIC_CONTROL, 0); // สมัครรับข้อมูลหัวข้อคำสั่ง
        break; // จบการทำงานในเคสนี้
    case MQTT_EVENT_DISCONNECTED: // กรณีการเชื่อมต่อหลุด
        ESP_LOGW(TAG, "❌ MQTT Disconnected"); // บันทึก Log ว่าการเชื่อมต่อหลุด
        break; // จบการทำงานในเคสนี้
    case MQTT_EVENT_DATA: // กรณีได้รับข้อมูล
        if (event->topic_len == strlen(MQTT_TOPIC_CONTROL) &&
            strncmp(event->topic, MQTT_TOPIC_CONTROL, event->topic_len) == 0) // ตรวจสอบหัวข้อว่าตรงกับที่ต้องการหรือไม่
        {
            order_process_mqtt_command(event->topic, event->topic_len, event->data, event->data_len); // ประมวลผลคำสั่ง MQTT
        }
        break; // จบการทำงานในเคสนี้
    case MQTT_EVENT_ERROR: // กรณีเกิดข้อผิดพลาด
        ESP_LOGE(TAG, "MQTT Error"); // บันทึก Log ข้อผิดพลาด
        break; // จบการทำงานในเคสนี้
    default: // กรณือื่นๆ
        break; // ไม่ทำอะไร
    }
}

void cloud_connector_init(void) // ฟังก์ชันเริ่มต้นการเชื่อมต่อ Cloud
{
    esp_mqtt_client_config_t mqtt_cfg = { // กำหนดค่า MQTT Client
        .broker.address.uri = MQTT_BROKER_URI, // ที่อยู่ Broker MQTT
        .broker.verification.certificate = aws_root_ca_pem_start, // Root CA (embedded)
        .credentials.username = MQTT_USERNAME, // ชื่อผู้ใช้ MQTT (เว้นว่างสำหรับ AWS IoT)
        .credentials.authentication.password = MQTT_PASSWORD, // รหัสผ่าน MQTT (เว้นว่างสำหรับ AWS IoT)
        .credentials.authentication.certificate = aws_device_cert_pem_start, // Device cert (embedded)
        .credentials.authentication.key = aws_device_key_pem_start, // Device key (embedded)
        .credentials.client_id = MQTT_CLIENT_ID, // Client ID
    };

    client = esp_mqtt_client_init(&mqtt_cfg); // เริ่มต้น MQTT Client ด้วยค่าที่กำหนด
    esp_mqtt_client_register_event(client, ESP_EVENT_ANY_ID, mqtt_event_handler, client); // ลงทะเบียนฟังก์ชันจัดการเหตุการณ์
    esp_mqtt_client_start(client); // เริ่มการทำงานของ MQTT Client
}

void cloud_publish_data(const uint8_t *mac, float temp, float hum, int light, int soil, int bat, int rssi) // ฟังก์ชันส่งข้อมูลไปยัง Cloud
{
    if (client == NULL) // ตรวจสอบว่า Client ถูกสร้างหรือยัง
        return; // ถ้ายังไม่สร้าง ให้จบการทำงาน

    // 1. สร้าง JSON
    cJSON *root = cJSON_CreateObject(); // สร้าง Object JSON ใหม่
    char mac_str[18]; // ตัวแปรเก็บ MAC Address ในรูปแบบสตริง
    snprintf(mac_str, sizeof(mac_str), "%02X:%02X:%02X:%02X:%02X:%02X", // จัดรูปแบบ MAC Address
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]); // นำค่า MAC Address มาใส่

    cJSON_AddStringToObject(root, "mac", mac_str); // เพิ่ม MAC Address ลงใน JSON
    cJSON_AddStringToObject(root, "deviceId", mac_str); // ใช้ MAC เป็น deviceId
    cJSON_AddStringToObject(root, "sensorId", mac_str); // ใช้ MAC เป็น sensorId

    // ปัดเศษให้เหลือทศนิยม 2 ตำแหน่ง
    double temp_rounded = (int)(temp * 100 + 0.5) / 100.0; // ปัดเศษอุณหภูมิเป็น 2 ตำแหน่ง
    double hum_rounded = (int)(hum * 100 + 0.5) / 100.0; // ปัดเศษความชื้นเป็น 2 ตำแหน่ง

    cJSON_AddNumberToObject(root, "temp", temp_rounded); // เพิ่มอุณหภูมิลงใน JSON
    cJSON_AddNumberToObject(root, "hum", hum_rounded); // เพิ่มความชื้นลงใน JSON
    cJSON_AddNumberToObject(root, "light", light); // เพิ่มค่าแสงลงใน JSON
    cJSON_AddNumberToObject(root, "soil", soil); // เพิ่มค่าความชื้นในดินลงใน JSON
    cJSON_AddNumberToObject(root, "bat", bat); // เพิ่มค่าแบตเตอรี่ลงใน JSON
    cJSON_AddNumberToObject(root, "rssi", rssi); // เพิ่มค่า RSSI ลงใน JSON

    // เวลาปัจจุบัน (milliseconds)
    int64_t now_ms = esp_timer_get_time() / 1000;
    cJSON_AddNumberToObject(root, "timestamp", (double)now_ms);

    // เพิ่ม WiFi Strength ของ Gateway
    int wifi_strength = wifi_get_rssi(); // อ่านค่าความแรงสัญญาณ Wi-Fi
    cJSON_AddNumberToObject(root, "wifiStrength", wifi_strength); // เพิ่มค่าความแรงสัญญาณ Wi-Fi ลงใน JSON

    // 2. แปลงเป็นข้อความและส่ง
    char *json_str = cJSON_PrintUnformatted(root); // แปลง JSON Object เป็นสตริง
    int msg_id = esp_mqtt_client_publish(client, MQTT_TOPIC_DATA, json_str, 0, 1, 0); // ส่งข้อมูลไปยัง MQTT Broker

    if (msg_id != -1) // ตรวจสอบว่าส่งสำเร็จหรือไม่
    {
        ESP_LOGI(TAG, "📤 Sent Cloud: %s", json_str); // บันทึก Log ว่าส่งข้อมูลสำเร็จพร้อมข้อมูลที่ส่ง
    }

    cJSON_Delete(root); // ลบ JSON Object เพื่อคืนหน่วยความจำ
    free(json_str); // ลบสตริง JSON เพื่อคืนหน่วยความจำ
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
    esp_mqtt_client_publish(client, MQTT_TOPIC_EVENT, json_str, 0, 1, 0); // ส่งข้อมูลเหตุการณ์ไปยัง MQTT Broker

    ESP_LOGW(TAG, "🔔 Event Published: %s", json_str); // บันทึก Log ว่าส่งเหตุการณ์สำเร็จ

    cJSON_Delete(root); // ลบ JSON Object เพื่อคืนหน่วยความจำ
    free(json_str); // ลบสตริง JSON เพื่อคืนหน่วยความจำ
}