#ifndef ACTUATOR_CONTROL_H
#define ACTUATOR_CONTROL_H

#include <stdbool.h>

// เลือกขา GPIO ที่ต่อกับ Relay หรือ LED
#define ACTUATOR_PIN_1 4    // LED
#define ACTUATOR_PIN_PUMP 5 // Pump

void actuator_init(void);
void actuator_set_state(int pin, bool state);
void actuator_toggle(int pin);

#endif