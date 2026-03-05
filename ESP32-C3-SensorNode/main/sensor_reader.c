#include "sensor_reader.h" // สำหรับฟังก์ชันอ่านค่าเซ็นเซอร์
#include "driver/gpio.h"     // สำหรับการควบคุม GPIO
#include "rom/ets_sys.h"     // สำหรับ ets_delay_us (หน่วงเวลาหน่วยไมโครวินาที)
#include "esp_log.h"         // สำหรับการบันทึกข้อมูลดีบัก
#include "esp_adc/adc_oneshot.h" // สำหรับการอ่านค่า ADC แบบ One-shot
#include "esp_adc/adc_cali.h"    // สำหรับการ Calibrate ADC
#include "esp_adc/adc_cali_scheme.h" // สำหรับการเลือก Scheme การ Calibrate

static const char *TAG = "SENSOR"; // แท็กสำหรับการบันทึกข้อมูล

static adc_oneshot_unit_handle_t adc1_handle = NULL; // ตัวจัดการ ADC Unit 1
static adc_cali_handle_t adc1_cali_handle = NULL;    // ตัวจัดการ ADC Calibration
static bool is_intialized = false;                   // สถานะการเริ่มต้นเซ็นเซอร์

static int
dht_wait_for_level(int level, int timeout_us) // ฟังก์ชันรอระดับสัญญาณจาก DHT
{
    int count = 0;                                  // ตัวนับเวลา
    while (gpio_get_level(PIN_DHT_SENSOR) == level) // วนลูปตราบเท่าที่ระดับสัญญาณยังเป็นค่าที่รอ
    {
        if (count++ > timeout_us) // ถ้าเวลารอเกินกำหนด
            return -1;            // รอนานเกินไป -> Error
        ets_delay_us(1);          // หน่วงเวลา 1 ไมโครวินาที
    }
    return count; // คืนค่าเวลาที่รอ
}

void sensor_reader_init(void) // ฟังก์ชันเริ่มต้นการอ่านค่าเซ็นเซอร์
{
    if (is_intialized) // ถ้าเริ่มต้นไปแล้ว
        return;        // ออกจากฟังก์ชัน
    adc_oneshot_unit_init_cfg_t adc1_config = {
        // กำหนดค่าเริ่มต้นสำหรับ ADC Unit
        .unit_id = ADC_UNIT_1, // ใช้ ADC Unit 1
    };
    ESP_ERROR_CHECK(adc_oneshot_new_unit(&adc1_config, &adc1_handle)); // สร้าง ADC Unit ใหม่
    adc_oneshot_chan_cfg_t adc1_chan_cfg = {
        // กำหนดค่าเริ่มต้นสำหรับช่อง ADC
        .bitwidth = ADC_BITWIDTH_DEFAULT, // ความกว้างบิตเริ่มต้น
        .atten = ADC_ATTEN_DB_12,         // การลดทอนสัญญาณ 12dB
    };
    ESP_ERROR_CHECK(adc_oneshot_config_channel(adc1_handle, ADC_CHANNEL_1, &adc1_chan_cfg)); // กำหนดค่าช่อง ADC 1 (LDR)
    ESP_ERROR_CHECK(adc_oneshot_config_channel(adc1_handle, ADC_CHANNEL_0, &adc1_chan_cfg)); // กำหนดค่าช่อง ADC 0 (Soil Moisture)
    ESP_ERROR_CHECK(adc_oneshot_config_channel(adc1_handle, ADC_CHANNEL_3, &adc1_chan_cfg)); // กำหนดค่าช่อง ADC 3 (Battery)

    // --- เริ่มต้นระบบ Calibration ---
    ESP_LOGI(TAG, "Calibration Scheme: Curve Fitting (ESP32-C3)"); // แจ้งเตือนว่าใช้ Curve Fitting สำหรับ ESP32-C3
    adc_cali_curve_fitting_config_t cali_config = { // กำหนดค่าเริ่มต้นสำหรับ Calibration
        .unit_id = ADC_UNIT_1, // ใช้ ADC Unit 1
        .atten = ADC_ATTEN_DB_12, // การลดทอนสัญญาณ 12dB
        .bitwidth = ADC_BITWIDTH_DEFAULT, // ความกว้างบิตเริ่มต้น
    };
    esp_err_t ret = adc_cali_create_scheme_curve_fitting(&cali_config, &adc1_cali_handle); // สร้าง Calibration Scheme
    if (ret == ESP_OK) // ถ้า Calibration เริ่มต้นสำเร็จ
    {
        ESP_LOGI(TAG, "ADC Calibration Initialized Successfully"); // แจ้งเตือนว่า Calibration เริ่มต้นสำเร็จ
    }
    else if (ret == ESP_ERR_NOT_SUPPORTED) // ถ้าไม่รองรับ
    {
        ESP_LOGW(TAG, "eFuse not burnt, skip software calibration"); // แจ้งเตือนว่าไม่รองรับ
    }
    else
    {
        ESP_LOGE(TAG, "Invalid arg or no memory"); // แจ้งเตือนว่าไม่รองรับ
    }

    // ตั้งค่าขา GPIO เบื้องต้น
    gpio_set_direction(PIN_DHT_SENSOR, GPIO_MODE_INPUT);  // กำหนดขา DHT เป็น Input
    gpio_set_pull_mode(PIN_DHT_SENSOR, GPIO_PULLUP_ONLY); // เปิด Pull-up Resistor
    is_intialized = true;                                 // ตั้งค่าสถานะเป็นเริ่มต้นแล้ว
    ESP_LOGI(TAG, "--------------------------------");
    ESP_LOGI(TAG, "✅ DHT22 Sensor Initialized on GPIO %d", PIN_DHT_SENSOR);                   // แจ้งเตือนการเริ่มต้น DHT22
    ESP_LOGI(TAG, "✅ LDR Sensor Initialized on GPIO %d", PIN_LDR_SENSOR);                     // แจ้งเตือนการเริ่มต้น LDR
    ESP_LOGI(TAG, "✅ Soil Moisture Sensor Initialized on GPIO %d", PIN_SOIL_MOISTURE_SENSOR); // แจ้งเตือนการเริ่มต้น Soil Moisture
    ESP_LOGI(TAG, "✅ Battery Voltage Sensor Initialized on GPIO %d", PIN_BATTERY_VOLTAGE);    // แจ้งเตือนการเริ่มต้น Battery Voltage
    ESP_LOGI(TAG, "--------------------------------");
}

esp_err_t read_dht_sensor(dht_data_t *data) // ฟังก์ชันอ่านค่าจากเซ็นเซอร์ DHT
{
    uint8_t bits[5] = {0}; // เก็บข้อมูล 5 Bytes (40 bits)

    // 1. ส่งสัญญาณ Start (ดึงลง Low 20ms แล้วปล่อย)
    gpio_set_direction(PIN_DHT_SENSOR, GPIO_MODE_OUTPUT); // กำหนดขา DHT เป็น Output
    gpio_set_level(PIN_DHT_SENSOR, 0);                    // ดึงสัญญาณลง Low
    ets_delay_us(20000);                                  // หน่วงเวลา 20ms
    gpio_set_level(PIN_DHT_SENSOR, 1);                    // ดึงสัญญาณขึ้น High
    ets_delay_us(40);                                     // หน่วงเวลา 40us
    gpio_set_direction(PIN_DHT_SENSOR, GPIO_MODE_INPUT);  // เปลี่ยนเป็น Input เพื่อรอฟัง

    // 2. รอ Sensor ตอบรับ (Response: Low 80us -> High 80us)
    if (dht_wait_for_level(0, 85) == -1) // รอสัญญาณ Low 80us
        return ESP_FAIL;                 // ถ้าไม่มาตามเวลา คืนค่า Error
    if (dht_wait_for_level(1, 85) == -1) // รอสัญญาณ High 80us
        return ESP_FAIL;                 // ถ้าไม่มาตามเวลา คืนค่า Error

    // 3. อ่านข้อมูล 40 บิต
    for (int i = 0; i < 40; i++) // วนลูปอ่าน 40 บิต
    {
        // รอช่วง Low ก่อนเริ่มบิต (ประมาณ 50us)
        if (dht_wait_for_level(0, 55) == -1) // รอสัญญาณ Low
            return ESP_FAIL;                 // ถ้าไม่มาตามเวลา คืนค่า Error

        // วัดความยาวช่วง High เพื่อดูว่าเป็น '0' หรือ '1'
        int duration = dht_wait_for_level(1, 75); // รอสัญญาณ High และวัดเวลา
        if (duration == -1)                       // ถ้าไม่มาตามเวลา
            return ESP_FAIL;                      // คืนค่า Error

        // ถ้า High นานกว่า 30us ถือว่าเป็น '1' (ปกติ '0'~28us, '1'~70us)
        if (duration > 30) // ถ้าเวลานานกว่า 30us
        {
            bits[i / 8] |= (1 << (7 - (i % 8))); // เก็บค่าบิต '1' ลงในอาร์เรย์
        }
    }

    // 4. ตรวจสอบ Checksum (Byte ที่ 5 ต้องเท่ากับผลรวม 4 Byte แรก)
    if (bits[4] != ((bits[0] + bits[1] + bits[2] + bits[3]) & 0xFF)) // คำนวณ Checksum
    {
        ESP_LOGW(TAG, "DHT Checksum Error!"); // แจ้งเตือน Checksum Error
        return ESP_FAIL;                      // คืนค่า Error
    }

    // 5. แปลงค่าข้อมูล
    int16_t raw_hum = (bits[0] << 8) | bits[1];  // รวม 2 ไบต์แรกเป็นค่าความชื้นดิบ
    int16_t raw_temp = (bits[2] << 8) | bits[3]; // รวม 2 ไบต์ถัดไปเป็นค่าอุณหภูมิดิบ

    // จัดการค่าติดลบสำหรับอุณหภูมิ
    if (raw_temp & 0x8000) // ถ้าบิตสูงสุดเป็น 1 (ค่าติดลบ)
    {
        raw_temp &= 0x7FFF;   // ล้างบิตเครื่องหมาย
        raw_temp = -raw_temp; // แปลงเป็นค่าติดลบ
    }

    data->humidity = raw_hum / 10.0f;     // แปลงเป็นค่าความชื้นจริง (ทศนิยม 1 ตำแหน่ง)
    data->temperature = raw_temp / 10.0f; // แปลงเป็นค่าอุณหภูมิจริง (ทศนิยม 1 ตำแหน่ง)

    return ESP_OK; // คืนค่าสถานะสำเร็จ
}

int read_ldr_sensor(void) // ฟังก์ชันอ่านค่า LDR
{
    if (!is_intialized) // ถ้ายังไม่เริ่มต้น
        sensor_reader_init(); // เรียกฟังก์ชันเริ่มต้น
    int adc_raw = 0; // ตัวแปรเก็บค่า ADC ดิบ
    ESP_ERROR_CHECK(adc_oneshot_read(adc1_handle, ADC_CHANNEL_1, &adc_raw)); // อ่านค่า ADC จากช่อง 1

    int voltage_mv = 0; // ตัวแปรเก็บค่าแรงดัน (mV)
    if (adc1_cali_handle) // ถ้ามี Calibration
    {
        ESP_ERROR_CHECK(adc_cali_raw_to_voltage(adc1_cali_handle, adc_raw, &voltage_mv)); // แปลงค่า ADC ดิบเป็นแรงดัน
    }
    else // ถ้าไม่มี Calibration
    {
        voltage_mv = adc_raw * 3300 / 4095; // แปลงค่า ADC ดิบเป็นแรงดัน
    }

    // คำนวณเปอร์เซ็นต์ (ยิ่งมืด แรงดันยิ่งสูง -> LDR_MAX_VOLTAGE_MV = 0%, 0mV = 100%)
    // Clamp voltage
    if (voltage_mv > LDR_MAX_VOLTAGE_MV) voltage_mv = LDR_MAX_VOLTAGE_MV; // ถ้าแรงดันมากกว่า LDR_MAX_VOLTAGE_MV
    if (voltage_mv < 0) voltage_mv = 0; // ถ้าแรงดันน้อยกว่า 0

    int percent = 100 - (voltage_mv * 100 / LDR_MAX_VOLTAGE_MV); // คำนวณเปอร์เซ็นต์
    return percent; // คืนค่าเปอร์เซ็นต์
}

int read_soil_moisture_sensor(void) // ฟังก์ชันอ่านค่าความชื้นในดิน
{
    if (!is_intialized) // ถ้ายังไม่เริ่มต้น
        sensor_reader_init(); // เรียกฟังก์ชันเริ่มต้น
    int adc_raw = 0; // ตัวแปรเก็บค่า ADC ดิบ
    ESP_ERROR_CHECK(adc_oneshot_read(adc1_handle, ADC_CHANNEL_0, &adc_raw)); // อ่านค่า ADC จากช่อง 0

    int voltage_mv = 0; // ตัวแปรเก็บค่าแรงดัน (mV)
    if (adc1_cali_handle) // ถ้ามี Calibration
    {
        ESP_ERROR_CHECK(adc_cali_raw_to_voltage(adc1_cali_handle, adc_raw, &voltage_mv)); // แปลงค่า ADC ดิบเป็นแรงดัน
    }
    else // ถ้าไม่มี Calibration
    {
        voltage_mv = adc_raw * 3300 / 4095; // แปลงค่า ADC ดิบเป็นแรงดัน
    }

    // DEBUG: พิมพ์ค่า ADC และ voltage สำหรับ troubleshooting
    ESP_LOGI("SENSOR", "Soil Moisture - RAW: %d, Voltage: %d mV", adc_raw, voltage_mv);

    if (voltage_mv >= SOIL_MOISTURE_DRY_MV) // ถ้าแรงดันมากกว่าหรือเท่ากับค่าแห้ง
    {
        return 0; // แห้งมาก (0%)
    }
    else if (voltage_mv <= SOIL_MOISTURE_WET_MV) // ถ้าแรงดันน้อยกว่าหรือเท่ากับค่าเปียก
    {
        return 100; // เปียกมาก (100%)
    }
    else // ถ้าค่าอยู่ระหว่างกลาง
    {
        // แปลงค่าแรงดันเป็นเปอร์เซ็นต์ความชื้นในดิน
        int percent = (SOIL_MOISTURE_DRY_MV - voltage_mv) * 100 / (SOIL_MOISTURE_DRY_MV - SOIL_MOISTURE_WET_MV); // คำนวณเปอร์เซ็นต์
        return percent; // คืนค่าเปอร์เซ็นต์
    }
}

int read_battery_voltage_mv(void) // ฟังก์ชันอ่านค่าแรงดันแบตเตอรี่
{
    if (!is_intialized)          // ถ้ายังไม่เริ่มต้น
        sensor_reader_init();    // เรียกฟังก์ชันเริ่มต้น
    int adc_raw = 0;             // ตัวแปรเก็บค่า ADC ดิบ
    for (int i = 0; i < 20; i++) // อ่านค่า 20 ครั้งแล้วหาค่าเฉลี่ย
    {
        int value = 0;                                                         // ตัวแปรเก็บค่า ADC แต่ละครั้ง
        ESP_ERROR_CHECK(adc_oneshot_read(adc1_handle, ADC_CHANNEL_3, &value)); // อ่านค่า ADC จากช่อง 3
        adc_raw += value;                                                      // รวมค่า ADC
        ets_delay_us(1000);                                                    // หน่วงเวลาเล็กน้อยระหว่างการอ่าน
    }
    adc_raw /= 20; // หาค่าเฉลี่ย

    int voltage_mv = 0; // ตัวแปรเก็บค่าแรงดัน (mV)
    if (adc1_cali_handle) // ถ้ามี Calibration
    {
        // ใช้ค่าที่ผ่านการ Calibration แล้ว (หน่วย mV)
        ESP_ERROR_CHECK(adc_cali_raw_to_voltage(adc1_cali_handle, adc_raw, &voltage_mv)); // แปลงค่า ADC ดิบเป็นแรงดัน
    }
    else
    {
        // ถ้าไม่มี Calibration ให้คำนวณแบบเดิม (Rough Estimate)
        // 3.3V / 4095 = ~0.805mV per bit
        voltage_mv = adc_raw * 3300 / 4095;
    }

    float battery_voltage = (voltage_mv / 1000.0f) * BATTERY_VOLTAGE_DIVIDER_RATIO; // คำนวณแรงดันแบตเตอรี่จริงจาก Voltage Divider
    int bat_percent = (battery_voltage * 1000 - BATTERY_MIN_VOLTAGE_MV) * 100 / (BATTERY_MAX_VOLTAGE_MV - BATTERY_MIN_VOLTAGE_MV); // คำนวณเปอร์เซ็นต์แบตเตอรี่
    if (bat_percent > 100) // ถ้าเกิน 100%
        bat_percent = 100; // ปัดเป็น 100%
    else if (bat_percent < 0) // ถ้าน้อยกว่า 0%
        bat_percent = 0; // ปัดเป็น 0%
    return bat_percent; // คืนค่าเปอร์เซ็นต์แบตเตอรี่
}

