#include <stdio.h>               // สำหรับฟังก์ชันมาตรฐาน I/O
#include "freertos/FreeRTOS.h"   // สำหรับ FreeRTOS
#include "freertos/task.h"       // สำหรับการจัดการ Task
#include "esp_log.h"             // สำหรับการบันทึกข้อมูลดีบัก
#include "esp_wifi.h"            // สำหรับฟังก์ชัน Wi-Fi
#include "display_monitor.h"     // สำหรับการแสดงผลบนจอ OLED
#include "led_status.h"          // สำหรับการควบคุม LED สถานะ
#include "wifi_manager.h"        // สำหรับการจัดการ Wi-Fi
#include "mesh_network_espnow.h" // สำหรับการจัดการ ESP-NOW ใน Mesh Network
#include "nvs_flash.h"           // สำหรับการจัดการ NVS Flash
#include "cloud_connector.h"     // สำหรับการเชื่อมต่อ Cloud
#include "esp_timer.h"           // สำหรับจับเวลา
void system_monitor_task(void *pvParameters)
{
    while (1)
    {
        ESP_LOGI("MONITOR", "================ SYSTEM HEALTH ================");

        // 1. 🧠 RAM Status
        uint32_t free_heap = esp_get_free_heap_size();
        uint32_t min_heap = esp_get_minimum_free_heap_size();
        uint32_t total_heap = heap_caps_get_total_size(MALLOC_CAP_DEFAULT);
        ESP_LOGI("MONITOR", "🧠 RAM: Free %lu KB / Total %lu KB | Min Ever %lu KB", 
                 free_heap / 1024, total_heap / 1024, min_heap / 1024);

        // 2. ⏳ Uptime
        int64_t uptime_sec = esp_timer_get_time() / 1000000;
        int days = (int)(uptime_sec / 86400);
        int hours = (int)((uptime_sec % 86400) / 3600);
        int minutes = (int)((uptime_sec % 3600) / 60);
        ESP_LOGI("MONITOR", "⏳ Uptime: %d days, %d hours, %d min", days, hours, minutes);

        // 3.  Wi-Fi Signal
        int rssi = wifi_get_rssi();
        ESP_LOGI("MONITOR", "📶 Wi-Fi Signal: %d dBm", rssi);

        ESP_LOGI("MONITOR", "===============================================");
        
        vTaskDelay(pdMS_TO_TICKS(10000)); // ตรวจสอบทุกๆ 10 วินาที
    }
}

void app_main(void) // ฟังก์ชันหลักของโปรแกรม
{
    //
    // ... (Other initializations might go here) ...
    //
    esp_err_t ret = nvs_flash_init(); // เริ่มต้น NVS Flash
    if (ret == ESP_ERR_NVS_NO_FREE_PAGES || ret == ESP_ERR_NVS_NEW_VERSION_FOUND)
    {
        ESP_ERROR_CHECK(nvs_flash_erase()); // ล้าง NVS ถ้ามีปัญหา
        ret = nvs_flash_init();             // เริ่มต้น NVS ใหม่
    }
    ESP_ERROR_CHECK(ret); // ตรวจสอบข้อผิดพลาดในการเริ่มต้น NVS

    ESP_LOGI("MAIN", "=========================================");
    ESP_LOGI("MAIN", "🚀 ESP32-C6 Gateway Starting...");
    ESP_LOGI("MAIN", "=========================================");

    wifi_init_sta(); // เริ่มต้นการเชื่อมต่อ WiFi ในโหมดสถานี

    // Wait for WiFi to be ready before initializing Cloud (MQTT needs network)
    ESP_LOGI("MAIN", "⏳ Waiting for WiFi to be ready...");
    vTaskDelay(pdMS_TO_TICKS(3000)); // Wait 3 seconds for WiFi to connect
    
    cloud_connector_init(); // เริ่มต้นการเชื่อมต่อ Cloud AFTER WiFi is ready

    led_status_init(); // เริ่มต้นการทำงานของ LED สถานะ
    // Call the ESP-NOW initialization function we just created
    gateway_espnow_init(); // เริ่มต้นการทำงานของ Gateway ESP-NOW

    //
    // ... (Other Gateway logic) ...
    // (For now, app_main can finish. ESP-NOW runs in its own context/task
    //  after initialization.)
    //
    // Start System Monitor Task
    xTaskCreate(system_monitor_task, "system_monitor", 4096, NULL, 1, NULL);

    ESP_LOGI("MAIN", "Gateway Main Task finished (but ESP-NOW is running)."); // แจ้งเตือนว่า Task หลักเสร็จสิ้นแล้ว
}