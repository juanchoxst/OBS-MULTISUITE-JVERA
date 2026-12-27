set(PLUGIN_NAME "iglesia-multi-rtmp")

set(PLUGIN_SOURCES
    src/plugin-main.cpp
    src/portrait.hpp
    src/remote.cpp
    src/remote.hpp
    src/remote.qrc
    src/plugin-macros.hpp
    src/platform-presets.hpp
    src/stream-config.hpp
    src/stream-config.cpp
    src/stream-target.hpp
    src/stream-target.cpp
    src/stream-manager.hpp
    src/stream-manager.cpp
    src/update-checker.hpp
    src/update-checker.cpp
    src/ui/theme-styles.hpp
    src/ui/sparkline-widget.hpp
    src/ui/sparkline-widget.cpp
    src/ui/stream-card-widget.hpp
    src/ui/stream-card-widget.cpp
    src/ui/target-wizard-dialog.hpp
    src/ui/target-wizard-dialog.cpp
    src/ui/info-guide-dialog.hpp
    src/ui/info-guide-dialog.cpp
    src/ui/multi-rtmp-dock.hpp
    src/ui/multi-rtmp-dock.cpp
)

add_library(${PLUGIN_NAME} MODULE ${PLUGIN_SOURCES})

target_include_directories(${PLUGIN_NAME} PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/src"
)

target_link_libraries(${PLUGIN_NAME} PRIVATE
    jvera::core
    OBS::libobs
    OBS::obs-frontend-api
    Qt6::Core
    Qt6::Gui
    Qt6::Widgets
    Qt6::Network
)

target_compile_definitions(${PLUGIN_NAME} PRIVATE
    IGLESIA_PLUGIN_NAME="${PLUGIN_NAME}"
    IGLESIA_PLUGIN_VERSION="${PROJECT_VERSION}"
    IGLESIA_GITHUB_REPO="${IGLESIA_GITHUB_REPO}"
)

# Sin prefijo "lib" en Windows (iglesia-multi-rtmp.dll)
set_target_properties(${PLUGIN_NAME} PROPERTIES
    PREFIX ""
    OUTPUT_NAME "${PLUGIN_NAME}"
)

if(WIN32)
    target_link_libraries(${PLUGIN_NAME} PRIVATE crypt32)
    install(TARGETS ${PLUGIN_NAME}
        RUNTIME DESTINATION "${PLUGIN_NAME}/bin/64bit"
        LIBRARY DESTINATION "${PLUGIN_NAME}/bin/64bit"
    )
    install(FILES $<TARGET_PDB_FILE:${PLUGIN_NAME}>
        DESTINATION "${PLUGIN_NAME}/bin/64bit"
        OPTIONAL
    )
    install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/data/"
        DESTINATION "${PLUGIN_NAME}/data"
    )
else()
    install(TARGETS ${PLUGIN_NAME}
        LIBRARY DESTINATION "lib/obs-plugins"
    )
    install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/data/"
        DESTINATION "share/obs/obs-plugins/${PLUGIN_NAME}"
    )
endif()
