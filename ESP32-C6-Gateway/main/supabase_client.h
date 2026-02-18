#ifndef SUPABASE_CLIENT_H
#define SUPABASE_CLIENT_H

#include <stdint.h>
#include "secrets.h"



void supabase_post_data(const uint8_t *mac, float temp, float hum, int light, int soil, int bat, int rssi);
void supabase_post_event(const uint8_t *mac, const char *type, const char *message, const char *details);
void supabase_client_init(void);
int supabase_get_queue_waiting_count(void);

#endif // SUPABASE_CLIENT_H