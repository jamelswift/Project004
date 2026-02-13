idf_component_register(
    SRCS "cloud_connector.c" "wifi_manager.c" "led_status.c" "gateway_main.c" "mesh_network_espnow.c" "display_monitor.c" "order_sent_manager.c" "supabase_client.c"
    INCLUDE_DIRS "."
    EMBED_TXTFILES
        "../../certificates/AmazonRootCA1.pem"
        "../../certificates/esp32-relay-01-certificate.pem.crt"
        "../../certificates/esp32-relay-01-private.pem.key"
)
