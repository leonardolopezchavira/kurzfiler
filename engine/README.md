# Sound engine

This folder contains the source code of the sound engine of KurzFiler. The engine is the K2000 of [K2000 Reborn](https://github.com/rommix0/kurzweil-k2000-reborn), version 1.2.0 (commit c51952d).

- `src` is the `src` folder of K2000 Reborn. We changed only `src/k2/machine.h`, `src/k2/machine.cpp`, the files `fx` and `fx_dsp` in `src/fx`, and the files in `src/calvin`. The changes let KurzFiler put samples directly into the sample memory, and let the K2000 operate without sound while KurzFiler loads objects. During that time, the processor of the effects unit continues to operate. If it stops, it does not receive all the data from the K2000, and the subsequent sounds have an incorrect effect. We did not include the two files of the test format, `harte_format.h` and `harte_format.cpp`.
- The changes in `src/calvin` correct the sample chip. They come from K2VAST. `test/chiptest.cpp` tests them without ROM files.
  - The two sides of a stereo sample play. Before, only the left side played.
  - When a portamento goes to a different key range of the keymap, the voice continues in the sample of that key range. Before, it played an incorrect tone. We compared this with a recording of a K2000 that has OS 3.87.
  - The filter between the words of a sample has the response that was measured on a K2000 with OS 3.87.
- `api.cpp` gives the functions of the engine to JavaScript.
- `build.sh` compiles the engine to `app/k2.wasm`. Install [Emscripten](https://emscripten.org) first.

## License

The **GNU Affero General Public License, version 3**, applies to all the files in this folder and to `app/k2.wasm`. Refer to the [LICENSE](LICENSE) file. The other files of KurzFiler have the GNU General Public License. Section 13 of the two licenses lets you use them together.

This folder does not contain ROM files.
