#include "actuator_control.h" // สำหรับการควบคุม Actuator
#include "driver/gpio.h"      // ไลบรารี GPIO
#include "esp_log.h"          // ไลบรารี Log

static const char *TAG = "ACTUATOR"; // แท็กสำหรับการบันทึกข้อมูล

void actuator_init(void) // ฟังก์ชันสำหรับเริ่มต้น Actuator
{
    // Reset และตั้งค่า Pin เป็น Output
    gpio_reset_pin(ACTUATOR_PIN_1); // รีเซ็ตและตั้งค่า Pin เป็น Output
    gpio_set_direction(ACTUATOR_PIN_1, GPIO_MODE_OUTPUT); // ตั้งค่า Pin เป็น Output
    gpio_set_level(ACTUATOR_PIN_1, 0); // เริ่มต้นปิด (0)

    gpio_reset_pin(ACTUATOR_PIN_PUMP); // รีเซ็ตและตั้งค่า Pin เป็น Output
    gpio_set_direction(ACTUATOR_PIN_PUMP, GPIO_MODE_OUTPUT); // ตั้งค่า Pin เป็น Output
    gpio_set_level(ACTUATOR_PIN_PUMP, 0); // เริ่มต้นปิด (0)

    ESP_LOGI(TAG, "✅ Actuator Initialized on Pin %d and %d", ACTUATOR_PIN_1, ACTUATOR_PIN_PUMP); // บันทึกข้อมูลว่า Actuator พร้อมใช้งาน
}

void actuator_set_state(int pin, bool state) // ฟังก์ชันสำหรับตั้งค่าสถานะ Actuator
{
    gpio_set_level(pin, state ? 1 : 0); // ตั้งค่าสถานะ Actuator
    ESP_LOGI(TAG, "⚡ Actuator (Pin %d) Set to: %s", pin, state ? "ON" : "OFF"); // บันทึกข้อมูลสถานะ Actuator
}

void actuator_toggle(int pin) // ฟังก์ชันสำหรับสลับสถานะ Actuator
{
    int current = gpio_get_level(pin); // ดึงสถานะปัจจุบันของ Actuator
    actuator_set_state(pin, !current); // สลับสถานะ Actuator
}