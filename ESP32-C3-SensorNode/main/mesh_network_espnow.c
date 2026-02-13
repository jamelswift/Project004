#include "mesh_network_espnow.h" // เพิ่มการอ้างอิงไฟล์หัวข้อของตัวเอง
#include <string.h>              // สำหรับ memcpy, memcmp
#include <stdio.h>               // สำหรับ snprintf
#include "esp_system.h"          // สำหรับ esp_random
#include "esp_now.h"             // สำหรับ ESP-NOW
#include "esp_wifi.h"            // สำหรับ Wi-Fi
#include "esp_log.h"             // สำหรับ ESP_LOG
#include "nvs_flash.h"           // สำหรับ NVS Flash
#include "freertos/FreeRTOS.h"   // สำหรับ FreeRTOS
#include "freertos/task.h"       // สำหรับ Task
#include "esp_mac.h"             // สำหรับ esp_base_mac_addr_get
#include "shared_definitions.h"  // สำหรับ esp_now_message_t และ message_type_t
#include "esp_random.h"          // สำหรับ esp_random
#include "esp_timer.h"           // สำหรับ esp_timer_get_time
#include "sensor_node_data.h"    // สำหรับ child_node_t และการจัดการลูกน้อง
#include "display_monitor.h"     // สำหรับการอัปเดตหน้าจอ OLED
#include "sensor_reader.h"       // สำหรับการอ่านข้อมูลเซ็นเซอร์
#include "actuator_control.h"    // สำหรับควบคุม Actuator
#include "automation_timer.h"    // สำหรับจัดการระบบตั้งเวลา

#define MAX_HOPS 10                     // กำหนดจำนวน Hop สูงสุด
#define MAX_CONSECUTIVE_FAILURES 5      // จำนวนครั้งสูงสุดที่ส่งล้มเหลวก่อนตัดการเชื่อมต่อ
#define SENSOR_DATA_INTERVAL_MS 10000   // ช่วงเวลาส่งข้อมูลเซ็นเซอร์ (10 วินาที)
#define NODE_DISCOVERY_INTERVAL_MS 5000 // ช่วงเวลาค้นหาโหนด (5 วินาที)
#define ENABLE_OLED_DISPLAY 1           // เปิดใช้งานการแสดงผล OLED (0 = ปิด, 1 = เปิด)
#define ENABLE_MOCKUP_DATA 0            // เปิดใช้งานข้อมูลจำลอง (0 = ใช้ข้อมูลจริง, 1 = ใช้ข้อมูลจำลอง)
#define RSSI_THRESHOLD -85              // ค่า RSSI ขั้นต่ำสำหรับการเชื่อมต่อกับ Parent
#define ESP_NOW_TX_POWER 60             // กำหนดความจุสูงสุดของ ESP-NOW

static const char *TAG = "MESH_NETWORK"; // Tag สำหรับ ESP_LOG

static const uint8_t s_broadcast_mac_addr[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF}; // MAC Address สำหรับ Broadcast
static uint8_t s_gateway_mac_addr[6] = {0};                                         // ตัวแปรเก็บ MAC Address ของ Gateway/Parent
static bool s_gateway_found = false;                                                // ตัวแปรสถานะการเชื่อมต่อกับ Gateway/Parent
static uint16_t s_sequence_number = 0;                                              // ตัวนับลำดับข้อความ
static uint8_t s_my_mac[6] = {0};                                                   // ตัวแปรเก็บ MAC Address ของโหนดนี้
static uint8_t s_my_layer = 0;                                                      // ชั้นของโหนดในเครือข่าย
static int s_consecutive_failures = 0;                                              // ตัวนับจำนวนครั้งที่ส่งข้อมูลล้มเหลวติดต่อกัน
static uint32_t random_delay_ms = 0;                                                // การหน่วงเวลาแบบสุ่มในหน่วยมิลลิวินาที
static child_node_t s_children[MAX_CHILDREN];                                       // อาร์เรย์เก็บข้อมูลลูกน้อง
static int8_t s_rssi_parent = 0;                                                    // ค่าความแรงสัญญาณกับ Parent
static int s_last_battery_percent = 0;                                              // เก็บค่าเปอร์เซ็นต์แบตเตอรี่ล่าสุด

void update_sensor_display(const char *status_msg) // ฟังก์ชันอัปเดตหน้าจอ
{
#if ENABLE_OLED_DISPLAY
    display_update_sensor(s_my_mac, s_my_layer, s_gateway_found ? s_gateway_mac_addr : NULL, s_rssi_parent, s_last_battery_percent, status_msg); // เรียกใช้ฟังก์ชันจาก display_monitor.c
#endif
}

static void update_child_node(const uint8_t *child_mac) // ฟังก์ชันอัปเดตสถานะลูกน้อง
{
    int64_t current_time = esp_timer_get_time(); // ดึงเวลาปัจจุบันในหน่วยไมโครวินาที

    for (int i = 0; i < MAX_CHILDREN; i++) // วนลูปตรวจสอบลูกน้องทั้งหมด
    {
        if (memcmp(s_children[i].children_mac, child_mac, 6) == 0) // ถ้าพบลูกน้องที่ตรงกับ MAC Address
        {
            s_children[i].last_seen_time = current_time; // อัปเดตเวลาที่เห็นล่าสุด
            s_children[i].is_online = true;              // ตั้งค่าสถานะเป็นออนไลน์
            return;                                      // ออกจากฟังก์ชัน
        }
    }

    for (int i = 0; i < MAX_CHILDREN; i++) // วนลูปหาตำแหน่งว่างสำหรับลูกน้องใหม่
    {
        if (s_children[i].is_online == false) // ถ้าพบตำแหน่งว่าง
        {
            memcpy(s_children[i].children_mac, child_mac, 6); // คัดลอก MAC Address ของลูกน้องใหม่
            s_children[i].last_seen_time = current_time;      // ตั้งค่าเวลาที่เห็นล่าสุด
            s_children[i].is_online = true;                   // ตั้งค่าสถานะเป็นออนไลน์
            return;                                           // ออกจากฟังก์ชัน
        }
    }

    ESP_LOGW(TAG, "⚠️ No space to add new child node: " MACSTR, MAC2STR(child_mac)); // แจ้งเตือนถ้าไม่มีที่ว่างสำหรับลูกน้องใหม่
}

static void check_children_timeouts(void *pvParameters) // Task สำหรับตรวจสอบ Timeout ของลูกน้อง
{
    while (1) // วนลูปตลอดเวลา
    {
        int64_t current_time = esp_timer_get_time(); // ดึงเวลาปัจจุบัน

        for (int i = 0; i < MAX_CHILDREN; i++) // วนลูปตรวจสอบลูกน้องทุกตัว
        {
            if (s_children[i].is_online) // ถ้าลูกน้องออนไลน์อยู่
            {
                // ถ้าเงียบเกิน 60 วินาที
                if ((current_time - s_children[i].last_seen_time) > CHILD_TIMEOUT_US) // ตรวจสอบว่าเกินเวลา Timeout หรือไม่
                {

                    // ลบออกจาก Peer List ของฮาร์ดแวร์
                    esp_err_t err = esp_now_del_peer(s_children[i].children_mac); // ลบ Peer

                    // อนุโลมถ้าหาไม่เจอ (อาจจะลบไปแล้ว)
                    if (err == ESP_OK || err == ESP_ERR_ESPNOW_NOT_FOUND) // ตรวจสอบผลลัพธ์การลบ
                    {
                        ESP_LOGW(TAG, "----------------------------------------");                                              // แสดงข้อความ
                        ESP_LOGW(TAG, "🛑 Child Node Disconnected: " MACSTR " (timeout)", MAC2STR(s_children[i].children_mac)); // แจ้งเตือนลูกน้องหลุดการเชื่อมต่อ
                        char display_str[40];                                                                                   // ตัวแปรเก็บข้อความแสดงผล
                        snprintf(display_str, sizeof(display_str), "Child Offline: %02X:%02X",                                  // สร้างข้อความแจ้งเตือน
                                 s_children[i].children_mac[4],                                                                 // ตัวแปรเก็บ MAC Address
                                 s_children[i].children_mac[5]);                                                                // ตัวแปรเก็บ MAC Address
                        update_sensor_display(display_str);                                                                     // อัปเดตหน้าจอ

                        // เช็คยอด Peer คงเหลือหลังลบ
                        esp_now_peer_num_t peer_num = {0};                                           // ตัวแปรเก็บจำนวน Peer
                        esp_now_get_peer_num(&peer_num);                                             // ดึงจำนวน Peer
                        int real_neighbor = (peer_num.total_num > 0) ? (peer_num.total_num - 1) : 0; // ลบ 1 ถ้าเรามี Gateway/Parent
                        ESP_LOGI(TAG, "   ├─ 🌐 Total Neighbors : %d", real_neighbor);               // แสดงจำนวนเพื่อนบ้านที่เหลือ
                        ESP_LOGI(TAG, "----------------------------------------");                   // แสดงข้อความ
                    }
                    else // ถ้าหาไม่เจอ
                    {
                        ESP_LOGW(TAG, "❌ Failed to remove child node: %s", esp_err_to_name(err)); // แจ้งเตือนลบไม่สำเร็จ
                    }

                    // เคลียร์ข้อมูลลูกน้องในอาร์เรย์
                    {
                        memset(s_children[i].children_mac, 0, sizeof(s_children[i].children_mac)); // ล้าง MAC Address

                        s_children[i].is_online = false; // เคลียร์สล็อตให้ว่าง
                    }
                }
            }
        }
        // ตรวจสอบทุกๆ 10 วินาที (ไม่ต้องถี่มาก เพื่อประหยัดไฟ)
        vTaskDelay(pdMS_TO_TICKS(10000)); // หน่วงเวลา 10 วินาที
    }
}

static void sensor_node_send_cb(const wifi_tx_info_t *info, esp_now_send_status_t status) // Callback เมื่อส่งข้อมูลเสร็จ
{
    if (info == NULL || info->des_addr == NULL) // ตรวจสอบความถูกต้องของข้อมูล
    {
        return; // ออกจากฟังก์ชันถ้าข้อมูลไม่ถูกต้อง
    }

    const uint8_t *dest_mac = info->des_addr; // ดึง MAC Address ปลายทางจากข้อมูลที่ส่ง

    if (s_gateway_found && memcmp(dest_mac, s_gateway_mac_addr, 6) == 0) // ตรวจสอบว่าปลายทางคือ Gateway/Parent
    {
        if (status == ESP_NOW_SEND_SUCCESS) // ตรวจสอบสถานะการส่ง
        {
            s_consecutive_failures = 0;                                       // รีเซ็ตตัวนับความล้มเหลว
            static int sending_data_count = 0;                                // ตัวนับจำนวนข้อมูลที่ส่ง
            ESP_LOGI(TAG, "📤 Sent Sensor Data to Gateway");                  // แจ้งเตือนการส่งข้อมูลสำเร็จ
            ESP_LOGI(TAG, "   ├─ 🔗 Via Parent: " MACSTR, MAC2STR(dest_mac)); // แจ้งเตือนการส่งผ่าน Parent
            ESP_LOGI(TAG, "   ├─ 📶 RSSI: %d dBm", s_rssi_parent);            // แจ้งเตือนค่า RSSI กับ Parent
            ESP_LOGI(TAG, "   └─ 🔄 Total Sent: %d", ++sending_data_count);   // แจ้งเตือนสถานะการส่งสำเร็จ
            ESP_LOGI(TAG, "----------------------------------------");
            char display_str[32];                                                            // ตัวแปรเก็บข้อความแสดงผล
            snprintf(display_str, sizeof(display_str), "Data Sent: %d", sending_data_count); // สร้างข้อความแสดงผล
            update_sensor_display(display_str);                                              // อัปเดตหน้าจอ
        }
        else
        {
            s_consecutive_failures++; // เพิ่มตัวนับความล้มเหลว
            ESP_LOGW(TAG, "--------------------------------------------------------");
            ESP_LOGW(TAG, "❌ Failed to send to Gateway (Consecutive Failures: %d)", s_consecutive_failures); // แจ้งเตือนการส่งล้มเหลว
            ESP_LOGW(TAG, "--------------------------------------------------------");
            char display_str[32];                                                                    // ตัวแปรเก็บข้อความแสดงผล
            snprintf(display_str, sizeof(display_str), "Send Failures: %d", s_consecutive_failures); // สร้างข้อความแสดงผล
            update_sensor_display(display_str);                                                      // อัปเดตหน้าจอ
            if (s_consecutive_failures >= MAX_CONSECUTIVE_FAILURES)                                  // ตรวจสอบความล้มเหลวสูงสุด
            {
                ESP_LOGE(TAG, "----------------------------------------");
                ESP_LOGE(TAG, "⚠️ Disconnected from Parent. Resetting..."); // แจ้งเตือนการตัดการเชื่อมต่อ
                ESP_LOGE(TAG, "----------------------------------------");
                char display_str[32];                                                    // ตัวแปรเก็บข้อความแสดงผล
                snprintf(display_str, sizeof(display_str), "Disconnected from Parent!"); // สร้างข้อความแสดงผล
                update_sensor_display(display_str);                                      // อัปเดตหน้าจอ
                esp_now_del_peer(s_gateway_mac_addr);                                    // ลบ Peer ของ Gateway/Parent
                s_gateway_found = false;                                                 // รีเซ็ตสถานะการเชื่อมต่อ
                s_my_layer = 0;                                                          // รีเซ็ตชั้นของโหนด
                memset(s_gateway_mac_addr, 0, sizeof(s_gateway_mac_addr));               // ล้าง MAC Address ของ Gateway/Parent
                s_consecutive_failures = 0;                                              // รีเซ็ตตัวนับความล้มเหลว
            }
        }
    }
    else if (status != ESP_NOW_SEND_SUCCESS) // ตรวจสอบสถานะการส่งเมื่อไม่ใช่ Gateway/Parent
    {
        ESP_LOGW(TAG, "❌ Failed to send to " MACSTR, MAC2STR(dest_mac)); // แจ้งเตือนการส่งล้มเหลว
    }
}

void forward_message(const esp_now_message_t *msg, const uint8_t *next_hop_mac) // ฟังก์ชันส่งต่อข้อความ
{
    if (msg->hop_count >= MAX_HOPS) // ตรวจสอบจำนวน Hop
    {
        ESP_LOGW(TAG, "💀 Packet died! Hop count limit reached (%d). Dropping.", msg->hop_count); // แจ้งเตือนการทิ้งแพ็กเก็ต
        return;                                                                                   // ทิ้งข้อมูลทันที ไม่ส่งต่อ
    }

    esp_now_message_t fwd_msg = *msg; // คัดลอกข้อความต้นฉบับ
    fwd_msg.hop_count += 1;           // เพิ่มจำนวน Hop
    fwd_msg.rssi = 0;                 // รีเซ็ตค่า RSSI

    esp_err_t result = esp_now_send(next_hop_mac, (uint8_t *)&fwd_msg, sizeof(esp_now_message_t)); // ส่งข้อความไปยังโหนดถัดไป

    if (result == ESP_OK) // ตรวจสอบการส่งสำเร็จ
    {
        ESP_LOGI(TAG, "➡️ Forwarding packet (Hop %d) -> Parent: " MACSTR, fwd_msg.hop_count, MAC2STR(next_hop_mac)); // แจ้งเตือนการส่งต่อสำเร็จ
        char display_str[32];                                                                                       // ตัวแปรเก็บข้อความแสดงผล
        snprintf(display_str, sizeof(display_str), "Relay: %02X:%02X (H:%d)",                                       // สร้างข้อความแสดงผล
                 msg->original_src_mac[4],                                                                          // ตัวแปรเก็บ MAC Address ของโหนดต้นฉบับ
                 msg->original_src_mac[5],                                                                          // ตัวแปรเก็บ MAC Address ของโหนดต้นฉบับ
                 fwd_msg.hop_count);                                                                                // ตัวแปรเก็บจำนวน Hop
        update_sensor_display(display_str);                                                                         // อัปเดตหน้าจอ
    }
    else // ตรวจสอบการส่งล้มเหลว
    {
        ESP_LOGE(TAG, "❌ Forwarding failed: %s", esp_err_to_name(result)); // แจ้งเตือนการส่งต่อล้มเหลว
        char display_str[32];                                               // ตัวแปรเก็บข้อความแสดงผล
        snprintf(display_str, sizeof(display_str), "Relay Fail: %02X:%02X", // สร้างข้อความแสดงผล
                 msg->original_src_mac[4],                                  // ตัวแปรเก็บ MAC Address ของโหนดต้นฉบับ
                 msg->original_src_mac[5]);                                 // ตัวแปรเก็บ MAC Address ของโหนดต้นฉบับ
        update_sensor_display(display_str);                                 // อัปเดตหน้าจอ
    }
}

void sensor_node_report_completion(uint8_t pin, bool state) // ฟังก์ชันรายงานการสิ้นสุดการนับเวลา
{
    if (!s_gateway_found) // ตรวจสอบสถานะการเชื่อมต่อ
        return;           // ไม่ส่งข้อมูลถ้าไม่พบ Gateway/Parent

    esp_now_message_t send_msg = {0};                       // ตัวแปรเก็บข้อมูลที่จะส่ง
    memcpy(send_msg.original_src_mac, s_my_mac, 6);         // คัดลอก MAC Address ของโหนดต้นฉบับ
    memcpy(send_msg.final_dest_mac, s_gateway_mac_addr, 6); // คัดลอก MAC Address ของ Gateway/Parent
    send_msg.msg_type = MSG_TYPE_SENSOR_DATA;               // ตัวแปรเก็บประเภทข้อมูล
    send_msg.layer = s_my_layer;                            // ตัวแปรเก็บชั้นของโหนด
    send_msg.sequence_num = s_sequence_number++;            // ตัวแปรเก็บลำดับของข้อมูล

    // Format: "EVENT:TIMER_DONE PIN:4 STATE:0"
    snprintf((char *)send_msg.payload, sizeof(send_msg.payload),      // สร้างข้อความที่จะส่ง
             "EVENT:TIMER_DONE PIN:%d STATE:%d", pin, state ? 1 : 0); // สร้างข้อความที่จะส่ง

    esp_now_send(s_gateway_mac_addr, (uint8_t *)&send_msg, sizeof(esp_now_message_t)); // ส่งข้อมูล
    ESP_LOGI(TAG, "📡 Reported Timer Completion for Pin %d", pin);                     // แจ้งเตือนการส่งสำเร็จ
}

static void sensor_node_recv_cb(const esp_now_recv_info_t *recv_info, const uint8_t *data, int len) // Callback เมื่อได้รับข้อมูล
{
    if (len != sizeof(esp_now_message_t)) // ตรวจสอบความถูกต้องของข้อมูล
        return;

    esp_now_message_t recv_msg;                         // ตัวแปรเก็บข้อความที่ได้รับ
    memcpy(&recv_msg, data, sizeof(esp_now_message_t)); // คัดลอกข้อมูลที่ได้รับลงในตัวแปรข้อความ

    // ---------------------------------------------------------
    // ส่วนที่ 1: จัดการ Control Command (รองรับ Mesh Forwarding)
    // ---------------------------------------------------------
    if (recv_msg.msg_type == MSG_TYPE_CONTROL_CMD) // ตรวจสอบประเภทข้อมูล
    {
        // ตรวจสอบว่า "ใครคือผู้รับตัวจริง?"
        // กรณีที่ 1: จดหมายถึงฉัน (Target ตรงกับ My MAC) หรือเป็น Broadcast
        if (memcmp(recv_msg.final_dest_mac, s_my_mac, 6) == 0 ||
            memcmp(recv_msg.final_dest_mac, s_broadcast_mac_addr, 6) == 0)
        {
            ESP_LOGI(TAG, "📥 Receive Command");

            // แปลง Payload กลับเป็น control_cmd_t
            control_cmd_t *cmd = (control_cmd_t *)recv_msg.payload;
            ESP_LOGI(TAG, "   └─ Command ID: %d, Value: %.2f", cmd->command_id, cmd->value);

            // สั่งงาน Actuator
            uint8_t pin = cmd->target_pin != 0 ? cmd->target_pin : ACTUATOR_PIN_1; // ถ้าเป็น 0 ให้ใช้ค่าเริ่มต้นเป็น LED (ACTUATOR_PIN_1)

            if (cmd->command_id == 1)
            {
                actuator_set_state(pin, true); // เปิด
            }
            else if (cmd->command_id == 0)
            {
                automation_timer_cancel(pin);   // ยกเลิก Timer ถ้าสั่งปิด Manual
                actuator_set_state(pin, false); // ปิด
            }
            else if (cmd->command_id == 10 || cmd->command_id == 11)
            {
                automation_timer_set(cmd); // เรียกใช้งาน Timer Logic
            }
            else if (cmd->command_id == 99)
            {
                ESP_LOGE(TAG, "⚠️ Received REBOOT Command!");
                update_sensor_display("Rebooting...");
                vTaskDelay(pdMS_TO_TICKS(1000)); // รอให้ Log ออกครบ
                esp_restart();
            }
        }
        // กรณีที่ 2: จดหมายผิดซอง (ไม่ใช่ของฉัน) -> ต้องส่งต่อ!
        else
        {
            ESP_LOGW(TAG, "📤 Sending Command to target: " MACSTR, MAC2STR(recv_msg.final_dest_mac));

            // เปลี่ยนจาก Broadcast เป็น Unicast ไปหาลูกน้องทุกคนที่ Online (Flooding ไปยังลูกน้อง)
            // เพื่อลด Broadcast Storm แต่ยังคงกระจายคำสั่งลงไปข้างล่างได้
            bool forwarded = false;
            for (int i = 0; i < MAX_CHILDREN; i++)
            {
                if (s_children[i].is_online)
                {
                    // forward_message จะทำการ copy message และเพิ่ม hop_count ให้เอง
                    forward_message(&recv_msg, s_children[i].children_mac);
                    forwarded = true;
                }
            }

            if (!forwarded)
            {
                ESP_LOGW(TAG, "⚠️ No children to forward to. Dropping packet."); // ไม่มีลูกน้องให้ส่งต่อ ทิ้งแพ็กเก็ต
            }
        }
        return; // จบการทำงานสำหรับ Control Command
    }

    // ---------------------------------------------------------
    // ส่วนที่ 2: จัดการ Message Type อื่นๆ (ตาม Logic เดิม)
    // ---------------------------------------------------------
    if (recv_msg.msg_type == MSG_TYPE_GATEWAY_RESPONSE || recv_msg.msg_type == MSG_TYPE_BEACON) // ถ้าเป็นการตอบกลับจาก Gateway/Parent
    {
        bool is_for_me = (memcmp(recv_msg.final_dest_mac, s_my_mac, 6) == 0);                     // ตรวจสอบว่าข้อความนี้ส่งถึงเราไหม
        bool is_from_broadcast = (memcmp(recv_msg.final_dest_mac, s_broadcast_mac_addr, 6) == 0); // ตรวจสอบว่าข้อความมาจาก Broadcast ไหม

        if (!is_for_me && !is_from_broadcast) // ถ้าไม่ใช่ข้อความของเราและไม่ใช่ Broadcast
        {
            return; // ออกจากฟังก์ชัน
        }

        if (s_gateway_found && memcmp(recv_info->src_addr, s_gateway_mac_addr, 6) == 0) // ถ้าเรามี Parent แล้วและข้อความมาจาก Parent เดิม
        {
            s_rssi_parent = recv_info->rx_ctrl->rssi; // อัปเดตค่า RSSI กับ Parent
            return;                                   // ออกจากฟังก์ชัน
        }

        if (recv_info->rx_ctrl->rssi < RSSI_THRESHOLD) // ตรวจสอบค่า RSSI
        {
            ESP_LOGW(TAG, "⚠️ Weak RSSI (%d dBm) from Parent. Ignoring message.", recv_info->rx_ctrl->rssi); // แจ้งเตือน RSSI ต่ำ
            return;                                                                                         // ทิ้งข้อความ
        }

        uint8_t candidate_layer = recv_msg.layer; // ชั้นของ Gateway/Parent ที่เสนอมา
        bool switch_parent = false;               // ตัวแปรบ่งชี้ว่าจะเปลี่ยน Parent หรือไม่

        if (!s_gateway_found) // ถ้ายังไม่มี Parent
        {
            switch_parent = true; // ยอมรับ Parent ใหม่ทันที
        }
        else
        {
            if (candidate_layer == 0 && s_my_layer != 1) // กฎหลัก: ถ้าเป็น Gateway โดยตรง
            {
                ESP_LOGI(TAG, "------------------------------------------");
                ESP_LOGI(TAG, "👑 Gateway found! Switching immediately."); // แจ้งเตือนการเปลี่ยน Parent
                update_sensor_display("Gateway Found! Switching...");      // อัปเดตหน้าจอ
                switch_parent = true;                                      // ย้ายไปยัง Gateway ทันที
            }
            else if (candidate_layer < (s_my_layer - 1)) // กฎรอง: ถ้าชั้นของ Parent ใหม่ดีกว่าเดิม
            {
                ESP_LOGI(TAG, "------------------------------------------");
                ESP_LOGW(TAG, "⬆️ Better path found (Layer %d -> %d). Switching.", (s_my_layer - 1), candidate_layer); // แจ้งเตือนการเปลี่ยน Parent
                char display_str[32];
                snprintf(display_str, sizeof(display_str), "Better Path: L:%d -> L:%d", (s_my_layer - 1), candidate_layer);
                update_sensor_display(display_str); // อัปเดตหน้าจอ
                switch_parent = true;               // ย้ายไปยัง Parent ใหม่
            }
        }

        if (switch_parent) // ถ้าต้องเปลี่ยน Parent
        {
            if (s_gateway_found) // ถ้าเรามี Parent เดิม
            {
                esp_err_t del_err = esp_now_del_peer(s_gateway_mac_addr); // ลบ Peer เดิม
                if (del_err != ESP_OK)                                    // ถ้าลบ Peer ล้มเหลว
                {
                    ESP_LOGE(TAG, "❌ Failed to remove old Parent peer: %s", esp_err_to_name(del_err)); // แจ้งเตือนการลบ Peer ล้มเหลว
                }
                else // ถ้าลบ Peer สำเร็จ
                {
                    esp_now_peer_num_t peer_num;                                                 // ตัวแปรเก็บจำนวน Peer
                    esp_now_get_peer_num(&peer_num);                                             // ดึงจำนวน Peer ปัจจุบัน
                    ESP_LOGI(TAG, "🗑️ Cleared Old Parent Connection");                           // แจ้งเตือนการลบ Peer สำเร็จ
                    int real_neighbor = (peer_num.total_num > 0) ? (peer_num.total_num - 1) : 0; // ลบ 1 ถ้าเรามี Gateway/Parent
                    ESP_LOGI(TAG, "   ├─ 🌐 Total Neighbors: %d", real_neighbor);                // แจ้งเตือนจำนวน Peer ปัจจุบัน
                    ESP_LOGI(TAG, "------------------------------------------");
                }
            }

            memcpy(s_gateway_mac_addr, recv_info->src_addr, 6); // อัปเดต MAC Address ของ Gateway/Parent
            s_my_layer = candidate_layer + 1;                   // อัปเดตชั้นของโหนด
            s_gateway_found = true;                             // ตั้งค่าสถานะการเชื่อมต่อ
            s_consecutive_failures = 0;                         // รีเซ็ตตัวนับความล้มเหลว

            if (!esp_now_is_peer_exist(s_gateway_mac_addr)) // เพิ่ม Peer ใหม่ถ้ายังไม่มี
            {
                esp_now_peer_info_t peer_info = {0};                // สร้างโครงสร้าง Peer ใหม่
                memcpy(peer_info.peer_addr, s_gateway_mac_addr, 6); // กำหนด MAC Address ของ Gateway/Parent
                peer_info.channel = ESPNOW_CHANNEL;                 // กำหนดช่องสัญญาณ
#if ENABLE_ESPNOW_ENCRYPTION
                peer_info.encrypt = true;               // เข้ารหัส
                memcpy(peer_info.lmk, ESP_NOW_LMK, 16); // กำหนด LMK
#else
                peer_info.encrypt = false; // ไม่เข้ารหัส
#endif
                esp_now_add_peer(&peer_info); // เพิ่ม Peer ใหม่
            }
            esp_now_peer_num_t peer_num;                                                 // ตัวแปรเก็บจำนวน Peer
            esp_now_get_peer_num(&peer_num);                                             // ดึงจำนวน Peer ปัจจุบ
            update_sensor_display("Connected to Parent!");                               // อัปเดตหน้าจอ
            ESP_LOGI(TAG, "------------------------------------------");                 // เส้นคั่น
            s_rssi_parent = recv_info->rx_ctrl->rssi;                                    // อัปเดตค่า RSSI เริ่มต้น
            ESP_LOGI(TAG, "✅ Connected to Parent Node (Layer %d)", candidate_layer);    // แจ้งเตือนการเชื่อมต่อสำเร็จ
            ESP_LOGI(TAG, "   ├─ 📶 RSSI: %d dBm", s_rssi_parent);                       // แจ้งเตือนค่า RSSI
            int real_neighbor = (peer_num.total_num > 0) ? (peer_num.total_num - 1) : 0; //  คือการลบ 1 ถ้าเรามี Gateway/Parent
            ESP_LOGI(TAG, "   ├─ 🌐 Total Neighbors: %d", real_neighbor);                // แจ้งเตือนจำนวน Peer ปัจจุบัน
            ESP_LOGI(TAG, "------------------------------------------");                 // เส้นคั่น
        }
    }

    else if (recv_msg.msg_type == MSG_TYPE_NODE_DISCOVERY) // กรณี 2: ได้รับคำขอค้นหาโหนด (Node Discovery)
    {
        if (s_gateway_found) // ถ้าเราเชื่อมต่อกับ Gateway/Parent แล้ว
        {
            update_child_node(recv_info->src_addr);                        // อัปเดตสถานะลูกน้อง
            esp_now_message_t response = {0};                              // สร้างข้อความตอบกลับ
            response.msg_type = MSG_TYPE_GATEWAY_RESPONSE;                 // ประเภทข้อความเป็นการตอบกลับจาก Gateway/Parent
            memcpy(response.original_src_mac, s_my_mac, 6);                // กำหนด MAC Address ของเรา
            memcpy(response.final_dest_mac, recv_msg.original_src_mac, 6); // กำหนด MAC Address ปลายทางเป็นผู้ส่งคำขอ
            response.layer = s_my_layer;                                   // กำหนดชั้นของเรา
            response.hop_count = 0;                                        // รีเซ็ตจำนวน Hop
            response.sequence_num = s_sequence_number++;                   // กำหนดลำดับข้อความ
            response.rssi = 0;                                             // รีเซ็ตค่า RSSI

            if (!esp_now_is_peer_exist(recv_info->src_addr)) // เพิ่ม Peer ถ้ายังไม่มี
            {
                esp_now_peer_info_t peer_info = {0};                 // สร้างโครงสร้าง Peer ใหม่
                memcpy(peer_info.peer_addr, recv_info->src_addr, 6); // กำหนด MAC Address ของผู้ส่งคำขอ
                peer_info.channel = ESPNOW_CHANNEL;                  // กำหนดช่องสัญญาณ
#if ENABLE_ESPNOW_ENCRYPTION
                peer_info.encrypt = true;               // เข้ารหัส
                memcpy(peer_info.lmk, ESP_NOW_LMK, 16); // กำหนด LMK
#else
                peer_info.encrypt = false; // ไม่เข้ารหัส
#endif
                esp_now_add_peer(&peer_info); // เพิ่ม Peer ใหม่
            }
            // แก้ไข: ส่งผ่าน Broadcast เพื่อหลีกเลี่ยงปัญหา Encryption (ลูกข่ายยังไม่มี Key)
            esp_now_send(s_broadcast_mac_addr, (uint8_t *)&response, sizeof(response)); // ส่งข้อความตอบกลับแบบ Broadcast
            update_sensor_display("Responded to Node Discovery");                       // อัปเดตหน้าจอ
            ESP_LOGI(TAG, "----------------------------------------");
            ESP_LOGI(TAG, "📡 Sent Discovery Response (Broadcast) to target: " MACSTR, MAC2STR(recv_info->src_addr)); // แจ้งเตือนการตอบกลับ
            ESP_LOGI(TAG, "----------------------------------------");
        }
    }

    else if (recv_msg.msg_type == MSG_TYPE_SENSOR_DATA) // กรณี 3: ได้รับข้อมูลเซ็นเซอร์
    {
        if (s_gateway_found && memcmp(recv_msg.original_src_mac, s_my_mac, 6) != 0) // ถ้าเราเชื่อมต่อกับ Gateway/Parent และไม่ใช่ข้อความของเราเอง
        {
            update_child_node(recv_info->src_addr);         // อัปเดตสถานะลูกน้อง
            forward_message(&recv_msg, s_gateway_mac_addr); // ส่งต่อข้อความไปยัง Gateway/Parent
        }
    }
}

static void espnow_send_task(void *pvParameter) // Task สำหรับส่งข้อมูล
{
    esp_now_message_t send_msg = {0}; // สร้างข้อความที่จะส่ง
#if !ENABLE_MOCKUP_DATA
    sensor_reader_init(); // เริ่มต้นการอ่านเซ็นเซอร์ (เฉพาะเมื่อใช้ข้อมูลจริง)
#else
    ESP_LOGW(TAG, "⚠️ MOCKUP MODE: Sensor initialization skipped!");
#endif

    while (1) // วนลูปไปเรื่อยๆ
    {
        memcpy(send_msg.original_src_mac, s_my_mac, 6); // กำหนด MAC Address ของเรา

        send_msg.layer = s_my_layer;                 // กำหนดชั้นของเรา
        send_msg.hop_count = 0;                      // รีเซ็ตจำนวน Hop
        send_msg.rssi = 0;                           // รีเซ็ตค่า RSSI
        send_msg.sequence_num = s_sequence_number++; // กำหนดลำดับข้อความ

        if (!s_gateway_found) // ถ้ายังไม่มีการเชื่อมต่อกับ Gateway/Parent
        {
            send_msg.msg_type = MSG_TYPE_NODE_DISCOVERY;              // ประเภทข้อความเป็นคำขอค้นหาโหนด (Node Discovery)
            memcpy(send_msg.final_dest_mac, s_broadcast_mac_addr, 6); // กำหนด MAC Address ปลายทางเป็น Broadcast

            update_sensor_display("Scanning for Network..."); // อัปเดตหน้าจอ

            ESP_LOGW(TAG, "🔍 Scanning for Network...");                                         // แจ้งเตือนการส่งคำขอค้นหาโหนด
            esp_now_send(s_broadcast_mac_addr, (uint8_t *)&send_msg, sizeof(esp_now_message_t)); // ส่งข้อความ

            vTaskDelay(pdMS_TO_TICKS(NODE_DISCOVERY_INTERVAL_MS)); // รอ 5 วินาทีก่อนส่งคำขอค้นหาโหนดใหม่
        }
        else
        {
            if (s_my_layer > 1) // ถ้าเราอยู่ในชั้นที่มากกว่า 1
            {
                esp_now_message_t discovery_msg = send_msg;                                                        // สร้างข้อความค้นหาโหนดใหม่
                discovery_msg.msg_type = MSG_TYPE_NODE_DISCOVERY;                                                  // ประเภทข้อความเป็นคำขอค้นหาโหนด (Node Discovery)
                memcpy(discovery_msg.final_dest_mac, s_broadcast_mac_addr, 6);                                     // กำหนด MAC Address ปลายทางเป็น Broadcast
                ESP_LOGW(TAG, "🔍 Connected to layer %d, but still scanning for better paths...", s_my_layer - 1); // เชื่อมต่อแล้ว แต่ยังค้นหาเส้นทางที่ดีกว่า...
                esp_now_send(s_broadcast_mac_addr, (uint8_t *)&discovery_msg, sizeof(esp_now_message_t));          // ส่งข้อความค้นหาโหนด
                vTaskDelay(pdMS_TO_TICKS(100));                                                                    // รอ 100 มิลลิวินาทีก่อนส่งคำขอค้นหาโหนดใหม่
            }

            dht_data_t dht_data;   // ตัวแปรเก็บข้อมูล DHT
            esp_err_t read_status; // สถานะการอ่านค่าเซ็นเซอร์
            int ldr_value;         // ค่าแสง
            int soil_moisture;     // ค่าความชื้นในดิน
            int battery_level;     // ระดับแบตเตอรี่

#if ENABLE_MOCKUP_DATA
            // ใช้ข้อมูลจำลองสำหรับการทดสอบ
            dht_data.temperature = 25.0 + (esp_random() % 100) / 10.0; // อุณหภูมิจำลอง 25-35°C
            dht_data.humidity = 50.0 + (esp_random() % 300) / 10.0;    // ความชื้นจำลอง 50-80%
            ldr_value = 30 + (esp_random() % 50);                      // ค่าแสงจำลอง 30-80%
            soil_moisture = 40 + (esp_random() % 40);                  // ความชื้นดินจำลอง 40-80%
            battery_level = 70 + (esp_random() % 30);                  // แบตเตอรี่จำลอง 70-100%
            read_status = ESP_OK;                                      // สถานะการอ่านสำเร็จ
            ESP_LOGW(TAG, "⚠️ Using MOCKUP DATA for testing!");         // แจ้งเตือนใช้ข้อมูลจำลอง
#else
            // ใช้ข้อมูลจริงจากเซ็นเซอร์
            read_status = read_dht_sensor(&dht_data);    // อ่านข้อมูลจากเซ็นเซอร์ DHT 22
            ldr_value = read_ldr_sensor();               // อ่านค่าจากเซ็นเซอร์ LDR
            soil_moisture = read_soil_moisture_sensor(); // อ่านค่าจากเซ็นเซอร์ความชื้นในดิน
            battery_level = read_battery_voltage_mv();   // อ่านค่าระดับแบตเตอรี่

            s_last_battery_percent = battery_level; // เก็บค่าแบตเตอรี่ล่าสุดไว้แสดงผล
#endif

            send_msg.msg_type = MSG_TYPE_SENSOR_DATA;               // ประเภทข้อความเป็นข้อมูลเซ็นเซอร์
            memcpy(send_msg.final_dest_mac, s_gateway_mac_addr, 6); // กำหนด MAC Address ปลายทางเป็น Gateway/Parent
            if (read_status == ESP_OK)                              // ตรวจสอบการอ่านข้อมูลสำเร็จ
            {
                snprintf((char *)send_msg.payload, sizeof(send_msg.payload), "T:%.2f°C H:%.2f%% Light:%d%% Soil:%d%% Battery:%d%%", dht_data.temperature, dht_data.humidity, ldr_value, soil_moisture, battery_level); // เตรียมข้อมูลเซ็นเซอร์ในรูปแบบข้อความ
                ESP_LOGI(TAG, "📊 Sensor Data Read", send_msg.payload);                                                                                                                                                // แจ้งเตือนการอ่านข้อมูลสำเร็จ
                ESP_LOGI(TAG, "   ├─ 🌡️  Temperature : %.2f °C", dht_data.temperature);                                                                                                                                // แจ้งเตือนอุณหภูมิ
                ESP_LOGI(TAG, "   ├─ ☁️  Humidity    : %.2f %%", dht_data.humidity);                                                                                                                                    // แจ้งเตือนความชื้น
                ESP_LOGI(TAG, "   ├─ ☀️  Light Level : %d %%", ldr_value);                                                                                                                                              // แจ้งเตือนระดับแสง
                ESP_LOGI(TAG, "   ├─ 🌱 Soil Moisture: %d %%", soil_moisture);                                                                                                                                         // แจ้งเตือนความชื้นในดิน
                ESP_LOGI(TAG, "   └─ 🔋 Battery Level: %d %%", battery_level);                                                                                                                                         // แจ้งเตือนระดับแบตเตอรี่
            }
            else
            {
                ESP_LOGE(TAG, "❌ Failed to read from DHT sensor!"); // แจ้งเตือนการอ่านข้อมูลล้มเหลว
            }

            esp_now_send(s_gateway_mac_addr, (uint8_t *)&send_msg, sizeof(esp_now_message_t)); // ส่งข้อความ
            random_delay_ms = esp_random() % 2001;                                             // สุ่มการหน่วงเวลา 0-2000 ms
            vTaskDelay(pdMS_TO_TICKS(SENSOR_DATA_INTERVAL_MS + random_delay_ms));              // รอ 10 วินาทีบวกกับการหน่วงเวลาสุ่มก่อนส่งข้อมูลเซ็นเซอร์ใหม่
        }
    }
}

void sensor_node_espnow_init(void) // ฟังก์ชันเริ่มต้น ESP-NOW สำหรับ Sensor Node
{
    esp_err_t ret = nvs_flash_init();                                             // เริ่มต้น NVS Flash
    if (ret == ESP_ERR_NVS_NO_FREE_PAGES || ret == ESP_ERR_NVS_NEW_VERSION_FOUND) // ตรวจสอบข้อผิดพลาด
    {
        ESP_ERROR_CHECK(nvs_flash_erase()); // ล้าง NVS Flash
        ret = nvs_flash_init();             // เริ่มต้น NVS Flash ใหม่
    }
    ESP_ERROR_CHECK(ret); // ตรวจสอบข้อผิดพลาด

    ESP_LOGI(TAG, "Initializing Wi-Fi in STA mode...");                      // แจ้งเตือนการเริ่มต้น Wi-Fi
    ESP_ERROR_CHECK(esp_netif_init());                                       // เริ่มต้น TCP/IP stack
    ESP_ERROR_CHECK(esp_event_loop_create_default());                        // สร้าง event loop เริ่มต้น
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();                     // กำหนดค่าเริ่มต้น Wi-Fi
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));                                    // เริ่มต้น Wi-Fi
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));                 // กำหนดการจัดเก็บ Wi-Fi ใน RAM
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));                       // ตั้งค่าโหมดเป็น Station
    ESP_ERROR_CHECK(esp_wifi_start());                                       // เริ่มต้น Wi-Fi
    ESP_ERROR_CHECK(esp_wifi_set_channel(ESPNOW_CHANNEL, 0));                // ตั้งค่า Channel Wi-Fi
    ESP_ERROR_CHECK(esp_wifi_set_max_tx_power(ESP_NOW_TX_POWER));            // Set max TX power to ~8.5dBm
    ESP_LOGI(TAG, "Wi-Fi started and locked to Channel %d", ESPNOW_CHANNEL); // แจ้งเตือน Wi-Fi เริ่มต้นสำเร็จ

    esp_base_mac_addr_get(s_my_mac); // ดึง MAC Address ของโหนดนี้
    ESP_LOGI(TAG, "--------------------------------");
    ESP_LOGI(TAG, "📍Sensor Node MAC: " MACSTR, MAC2STR(s_my_mac)); // แจ้งเตือน MAC Address ของโหนดนี้
    ESP_LOGI(TAG, "--------------------------------");

#if ENABLE_OLED_DISPLAY
    display_init();                      // เริ่มต้นหน้าจอ OLED
    update_sensor_display("Booting..."); // อัปเดตหน้าจอ
#endif

    actuator_init();                                        // เริ่มต้น Actuator (GPIO)
    automation_timer_init();                                // เริ่มต้นระบบจัดการพลังงานและการตั้งเวลา
    ESP_LOGI(TAG, "Actuator & Power Manager Initialized."); // แจ้งเตือนการเริ่มต้นสำเร็จ

    ESP_LOGI(TAG, "Initializing ESP-NOW..."); // แจ้งเตือนการเริ่มต้น ESP-NOW
    ESP_ERROR_CHECK(esp_now_init());          // เริ่มต้น ESP-NOW
#if ENABLE_ESPNOW_ENCRYPTION
    ESP_ERROR_CHECK(esp_now_set_pmk((uint8_t *)ESP_NOW_PMK)); // ตั้งค่า PMK
    ESP_LOGI(TAG, "🔐 PMK Configured");                       // แจ้งเตือนการตั้งค่า PMK สำเร็จ
#else
    ESP_LOGW(TAG, "🔓 ESP-NOW Encryption Disabled");
#endif

    ESP_LOGI(TAG, "Registering Send Callback...");                  // แจ้งเตือนการลงทะเบียน Callback การส่ง
    ESP_ERROR_CHECK(esp_now_register_send_cb(sensor_node_send_cb)); // ลงทะเบียน Callback การส่ง

    ESP_LOGI(TAG, "Registering Receive Callback...");               // แจ้งเตือนการลงทะเบียน Callback การรับ
    ESP_ERROR_CHECK(esp_now_register_recv_cb(sensor_node_recv_cb)); // ลงทะเบียน Callback การรับ

    ESP_LOGI(TAG, "Adding Broadcast Peer...");            // แจ้งเตือนการเพิ่ม Broadcast Peer
    esp_now_peer_info_t peer_info = {0};                  // สร้างโครงสร้าง Peer ใหม่
    memcpy(peer_info.peer_addr, s_broadcast_mac_addr, 6); // กำหนด MAC Address เป็น Broadcast
    peer_info.channel = ESPNOW_CHANNEL;                   // กำหนดช่องสัญญาณ
    peer_info.encrypt = false;                            // ไม่เข้ารหัส
    ESP_ERROR_CHECK(esp_now_add_peer(&peer_info));        // เพิ่ม Broadcast Peer

    xTaskCreate(espnow_send_task, "espnow_send_task", 4096, NULL, 5, NULL);               // สร้าง Task สำหรับส่งข้อมูล ESP-NOW
    xTaskCreate(check_children_timeouts, "check_children_timeouts", 2048, NULL, 5, NULL); // สร้าง Task สำหรับตรวจสอบสถานะลูกน้อง

    ESP_LOGI(TAG, "✅ Sensor Node ESP-NOW Ready."); // แจ้งเตือนการเริ่มต้น ESP-NOW สำเร็จ
}