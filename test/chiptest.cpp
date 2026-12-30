// Test of the sample chip of the sound engine. ROM files are not necessary. GNU AGPL v3, like the folder engine.
// c++ -std=c++17 -O2 -Iengine/src test/chiptest.cpp engine/src/calvin/calvin.cpp -o chiptest && ./chiptest
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>
#include "calvin/calvin.h"

static int failures = 0;
static void ok(const char* name, bool good, const std::string& info = "") {
    printf("%s%s%s\n", good ? "  ok   " : "  FAIL ", name, good || info.empty() ? "" : (" — " + info).c_str());
    failures += !good;
}

constexpr double kPi = 3.14159265358979323846;
// The registers of a voice: 0x00 start, 0x04 end, 0x08 loop (32 bits each), 0x12 rate, 0x16 run
struct Chip {
    k2::Calvin chip;
    int32_t out[k2::Calvin::kVoices]{};
    explicit Chip(const std::vector<int16_t>& ram) : chip({}, ram.data(), ram.size()) {}
    void place(uint32_t voice, uint16_t loop, uint16_t end, uint16_t start) {  // in the order of the K2000 system: the start is last
        const uint32_t at = voice * 32;
        for (auto [reg, value] : {std::pair<uint32_t, uint16_t>{8, loop}, {4, end}, {0, start}}) {
            chip.write(at + reg, 0x200);  // sample RAM
            chip.write(at + reg + 2, value);
        }
    }
    void rate(uint32_t voice, uint16_t value) { chip.write(voice * 32 + 0x12, value); }
    void run(uint32_t voice, uint16_t value) { chip.write(voice * 32 + 0x16, value); }
    void play(int samples) { while (samples--) chip.sample(out); }
};

static void stereo() {
    const std::vector<int16_t> ram(4000, 8000);
    Chip c(ram);
    for (uint32_t v : {0u, 1u}) c.place(v, 0, 3999, 0), c.rate(v, 0x8000);
    c.run(1, 0); c.run(0, 0x21); c.play(1);
    ok("bit 5 of the run register starts the two sides of a stereo sample", c.out[0] > 0 && c.out[1] == c.out[0] && c.out[2] == 0);
    c.run(1, 0); c.play(1);
    ok("each side stops separately", c.out[0] > 0 && c.out[1] == 0);
    c.run(0, 0); c.run(0, 1); c.play(1);
    ok("a mono sample starts one voice", c.out[0] > 0 && c.out[1] == 0);
}

static void portamento() {
    std::vector<int16_t> ram(4000, 8000);
    std::fill(ram.begin() + 2000, ram.end(), int16_t(-4000));
    Chip c(ram);
    for (uint32_t v : {0u, 1u}) c.place(v, 100, 1900, 0), c.rate(v, 0x8000), c.run(v, 1);
    c.play(200);
    const int32_t first = c.out[0];
    ok("the first sample plays", first > 0 && c.out[1] == first);
    c.place(0, 2100, 3900, 2100); c.rate(0, 0x4000); c.play(40);
    ok("a glide continues in the next sample", c.out[0] < 0 && std::abs(c.out[0] + first / 2) < first / 100 && c.out[1] == first);
    c.play(5000);
    ok("it stays in the loop of that sample", c.out[0] < 0 && c.out[1] == first);

    // the pitch of the next sample is correct at once: a sine with 40 words in each cycle, at half speed
    for (int i = 0; i < 2000; ++i) ram[size_t(2000 + i)] = int16_t(std::lround(8000 * std::sin(2 * kPi * i / 40)));
    Chip d(ram);
    d.place(0, 0, 1999, 0); d.rate(0, 0x8000); d.run(0, 1); d.play(100);
    d.place(0, 2000, 3999, 2000); d.rate(0, 0x4000);
    int crossings = 0; int32_t last = 0;
    for (int i = 0; i < 800; ++i) { d.play(1); crossings += last < 0 && d.out[0] >= 0; last = d.out[0]; }
    ok("the next sample has its pitch at once", crossings >= 9 && crossings <= 10, std::to_string(crossings));
}

static void filter() {  // the response that was measured on a K2000 with OS 3.87
    constexpr int words = 4000, rate = 13107;  // 0.4 words for each sample
    const auto level = [&](double u, double heard) {  // u: frequency in the sample, 1 = half the rate of its words. heard: the frequency to measure
        std::vector<int16_t> ram(words);
        for (int i = 0; i < words; ++i) ram[size_t(i)] = int16_t(std::lround(12000 * std::cos(kPi * u * i)));
        Chip c(ram);
        c.place(0, 0, words - 1, 0); c.rate(0, rate); c.run(0, 1);
        double re = 0, im = 0;
        const double f = kPi * heard * rate / 32768;
        for (int i = 0, n = 20000; i < n; ++i) {
            c.play(1);
            const double y = c.out[0] * (1 - std::cos(2 * kPi * (i + .5) / n));
            re += y * std::cos(f * i); im += y * std::sin(f * i);
        }
        return 10 * std::log10(re * re + im * im + 1e-30);
    };
    const double low = level(.01, .01);
    double worst = 0; std::string all;
    for (auto [u, dB] : {std::pair<double, double>{.1, .27}, {.2, .47}, {.3, .27}, {.4, -.2}, {.5, -.4}, {.6, .1}, {.66, .25}, {.74, -.8}, {.82, -3}, {.9, -7.2}, {.98, -13.5}}) {
        const double d = level(u, u) - low;
        worst = std::max(worst, std::abs(d - dB)); all += " " + std::to_string(d);
    }
    ok("the treble of a sample is the treble of a K2000", worst < .4, all);
    ok("there are almost no false tones", level(.05, 1.95) - low < -90 && level(.5, 1.5) - low < -60);
}

int main() {
    stereo(); portamento(); filter();
    printf("%s\n", failures ? (std::to_string(failures) + " failed").c_str() : "All passed.");
    return failures != 0;
}
