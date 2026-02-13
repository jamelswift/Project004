#ifndef ORDER_SENT_MANAGER_H
#define ORDER_SENT_MANAGER_H

#include <stdint.h>

// ฟังก์ชันส่งคำสั่งจาก Gateway ไปหา Node เป้าหมาย
void order_send_to_node(uint8_t *target_mac, int cmd_id, float value, int pin, uint32_t delay, uint32_t duration, const char *timestamp);

// ฟังก์ชันรับ MQTT Payload มาประมวลผล (เรียกจาก mqtt callback)
void order_process_mqtt_command(const char *topic, int topic_len, const char *data, int data_len);

#endif