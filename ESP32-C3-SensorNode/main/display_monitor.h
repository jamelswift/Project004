#ifndef DISPLAY_MONITOR_H // DISPLAY_MONITOR_H
#define DISPLAY_MONITOR_H // DISPLAY_MONITOR_H

#include <stdint.h> // สำหรับการใช้ uint8_t และ int8_t

#define DISPLAY_SDA_PIN 8 // Pin สำหรับสายข้อมูล (SDA)
#define DISPLAY_SCL_PIN 9 // Pin สำหรับสายสัญญาณนาฬิกา (SCL)

void display_init(void); // ฟังก์ชันสำหรับเริ่มต้นการแสดงผล

void display_update_sensor(const uint8_t *own_mac, uint8_t layer, const uint8_t *parent_mac, int8_t rssi, int battery_percent, const char *status_msg); // layer คือ ชั้นของโหนด, parent_mac คือ MAC Address ของโหนดแม่, rssi คือ ค่าความแรงสัญญาณ, status_msg คือ ข้อความสถานะ

#endif // DISPLAY_MONITOR_H