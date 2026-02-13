#ifndef DISPLAY_MONITOR_H // ป้องกันการประกาศซ้ำ

#define DISPLAY_MONITOR_H // กำหนดมาโคร DISPLAY_MONITOR_H

#include <stdint.h> // นำเข้าไลบรารีมาตรฐานสำหรับชนิดข้อมูลจำนวนเต็ม

#define DISPLAY_SDA_PIN 6 // กำหนดขา SDA ของจอภาพ
#define DISPLAY_SCL_PIN 7 // กำหนดขา SCL ของจอภาพ

void display_monitor_init(); // ฟังก์ชันเริ่มต้นจอภาพ

void display_update_dashboard(int node_count, const char *status_msg); // ฟังก์ชันอัปเดตหน้าจอหลัก

void display_show_popup(const char *title_str, const char *mac_str, const char *info_str); // ฟังก์ชันแสดง Popup

void display_check_popup_timer(void); // ฟังก์ชันตรวจสอบเวลา Popup

#endif // DISPLAY_MONITOR_H
