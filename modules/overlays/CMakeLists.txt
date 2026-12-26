set(OVERLAYS_PLUGIN_NAME "jvera-overlays")

set(OVERLAYS_SOURCES
    src/plugin-main.cpp
    src/plugin-macros.hpp
    src/overlay-server.hpp
    src/overlay-server.cpp
    src/ui/overlays-dock.hpp
    src/ui/overlays-dock.cpp
)

add_library(${OVERLAYS_PLUGIN_NAME} MODULE ${OVERLAYS_SOURCES})

target_include_directories(${OVERLAYS_PLUGIN_NAME} PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/src"
)

target_link_libraries(${OVERLAYS_PLUGIN_NAME} PRIVATE
    jvera::core
    OBS::libobs
    OBS::obs-frontend-api
    Qt6::Core
    Qt6::Gui
    Qt6::Widgets
    Qt6::Network
)

target_compile_definitions(${OVERLAYS_PLUGIN_NAME} PRIVATE
    JVERA_OVERLAYS_NAME="${OVERLAYS_PLUGIN_NAME}"
    JVERA_OVERLAYS_VERSION="${PROJECT_VERSION}"
    JVERA_GITHUB_REPO="${IGLESIA_GITHUB_REPO}"
)

set_target_properties(${OVERLAYS_PLUGIN_NAME} PROPERTIES
    PREFIX ""
    OUTPUT_NAME "${OVERLAYS_PLUGIN_NAME}"
)

if(WIN32)
    install(TARGETS ${OVERLAYS_PLUGIN_NAME}
        RUNTIME DESTINATION "${OVERLAYS_PLUGIN_NAME}/bin/64bit"
        LIBRARY DESTINATION "${OVERLAYS_PLUGIN_NAME}/bin/64bit"
    )
    install(FILES $<TARGET_PDB_FILE:${OVERLAYS_PLUGIN_NAME}>
        DESTINATION "${OVERLAYS_PLUGIN_NAME}/bin/64bit"
        OPTIONAL
    )
    install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/data/"
        DESTINATION "${OVERLAYS_PLUGIN_NAME}/data"
    )
else()
    install(TARGETS ${OVERLAYS_PLUGIN_NAME}
        LIBRARY DESTINATION "lib/obs-plugins"
    )
    install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/data/"
        DESTINATION "share/obs/obs-plugins/${OVERLAYS_PLUGIN_NAME}"
    )
endif()
