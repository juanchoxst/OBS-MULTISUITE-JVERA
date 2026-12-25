cmake_minimum_required(VERSION 3.24)

project(iglesia-obs-suite
    VERSION 0.2.2
    DESCRIPTION "Suite modular de plugins para OBS Studio enfocada en iglesias"
    LANGUAGES CXX C
)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Opciones modulares: permite compilar toda la suite o solo los modulos deseados
option(BUILD_MODULE_MULTI_RTMP "Compilar el modulo IglesiaStream Multi-RTMP" ON)
option(BUILD_MODULE_OVERLAYS "Compilar el modulo JVERA Overlays Studio (180 plantillas offline)" ON)

# Permite apuntar a un SDK de OBS descargado/generado localmente (scripts/setup-obs-sdk.ps1)
# o usar find_package(libobs) estandar de obs-plugintemplate / obs-studio.
set(OBS_SDK_DIR "" CACHE PATH "Directorio opcional del SDK de OBS (con include/ y lib/)")

list(APPEND CMAKE_MODULE_PATH "${CMAKE_CURRENT_SOURCE_DIR}/cmake")
include(FindObsSdk)

# Repositorio de GitHub usado por el notificador integrado de actualizaciones (owner/repo)
set(IGLESIA_GITHUB_REPO "juanchoxst/OBS-MULTISUITE-JVERA" CACHE STRING "Repositorio GitHub para comprobar actualizaciones")

# Qt6 requerido para los paneles (Docks), asistentes visuales y comprobacion de actualizaciones
find_package(Qt6 REQUIRED COMPONENTS Core Gui Widgets Network)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)
set(CMAKE_AUTOUIC ON)

if(MSVC)
    add_compile_options(/W4 /utf-8 /permissive- /FS)
    add_compile_definitions(_CRT_SECURE_NO_WARNINGS NOMINMAX WIN32_LEAN_AND_MEAN)
else()
    add_compile_options(-Wall -Wextra)
endif()

if(BUILD_MODULE_MULTI_RTMP)
    add_subdirectory(modules/multi-rtmp)
endif()

if(BUILD_MODULE_OVERLAYS)
    add_subdirectory(modules/overlays)
endif()
