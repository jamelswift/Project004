#ifndef SENSOR_NODE_DATA_H // ป้องกันการรวมไฟล์ซ้ำ
#define SENSOR_NODE_DATA_H // ป้องกันการรวมไฟล์ซ้ำ

#include <stdint.h>  // สำหรับประเภทข้อมูลมาตรฐาน
#include <stdbool.h> // สำหรับประเภทข้อมูล boolean

// --- ค่าคงที่สำหรับจัดการลูกน้อง ---
#define MAX_CHILDREN 18 // รับลูกน้องได้สูงสุด 18 ตัว
#define CHILD_TIMEOUT_US (60 * 1000 * 1000LL) // เวลา Timeout ของลูกน้อง (60 วินาที)

// --- โครงสร้างข้อมูลเก็บลูกน้อง ---
typedef struct // โครงสร้างข้อมูลลูกน้อง
{
    uint8_t children_mac[6]; // MAC Address ของลูกน้อง
    int64_t last_seen_time;  // เวลาที่เห็นล่าสุด
    bool is_online; // สถานะออนไลน์
} child_node_t; // ชื่อประเภทข้อมูล child_node_t

#endif // SENSOR_NODE_DATA_H