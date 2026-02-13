#ifndef SENSOR_READER_H // ป้องกันการรวมไฟล์ซ้ำ
#define SENSOR_READER_H // ป้องกันการรวมไฟล์ซ้ำ

#include <stdint.h>  // สำหรับประเภทข้อมูลมาตรฐาน
#include "esp_err.h" // สำหรับรหัสข้อผิดพลาด ESP-IDF

// กำหนดขา GPIO
#define PIN_BATTERY_VOLTAGE 3      // ขา Analog วัดแรงดันแบตเตอรี่
#define PIN_DHT_SENSOR 2           // ขา Data ของ DHT22
#define PIN_LDR_SENSOR 1           // ขา Analog ของ LDR
#define PIN_SOIL_MOISTURE_SENSOR 0 // ขา Analog ของ Soil Moisture Sensor

// กำหนดค่าคงที่สำหรับการแปลงค่า ADC
#define SOIL_MOISTURE_DRY_MV 2900          // ลดลงจาก 3000 เพื่อให้ได้ 0% (อ่านจริงได้ ~2950mV)
#define SOIL_MOISTURE_WET_MV 1450          // แรงดันเมื่อดินเปียก (mV)
#define LDR_MAX_VOLTAGE_MV   2900          // แรงดันเมื่อมืดสนิท (วัดจริงได้ ~2900mV)
#define BATTERY_MAX_VOLTAGE_MV 4200        // แรงดันสูงสุดของแบตเตอรี่ลิเธียม (mV)
#define BATTERY_MIN_VOLTAGE_MV 3000        // แรงดันต่ำสุดของแบตเตอรี่ลิเธียม (mV)
#define BATTERY_VOLTAGE_DIVIDER_RATIO 2.133f // อัตราส่วนใหม่จากการวัดจริง (3.9V / 1.828V)

// --- โครงสร้างเก็บค่าข้อมูล ---
typedef struct
{
    float temperature; // อุณหภูมิ (องศาเซลเซียส)
    float humidity;    // ความชื้นในอากาศ (%)
} dht_data_t;

void sensor_reader_init(void); // ฟังก์ชันเริ่มต้นเซ็นเซอร์

esp_err_t read_dht_sensor(dht_data_t *data); // ฟังก์ชันอ่านค่าจาก DHT22

int read_ldr_sensor(void); // ฟังก์ชันอ่านค่าจาก LDR

int read_soil_moisture_sensor(void); // ฟังก์ชันอ่านค่าจาก Soil Moisture Sensor

int read_battery_voltage_mv(void); // ฟังก์ชันอ่านค่าเปอร์เซ็นต์


#endif // SENSOR_READER_H