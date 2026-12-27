add_executable(jvera-core-tests
    core-security-tests.cpp
)

target_include_directories(jvera-core-tests PRIVATE
    "${CMAKE_SOURCE_DIR}/core/include"
)

target_link_libraries(jvera-core-tests PRIVATE
    Qt6::Core
    Qt6::Network
)

if(WIN32)
    target_link_libraries(jvera-core-tests PRIVATE crypt32 bcrypt)
endif()

add_test(NAME jvera-core-security-tests COMMAND jvera-core-tests)

# Manual loopback test. Requires the OBS runtime, D3D11 and FFmpeg.
if(WIN32 AND BUILD_MODULE_MULTI_RTMP)
    set(rtmp_src "${CMAKE_SOURCE_DIR}/modules/multi-rtmp/src")
    add_executable(jvera-rtmp-loopback EXCLUDE_FROM_ALL
        rtmp-loopback.cpp "${rtmp_src}/stream-config.cpp" "${rtmp_src}/remote.cpp" "${rtmp_src}/remote.qrc"
        "${rtmp_src}/stream-target.cpp" "${rtmp_src}/stream-target.hpp")
    target_include_directories(jvera-rtmp-loopback PRIVATE "${rtmp_src}")
    target_link_libraries(jvera-rtmp-loopback PRIVATE jvera::core Qt6::Gui OBS::libobs OBS::obs-frontend-api)
endif()
