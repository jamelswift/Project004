#ifndef MESH_NETWORK_ESPNOW_H // ป้องกันการประกาศซ้ำ
#define MESH_NETWORK_ESPNOW_H // กำหนดมาโคร MESH_NETWORK_ESPNOW_H

// เราจำเป็นต้องรู้ "โครงสร้าง" ของข้อมูลที่จะได้รับ
#include "shared_definitions.h" // นำเข้าคำจำกัดความที่ใช้ร่วมกัน

/**
 * @brief เริ่มต้นการทำงานของ ESP-NOW สำหรับ Gateway
 * - เริ่มต้น Wi-Fi (จำเป็นสำหรับ ESP-NOW)
 * - เริ่มต้น ESP-NOW
 * - ลงทะเบียนฟังก์ชัน Callback เพื่อรอรับข้อมูล
 */
void gateway_espnow_init(void); // ฟังก์ชันเริ่มต้น ESP-NOW สำหรับ Gateway

#endif // MESH_NETWORK_ESPNOW_H