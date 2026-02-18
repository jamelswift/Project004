#include "supabase_client.h"
#include "esp_http_client.h"
#include <string.h>
#include <stdlib.h>
#include "esp_log.h"
#include "cJSON.h"
#include "esp_crt_bundle.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/queue.h"

#include "secrets.h"

static const char *TAG = "SUPABASE";
static QueueHandle_t supabase_queue = NULL;
static QueueHandle_t supabase_event_queue = NULL;

static bool supabase_enabled(void)
{
    return SUPABASE_URL[0] != '\0' &&
           SUPABASE_EVENT_URL[0] != '\0' &&
           SUPABASE_KEY[0] != '\0' &&
           DEVICE_SECRET[0] != '\0';
}


typedef struct
{
    uint8_t mac[6];
    char type[20];    // เช่น "info", "warning", "error", "success"
    char message[64]; // เช่น "log_timer_completed"
    char details[128]; // เช่น "detail_timer_completed|pin:4,state:0"
} supabase_event_t;

typedef struct
{
    uint8_t mac[6];
    float temp;
    float hum;
    int light;
    int soil;
    int bat;
    int rssi;
} supabase_data_t;

/**
 * @brief ฟังก์ชันช่วยสร้าง JSON payload สำหรับข้อมูลเซ็นเซอร์
 */
static char *create_json_payload(const supabase_data_t *data)
{
    cJSON *root = cJSON_CreateObject();
    if (root == NULL)
        return NULL;

    char mac_str[18];
    snprintf(mac_str, sizeof(mac_str), "%02X:%02X:%02X:%02X:%02X:%02X",
             data->mac[0], data->mac[1], data->mac[2],
             data->mac[3], data->mac[4], data->mac[5]);

    // จับคู่ข้อมูลกับคอลัมน์ใน Supabase
    cJSON_AddStringToObject(root, "mac_address", mac_str);
    cJSON_AddNumberToObject(root, "temperature", data->temp);
    cJSON_AddNumberToObject(root, "humidity", data->hum);
    cJSON_AddNumberToObject(root, "light_intensity", data->light);
    cJSON_AddNumberToObject(root, "soil_moisture", data->soil);
    cJSON_AddNumberToObject(root, "battery_level", data->bat);
    cJSON_AddNumberToObject(root, "rssi", data->rssi);

    char *json_str = cJSON_PrintUnformatted(root);
    cJSON_Delete(root);
    return json_str;
}

/**
 * @brief ฟังก์ชันช่วยสร้าง JSON payload สำหรับเหตุการณ์ (Events)
 */
static char *create_event_json_payload(const supabase_event_t *data)
{
    cJSON *root = cJSON_CreateObject();
    if (root == NULL)
        return NULL;

    char mac_str[18];
    snprintf(mac_str, sizeof(mac_str), "%02X:%02X:%02X:%02X:%02X:%02X",
             data->mac[0], data->mac[1], data->mac[2],
             data->mac[3], data->mac[4], data->mac[5]);

    // จับคู่ข้อมูลกับคอลัมน์ในตาราง EVENT_LOGS ของ Supabase
    cJSON_AddStringToObject(root, "node_name", mac_str);
    cJSON_AddStringToObject(root, "type", data->type);
    cJSON_AddStringToObject(root, "message", data->message);
    cJSON_AddStringToObject(root, "details", data->details);
    cJSON_AddStringToObject(root, "user_email", "System (Gateway)"); 

    char *json_str = cJSON_PrintUnformatted(root);
    cJSON_Delete(root);
    return json_str;
}

/**
 * @brief ฟังก์ชันช่วยส่ง HTTP POST Request ไปยัง Supabase
 */
static void perform_supabase_request(const char *json_payload, const char *url_endpoint)
{
    if (url_endpoint == NULL || url_endpoint[0] == '\0' || !supabase_enabled())
    {
        ESP_LOGW(TAG, "Supabase disabled: missing configuration");
        return;
    }

    esp_http_client_config_t config = {
        .url = url_endpoint,
        .method = HTTP_METHOD_POST,
        .crt_bundle_attach = esp_crt_bundle_attach,
        .timeout_ms = 10000,
        .buffer_size = 2048,    // ขนาด Buffer ขาเข้า (RX)
        .buffer_size_tx = 2048, // ขนาด Buffer ขาออก (TX)
    };

    esp_http_client_handle_t client = esp_http_client_init(&config);
    if (client == NULL)
    {
        ESP_LOGE(TAG, "❌ Failed to initialise HTTP client");
        return;
    }

    // 1. ตั้งค่า Headers
    esp_http_client_set_header(client, "Content-Type", "application/json");
    esp_http_client_set_header(client, "apikey", SUPABASE_KEY);
    esp_http_client_set_header(client, "Authorization", "Bearer " SUPABASE_KEY);
    esp_http_client_set_header(client, "x-device-token", DEVICE_SECRET);
    esp_http_client_set_header(client, "Prefer", "return=minimal");

    // 2. เปิดการเชื่อมต่อ
    esp_err_t err = esp_http_client_open(client, strlen(json_payload));
    if (err != ESP_OK)
    {
        ESP_LOGE(TAG, "❌ Failed to open HTTP connection: %s", esp_err_to_name(err));
        esp_http_client_cleanup(client);
        return;
    }

    // 3. ส่งข้อมูล (Write Data)
    int wlen = esp_http_client_write(client, json_payload, strlen(json_payload));
    if (wlen < 0)
    {
        ESP_LOGE(TAG, "❌ Write failed");
        esp_http_client_cleanup(client);
        return;
    }

    // 4. อ่านสถานะและการตอบกลับ
    int content_length = esp_http_client_fetch_headers(client);
    if (content_length < 0)
    {
        ESP_LOGE(TAG, "❌ HTTP client fetch headers failed");
    }
    else
    {
        int status_code = esp_http_client_get_status_code(client);
        if (status_code >= 200 && status_code < 300)
        {
            ESP_LOGI(TAG, "💾 Saved to Database (Status: %d)", status_code);
        }
        else
        {
            ESP_LOGE(TAG, "⚠️ Database Error Status: %d", status_code);

            // อ่านเนื้อหาการตอบกลับเพื่อดูข้อความ Error (เช่น RLS violation)
            char *buffer = malloc(content_length + 1);
            if (buffer)
            {
                int read_len = esp_http_client_read_response(client, buffer, content_length);
                if (read_len > 0)
                {
                    buffer[read_len] = 0; // Null terminate
                    ESP_LOGE(TAG, "⚠️ Server Response: %s", buffer);
                }
                free(buffer);
            }
        }
    }

    esp_http_client_cleanup(client);
}

/**
 * @brief Task หลักสำหรับจัดการคิว Supabase แบบ Asynchronous
 */
void supabase_task(void *pvParameters)
{
    supabase_data_t data;
    supabase_event_t event_data;
    
    while (1)
    {
        // 1. ตรวจสอบคิวข้อมูลเซ็นเซอร์
        if (xQueueReceive(supabase_queue, &data, pdMS_TO_TICKS(100)))
        {
            char *json_str = create_json_payload(&data);
            if (json_str)
            {
                perform_supabase_request(json_str, SUPABASE_URL);
                free(json_str);
            }
            else
            {
                ESP_LOGE(TAG, "❌ Failed to create JSON payload");
            }
        }

        // 2. ตรวจสอบคิวเหตุการณ์ (Event Queue)
        if (xQueueReceive(supabase_event_queue, &event_data, pdMS_TO_TICKS(100)))
        {
            char *json_str = create_event_json_payload(&event_data);
            if (json_str)
            {
                perform_supabase_request(json_str, SUPABASE_EVENT_URL);
                free(json_str);
            }
            else
            {
                ESP_LOGE(TAG, "❌ Failed to create Event JSON payload");
            }
        }
    }
}

void supabase_client_init(void)
{
    if (!supabase_enabled())
    {
        ESP_LOGW(TAG, "Supabase disabled: missing configuration");
        return;
    }

    supabase_queue = xQueueCreate(100, sizeof(supabase_data_t));
    if (supabase_queue == NULL)
    {
        ESP_LOGE(TAG, "Failed to create queue");
        return;
    }

    supabase_event_queue = xQueueCreate(100, sizeof(supabase_event_t));
    if (supabase_event_queue == NULL)
    {
        ESP_LOGE(TAG, "Failed to create event queue");
        return;
    }

    // กำหนด Stack Size 8192 ซึ่งเพียงพอสำหรับการจัดการ HTTPS/JSON
    xTaskCreate(supabase_task, "supabase_task", 8192, NULL, 5, NULL);
}

void supabase_post_data(const uint8_t *mac, float temp, float hum, int light, int soil, int bat, int rssi)
{
    if (supabase_queue == NULL)
    {
        ESP_LOGE(TAG, "Queue not initialized");
        return;
    }

    supabase_data_t data;
    memcpy(data.mac, mac, 6);
    data.temp = temp;
    data.hum = hum;
    data.light = light;
    data.soil = soil;
    data.bat = bat;
    data.rssi = rssi;

    if (xQueueSend(supabase_queue, &data, 0) != pdTRUE)
    {
        ESP_LOGW(TAG, "Queue full, dropping data");
    }
}

void supabase_post_event(const uint8_t *mac, const char *type, const char *message, const char *details)
{
    if (supabase_event_queue == NULL)
    {
        ESP_LOGE(TAG, "Event Queue not initialized");
        return;
    }

    supabase_event_t event;
    memcpy(event.mac, mac, 6);
    strncpy(event.type, type, sizeof(event.type) - 1);
    event.type[sizeof(event.type) - 1] = 0;

    strncpy(event.message, message, sizeof(event.message) - 1);
    event.message[sizeof(event.message) - 1] = 0;

    strncpy(event.details, details, sizeof(event.details) - 1);
    event.details[sizeof(event.details) - 1] = 0;

    if (xQueueSend(supabase_event_queue, &event, 0) != pdTRUE)
    {
        ESP_LOGW(TAG, "Event Queue full, dropping event");
    }
}

int supabase_get_queue_waiting_count(void)
{
    if (supabase_queue == NULL) return 0;
    return uxQueueMessagesWaiting(supabase_queue);
}