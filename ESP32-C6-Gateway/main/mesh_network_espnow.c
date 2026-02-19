#include "mesh_network_espnow.h" // เพิ่มการอ้างอิงไฟล์หัวข้อของตัวเอง
#include <string.h>              // สำหรับ memcpy, memcmp
#include "esp_now.h"             // สำหรับ ESP-NOW
#include "esp_wifi.h"            // สำหรับ Wi-Fi
#include "esp_log.h"             // สำหรับ ESP_LOG
#include "nvs_flash.h"           // สำหรับ NVS Flash
#include "nvs.h"                 // สำหรับ NVS Handle
#include "esp_mac.h"             // สำหรับ esp_base_mac_addr_get
#include "esp_timer.h"           // สำหรับ esp_timer_get_time
#include "freertos/FreeRTOS.h"   // สำหรับ FreeRTOS
#include "freertos/task.h"       // สำหรับ Task
#include "gateway_data.h"        // สำหรับ node_info_t
#include "shared_definitions.h"  // สำหรับ esp_now_message_t และ message_type_t
#include "display_monitor.h"     // สำหรับการอัปเดตหน้าจอ OLED
#include "led_status.h"          // สำหรับการควบคุม LED สถานะ
#include "cloud_connector.h"     // สำหรับการส่งข้อมูลขึ้น Cloud
#include "led_status.h"          // สำหรับการควบคุม LED สถานะ

#define MAX_NODES 20                           // จำนวนโหนดสูงสุดที่รองรับ
#define ESPNOW_CHANNEL 6                       // ช่องสัญญาณ ESP-NOW (ต้องตรงกับโหนดเซ็นเซอร์)
#define SEC_TO_US(sec) ((sec) * 1000 * 1000LL) // แปลงวินาทีเป็นไมโครวินาที
#define NODE_TIMEOUT_US SEC_TO_US(30)          // เวลา Timeout ของโหนด (30 วินาที - รองรับ sensor ส่งทุก 5 วินาที)
#define ENABLE_OLED_DISPLAY 1                  // เปิดใช้งานการแสดงผล OLED (0 = ปิด, 1 = เปิด)
#define GATEWAY_PUBLISH_INTERVAL_MS 3000       // ส่งข้อมูลซ้ำทุก 3 วินาที
#define GATEWAY_CACHE_TTL_US SEC_TO_US(30)     // ข้อมูลล่าสุดใช้ได้ 30 วินาที

static const char *TAG = "MESH_NETWORK";                                       // Tag สำหรับ ESP_LOG
static node_info_t nodes[MAX_NODES];                                           // อาร์เรย์เก็บข้อมูลโหนด
static int node_count = 0;                                                     // จำนวนโหนดปัจจุบัน
static uint8_t s_broadcast_mac_addr[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF}; // MAC Address สำหรับ Broadcast
uint8_t s_gateway_mac[6] = {0};                                                // MAC Address ของ Gateway (Global)

typedef struct {
    bool has_data;
    uint8_t mac[6];
    float temperature;
    float humidity;
    int light;
    int soil_moisture;
    int battery;
    int rssi;
    int64_t last_seen_us;
    int64_t last_publish_us;
} gateway_cache_t;

static gateway_cache_t s_last_reading = {0};

// ฟังก์ชันตรวจสอบว่าโหนดยัง online อยู่หรือไม่
static bool is_node_online(const uint8_t *mac_addr)
{
    for (int i = 0; i < node_count; i++)
    {
        if (memcmp(nodes[i].sensor_node_mac, mac_addr, 6) == 0)
        {
            return nodes[i].is_online; // คืนค่าสถานะ online
        }
    }
    return false; // ไม่เจอโหนด = offline
}

// ฟังก์ชันช่วยอัปเดตจอ (Wrapper)
void update_gateway_display(const char *status_msg, const uint8_t *mac_addr) // ฟังก์ชันอัปเดตหน้าจอ Gateway
{
#if ENABLE_OLED_DISPLAY
    char footer_text[32]; // ตัวแปรเก็บข้อความ Footer

    // 1. นับยอด Node
    int online_count = 0;                // ตัวแปรนับจำนวนโหนดออนไลน์
    for (int i = 0; i < node_count; i++) // วนลูปนับโหนด
    {
        if (nodes[i].is_online) // ถ้าโหนดออนไลน์
            online_count++;     // เพิ่มจำนวน
    }

    // 2. เตรียมข้อความ Footer
    if (mac_addr != NULL) // ถ้ามี MAC Address
    {
        // เช่น "RX: A8:96" หรือ "New: A8:96"
        snprintf(footer_text, sizeof(footer_text), "%s %02X:%02X", status_msg, mac_addr[4], mac_addr[5]); // สร้างข้อความ Footer
    }
    else // ถ้าไม่มี MAC Address
    {
        snprintf(footer_text, sizeof(footer_text), "%s", status_msg); // สร้างข้อความ Footer
    }

    // 3. ส่งเข้า Dashboard
    display_update_dashboard(online_count, footer_text); // อัปเดต Dashboard
#endif
}

bool update_node_status(uint8_t *mac_addr, uint8_t layers, uint8_t hop_count, uint16_t sequence_num, int8_t rssi) // ฟังก์ชันอัปเดตสถานะโหนด
{
    int64_t current_time = esp_timer_get_time(); // ดึงเวลาปัจจุบัน
    for (int i = 0; i < node_count; i++)         // วนลูปตรวจสอบโหนดที่มีอยู่
    {
        if (memcmp(nodes[i].sensor_node_mac, mac_addr, 6) == 0) // ถ้าเจอโหนดเดิม
        {
            nodes[i].last_seen_time = current_time;    // อัปเดตเวลาที่เห็นล่าสุด
            nodes[i].last_layer = layers;              // อัปเดต Layer
            nodes[i].last_hop_count = hop_count;       // อัปเดต Hop Count
            nodes[i].last_sequence_num = sequence_num; // อัปเดต Sequence Number
            nodes[i].last_rssi = rssi;                 // อัปเดต RSSI
            if (!nodes[i].is_online)                   // ถ้าสถานะเดิมคือออฟไลน์
            {
                nodes[i].is_online = true; // เปลี่ยนเป็นออนไลน์
                return true;               // คืนค่า true (มีการเปลี่ยนแปลงสถานะ)
            }
            return false; // คืนค่า false (ไม่มีการเปลี่ยนแปลงสถานะ)
        }
    }
    if (node_count < MAX_NODES) // ถ้ายังไม่เกินจำนวนโหนดสูงสุด
    {
        memcpy(nodes[node_count].sensor_node_mac, mac_addr, 6); // เพิ่มโหนดใหม่
        nodes[node_count].last_seen_time = current_time;        // กำหนดเวลาที่เห็นล่าสุด
        nodes[node_count].last_layer = layers;                  // กำหนด Layer
        nodes[node_count].last_hop_count = hop_count;           // กำหนด Hop Count
        nodes[node_count].last_sequence_num = sequence_num;     // กำหนด Sequence Number
        nodes[node_count].last_rssi = rssi;                     // กำหนด RSSI
        nodes[node_count].is_online = true;                     // กำหนดสถานะเป็นออนไลน์
        node_count++;                                           // เพิ่มจำนวนโหนด
        return true;                                            // คืนค่า true (เพิ่มโหนดใหม่)
    }
    else
    {
        return false; // จำนวนโหนดครบตามกำหนดแล้ว // คืนค่า false (โหนดเต็ม)
    }
}


// --- ฟังก์ชันช่วยจัดการ NVS ---
void save_peer_to_nvs(const esp_now_peer_info_t *peer)
{
    nvs_handle_t my_handle;
    esp_err_t err = nvs_open("espnow_peers", NVS_READWRITE, &my_handle);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Error (%s) opening NVS handle!", esp_err_to_name(err));
        return;
    }

    // ใช้ MAC address เป็น Key (12 ตัวอักษร: AABBCCDDEEFF + null) - ต้องไม่เกิน 15 ตัวอักษรสำหรับ NVS
    char key[13];
    snprintf(key, sizeof(key), "%02X%02X%02X%02X%02X%02X", 
             peer->peer_addr[0], peer->peer_addr[1], peer->peer_addr[2], 
             peer->peer_addr[3], peer->peer_addr[4], peer->peer_addr[5]);

    err = nvs_set_blob(my_handle, key, peer, sizeof(esp_now_peer_info_t));
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to save peer to NVS: %s", esp_err_to_name(err));
    } else {
        err = nvs_commit(my_handle);
        if (err == ESP_OK) {
            ESP_LOGI(TAG, "💾 Peer saved to NVS: " MACSTR, MAC2STR(peer->peer_addr));
        }
    }
    nvs_close(my_handle);
}

void remove_peer_from_nvs(const uint8_t *mac_addr)
{
    nvs_handle_t my_handle;
    esp_err_t err = nvs_open("espnow_peers", NVS_READWRITE, &my_handle);
    if (err != ESP_OK) return;

    char key[13];
    snprintf(key, sizeof(key), "%02X%02X%02X%02X%02X%02X", 
             mac_addr[0], mac_addr[1], mac_addr[2], 
             mac_addr[3], mac_addr[4], mac_addr[5]);

    err = nvs_erase_key(my_handle, key);
    if (err == ESP_OK) {
        nvs_commit(my_handle);
        // Log จะถูกจัดการโดยผู้เรียกเพื่อให้รูปแบบสวยงามขึ้น
    } else if (err != ESP_ERR_NVS_NOT_FOUND) {
        ESP_LOGE(TAG, "Failed to remove peer from NVS: %s", esp_err_to_name(err));
    }
    nvs_close(my_handle);
}

void load_peers_from_nvs(void)
{
    nvs_handle_t my_handle;
    esp_err_t err = nvs_open("espnow_peers", NVS_READONLY, &my_handle);
    if (err != ESP_OK) {
        if (err != ESP_ERR_NVS_NOT_FOUND) {
            ESP_LOGE(TAG, "Error (%s) opening NVS handle for loading!", esp_err_to_name(err));
        }
        return;
    }

    nvs_iterator_t it = NULL;
    err = nvs_entry_find(NVS_DEFAULT_PART_NAME, "espnow_peers", NVS_TYPE_BLOB, &it);
    while (err == ESP_OK) {
        nvs_entry_info_t info;
        nvs_entry_info(it, &info);
        
        esp_now_peer_info_t peer;
        size_t size = sizeof(peer);
        esp_err_t blob_err = nvs_get_blob(my_handle, info.key, &peer, &size);
        
        if (blob_err == ESP_OK && size == sizeof(peer)) {
             // ตรวจสอบว่ามี Peer อยู่แล้วหรือยัง
             if (!esp_now_is_peer_exist(peer.peer_addr)) {
                 esp_err_t add_err = esp_now_add_peer(&peer);
                 if (add_err == ESP_OK) {
                     ESP_LOGI(TAG, "📂 Loaded peer from NVS: " MACSTR, MAC2STR(peer.peer_addr));
                 } else {
                     ESP_LOGE(TAG, "Failed to add loaded peer: %s", esp_err_to_name(add_err));
                 }
             }
        }
        
        err = nvs_entry_next(&it);
    }
    nvs_release_iterator(it);
    
    nvs_close(my_handle);
}

static void check_node_timeouts(void *pvParameters) // Task ตรวจสอบ Timeout ของโหนด
{
    while (1) // วนลูปตลอดเวลา
    {
        vTaskDelay(pdMS_TO_TICKS(500)); // ตรวจสอบทุก 500ms (เรียลไทม์)
        int64_t current_time = esp_timer_get_time(); // ดึงเวลาปัจจุบัน
        for (int i = 0; i < node_count; i++)         // วนลูปตรวจสอบทุกโหนด
        {
            if (nodes[i].is_online && (current_time - nodes[i].last_seen_time > NODE_TIMEOUT_US)) // ถ้าโหนดออนไลน์และเกินเวลา Timeout
            {
                nodes[i].is_online = false; // เปลี่ยนสถานะเป็นออฟไลน์ (soft timeout)

                ESP_LOGI(TAG, "----------------------------------------");
                ESP_LOGI(TAG, "🛑 Sensor Node: " MACSTR " timeout (soft)", MAC2STR(nodes[i].sensor_node_mac));                  // แจ้งเตือนโหนดเงียบชั่วคราว
                ESP_LOGI(TAG, "   ├─ ⏰ Last Seen: %.1f seconds ago", (current_time - nodes[i].last_seen_time) / 1000000.0); // แสดงเวลาที่เห็นล่าสุด
                ESP_LOGI(TAG, "   ├─ 🛤️  Layer: %d", nodes[i].last_hop_count + 1);                                            // แสดง Layer
                ESP_LOGI(TAG, "   ├─ ✅ Peer kept (auto-reconnect)");                                                          // เก็บ peer เพื่อ reconnect อัตโนมัติ
                esp_now_peer_num_t peer_num;                                                                                     // ตัวแปรเก็บจำนวน Peer
                esp_now_get_peer_num(&peer_num);                                                                                 // ดึงจำนวน Peer
                int online_count = 0;                                                                                            // ตัวแปรนับจำนวนโหนดออนไลน์
                for (int j = 0; j < node_count; j++)                                                                             // วนลูปนับโหนดออนไลน์
                {
                    if (nodes[j].is_online)
                        online_count++;
                }
                ESP_LOGI(TAG, "🌐 Total Online Devices: %d", online_count); // แสดงจำนวนโหนดออนไลน์
                ESP_LOGI(TAG, "----------------------------------------");

                // ลบ cache ถ้า node ที่ timeout คือ node ที่เรากำลังส่งข้อมูลอยู่
                if (s_last_reading.has_data && memcmp(s_last_reading.mac, nodes[i].sensor_node_mac, 6) == 0)
                {
                    ESP_LOGI(TAG, "🗑️  Cleared cached data for disconnected node");
                    s_last_reading.has_data = false; // ลบ cache เพื่อไม่ส่งข้อมูลเก่า
                    
                    // ส่งสถานะ offline ไปยัง Cloud ทันทีเพื่ออัปเดตเรียลไทม์
                    cloud_publish_data(nodes[i].sensor_node_mac, 0, 0, 0, 0, 0, -999); // RSSI = -999 = offline marker
                }

#if ENABLE_OLED_DISPLAY
                char mac_str[20];
                snprintf(mac_str, sizeof(mac_str), "ID: %02X:%02X", nodes[i].sensor_node_mac[4], nodes[i].sensor_node_mac[5]); // สร้างข้อความ MAC Address
                char info_str[40];
                snprintf(info_str, sizeof(info_str), "Layer: %d Total %d", nodes[i].last_hop_count + 1, online_count); // สร้างข้อความข้อมูล
                display_show_popup("NODE DISCONNECTED", mac_str, info_str);                                            // แสดง Popup แจ้งเตือน
                update_gateway_display("Disconnected:", nodes[i].sensor_node_mac);                                     // อัปเดตหน้าจอ
#endif
            }
        }
    }
}

static void gateway_publish_task(void *pvParameters) // Task ส่งข้อมูลซ้ำทุก 5 วินาที
{
    while (1)
    {
        vTaskDelay(pdMS_TO_TICKS(GATEWAY_PUBLISH_INTERVAL_MS));
        if (!s_last_reading.has_data)
        {
            continue;
        }

        // ตรวจสอบว่าโหนดยัง online อยู่หรือไม่
        if (!is_node_online(s_last_reading.mac))
        {
            ESP_LOGI(TAG, "🛑 Node " MACSTR " is offline - stopping data transmission", MAC2STR(s_last_reading.mac));
            s_last_reading.has_data = false; // ลบ cache ทันที
            continue;
        }

        int64_t now = esp_timer_get_time();
        if ((now - s_last_reading.last_seen_us) > GATEWAY_CACHE_TTL_US)
        {
            s_last_reading.has_data = false; // ลบ cache ถ้าข้อมูลเก่าเกินไป
            continue;
        }

        if ((now - s_last_reading.last_publish_us) < SEC_TO_US(1))
        {
            continue;
        }

        s_last_reading.last_publish_us = now;
        cloud_publish_data(s_last_reading.mac,
                           s_last_reading.temperature,
                           s_last_reading.humidity,
                           s_last_reading.light,
                           s_last_reading.soil_moisture,
                           s_last_reading.battery,
                           s_last_reading.rssi);
    }
}

static void gateway_beacon_task(void *pvParameters) // Task ส่ง Beacon ของ Gateway
{
    esp_now_message_t beacon_msg = {0};    // สร้างข้อความ Beacon
    beacon_msg.msg_type = MSG_TYPE_BEACON; // กำหนดประเภทข้อความ
    beacon_msg.layer = 0;                  // กำหนด Layer เป็น 0 (Gateway)
    beacon_msg.hop_count = 0;              // กำหนด Hop Count เป็น 0

    uint8_t my_mac[6];                                          // ตัวแปรเก็บ MAC Address ของ Gateway
    esp_wifi_get_mac(ESP_IF_WIFI_STA, my_mac);                  // ดึง MAC Address
    memcpy(beacon_msg.original_src_mac, my_mac, 6);             // กำหนดผู้ส่งต้นทาง
    memcpy(beacon_msg.final_dest_mac, s_broadcast_mac_addr, 6); // กำหนดผู้รับปลายทาง (Broadcast)

    static uint32_t beacon_count = 0;                           // ตัวนับข้อความ Beacon

    while (1) // วนลูปตลอดเวลา
    {
        esp_err_t send_ret = esp_now_send(s_broadcast_mac_addr, (uint8_t *)&beacon_msg, sizeof(beacon_msg)); // ส่งข้อความ Beacon

        if (send_ret != ESP_OK) // ถ้าส่งไม่สำเร็จ
        {
            ESP_LOGE(TAG, "❌ Failed to send Beacon Message"); // แจ้งเตือน
        }
        else // ถ้าส่งสำเร็จ
        {
            ESP_LOGV(TAG, "📡 Beacon Broadcast #%lu sent", beacon_count++); // แจ้งเตือนส่ง Beacon สำเร็จ
        }

        vTaskDelay(pdMS_TO_TICKS(1000)); // รอ 1 วินาที
    }
}

static void gateway_recv_cb(const esp_now_recv_info_t *esp_now_info, const uint8_t *incoming_data, int len) // Callback เมื่อได้รับข้อมูล
{
    if (len != sizeof(esp_now_message_t)) // ตรวจสอบขนาดข้อมูล
    {
        ESP_LOGW(TAG, "⚠️ Received data of unexpected length: %d", len); // แจ้งเตือนขนาดข้อมูลไม่ถูกต้อง
        return;                                                         // ออกจากฟังก์ชัน
    }

    led_trigger_rx_blink(); // กระพริบ LED แสดงสถานะรับข้อมูล

    esp_now_message_t msg;                                  // ตัวแปรเก็บข้อความที่ได้รับ
    memcpy(&msg, incoming_data, sizeof(esp_now_message_t)); // คัดลอกข้อมูลลงตัวแปร

    // 2. ลงทะเบียนคนข้างบ้าน (Hardware Peer)
    if (!esp_now_is_peer_exist(esp_now_info->src_addr)) // ถ้ายังไม่มี Peer
    {
        esp_now_peer_info_t peer_info = {};                     // สร้างโครงสร้าง Peer
        memcpy(peer_info.peer_addr, esp_now_info->src_addr, 6); // กำหนด MAC Address
        peer_info.channel = 0;                                  // กำหนดช่องสัญญาณ (0 = ใช้ค่าเริ่มต้น)
        peer_info.ifidx = WIFI_IF_STA;                          // กำหนดอินเทอร์เฟซ WiFi เป็น STA
#if ENABLE_ESPNOW_ENCRYPTION
        peer_info.encrypt = true;                        // เข้ารหัส
        memcpy(peer_info.lmk, ESP_NOW_LMK, 16); // กำหนด LMK
#else
        peer_info.encrypt = false; // ไม่เข้ารหัส
#endif
        esp_now_add_peer(&peer_info); // เพิ่ม Peer
        
        // บันทึกลง NVS
        save_peer_to_nvs(&peer_info);
    }
    bool is_immediate_new = update_node_status((uint8_t *)esp_now_info->src_addr, 0, 0, 0, esp_now_info->rx_ctrl->rssi); // อัปเดตสถานะโหนดข้างเคียง

    // 3. ลงทะเบียนเจ้าของข้อมูล (Original Source)
    bool is_new_node = false;                                         // ตัวแปรเก็บสถานะโหนดใหม่
    if (memcmp(msg.original_src_mac, esp_now_info->src_addr, 6) != 0) // ถ้าผู้ส่งต้นทางไม่ใช่ผู้ส่งปัจจุบัน (มีการส่งต่อ)
    {
        is_new_node = update_node_status(msg.original_src_mac, msg.layer, msg.hop_count, msg.sequence_num, msg.rssi); // อัปเดตสถานะโหนดต้นทาง
    }
    else // ถ้าผู้ส่งต้นทางคือผู้ส่งปัจจุบัน
    {
        is_new_node = is_immediate_new; // ใช้สถานะจากโหนดข้างเคียง
    }

    int active_nodes = 0;                // ตัวแปรนับจำนวนโหนดออนไลน์
    for (int i = 0; i < node_count; i++) // วนลูปนับโหนด
    {
        if (nodes[i].is_online) // ถ้าโหนดออนไลน์
            active_nodes++;     // เพิ่มจำนวน
    }

    // กรณี A: เป็น Discovery (โชว์ Log เต็ม)
    if (msg.msg_type == MSG_TYPE_NODE_DISCOVERY) // ถ้าเป็นข้อความค้นหาโหนด
    {
        ESP_LOGI(TAG, "----------------------------------------");
        if (is_new_node) // ถ้าเป็นโหนดใหม่
        {
            ESP_LOGI(TAG, "🆕 New Sensor Node Detected");                                                                                      // แจ้งเตือนโหนดใหม่
            char mac_str[20];                                                                                                                  // ตัวแปรเก็บ MAC Address
            snprintf(mac_str, sizeof(mac_str), "ID: %02X:%02X", msg.original_src_mac[4], msg.original_src_mac[5]);                             // สร้างข้อความ MAC Address
            char info_str[40];                                                                                                                 // ตัวแปรเก็บข้อมูล
            snprintf(info_str, sizeof(info_str), "Layer: %d Hop: %d RSSI: %d", msg.hop_count + 1, msg.hop_count, esp_now_info->rx_ctrl->rssi); // สร้างข้อความข้อมูล
#if ENABLE_OLED_DISPLAY
            display_show_popup("NODE JOINED", mac_str, info_str); // แสดง Popup
            update_gateway_display("New:", msg.original_src_mac); // อัปเดตหน้าจอ
#endif
        }
        if (!is_new_node) // ถ้าไม่ใช่โหนดใหม่ (เชื่อมต่อใหม่)
        {
            ESP_LOGI(TAG, "🔄 Sensor Node Reconnected");                                                                                       // แจ้งเตือนเชื่อมต่อใหม่
            char mac_str[20];                                                                                                                  // ตัวแปรเก็บ MAC Address
            snprintf(mac_str, sizeof(mac_str), "ID: %02X:%02X", msg.original_src_mac[4], msg.original_src_mac[5]);                             // สร้างข้อความ MAC Address
            char info_str[40];                                                                                                                 // ตัวแปรเก็บข้อมูล
            snprintf(info_str, sizeof(info_str), "Layer: %d Hop: %d RSSI: %d", msg.hop_count + 1, msg.hop_count, esp_now_info->rx_ctrl->rssi); // สร้างข้อความข้อมูล
#if ENABLE_OLED_DISPLAY
            display_show_popup("NODE RE-JOINED", mac_str, info_str); // แสดง Popup
            update_gateway_display("RX:", msg.original_src_mac);     // อัปเดตหน้าจอ
#endif
        }

        ESP_LOGI(TAG, "   ├─ 📍 MAC Address: " MACSTR, MAC2STR(msg.original_src_mac));                    // แสดง MAC Address ต้นทาง
        ESP_LOGI(TAG, "   ├─ 🔗 Via Intermediate MAC Address: " MACSTR, MAC2STR(esp_now_info->src_addr)); // แสดง MAC Address ผู้ส่งต่อ
        ESP_LOGI(TAG, "   ├─ 🛤️  Network Routing : Layer %d", msg.hop_count + 1);                          // แสดง Layer
        ESP_LOGI(TAG, "   ├─ 🔂 Hop Count: %d", msg.hop_count);                                           // แสดง Hop Count
        ESP_LOGI(TAG, "   ├─ 📶 RSSI: %d dBm", esp_now_info->rx_ctrl->rssi);                              // แสดง RSSI

        if (esp_now_is_peer_exist(esp_now_info->src_addr)) // ถ้ามี Peer อยู่แล้ว
        {
            ESP_LOGI(TAG, "🔎 Status");                       // แสดงสถานะ
            ESP_LOGI(TAG, "   ├─ ✅ Connection Established"); // เชื่อมต่อสำเร็จ
            ESP_LOGI(TAG, "   ├─ ✅ joined network");         // เข้าร่วมเครือข่ายแล้ว
        }
        ESP_LOGI(TAG, "🌐 Total Online Devices: %d", active_nodes); // แสดงจำนวนโหนดออนไลน์
        ESP_LOGI(TAG, "----------------------------------------");

        if (msg.msg_type == MSG_TYPE_NODE_DISCOVERY) // ถ้าเป็นข้อความค้นหาโหนด
        {
            esp_now_message_t response_msg = {0};                                                        // สร้างข้อความตอบกลับ
            response_msg.msg_type = MSG_TYPE_GATEWAY_RESPONSE;                                           // กำหนดประเภทข้อความ
            uint8_t my_mac[6];                                                                           // ตัวแปรเก็บ MAC Address
            esp_wifi_get_mac(ESP_IF_WIFI_STA, my_mac);                                                   // ดึง MAC Address
            memcpy(response_msg.original_src_mac, my_mac, 6);                                            // กำหนดผู้ส่งต้นทาง
            memcpy(response_msg.final_dest_mac, msg.original_src_mac, 6);                                // กำหนดผู้รับปลายทาง
            response_msg.layer = 0;                                                                      // กำหนด Layer
            response_msg.hop_count = 0;                                                                  // กำหนด Hop Count
            response_msg.sequence_num = 0;                                                               // กำหนด Sequence Number
            response_msg.rssi = 0;                                                                       // กำหนด RSSI
            snprintf((char *)response_msg.payload, sizeof(response_msg.payload), "🌐 Welcome to Mesh!"); // กำหนด Payload

            esp_err_t send_ret = esp_now_send(esp_now_info->src_addr, (uint8_t *)&response_msg, sizeof(response_msg)); // ส่งข้อความตอบกลับ

            if (send_ret != ESP_OK) // ถ้าส่งไม่สำเร็จ
            {
                ESP_LOGE(TAG, "❌ Failed to send Gateway Response"); // แจ้งเตือน
            }
        }
    }

    if (is_new_node && msg.msg_type != MSG_TYPE_NODE_DISCOVERY) // โหนดใหม่ แต่ไม่ใช่ Discovery
    {
        ESP_LOGI(TAG, "----------------------------------------");
        ESP_LOGI(TAG, "🆕 New Sensor Node Detected");
        ESP_LOGI(TAG, "   ├─ 📍 MAC Address: " MACSTR, MAC2STR(msg.original_src_mac));
        ESP_LOGI(TAG, "   ├─ 📶 RSSI: %d dBm", esp_now_info->rx_ctrl->rssi);
        ESP_LOGI(TAG, "🌐 Total Online Devices: %d", active_nodes);
        ESP_LOGI(TAG, "----------------------------------------");
        update_gateway_display("New:", msg.original_src_mac); // อัปเดตจอแสดง
    }
    // กรณี B: ข้อมูลปกติ (ประมวลผลตามประเภท)
    if (msg.msg_type == MSG_TYPE_SENSOR_DATA) // ถ้าเป็นข้อความข้อมูลเซ็นเซอร์
    {
        // ตรวจสอบว่าเป็นรายงานเหตุการณ์ (EVENT report) จากโหนดหรือไม่
        if (strncmp((char *)msg.payload, "EVENT:", 6) == 0)
        {
            int pin = 0, state = 0;
            char event_name[20];
            if (sscanf((char *)msg.payload, "EVENT:%[^ ] PIN:%d STATE:%d", event_name, &pin, &state) == 3)
            {
            // ส่งขึ้น MQTT (AWS IoT Core)
            cloud_publish_event(msg.original_src_mac, event_name, pin, state);

            ESP_LOGW(TAG, "🔔 Node Event: %s (Pin %d, State %d) -> Sent to AWS IoT", event_name, pin, state);
            return;
            }
        }

        float temperature = 0.0f; // ตัวแปรเก็บอุณหภูมิ
        float humidity = 0.0f;    // ตัวแปรเก็บความช
        int light = 0;            // ตัวแปรเก็บค่าความสว่าง
        int soil_moisture = 0;    // ตัวแปรเก็บค่าความชื้นดิน
        int battery = 0;          // ตัวแปรเก็บระดับแบตเตอรี่

        int items_parsed = sscanf((char *)msg.payload, "T:%f°C H:%f%% Light:%d%% Soil:%d%% Battery:%d%%", &temperature, &humidity, &light, &soil_moisture, &battery); // แยกข้อมูลจาก Payload
        if (items_parsed != 5)                                                                                                                                        // ถ้าแยกข้อมูลไม่ครบ
        {
            ESP_LOGW(TAG, "⚠️ Malformed sensor data payload: %s", (char *)msg.payload); // แจ้งเตือนข้อมูลผิดรูปแบบ
            return;                                                            // ออกจากฟังก์ชัน
        }

        memcpy(s_last_reading.mac, msg.original_src_mac, 6);
        s_last_reading.temperature = temperature;
        s_last_reading.humidity = humidity;
        s_last_reading.light = light;
        s_last_reading.soil_moisture = soil_moisture;
        s_last_reading.battery = battery;
        s_last_reading.rssi = esp_now_info->rx_ctrl->rssi;
        s_last_reading.last_seen_us = esp_timer_get_time();
        s_last_reading.has_data = true;

        cloud_publish_data(msg.original_src_mac, temperature, humidity, light, soil_moisture, battery, esp_now_info->rx_ctrl->rssi); // ส่งข้อมูลขึ้น AWS IoT Core

        ESP_LOGI(TAG, "----------------------------------------");
        ESP_LOGI(TAG, "📥 Received Sensor Data from " MACSTR, MAC2STR(msg.original_src_mac));                                                                               // แจ้งเตือนรับข้อมูล
        ESP_LOGI(TAG, "   ├─ 📍 Via MAC Address: " MACSTR, MAC2STR(esp_now_info->src_addr));                                                                                // แสดงผู้ส่งต่อ
        ESP_LOGI(TAG, "   ├─ 🛤️  Network Routing : Layer %d, Hop Count %d, Seq %d", msg.hop_count + 1, msg.hop_count, msg.sequence_num);                                     // แสดงข้อมูลเครือข่าย
        ESP_LOGI(TAG, "   ├─ 📶 RSSI: %d dBm", esp_now_info->rx_ctrl->rssi);                                                                                                // แสดง RSSI
        ESP_LOGI(TAG, "   ├─ 📊 Sensor Data: %s", msg.payload);                                                                                                             // แสดงข้อมูลเซ็นเซอร์
        ESP_LOGI(TAG, "   ├─ ☁️ Sending to Cloud -> Temp: %.2f °C Hum: %.2f %% Light: %d%% Soil: %d%% Battery: %d%%", temperature, humidity, light, soil_moisture, battery); // แสดงข้อมูลที่จะส่งขึ้น Cloud
        ESP_LOGI(TAG, "🌐 Total Online Devices: %d", active_nodes);                                                                                                         // แสดงจำนวนโหนดออนไลน์
        ESP_LOGI(TAG, "----------------------------------------");
        update_gateway_display("RX:", msg.original_src_mac); // อัปเดตจอแสดง
    }
    else if (msg.msg_type != MSG_TYPE_NODE_DISCOVERY) // ถ้าเป็นข้อความประเภทอื่น
    {
        ESP_LOGW(TAG, "⚠️ Received unknown message type: %d", msg.msg_type); // แจ้งเตือนข้อความไม่รู้จัก
    }
}

// Task สำหรับหน้าจอโดยเฉพาะ (Update UI Task)
static void display_task(void *pvParam) // Task แสดงผลหน้าจอ
{
#if ENABLE_OLED_DISPLAY
    while (1) // วนลูปตลอดเวลา
    {
        display_check_popup_timer();    // ตรวจสอบเวลา Popup
        vTaskDelay(pdMS_TO_TICKS(100)); // เช็คทุก 0.1 วินาที
    }
#endif
}
// แล้วสั่ง xTaskCreate ใน init ฟังก์ชันด้านล่างนี้

void gateway_espnow_init(void) // ฟังก์ชันเริ่มต้น ESP-NOW สำหรับ Gateway
{
    esp_wifi_get_mac(ESP_IF_WIFI_STA, s_gateway_mac); // ดึง MAC Address ของ Gateway เก็บไว้ในตัวแปร Global
    ESP_LOGI(TAG, "----------------------------------------");
    ESP_LOGI(TAG, "📍Gateway MAC: " MACSTR, MAC2STR(s_gateway_mac)); // แสดง MAC Address
    ESP_LOGI(TAG, "----------------------------------------");

#if ENABLE_OLED_DISPLAY
    display_monitor_init(); // เริ่มต้นหน้าจอ

    display_update_dashboard(0, "Starting Gateway..."); // แสดงข้อความเริ่มต้น
    vTaskDelay(pdMS_TO_TICKS(2000));                    // รอ 2 วินาที
#endif
    ESP_LOGI(TAG, "----------------------------------------");
    ESP_LOGI(TAG, "✅ Initializing ESP-NOW..."); // แจ้งเตือนเริ่มต้น ESP-NOW
    ESP_ERROR_CHECK(esp_now_init());             // เริ่มต้น ESP-NOW
#if ENABLE_ESPNOW_ENCRYPTION
    ESP_ERROR_CHECK(esp_now_set_pmk((uint8_t *)ESP_NOW_PMK)); // ตั้งค่า PMK
    ESP_LOGI(TAG, "🔐 PMK Configured");                       // แจ้งเตือนการตั้งค่า PMK สำเร็จ
#else
    ESP_LOGW(TAG, "🔓 ESP-NOW Encryption Disabled");
#endif
    ESP_LOGI(TAG, "Registering Receive Callback..."); // แจ้งเตือนลงทะเบียน Callback
    ESP_LOGI(TAG, "----------------------------------------");
    ESP_ERROR_CHECK(esp_now_register_recv_cb(gateway_recv_cb)); // ลงทะเบียน Callback รับข้อมูล

    // โหลด Peers จาก NVS
    load_peers_from_nvs();

    esp_now_peer_info_t peer_info = {0};                  // สร้างโครงสร้าง Peer
    memcpy(peer_info.peer_addr, s_broadcast_mac_addr, 6); // กำหนด MAC Address เป็น Broadcast

    peer_info.channel = ESPNOW_CHANNEL; // กำหนดช่องสัญญาณให้ตรงกับโหนดเซ็นเซอร์ (Channel 6)
    peer_info.ifidx = WIFI_IF_STA;      // กำหนดอินเทอร์เฟซเป็น STA
    peer_info.encrypt = false;          // ไม่เข้ารหัส

    esp_err_t add_peer_ret = esp_now_add_peer(&peer_info);              // เพิ่ม Peer
    if (add_peer_ret != ESP_OK && add_peer_ret != ESP_ERR_ESPNOW_EXIST) // ถ้าเพิ่มไม่สำเร็จและไม่ใช่เพราะมีอยู่แล้ว
    {
        ESP_LOGE(TAG, "❌ Failed to add broadcast peer: %d", add_peer_ret); // แจ้งเตือน
    }

    xTaskCreatePinnedToCore(check_node_timeouts, "check_node_timeouts", 4096, NULL, 5, NULL, tskNO_AFFINITY); // สร้าง Task ตรวจสอบ Timeout
    xTaskCreate(gateway_beacon_task, "gateway_beacon_task", 4096, NULL, 5, NULL);                             // สร้าง Task ส่ง Beacon
    xTaskCreate(gateway_publish_task, "gateway_publish_task", 4096, NULL, 5, NULL);                           // ส่งข้อมูลซ้ำทุก 1 วินาที

#if ENABLE_OLED_DISPLAY
    xTaskCreate(display_task, "display_task", 4096, NULL, 5, NULL); // สร้าง Task แสดงผลหน้าจอ
#endif
    ESP_LOGI(TAG, " ✅ Gateway ESP-NOW Ready."); // แจ้งเตือนพร้อมทำงาน
    ESP_LOGI(TAG, "----------------------------------------");
}