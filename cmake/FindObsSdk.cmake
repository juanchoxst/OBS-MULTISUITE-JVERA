# Resuelve OBS::libobs y OBS::obs-frontend-api de forma compatible tanto con:
# 1) Un SDK preparado por scripts/setup-obs-sdk.ps1 (OBS_SDK_DIR)
# 2) Una instalacion/compilacion estandar de obs-studio (find_package(libobs))

if(OBS_SDK_DIR AND EXISTS "${OBS_SDK_DIR}/include/libobs/obs-module.h")
    message(STATUS "[IglesiaSuite] Usando OBS_SDK_DIR: ${OBS_SDK_DIR}")

    if(NOT TARGET OBS::libobs)
        add_library(OBS::libobs UNKNOWN IMPORTED)
        find_library(OBS_LIB_FILE
            NAMES obs libobs
            PATHS "${OBS_SDK_DIR}/lib" "${OBS_SDK_DIR}/lib/64bit"
            NO_DEFAULT_PATH
            REQUIRED
        )
        set_target_properties(OBS::libobs PROPERTIES
            IMPORTED_LOCATION "${OBS_LIB_FILE}"
            INTERFACE_INCLUDE_DIRECTORIES "${OBS_SDK_DIR}/include/libobs;${OBS_SDK_DIR}/include"
        )
    endif()

    if(NOT TARGET OBS::obs-frontend-api)
        add_library(OBS::obs-frontend-api UNKNOWN IMPORTED)
        find_library(OBS_FRONTEND_LIB_FILE
            NAMES obs-frontend-api libobs-frontend-api
            PATHS "${OBS_SDK_DIR}/lib" "${OBS_SDK_DIR}/lib/64bit"
            NO_DEFAULT_PATH
            REQUIRED
        )
        set_target_properties(OBS::obs-frontend-api PROPERTIES
            IMPORTED_LOCATION "${OBS_FRONTEND_LIB_FILE}"
            INTERFACE_INCLUDE_DIRECTORIES "${OBS_SDK_DIR}/include/frontend-api;${OBS_SDK_DIR}/include"
        )
    endif()
else()
    find_package(libobs REQUIRED)
    find_package(obs-frontend-api QUIET)
    if(NOT TARGET OBS::obs-frontend-api)
        find_package(libobs-frontend-api QUIET)
        if(TARGET libobs-frontend-api AND NOT TARGET OBS::obs-frontend-api)
            add_library(OBS::obs-frontend-api ALIAS libobs-frontend-api)
        endif()
    endif()
    if(TARGET libobs AND NOT TARGET OBS::libobs)
        add_library(OBS::libobs ALIAS libobs)
    endif()
endif()
