#ifndef GATEWAY_DATA_H // ป้องกันการประกาศซ้ำ

#define GATEWAY_DATA_H // กำหนดมาโคร GATEWAY_DATA_H

#include <stdint.h>  // นำเข้าไลบรารีมาตรฐานสำหรับชนิดข้อมูลจำนวนเต็ม
#include <stdbool.h> // นำเข้าไลบรารีมาตรฐานสำหรับชนิดข้อมูลบูลีน
// Define the structure for ESP-NOW messages

typedef struct // โครงสร้างข้อมูลสำหรับเก็บข้อมูลโหนด
{
    uint8_t sensor_node_mac[6]; // MAC Address ของโหนดเซ็นเซอร์
    int64_t last_seen_time;     // เวลาล่าสุดที่พบโหนด
    bool is_online;             // สถานะออนไลน์ของโหนด
    uint8_t last_layer;         // Layer ล่าสุดของโหนด
    uint8_t last_hop_count;     // Hop Count ล่าสุดของโหนด
    uint16_t last_sequence_num; // Sequence Number ล่าสุด
    int8_t last_rssi;           // RSSI ล่าสุด
} node_info_t;                  // ชื่อประเภทข้อมูล node_info_t

#endif // GATEWAY_DATA_H