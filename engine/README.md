# Sound engine

This folder contains the source code of the sound engine of KurzFiler. The engine is the K2000 of [K2000 Reborn](https://github.com/rommix0/kurzweil-k2000-reborn), version 1.2.0 (commit c51952d).

- `src` is the `src` folder of K2000 Reborn. We changed only `src/k2/machine.h` and `src/k2/machine.cpp`. The changes let KurzFiler put samples directly into the sample memory, and let the K2000 operate without sound while KurzFiler loads objects. We did not include the two files of the test format, `harte_format.h` and `harte_format.cpp`.
- `api.cpp` gives the functions of the engine to JavaScript.
- `build.sh` compiles the engine to `app/k2.wasm`. Install [Emscripten](https://emscripten.org) first.

## License

The **GNU Affero General Public License, version 3**, applies to all the files in this folder and to `app/k2.wasm`. Refer to the [LICENSE](LICENSE) file. The other files of KurzFiler have the GNU General Public License. Section 13 of the two licenses lets you use them together.

This folder does not contain ROM files.
