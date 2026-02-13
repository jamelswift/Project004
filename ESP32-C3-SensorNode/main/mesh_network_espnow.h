#ifndef MESH_NETWORK_ESPNOW_H // ป้องกันการรวมไฟล์ซ้ำ
#define MESH_NETWORK_ESPNOW_H // ป้องกันการรวมไฟล์ซ้ำ

// Include the shared definitions to understand the message structure
#include "shared_definitions.h" // รวมไฟล์นิยามที่ใช้ร่วมกัน

/**
 * @brief Initializes ESP-NOW for the Sensor Node.
 * - Initializes Wi-Fi (required for ESP-NOW)
 * - Initializes ESP-NOW
 * - Registers the Send Callback function
 * - Adds the Gateway as a peer
 * - Creates a task to send data periodically
 */
void sensor_node_espnow_init(void); // ฟังก์ชันเริ่มต้น ESP-NOW สำหรับ Sensor Node

#endif // MESH_NETWORK_ESPNOW_H