#include "order_sent_manager.h"
#include "shared_definitions.h"
#include "esp_now.h"
#include "esp_log.h"
#include "string.h"
#include "cJSON.h" // ใช้ cJSON แกะ JSON จะง่ายและชัวร์กว่า
#include "esp_err.h"
#include "esp_mac.h"
#include "cloud_connector.h" // สำหรับส่ง feedback ไปยัง MQTT

static const char *TAG = "ORDER_MGR";
extern uint8_t s_gateway_mac[6];                                               // อ้างอิงตัวแปร MAC ของ Gateway จากไฟล์หลัก
static const uint8_t s_broadcast_mac[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF}; // MAC Address สำหรับ Broadcast

void order_send_to_node(uint8_t *target_mac, int cmd_id, float value, int pin, uint32_t delay, uint32_t duration, const char *timestamp)
{
    esp_now_message_t msg = {0};

    msg.msg_type = MSG_TYPE_CONTROL_CMD;
    msg.layer = 0;
    msg.hop_count = 0;
    memcpy(msg.original_src_mac, s_gateway_mac, 6);
    memcpy(msg.final_dest_mac, target_mac, 6); // ระบุผู้รับปลายทางให้ชัดเจน

    // เตรียม Payload
    control_cmd_t cmd_payload = {0}; // เริ่มต้นด้วย 0 เพื่อป้องกันข้อมูลขยะ
    cmd_payload.command_id = (uint8_t)cmd_id;
    cmd_payload.target_pin = (uint8_t)pin;
    cmd_payload.value = value;
    cmd_payload.delay = delay;
    cmd_payload.duration = duration;
    
    if (timestamp != NULL) {
        strncpy(cmd_payload.timestamp, timestamp, sizeof(cmd_payload.timestamp) - 1);
    }

    // คัดลอก Payload ลงในข้อความ
    memcpy(msg.payload, &cmd_payload, sizeof(control_cmd_t));

    // ส่งผ่าน ESP-NOW แบบ Broadcast (เพื่อให้ Layer 1 รับไปส่งต่อ)
    esp_err_t err = esp_now_send(s_broadcast_mac, (uint8_t *)&msg, sizeof(msg));

    if (err == ESP_OK)
    {
        ESP_LOGI(TAG, "🚀 Sent Command %d to " MACSTR " (via Broadcast)", cmd_id, MAC2STR(target_mac));
        
        // ส่ง feedback ไปยัง MQTT ว่าได้รับคำสั่งและส่งต่อไปแล้ว
        // state: 0 = OFF, 1 = ON, 99 = REBOOT, อื่นๆ = command ID
        int state = (cmd_id == 0) ? 0 : (cmd_id == 1) ? 1 : cmd_id;
        cloud_publish_event(target_mac, "command_received", pin, state);
    }
    else
    {
        ESP_LOGE(TAG, "❌ Failed to send command: %s", esp_err_to_name(err));
    }
}

// ฟังก์ชันแกะ JSON จาก MQTT
// คาดหวัง JSON: {"mac":"AA:BB:CC:DD:EE:FF", "cmd":1, "val":0}
void order_process_mqtt_command(const char *topic, int topic_len, const char *data, int data_len)
{
    ESP_LOGI(TAG, "📩 Processing MQTT Command...");

    // 1. แปลง Data เป็น JSON Object
    cJSON *root = cJSON_ParseWithLength(data, data_len);
    if (root == NULL)
    {
        ESP_LOGE(TAG, "⚠️ Invalid JSON format");
        return;
    }

    // 2. ดึงค่าจาก JSON
    cJSON *mac_item = cJSON_GetObjectItem(root, "mac");
    cJSON *cmd_item = cJSON_GetObjectItem(root, "cmd");
    cJSON *val_item = cJSON_GetObjectItem(root, "val");
    cJSON *pin_item = cJSON_GetObjectItem(root, "pin");
    cJSON *delay_item = cJSON_GetObjectItem(root, "delay");
    cJSON *dur_item = cJSON_GetObjectItem(root, "duration");
    cJSON *start_item = cJSON_GetObjectItem(root, "start");

    if (cJSON_IsString(mac_item) && cJSON_IsNumber(cmd_item))
    {

        // 3. แปลง MAC String เป็น Hex Array
        uint8_t target_mac[6];
        unsigned int m[6];
        if (sscanf(mac_item->valuestring, "%x:%x:%x:%x:%x:%x",
                   &m[0], &m[1], &m[2], &m[3], &m[4], &m[5]) == 6)
        {
            for (int i = 0; i < 6; i++)
                target_mac[i] = (uint8_t)m[i];

            float val = (val_item && cJSON_IsNumber(val_item)) ? (float)val_item->valuedouble : 0.0f;
            int pin = (pin_item && cJSON_IsNumber(pin_item)) ? pin_item->valueint : 0;
            uint32_t delay = (delay_item && cJSON_IsNumber(delay_item)) ? (uint32_t)delay_item->valueint : 0;
            uint32_t duration = (dur_item && cJSON_IsNumber(dur_item)) ? (uint32_t)dur_item->valueint : 0;
            const char *timestamp = (start_item && cJSON_IsString(start_item)) ? start_item->valuestring : NULL;

            // 4. สั่งส่งออกไป
            order_send_to_node(target_mac, cmd_item->valueint, val, pin, delay, duration, timestamp);
        }
        else
        {
            ESP_LOGE(TAG, "⚠️ Invalid MAC format");
        }
    }
    else
    {
        ESP_LOGE(TAG, "⚠️ Missing 'mac' or 'cmd' in JSON");
    }

    cJSON_Delete(root); // อย่าลืมคืนหน่วยความจำ
}