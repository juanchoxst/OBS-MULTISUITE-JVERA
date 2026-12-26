set(LYRICS_PLUGIN_NAME "jvera-lyrics")

set(LYRICS_SOURCES
    src/plugin-main.cpp
    src/plugin-macros.hpp
    src/lyrics-server.hpp
    src/lyrics-server.cpp
    src/ui/lyrics-dock.hpp
    src/ui/lyrics-dock.cpp
)

add_library(${LYRICS_PLUGIN_NAME} MODULE ${LYRICS_SOURCES})

target_include_directories(${LYRICS_PLUGIN_NAME} PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/src"
)

target_link_libraries(${LYRICS_PLUGIN_NAME} PRIVATE
    jvera::core
    OBS::libobs
    OBS::obs-frontend-api
    Qt6::Core
    Qt6::Gui
    Qt6::Widgets
    Qt6::Network
)

target_compile_definitions(${LYRICS_PLUGIN_NAME} PRIVATE
    JVERA_LYRICS_NAME="${LYRICS_PLUGIN_NAME}"
    JVERA_LYRICS_VERSION="${PROJECT_VERSION}"
    JVERA_GITHUB_REPO="${IGLESIA_GITHUB_REPO}"
)

set_target_properties(${LYRICS_PLUGIN_NAME} PROPERTIES
    PREFIX ""
    OUTPUT_NAME "${LYRICS_PLUGIN_NAME}"
)

if(WIN32)
    install(TARGETS ${LYRICS_PLUGIN_NAME}
        RUNTIME DESTINATION "${LYRICS_PLUGIN_NAME}/bin/64bit"
        LIBRARY DESTINATION "${LYRICS_PLUGIN_NAME}/bin/64bit"
    )
    install(FILES $<TARGET_PDB_FILE:${LYRICS_PLUGIN_NAME}>
        DESTINATION "${LYRICS_PLUGIN_NAME}/bin/64bit"
        OPTIONAL
    )
    install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/data/"
        DESTINATION "${LYRICS_PLUGIN_NAME}/data"
    )
else()
    install(TARGETS ${LYRICS_PLUGIN_NAME}
        LIBRARY DESTINATION "lib/obs-plugins"
    )
    install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/data/"
        DESTINATION "share/obs/obs-plugins/${LYRICS_PLUGIN_NAME}"
    )
endif()
