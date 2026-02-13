#include "wifi_manager.h"          // นำเข้า Header File ของ WiFi Manager
#include <string.h>                // นำเข้าไลบรารีจัดการสตริง
#include "freertos/FreeRTOS.h"     // นำเข้า FreeRTOS
#include "freertos/task.h"         // นำเข้า Task ของ FreeRTOS
#include "freertos/event_groups.h" // นำเข้า Event Groups ของ FreeRTOS
#include "esp_system.h"            // นำเข้าไลบรารีระบบ ESP
#include "esp_wifi.h"              // นำเข้าไลบรารี WiFi
#include "esp_event.h"             // นำเข้าไลบรารีจัดการ Event
#include "esp_log.h"               // นำเข้าไลบรารี Logging
#include "nvs_flash.h"             // นำเข้าไลบรารี NVS Flash
#include "led_status.h"            // เพิ่ม Header ของ LED Status

static const char *TAG = "WIFI_MGR"; // กำหนด TAG สำหรับ Log

// Event Group เพื่อแจ้งสถานะการเชื่อมต่อ
static EventGroupHandle_t s_wifi_event_group; // ตัวแปร Event Group
#define WIFI_CONNECTED_BIT BIT0               // บิตสถานะเชื่อมต่อสำเร็จ
#define WIFI_FAIL_BIT BIT1                    // บิตสถานะเชื่อมต่อล้มเหลว

static int s_retry_num = 0; // ตัวนับจำนวนครั้งที่พยายามเชื่อมต่อ

// --- Event Handler: ตัวจัดการเหตุการณ์ ---
// ทำหน้าที่: คอยฟังว่า "ต่อติดไหม?", "หลุดหรือเปล่า?", "ได้ IP ยัง?"
static void event_handler(void *arg, esp_event_base_t event_base,
                          int32_t event_id, void *event_data) // ฟังก์ชันจัดการ Event WiFi
{
    // 1. ถ้ากำลังเริ่ม Start WiFi -> สั่ง Connect เลย
    if (event_base == WIFI_EVENT && event_id == WIFI_EVENT_STA_START) // ถ้า WiFi เริ่มทำงาน
    {
        esp_wifi_connect(); // สั่งเชื่อมต่อ WiFi
    }
    // 2. ถ้า "เชื่อมต่อหลุด" หรือ "ต่อไม่ได้"
    else if (event_base == WIFI_EVENT && event_id == WIFI_EVENT_STA_DISCONNECTED) // ถ้า WiFi หลุด
    {
        // เชื่อมต่อใหม่ตลอดเวลา (Infinite Retry)
        esp_wifi_connect();                                                        // สั่งเชื่อมต่อใหม่
        s_retry_num++;                                                             // เพิ่มจำนวนครั้งที่ลอง
        ESP_LOGW(TAG, "🔄 Retry to connect to the AP (Attempt: %d)", s_retry_num); // แสดง Log การลองเชื่อมต่อ

        ESP_LOGE(TAG, "❌ Connect to the AP fail"); // แสดง Log ว่าเชื่อมต่อไม่สำเร็จ
        led_set_internet_status(false);             // แจ้ง LED ว่าเน็ตหลุด
    }
    // 3. ถ้า "ได้รับ IP Address แล้ว" (แปลว่าเน็ตมาแล้ว!)
    else if (event_base == IP_EVENT && event_id == IP_EVENT_STA_GOT_IP) // ถ้าได้รับ IP Address
    {
        ip_event_got_ip_t *event = (ip_event_got_ip_t *)event_data; // แปลงข้อมูล Event
        ESP_LOGI(TAG, "----------------------------------------");
        ESP_LOGI(TAG, "✅ Got IP Address: " IPSTR, IP2STR(&event->ip_info.ip)); // แสดง IP ที่ได้
        s_retry_num = 0;                                                        // รีเซ็ตตัวนับ
        xEventGroupSetBits(s_wifi_event_group, WIFI_CONNECTED_BIT);             // ส่งสัญญาณว่าเชื่อมต่อสำเร็จ
        led_set_internet_status(true);                                          // แจ้ง LED ว่ามีเน็ตแล้ว
    }
}

// --- ฟังก์ชันหลัก: เริ่มต้น WiFi ---
void wifi_init_sta(void) // ฟังก์ชันเริ่มต้น WiFi แบบ Station
{
    s_wifi_event_group = xEventGroupCreate(); // สร้าง Event Group

    // 1. Init Network Interface
    ESP_ERROR_CHECK(esp_netif_init());                // เริ่มต้น Network Interface
    ESP_ERROR_CHECK(esp_event_loop_create_default()); // สร้าง Event Loop
    esp_netif_create_default_wifi_sta();              // สร้าง WiFi Station Default

    // 2. Init WiFi Config
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT(); // โหลดค่า Config เริ่มต้น
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));                // เริ่มต้น WiFi ด้วย Config

    // 3. Register Event Handler
    esp_event_handler_instance_t instance_any_id; // ตัวแปร Instance Handler
    esp_event_handler_instance_t instance_got_ip; // ตัวแปร Instance Handler
    ESP_ERROR_CHECK(esp_event_handler_instance_register(WIFI_EVENT,
                                                        ESP_EVENT_ANY_ID,
                                                        &event_handler,
                                                        NULL,
                                                        &instance_any_id)); // ลงทะเบียน Handler สำหรับ WiFi Event
    ESP_ERROR_CHECK(esp_event_handler_instance_register(IP_EVENT,
                                                        IP_EVENT_STA_GOT_IP,
                                                        &event_handler,
                                                        NULL,
                                                        &instance_got_ip)); // ลงทะเบียน Handler สำหรับ IP Event

    // 4. ตั้งค่า SSID / Password
    wifi_config_t wifi_config = {
        .sta = {
            .ssid = ESP_WIFI_SSID,     // ชื่อ WiFi
            .password = ESP_WIFI_PASS, // รหัสผ่าน WiFi
            // ตั้งค่าความปลอดภัย (ถ้า WiFi บ้านเป็น WPA2)
            .threshold.authmode = WIFI_AUTH_WPA2_PSK, // โหมดความปลอดภัย
        },
    };

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));               // ตั้งโหมดเป็น Station
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi_config)); // ตั้งค่า Config ให้ WiFi

    // 5. เริ่มทำงาน!
    ESP_ERROR_CHECK(esp_wifi_start()); // เริ่มการทำงานของ WiFi

    ESP_LOGI(TAG, "📶 WiFi Initialized. Connecting to %s...", ESP_WIFI_SSID); // แสดง Log เริ่มต้น

    // 6. รอจนกว่าจะต่อติด (Blocking Wait)
    // โปรแกรมจะหยุดบรรทัดนี้จนกว่าจะได้ IP หรือจนกว่าจะยอมแพ้
    EventBits_t bits = xEventGroupWaitBits(s_wifi_event_group,
                                           WIFI_CONNECTED_BIT | WIFI_FAIL_BIT,
                                           pdFALSE,
                                           pdFALSE,
                                           portMAX_DELAY); // รอสัญญาณจาก Event Group

    if (bits & WIFI_CONNECTED_BIT) // ถ้าเชื่อมต่อสำเร็จ
    {
        ESP_LOGI(TAG, "🎉 Connected to AP SSID: %s", ESP_WIFI_SSID); // แสดง Log สำเร็จ
        ESP_LOGI(TAG, "----------------------------------------");
    }
    else if (bits & WIFI_FAIL_BIT) // ถ้าเชื่อมต่อล้มเหลว
    {
        ESP_LOGE(TAG, "💀 Failed to connect to SSID: %s", ESP_WIFI_SSID); // แสดง Log ล้มเหลว
        ESP_LOGI(TAG, "----------------------------------------");
    }
    else // ถ้าเกิดเหตุการณ์อื่น
    {
        ESP_LOGE(TAG, "❓ UNEXPECTED EVENT"); // แสดง Log ผิดปกติ
        ESP_LOGI(TAG, "----------------------------------------");
    }
}

// ฟังก์ชันสำหรับอ่านค่าความแรงสัญญาณ Wi-Fi (RSSI)
int wifi_get_rssi(void)
{
    wifi_ap_record_t ap_info; // ตัวแปรเก็บข้อมูล Access Point
    if (esp_wifi_sta_get_ap_info(&ap_info) == ESP_OK) // ถ้าอ่านค่าข้อมูล AP สำเร็จ
    {
        return ap_info.rssi; // คืนค่า RSSI
    }
    return 0; // ถ้าอ่านไม่สำเร็จ คืนค่า 0
}
