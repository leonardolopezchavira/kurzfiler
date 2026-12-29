// The engine of K2000 Reborn behind plain C functions, for the sound engine of KurzFiler. AGPLv3, like the engine.
#include <cstdlib>
#include <cstring>
#include "app/engine.h"
#include "app/rom_id.h"
using namespace k2; using namespace k2::app;
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define API extern "C"
#endif
static Roms roms; static std::unique_ptr<Engine> engine; static std::string text; static float audio[2][4096]; static std::vector<uint8_t> state; static std::vector<uint8_t> out_;
API void* k2_alloc(size_t n) { return std::malloc(n); }
API void k2_free(void* p) { std::free(p); }
API const char* k2_text() { return text.c_str(); }
// only finds the name of a ROM
API void k2_name(const uint8_t* d, size_t n) {
    std::vector<uint8_t> v(d, d + n); const char* name = romName(v); while (!name && halveDump(v)) name = romName(v);
    text = name ? name : "?";
}
// set: the setup ROM to use
static const char* const kSetups[] = {"3.87C-1.2TS", "3.87C-6.0", "3.87C-1.0", "3.87C-VX"};
API int k2_rom(const uint8_t* d, size_t n, int set) {
    std::vector<uint8_t> v(d, d + n); const char* name = romName(v); while (!name && halveDump(v)) name = romName(v);
    if (!name) { text = "?"; return 0; } text = name;
    auto* slot = romSlot(roms, name, kSetups[set]); if (!slot) return 0; *slot = std::move(v); return 1;
}
API int k2_factory() { text.clear(); state = Engine::factoryRam(roms, text); return int(state.size()); }
API uint8_t* k2_state() { return state.data(); }
API int k2_start(const uint8_t* ram, size_t n, double rate) { text.clear(); engine = Engine::create(roms, {ram, ram + n}, {}, text); if (!engine) return 0; engine->prepare(rate); engine->setVolume(.8f, 1); return 1; }
API int k2_midi(const uint8_t* d, int n) { return engine->midi(d, n); }
API uint32_t k2_waiting() { return engine->machine().midiWaiting(); }
API void k2_gap(int clocks) { engine->machine().midiGap = uint64_t(clocks); }
API void k2_run(int us) { engine->machine().run(uint64_t(us) * 16); }
// big-endian words from a file, straight to the sample memory
API int k2_put(size_t at, const uint8_t* d, size_t words) { int16_t* p = engine->machine().sampleRoom(at, words); if (!p) return 0; for (size_t i = 0; i < words; ++i) p[i] = int16_t(d[2 * i] << 8 | d[2 * i + 1]); return 1; }
API int k2_sent(uint8_t* to, int most) { int n = 0; uint8_t b; while (n < most && engine->machine().midiOut(b)) to[n++] = b; return n; }
API float* k2_audio(int side) { return audio[side]; }
API void k2_render(int frames) { float* o[10] = {audio[0], audio[1]}; engine->render(o, frames); engine->midiOut([](int, const uint8_t* d, int n) { if (out_.size() < 1000000) out_.insert(out_.end(), d, d + n); }); }
API const char* k2_screen() { text = engine->machine().screen(); return text.c_str(); }
// the panel and the keyboard of the K2000. code: engine/src/k2/buttons.h; velocity 0: the key goes up
API void k2_button(int code, int down) { engine->machine().scanner.button(uint8_t(code), down != 0); }
API void k2_key(int note, int velocity) { engine->machine().scanner.key(uint8_t(note), uint8_t(velocity)); }
// a wheel or pedal of the K2000: number in Control of engine/src/k2/scanner.h
API void k2_control(int which, int value) { if (which >= 0 && which < kControls) engine->machine().scanner.control(Control(which), value); }
API void k2_quiet(int on) { engine->machine().quiet = on != 0; }
// the K2000 as it was at start, without what was loaded. The machine starts again; this takes 2 s of its time.
API int k2_reset(const uint8_t* ram, size_t n) {
    Machine& m = engine->machine(); if (!m.setRam({ram, ram + n}) || !m.setSamples({})) return 0;
    m.powerOn(); m.quiet = true; bool good = false;
    for (int i = 0; i < 100 && !good; ++i) { m.run(100 * 16000); good = m.screen().find("ProgramMode") != std::string::npos; }
    m.run(500 * 16000); m.quiet = false; uint8_t b; while (m.midiOut(b)) {} return good;
}
