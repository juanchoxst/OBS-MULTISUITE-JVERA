add_library(jvera-core INTERFACE)
add_library(jvera::core ALIAS jvera-core)

target_include_directories(jvera-core INTERFACE
    "${CMAKE_CURRENT_SOURCE_DIR}/include"
)

target_link_libraries(jvera-core INTERFACE
    OBS::libobs
    Qt6::Core
    Qt6::Gui
    Qt6::Widgets
    Qt6::Network
)

if(WIN32)
    target_link_libraries(jvera-core INTERFACE crypt32 bcrypt)
endif()
