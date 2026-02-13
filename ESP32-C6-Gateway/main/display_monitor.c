#include "display_monitor.h"   // นำเข้า Header File ของ Display Monitor
#include "u8g2.h"              // นำเข้าไลบรารี u8g2 สำหรับจอ OLED
#include "u8g2_esp32_hal.h"    // นำเข้าไลบรารี Hardware Abstraction Layer ของ u8g2 สำหรับ ESP32
#include "esp_log.h"           // นำเข้าไลบรารี Logging ของ ESP-IDF
#include <stdio.h>             // นำเข้าไลบรารีมาตรฐาน Input/Output
#include <string.h>            // นำเข้าไลบรารีจัดการสตริง
#include "esp_timer.h"         // [สำคัญ] ต้องใช้จับเวลา
#include "freertos/FreeRTOS.h" // นำเข้า FreeRTOS
#include "freertos/task.h"     // นำเข้า Task ของ FreeRTOS

static const char *TAG = "DISPLAY"; // กำหนด TAG สำหรับ Log
static u8g2_t u8g2;                 // ประกาศตัวแปรโครงสร้าง u8g2

// --- ตัวแปรจัดการสถานะหน้าจอ ---
static bool is_popup_mode = false;   // ตัวแปรสถานะโหมด Popup
static int64_t popup_start_time = 0; // ตัวแปรเก็บเวลาเริ่ม Popup
#define POPUP_DURATION_US 3000000    // โชว์ค้างไว้ 3 วินาที (3,000,000 us)

// เก็บค่าล่าสุดของ Dashboard ไว้ (เพื่อวาดกลับคืนเมื่อ Popup จบ)
static int last_node_count = 0;       // ตัวแปรเก็บจำนวนโหนดล่าสุด
static char last_status_msg[64] = ""; // ตัวแปรเก็บข้อความสถานะล่าสุด

// ตัวแปรเก็บข้อมูล Popup
static char popup_mac[64];   // ตัวแปรเก็บ MAC Address สำหรับ Popup
static char popup_info[64];  // ตัวแปรเก็บข้อมูลเพิ่มเติมสำหรับ Popup
static char popup_title[32]; // ตัวแปรเก็บหัวข้อ Popup

void display_monitor_init(void) // ฟังก์ชันเริ่มต้นจอภาพ
{
    ESP_LOGI(TAG, "Initializing OLED...");                    // แสดง Log เริ่มต้น OLED
    u8g2_esp32_hal_t u8g2_esp32_hal = U8G2_ESP32_HAL_DEFAULT; // กำหนดค่าเริ่มต้น HAL
    u8g2_esp32_hal.bus.i2c.sda = DISPLAY_SDA_PIN;             // กำหนดขา SDA
    u8g2_esp32_hal.bus.i2c.scl = DISPLAY_SCL_PIN;             // กำหนดขา SCL
    u8g2_esp32_hal_init(u8g2_esp32_hal);                      // เริ่มต้น HAL

    u8g2_Setup_sh1106_i2c_128x64_noname_f( // ตั้งค่าจอ SH1106
        &u8g2,
        U8G2_R0,
        u8g2_esp32_i2c_byte_cb,
        u8g2_esp32_gpio_and_delay_cb);

    u8g2_InitDisplay(&u8g2);     // เริ่มต้นการแสดงผล
    u8g2_SetPowerSave(&u8g2, 0); // ปิดโหมดประหยัดพลังงาน (เปิดจอ)
    u8g2_ClearBuffer(&u8g2);     // ล้างบัฟเฟอร์หน้าจอ

    u8g2_SetFont(&u8g2, u8g2_font_profont12_tf); // ตั้งค่าฟอนต์

    // Animation ตอนเปิดเครื่อง (เหมือนเดิมของคุณ)
    for (int round = 0; round < 2; round++) // วนลูปแสดง Animation 2 รอบ
    {
        for (int dots = 1; dots <= 3; dots++) // วนลูปแสดงจุด 1-3 จุด
        {
            u8g2_ClearBuffer(&u8g2); // ล้างบัฟเฟอร์
            char msg[32];            // ตัวแปรเก็บข้อความ
            if (dots == 1)
                sprintf(msg, "Starting Gateway."); // ข้อความ 1 จุด
            if (dots == 2)
                sprintf(msg, "Starting Gateway.."); // ข้อความ 2 จุด
            if (dots == 3)
                sprintf(msg, "Starting Gateway..."); // ข้อความ 3 จุด
            u8g2_DrawStr(&u8g2, 5, 35, msg);         // วาดข้อความ
            u8g2_SendBuffer(&u8g2);                  // ส่งข้อมูลไปยังหน้าจอ
            vTaskDelay(pdMS_TO_TICKS(200));          // เร่งความเร็วหน่อยจะได้ไม่รอนาน
        }
    }
    ESP_LOGI(TAG, "Display Ready."); // แสดง Log จอพร้อมใช้งาน
    u8g2_ClearBuffer(&u8g2);         // ล้างบัฟเฟอร์
}

// --- ฟังก์ชันวาด Header (ใช้ร่วมกันทั้ง 2 หน้า) ---
void draw_header(void) // ฟังก์ชันวาดส่วนหัว
{
    u8g2_SetDrawColor(&u8g2, 1);                 // ตั้งค่าสีวาดเป็นสีขาว
    u8g2_DrawBox(&u8g2, 0, 0, 128, 15);          // วาดกล่องสี่เหลี่ยมทึบ
    u8g2_SetDrawColor(&u8g2, 0);                 // ตั้งค่าสีวาดเป็นสีดำ (เจาะทะลุ)
    u8g2_SetFont(&u8g2, u8g2_font_helvB08_tr);   // ตั้งค่าฟอนต์หนา
    u8g2_DrawStr(&u8g2, 5, 12, "GATEWAY");       // วาดข้อความ GATEWAY
    u8g2_SetFont(&u8g2, u8g2_font_profont10_tf); // ตั้งค่าฟอนต์เล็ก
    u8g2_DrawStr(&u8g2, 90, 11, "[READY]");      // วาดข้อความ [READY]
}

// --- ฟังก์ชันวาดหน้า Popup (ตามแบบที่วาด) ---
void draw_popup_screen(void) // ฟังก์ชันวาดหน้า Popup
{
    u8g2_ClearBuffer(&u8g2);     // ล้างบัฟเฟอร์
    draw_header();               // วาดส่วนหัว
    u8g2_SetDrawColor(&u8g2, 1); // ตั้งค่าสีวาดเป็นสีขาว

    // 2. หัวข้อใหญ่ (บนสุด)
    u8g2_SetFont(&u8g2, u8g2_font_ncenB08_tf);           // ใช้ฟอนต์หนา
    int w = u8g2_GetStrWidth(&u8g2, popup_title);        // คำนวณความกว้างข้อความ
    u8g2_DrawStr(&u8g2, (128 - w) / 2, 30, popup_title); // จัดกึ่งกลาง Y=30

    // 3. ข้อความ MAC: XX:XX (ตัวกลาง)
    u8g2_SetFont(&u8g2, u8g2_font_helvB10_tr);         // ใหญ่ขึ้นนิดนึง
    w = u8g2_GetStrWidth(&u8g2, popup_mac);            // คำนวณความกว้างข้อความ
    u8g2_DrawStr(&u8g2, (128 - w) / 2, 46, popup_mac); // จัดกึ่งกลาง Y=46

    // 4. ข้อมูล Layer/Hop/RSSI (ตัวเล็กด้านล่าง)
    u8g2_SetFont(&u8g2, u8g2_font_profont10_tf);        // ตั้งค่าฟอนต์เล็ก
    w = u8g2_GetStrWidth(&u8g2, popup_info);            // คำนวณความกว้างข้อความ
    u8g2_DrawStr(&u8g2, (128 - w) / 2, 60, popup_info); // จัดกึ่งกลาง Y=60

    u8g2_SendBuffer(&u8g2); // ส่งข้อมูลไปยังหน้าจอ
}

// --- ฟังก์ชันวาดหน้า Dashboard (หน้าหลัก) ---
void draw_dashboard_screen(void) // ฟังก์ชันวาดหน้า Dashboard
{
    u8g2_ClearBuffer(&u8g2);     // ล้างบัฟเฟอร์
    draw_header();               // วาดส่วนหัว
    u8g2_SetDrawColor(&u8g2, 1); // ตั้งค่าสีวาดเป็นสีขาว

    // ป้าย "ACTIVE NODES"
    u8g2_SetFont(&u8g2, u8g2_font_profont12_tf);         // ตั้งค่าฟอนต์
    const char *label = "ACTIVE NODES";                  // ข้อความ ACTIVE NODES
    int w_label = u8g2_GetStrWidth(&u8g2, label);        // คำนวณความกว้างข้อความ
    u8g2_DrawStr(&u8g2, (128 - w_label) / 2, 30, label); // จัดกึ่งกลาง Y=30

    // ตัวเลขจำนวน Node
    char num_str[5];                                           // ตัวแปรเก็บตัวเลข
    snprintf(num_str, sizeof(num_str), "%d", last_node_count); // แปลงตัวเลขเป็นสตริง
    u8g2_SetFont(&u8g2, u8g2_font_logisoso24_tr);              // ตั้งค่าฟอนต์ขนาดใหญ่
    int w_num = u8g2_GetStrWidth(&u8g2, num_str);              // คำนวณความกว้างข้อความ
    u8g2_DrawStr(&u8g2, (128 - w_num) / 2, 62, num_str);       // จัดกึ่งกลาง Y=62

    u8g2_SendBuffer(&u8g2); // ส่งข้อมูลไปยังหน้าจอ
}

// ============================================================
// ฟังก์ชันสาธารณะ (เรียกใช้จากภายนอก)
// ============================================================

void display_update_dashboard(int node_count, const char *status_msg) // ฟังก์ชันอัปเดต Dashboard
{
    // บันทึกค่าล่าสุดเก็บไว้เสมอ
    last_node_count = node_count;                                         // บันทึกจำนวนโหนด
    snprintf(last_status_msg, sizeof(last_status_msg), "%s", status_msg); // บันทึกข้อความสถานะ

    // ถ้ากำลังโชว์ Popup อยู่ ห้ามวาดทับ!
    if (is_popup_mode) // ถ้าอยู่ในโหมด Popup
    {
        return; // ออกจากฟังก์ชัน
    }

    // ถ้าว่าง ให้วาด Dashboard
    draw_dashboard_screen(); // วาดหน้า Dashboard
}

void display_show_popup(const char *title_str, const char *mac_str, const char *info_str) // ฟังก์ชันแสดง Popup
{
    // บันทึกข้อมูล Popup
    snprintf(popup_title, sizeof(popup_title), "%s", title_str); // บันทึกหัวข้อ
    snprintf(popup_mac, sizeof(popup_mac), "%s", mac_str);       // บันทึก MAC Address
    snprintf(popup_info, sizeof(popup_info), "%s", info_str);    // บันทึกข้อมูลเพิ่มเติม

    // ตั้งค่าสถานะ
    is_popup_mode = true;                    // เปิดโหมด Popup
    popup_start_time = esp_timer_get_time(); // เริ่มจับเวลา

    // วาด Popup ทันที
    draw_popup_screen(); // วาดหน้า Popup
}

void display_check_popup_timer(void) // ฟังก์ชันตรวจสอบเวลา Popup
{
    // ถ้าอยู่ในโหมด Popup ให้เช็คเวลา
    if (is_popup_mode) // ถ้าอยู่ในโหมด Popup
    {
        int64_t now = esp_timer_get_time();               // เวลาปัจจุบัน
        if ((now - popup_start_time) > POPUP_DURATION_US) // ถ้าหมดเวลา
        {
            // หมดเวลา!
            is_popup_mode = false; // ปิดโหมด Popup
            // วาดหน้า Dashboard เดิมกลับคืนมา
            draw_dashboard_screen(); // วาดหน้า Dashboard
        }
    }
}