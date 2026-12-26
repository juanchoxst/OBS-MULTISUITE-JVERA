cmake_minimum_required(VERSION 3.24)

project(iglesia-obs-suite
    VERSION 1.0.0
    DESCRIPTION "JVERA OBS MultiSuite — Suite modular nativa para OBS Studio por Juan Vera (Juda Services)"
    LANGUAGES CXX C
)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Opciones modulares: cada utilidad es un plugin independiente
option(BUILD_MODULE_MULTI_RTMP "Compilar Utilidad 1: JVERA Multi-RTMP" ON)
option(BUILD_MODULE_OVERLAYS "Compilar Utilidad 2: JVERA Overlays & Biblia Studio" ON)
option(BUILD_MODULE_LYRICS "Compilar Utilidad 3: JVERA Letras & Proyección" ON)
option(BUILD_CORE_TESTS "Compilar pruebas nativas C++ de seguridad y core" ON)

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
    # Hardening nativo Windows: /GS (stack cookies), /sdl (runtime security checks), /guard:cf (CFG)
    add_compile_options(/W4 /utf-8 /permissive- /FS /GS /sdl /guard:cf)
    add_compile_definitions(NOMINMAX WIN32_LEAN_AND_MEAN)
    add_link_options(/DYNAMICBASE /HIGHENTROPYVA /NXCOMPAT /GUARD:CF /CETCOMPAT)
else()
    add_compile_options(-Wall -Wextra -fstack-protector-strong)
    add_link_options(-Wl,-z,relro,-z,now -Wl,-z,noexecstack)
endif()

# Nucleo compartido (marca JV, paleta, guardado atomico JSON, migrador snapshots, seguridad HTTP, respaldo total)
add_subdirectory(core)

if(BUILD_MODULE_MULTI_RTMP)
    add_subdirectory(modules/multi-rtmp)
endif()

if(BUILD_MODULE_OVERLAYS)
    add_subdirectory(modules/overlays)
endif()

if(BUILD_MODULE_LYRICS)
    add_subdirectory(modules/lyrics)
endif()

if(BUILD_CORE_TESTS)
    enable_testing()
    add_subdirectory(tests)
endif()
