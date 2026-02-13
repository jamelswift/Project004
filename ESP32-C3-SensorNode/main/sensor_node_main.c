#include <stdio.h>    // สำหรับฟังก์ชันมาตรฐาน I/O
#include "esp_log.h"  // สำหรับการบันทึกข้อมูลดีบัก
#include "esp_wifi.h" // สำหรับฟังก์ชัน Wi-Fi
// Include the header of our new module
#include "mesh_network_espnow.h" // สำหรับฟังก์ชันเครือข่าย Mesh ESP-NOW
#include "freertos/FreeRTOS.h"   // สำหรับ FreeRTOS
#include "freertos/task.h"       // สำหรับการจัดการ Task
#include "sensor_reader.h"       // สำหรับการอ่านค่าเซ็นเซอร์
// (Future modules added)

void app_main(void) // ฟังก์ชันหลักของโปรแกรม
{
    sensor_node_espnow_init(); // เริ่มต้นการทำงานของ Sensor Node ESP-NOW
}