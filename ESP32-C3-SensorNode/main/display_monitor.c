#include "display_monitor.h" // สำหรับการแสดงผลบนจอ OLED
#include "u8g2.h"            // ไลบรารี U8g2 สำหรับการควบคุมจอแสดงผล
#include "u8g2_esp32_hal.h"  // HAL สำหรับ ESP32
#include "esp_log.h"         // สำหรับการบันทึกข้อมูลดีบัก
#include <stdio.h>           // สำหรับฟังก์ชัน snprintf

#include "freertos/FreeRTOS.h" // สำหรับ FreeRTOS
#include "freertos/task.h"     // สำหรับ Task

static const char *TAG = "DISPLAY"; // แท็กสำหรับการบันทึกข้อมูล
static u8g2_t u8g2;                 // ตัวแปรสำหรับจัดการจอแสดงผล U8g2

void display_init(void) // ฟังก์ชันสำหรับเริ่มต้นการแสดงผล
{
    ESP_LOGI(TAG, "Initializing OLED...");                    // บันทึกข้อมูลเริ่มต้นการแสดงผล
    u8g2_esp32_hal_t u8g2_esp32_hal = U8G2_ESP32_HAL_DEFAULT; // กำหนดค่าพื้นฐานสำหรับ HAL
    u8g2_esp32_hal.bus.i2c.sda = DISPLAY_SDA_PIN;             // กำหนดขา SDA ของ I2C
    u8g2_esp32_hal.bus.i2c.scl = DISPLAY_SCL_PIN;             // กำหนดขา SCL ของ I2C
    u8g2_esp32_hal_init(u8g2_esp32_hal);                      // เริ่มต้น HAL สำหรับ ESP32

    // ใช้ Driver SH1106 ตามที่เคยแก้ให้ Gateway
    u8g2_Setup_sh1106_i2c_128x64_noname_f(                                     // ตั้งค่าจอแสดงผล SH1106 ขนาด 128x64 พิกเซล
        &u8g2, U8G2_R0, u8g2_esp32_i2c_byte_cb, u8g2_esp32_gpio_and_delay_cb); // กำหนด callback สำหรับ I2C และ GPIO

    u8g2_InitDisplay(&u8g2);     // เริ่มต้นการแสดงผล
    u8g2_SetPowerSave(&u8g2, 0); // ปิดโหมดประหยัดพลังงาน (เปิดจอ)
    u8g2_ClearBuffer(&u8g2);     // ล้างบัฟเฟอร์การแสดงผล

    // Boot Screen Animation (Centered & Good Size)
    u8g2_SetFont(&u8g2, u8g2_font_helvB10_tr); // ใช้ฟอนต์ Helvetica Bold 10 (อ่านง่าย ขนาดกำลังดี)

    for (int round = 0; round < 2; round++) // วนซ้ำ 2 รอบ
    {
        for (int dots = 1; dots <= 3; dots++) // วนซ้ำ 3 จุด
        {
            u8g2_ClearBuffer(&u8g2); // ล้างบัฟเฟอร์การแสดงผล
            char msg[32]; // ตัวแปรสตริงสำหรับเก็บข้อความ
            if (dots == 1) // ถ้าเป็นจุดแรก
                sprintf(msg, "Starting Node.");
            else if (dots == 2) // ถ้าเป็นจุดที่สอง
                sprintf(msg, "Starting Node..");
            else // ถ้าเป็นจุดที่สาม
                sprintf(msg, "Starting Node...");

            int w = u8g2_GetStrWidth(&u8g2, msg);         // คำนวณความกว้างข้อความ
            u8g2_DrawStr(&u8g2, (128 - w) / 2, 40, msg); // จัดกึ่งกลางแนวนอน (128 คือความกว้างจอ), Y=40
            u8g2_SendBuffer(&u8g2); // ส่งข้อมูลไปยังจอ
            vTaskDelay(pdMS_TO_TICKS(200)); // ความเร็ว Animation
        }
    }

    ESP_LOGI(TAG, "Display Ready."); // บันทึกข้อมูลว่าการแสดงผลพร้อมใช้งาน
}

void display_update_sensor(const uint8_t *own_mac, uint8_t layer, const uint8_t *parent_mac, int8_t rssi, int battery_percent, const char *status_msg) // ฟังก์ชันสำหรับอัปเดตข้อมูลบนจอแสดงผล
{
    u8g2_ClearBuffer(&u8g2); // ล้างบัฟเฟอร์การแสดงผล

    // ==========================================
    // 1. Header Bar (แถบขาวด้านบน)
    // ==========================================
    u8g2_SetDrawColor(&u8g2, 1);        // ตั้งค่าสีวาดเป็นสีขาว (1)
    u8g2_DrawBox(&u8g2, 0, 0, 128, 15); // วาดกล่องสี่เหลี่ยมทึบที่ด้านบน (Header)

    u8g2_SetDrawColor(&u8g2, 0);               // ตั้งค่าสีวาดเป็นสีดำ (0) เพื่อเจาะพื้นหลังขาว
    u8g2_SetFont(&u8g2, u8g2_font_helvB08_tr); // ตั้งค่าฟอนต์ Helvetica ตัวหนา ขนาด 8

    char bat_str[20]; // ตัวแปรสตริงสำหรับเก็บข้อความแสดงแบตเตอรี่
    snprintf(bat_str, sizeof(bat_str), " BAT: %d%%", battery_percent); // แสดงแบตเตอรี่
    u8g2_DrawStr(&u8g2, 2, 11, bat_str); // แสดงข้อความ Battery ที่มุมซ้ายบน

    // Show Layer [L:1]
    char layer_str[15]; // ตัวแปรสตริงสำหรับเก็บข้อความแสดง Layer
    if (layer > 0)                                                   // ตรวจสอบว่าค่า Layer มากกว่า 0 หรือไม่
        snprintf(layer_str, sizeof(layer_str), "LAYER:%d", layer); // ถ้าใช่ ให้จัดรูปแบบข้อความแสดง Layer
    else                                                             // ถ้าไม่ใช่ (Layer เป็น 0 หรือค่าเริ่มต้น)
        snprintf(layer_str, sizeof(layer_str), "LAYER: -");         // ให้แสดงเป็น "-"

    u8g2_SetFont(&u8g2, u8g2_font_helvB08_tr);                     // ตั้งค่าฟอนต์ Helvetica Bold 8 (ให้เหมือน Battery)
    int layer_str_width = u8g2_GetStrWidth(&u8g2, layer_str);      // คำนวณความกว้างของข้อความ Layer
    u8g2_DrawStr(&u8g2, 128 - layer_str_width - 2, 11, layer_str); // วาดข้อความ Layer ชิดขวาบน

    // ==========================================
    // 2. Body (ข้อมูลหลัก - ตอนนี้ใส่ Placeholder ไปก่อน)
    // ==========================================
    u8g2_SetDrawColor(&u8g2, 1); // ตั้งค่าสีวาดกลับเป็นสีขาว (1)

    // ใช้ฟอนต์ใหญ่ แสดงสถานะการทำงาน
    u8g2_SetFont(&u8g2, u8g2_font_ncenB14_tr); // ตั้งค่าฟอนต์ New Century Schoolbook ตัวหนา ขนาด 14
    char mac_str[30]; // ตัวแปรสตริงสำหรับเก็บ MAC Address
    if (own_mac != NULL) // ตรวจสอบว่ามีข้อมูล MAC Address ของตัวเองหรือไม่
    {
        snprintf(mac_str, sizeof(mac_str), "ID: %02X:%02X", own_mac[4], own_mac[5]); // จัดรูปแบบแสดง 2 ไบต์สุดท้ายของ MAC Address
    }
    else // ถ้าไม่มีข้อมูล MAC Address
    {
        snprintf(mac_str, sizeof(mac_str), "ID: XX:XX"); // แสดงเป็น XX:XX
    }
    int w = u8g2_GetStrWidth(&u8g2, mac_str);        // คำนวณความกว้างของข้อความ MAC Address
    u8g2_DrawStr(&u8g2, (128 - w) / 2, 35, mac_str); // วาดข้อความ MAC Address กึ่งกลางจอ
    // ==========================================
    // 3. Info Line (Parent MAC & RSSI)
    // ==========================================
    u8g2_SetFont(&u8g2, u8g2_font_helvB08_tr); // เปลี่ยนเป็นฟอนต์ Helvetica Bold 8 เพื่อความชัดเจนและขนาดที่ใหญ่ขึ้น
    char info_str[40]; // ตัวแปรสตริงสำหรับเก็บข้อมูล Parent และ RSSI

    if (parent_mac != NULL) // ตรวจสอบว่ามีข้อมูล Parent MAC Address หรือไม่
    {
        // P: A8:96  R: -60
        snprintf(info_str, sizeof(info_str), "P: %02X:%02X  L: %d  R: %d", // จัดรูปแบบข้อความแสดง Parent MAC, Layer ของ Parent, และ RSSI
                 parent_mac[4], parent_mac[5], layer - 1, rssi);       // ใส่ค่าตัวแปรลงในสตริง
    }
    else // ถ้าไม่มีข้อมูล Parent MAC
    {
        snprintf(info_str, sizeof(info_str), "P: --  L: --  R:-"); // แสดงเป็นขีดละไว้
    }

    // จัดกึ่งกลางบรรทัดรอง
    w = u8g2_GetStrWidth(&u8g2, info_str); // คำนวณความกว้างของข้อความ Info
    u8g2_DrawStr(&u8g2, (128 - w) / 2, 50, info_str); // วาดข้อความ Info กึ่งกลางจอ

    // เส้นคั่น Footer
    u8g2_DrawHLine(&u8g2, 0, 55, 128); // วาดเส้นแนวนอนคั่นส่วน Footer

    // ==========================================
    // 4. Footer (Status Message)
    // ==========================================
    if (status_msg) // ตรวจสอบว่ามีข้อความสถานะหรือไม่
    {
        u8g2_SetFont(&u8g2, u8g2_font_profont10_tf); // ตั้งค่าฟอนต์ ProFont ขนาด 10
        char safe_msg[30]; // ตัวแปรสตริงสำหรับเก็บข้อความสถานะที่ปลอดภัย
        snprintf(safe_msg, sizeof(safe_msg), "> %s", status_msg); // จัดรูปแบบข้อความสถานะพร้อมเครื่องหมาย >
        u8g2_DrawStr(&u8g2, 0, 63, safe_msg); // วาดข้อความสถานะที่ด้านล่างจอ
    }

    u8g2_SendBuffer(&u8g2); // ส่งข้อมูลในบัฟเฟอร์ไปยังจอแสดงผลเพื่อแสดงผลจริง
}