#ifndef AUTOMATION_TIMER_H
#define AUTOMATION_TIMER_H

#include "shared_definitions.h"
#include <stdbool.h>

/**
 * @brief Initialize Automation Timer system and task
 */
void automation_timer_init(void);

/**
 * @brief Set timer for a specific Pin
 * 
 * @param cmd Control command structure containing Pin, Delay, and Duration
 */
void automation_timer_set(control_cmd_t *cmd);

/**
 * @brief Cancel active timer for a specific Pin
 * 
 * @param pin GPIO pin to cancel timer for
 */
void automation_timer_cancel(int pin);

/**
 * @brief Check if a timer is active for a specific Pin
 */
bool automation_timer_is_active(int pin);

#endif // AUTOMATION_TIMER_H
