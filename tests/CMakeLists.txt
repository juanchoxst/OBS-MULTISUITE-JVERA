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
