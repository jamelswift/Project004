idf_component_register(
    SRCS 
        "cloud_connector.c"
        "wifi_manager.c"
        "led_status.c"
        "gateway_main.c"
        "mesh_network_espnow.c"
        "display_monitor.c"
        "order_sent_manager.c"
    INCLUDE_DIRS "."
    EMBED_TXTFILES
        "${CMAKE_CURRENT_LIST_DIR}/../../certificates/AmazonRootCA1.pem"
        "${CMAKE_CURRENT_LIST_DIR}/../../certificates/esp32-relay-01-certificate.pem.crt"
        "${CMAKE_CURRENT_LIST_DIR}/../../certificates/esp32-relay-01-private.pem.key"
)