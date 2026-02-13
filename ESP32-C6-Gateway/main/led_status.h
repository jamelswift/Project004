#ifndef LED_STATUS_H // ป้องกันการประกาศซ้ำ
#define LED_STATUS_H // กำหนดมาโคร LED_STATUS_H

#include <stdbool.h> // นำเข้าไลบรารีมาตรฐานสำหรับชนิดข้อมูลบูลีน

// --- ตั้งค่าขา GPIO (ตามวงจรของคุณ) ---
#define LED_PIN_RX 14      // สีฟ้า (GPIO 14)
#define LED_PIN_INTERNET 9 // สีเขียว (GPIO 9)

// --- ระดับไฟสำหรับเปิด LED (1=ติด, 0=ดับ) ---
#define LED_ON_LEVEL 1 // กำหนดระดับไฟสำหรับเปิด LED

void led_status_init(void); // ฟังก์ชันเริ่มต้น LED

void led_trigger_rx_blink(void); // ฟังก์ชันกระพริบ LED เมื่อรับข้อมูล

void led_set_internet_status(bool connected); // ฟังก์ชันตั้งสถานะ LED อินเทอร์เน็ต

#endif // LED_STATUS_H