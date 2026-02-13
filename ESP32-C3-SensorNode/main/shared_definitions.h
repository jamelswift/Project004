#ifndef SHARED_DEFINITIONS_H
#define SHARED_DEFINITIONS_H

#include <stdint.h> // นำเข้าไลบรารีมาตรฐานสำหรับชนิดข้อมูลจำนวนเต็ม

#include "secrets.h"

// --- Configuration ---
#define ENABLE_ESPNOW_ENCRYPTION 1 // เปิด/ปิด การเข้ารหัส ESP-NOW (1 = เปิด, 0 = ปิด)

// --- Message Types ---
typedef enum
{
    MSG_TYPE_NODE_DISCOVERY,   // 0: ข้อความค้นหาโหนด
    MSG_TYPE_GATEWAY_RESPONSE, // 1: ข้อความตอบกลับจาก Gateway
    MSG_TYPE_SENSOR_DATA,      // 2: ข้อความข้อมูลเซ็นเซอร์
    MSG_TYPE_BEACON,           // 3: ข้อความ Beacon
    MSG_TYPE_CONTROL_CMD       // 4: ข้อความคำสั่ง (Control Command)
} message_type_t;

// --- Payload Structures ---

// โครงสร้างข้อมูลสำหรับคำสั่งควบคุม (เปลี่ยนชื่อให้สื่อความหมาย)
typedef struct __attribute__((packed))
{
    uint8_t command_id;  // 1=ON, 0=OFF, 10=Countdown Timer, 11=Schedule Timer
    uint8_t target_pin;  // ขา GPIO เป้าหมาย
    float value;         // ค่าตัวเลข (เช่น dimmer)
    uint32_t delay;      // เวลาหน่วง (วินาที)
    uint32_t duration;   // ระยะเวลาทำงาน (วินาที)
    char timestamp[20];  // เวลา (HH:MM หรือ full timestamp)
} control_cmd_t;

// โครงสร้างข้อความหลัก ESP-NOW
typedef struct __attribute__((packed))
{
    uint8_t original_src_mac[6]; // MAC Address ผู้ส่งต้นทาง
    uint8_t final_dest_mac[6];   // MAC Address ผู้รับปลายทาง
    uint8_t layer;               // เลเยอร์ของเครือข่าย
    uint8_t hop_count;           // จำนวน Hop
    uint16_t sequence_num;       // หมายเลขลำดับ
    int8_t rssi;                 // ค่าความแรงสัญญาณ

    uint8_t msg_type;     // (ใช้ uint8_t แทน enum ใน struct เพื่อประหยัดที่และชัวร์เรื่องขนาด)
    uint8_t payload[120]; // Payload data (ใส่ control_cmd_t หรือ string ลงในนี้)
} esp_now_message_t;

#endif // SHARED_DEFINITIONS_H