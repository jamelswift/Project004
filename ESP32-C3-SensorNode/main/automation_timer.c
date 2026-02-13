#include "automation_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "actuator_control.h"
#include <string.h>

static const char *TAG = "AUTO_TIMER";

typedef struct {
    uint8_t pin;           // GPIO pin to control
    uint32_t delay_sec;    // Delay before activation (seconds)
    uint32_t duration_sec; // Active duration (seconds)
    bool active;           // Is timer active?
} timer_slot_t;

static timer_slot_t s_timers[2]; // Supporting 2 pins (4 and 5)

// Forward declaration of report function (will be in mesh_network_espnow)
extern void sensor_node_report_completion(uint8_t pin, bool state);

static void timer_task(void *pvParameters)
{
    while (1) {
        for (int i = 0; i < 2; i++) {
            if (!s_timers[i].active) continue;

            if (s_timers[i].delay_sec > 0) { // Delay phase
                s_timers[i].delay_sec--;
                if (s_timers[i].delay_sec == 0) { // Time to start
                    ESP_LOGI(TAG, "⏰ Delay finished for Pin %d. Turning ON.", s_timers[i].pin);
                    actuator_set_state(s_timers[i].pin, true);
                    
                    // Report to system
                    sensor_node_report_completion(s_timers[i].pin, true);

                    // If no duration set, keep it ON and finish timer
                    if (s_timers[i].duration_sec == 0) {
                        s_timers[i].active = false;
                    }
                }
            } else if (s_timers[i].duration_sec > 0) { // Active phase
                s_timers[i].duration_sec--;
                if (s_timers[i].duration_sec == 0) { // Time to stop
                    ESP_LOGI(TAG, "⏰ Duration finished for Pin %d. Turning OFF.", s_timers[i].pin);
                    actuator_set_state(s_timers[i].pin, false);
                    s_timers[i].active = false;
                    // Report to system
                    sensor_node_report_completion(s_timers[i].pin, false);
                }
            }
        }
        vTaskDelay(pdMS_TO_TICKS(1000)); // Check every 1 second
    }
}

void automation_timer_init(void)
{
    memset(s_timers, 0, sizeof(s_timers));
    s_timers[0].pin = ACTUATOR_PIN_1;    // Slot 0 for LED/Relay
    s_timers[1].pin = ACTUATOR_PIN_PUMP; // Slot 1 for Pump
    
    xTaskCreate(timer_task, "timer_task", 2048, NULL, 5, NULL);
    ESP_LOGI(TAG, "✅ Automation Timer Initialized");
}

void automation_timer_set(control_cmd_t *cmd)
{
    int index = (cmd->target_pin == ACTUATOR_PIN_PUMP) ? 1 : 0;
    
    s_timers[index].delay_sec = cmd->delay;
    s_timers[index].duration_sec = cmd->duration;
    s_timers[index].active = true;

    ESP_LOGI(TAG, "🕒 Timer Set for Pin %d: Delay %lu s, Duration %lu s",
             cmd->target_pin, cmd->delay, cmd->duration);
    
    if (cmd->delay == 0) { // If no delay, turn on immediately
        actuator_set_state(cmd->target_pin, true);
        
        // Report immediately
        sensor_node_report_completion(cmd->target_pin, true);

        if (cmd->duration == 0) { // If no duration (always on)
            s_timers[index].active = false; // Stop timer tracking
        }
    }
}

void automation_timer_cancel(int pin)
{
    int index = (pin == ACTUATOR_PIN_PUMP) ? 1 : 0;
    s_timers[index].active = false;
    ESP_LOGI(TAG, "🚫 Timer Cancelled for Pin %d", pin);
}

bool automation_timer_is_active(int pin)
{
    int index = (pin == ACTUATOR_PIN_PUMP) ? 1 : 0;
    return s_timers[index].active;
}
