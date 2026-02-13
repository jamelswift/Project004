#ifndef WIFI_MANAGER_H // ป้องกันการประกาศซ้ำ
#define WIFI_MANAGER_H // กำหนดมาโคร WIFI_MANAGER_H

#include "secrets.h"

#define ESP_WIFI_MAX_RETRY 5      // จำนวนครั้งสูงสุดในการเชื่อมต่อใหม่

void wifi_init_sta();    // ฟังก์ชันสำหรับเริ่มต้นการเชื่อมต่อ WiFi ในโหมดสถานี
int wifi_get_rssi(void); // ฟังก์ชันสำหรับอ่านค่า RSSI ของ WiFi

#endif // WIFI_MANAGER_H