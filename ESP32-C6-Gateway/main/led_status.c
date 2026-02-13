#include "led_status.h"        // นำเข้า Header File ของ LED Status
#include "driver/gpio.h"       // นำเข้าไลบรารี GPIO Driver
#include "freertos/FreeRTOS.h" // นำเข้า FreeRTOS
#include "freertos/task.h"     // นำเข้า Task ของ FreeRTOS
#include "esp_log.h"           // นำเข้าไลบรารี Logging

static const char *TAG = "LED_STATUS"; // กำหนด TAG สำหรับ Log

// ตัวแปรจำสถานะเน็ต
static volatile bool s_internet_connected = false; // ตัวแปรเก็บสถานะการเชื่อมต่ออินเทอร์เน็ต
// ตัวจัดการ Task ไฟกระพริบ
static TaskHandle_t s_rx_task_handle = NULL; // ตัวแปรเก็บ Handle ของ Task ไฟกระพริบ

// ฟังก์ชันเปิด/ปิดไฟ (ตัวช่วย)
static void set_led(int pin, bool on) // ฟังก์ชันกำหนดสถานะ LED
{
    gpio_set_level(pin, on ? LED_ON_LEVEL : !LED_ON_LEVEL); // กำหนดระดับไฟที่ขา GPIO
}

// 🔵 งานของไฟสีฟ้า: รอกระพริบเมื่อมีคนเรียก
static void led_rx_task(void *arg) // Task ควบคุมไฟสีฟ้า
{
    while (1) // วนลูปตลอดเวลา
    {
        // นอนรอจนกว่าจะมีคำสั่ง (ประหยัด CPU)
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY); // รอการแจ้งเตือน

        // กระพริบแว๊บนึง (50ms)
        set_led(LED_PIN_RX, true);     // เปิดไฟสีฟ้า
        vTaskDelay(pdMS_TO_TICKS(50)); // รอ 50 มิลลิวินาที
        set_led(LED_PIN_RX, false);    // ปิดไฟสีฟ้า
    }
}

// 🟢 งานของไฟสีเขียว: กระพริบตามจังหวะถ้ามีเน็ต
static void led_wifi_task(void *arg) // Task ควบคุมไฟสีเขียว
{
    while (1) // วนลูปตลอดเวลา
    {
        if (s_internet_connected) // ถ้าเชื่อมต่ออินเทอร์เน็ตแล้ว
        {
            // จังหวะ: ปิ๊บ-ปิ๊บ ... (2 ครั้ง)
            set_led(LED_PIN_INTERNET, true);  // เปิดไฟสีเขียว
            vTaskDelay(pdMS_TO_TICKS(100));   // รอ 100 มิลลิวินาที
            set_led(LED_PIN_INTERNET, false); // ปิดไฟสีเขียว
            vTaskDelay(pdMS_TO_TICKS(100));   // รอ 100 มิลลิวินาที

            set_led(LED_PIN_INTERNET, true);  // เปิดไฟสีเขียว
            vTaskDelay(pdMS_TO_TICKS(100));   // รอ 100 มิลลิวินาที
            set_led(LED_PIN_INTERNET, false); // ปิดไฟสีเขียว

            vTaskDelay(pdMS_TO_TICKS(700)); // รอให้ครบ 1 วินาที
        }
        else // ถ้ายังไม่เชื่อมต่ออินเทอร์เน็ต
        {
            // ถ้าเน็ตหลุด ให้ดับยาวๆ
            set_led(LED_PIN_INTERNET, false); // ปิดไฟสีเขียว
            vTaskDelay(pdMS_TO_TICKS(500));   // รอ 500 มิลลิวินาที
        }
    }
}

// ฟังก์ชันเริ่มระบบ (เรียกตอนเปิดเครื่อง)
void led_status_init(void) // ฟังก์ชันเริ่มต้นระบบ LED
{
    // ตั้งค่าขา GPIO เป็น Output (ส่งไฟออก)
    gpio_config_t io_conf = {
        .pin_bit_mask = (1ULL << LED_PIN_RX) | (1ULL << LED_PIN_INTERNET), // กำหนดขา GPIO ที่ใช้
        .mode = GPIO_MODE_OUTPUT,                                          // กำหนดโหมดเป็น Output
        .pull_up_en = GPIO_PULLUP_DISABLE,                                 // ปิด Pull-up
        .pull_down_en = GPIO_PULLDOWN_DISABLE,                             // ปิด Pull-down
        .intr_type = GPIO_INTR_DISABLE};                                   // ปิด Interrupt
    gpio_config(&io_conf);                                                 // ตั้งค่า GPIO

    // ปิดไฟทั้งคู่ไว้ก่อน
    set_led(LED_PIN_RX, false);       // ปิดไฟสีฟ้า
    set_led(LED_PIN_INTERNET, false); // ปิดไฟสีเขียว

    // สร้างคนงาน 2 คน (Task) แยกไปคุมไฟใครไฟมัน
    xTaskCreate(led_rx_task, "led_rx_task", 2048, NULL, 5, &s_rx_task_handle); // สร้าง Task ไฟสีฟ้า
    xTaskCreate(led_wifi_task, "led_wifi_task", 2048, NULL, 5, NULL);          // สร้าง Task ไฟสีเขียว

    ESP_LOGI(TAG, "✅ LED System Started"); // แสดง Log เริ่มต้นระบบ LED
}

// คำสั่งกระพริบไฟฟ้า
void led_trigger_rx_blink(void) // ฟังก์ชันสั่งกระพริบไฟสีฟ้า
{
    if (s_rx_task_handle != NULL) // ถ้า Task ไฟสีฟ้าทำงานอยู่
    {
        xTaskNotifyGive(s_rx_task_handle); // ปลุกคนงานไฟฟ้า (ส่ง Notification)
    }
}

// คำสั่งเปลี่ยนสถานะเน็ต
void led_set_internet_status(bool connected) // ฟังก์ชันตั้งสถานะอินเทอร์เน็ต
{
    s_internet_connected = connected; // อัปเดตสถานะ
}