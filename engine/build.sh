#!/bin/sh
# Compiles the sound engine to app/k2.wasm. It needs Emscripten (em++ in the path).
set -e
cd "$(dirname "$0")"
em++ -std=c++17 -O3 -msimd128 -ffp-contract=off -flto -Isrc api.cpp src/m68k/*.cpp src/hobbes/*.cpp src/calvin/*.cpp src/fx/*.cpp src/k2/*.cpp src/app/*.cpp \
  -sSTANDALONE_WASM --no-entry -sINITIAL_MEMORY=256MB -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=1GB -sSTACK_SIZE=1MB -o ../app/k2.wasm
