#ifndef SUPABASE_CLIENT_H
#define SUPABASE_CLIENT_H

#include <stdint.h>

#define SUPABASE_URL "https://avbimpgodezdjmmjiqod.supabase.co/rest/v1/sensor_logs"
#define SUPABASE_KEY "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF2YmltcGdvZGV6ZGptbWppcW9kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0NzEyODgsImV4cCI6MjA4MjA0NzI4OH0.EHDML5mRYXIW3sr3Yqgva2a0vJS4ychp2xUpvF-AcEI"
#define DEVICE_SECRET "my-secure-iot-token-2026"



void supabase_post_data(const uint8_t *mac, float temp, float hum, int light, int soil, int bat, int rssi);
void supabase_post_event(const uint8_t *mac, const char *type, const char *message, const char *details);
void supabase_client_init(void);
int supabase_get_queue_waiting_count(void);

#endif // SUPABASE_CLIENT_H