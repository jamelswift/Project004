#ifndef CLOUD_CONNECTOR_H
#define CLOUD_CONNECTOR_H

#include <stdint.h>

#include "secrets.h"

// --- Config HiveMQ Cloud ---
// ⚠️ นำ Cluster URL จากหน้า Dashboard มาใส่ (ต้องมี mqtts:// นำหน้า)

// ⚠️ ตั้งชื่อ Topic ให้ไม่ซ้ำคนอื่นนะครับ เช่น "mac-ohmies/..."

// ฟังก์ชันเริ่มต้นระบบเชื่อมต่อ Cloud
void cloud_connector_init(void);

// ฟังก์ชันส่งข้อมูลเซ็นเซอร์
void cloud_publish_data(const uint8_t *mac, float temp, float hum, int light, int soil, int bat, int rssi);

// ฟังก์ชันส่งข้อมูล Event (เช่น Timer Finished)
void cloud_publish_event(const uint8_t *mac, const char *event, int pin, int state);

#endif // CLOUD_CONNECTOR_H