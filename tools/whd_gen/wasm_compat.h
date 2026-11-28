// whd_gen for WebAssembly (WASI), compiled unchanged with this header forced in (-include,
// tools/whd_gen/build.sh).
// WASI's C++ library has no exceptions, and whd_gen only uses them to report an error and
// leave: main() catches std::exception, prints what() to stderr and returns -1. Here a
// `throw` does exactly that on the spot, `try` is a plain block and `catch` never runs.
// glibc's <sys/cdefs.h> helpers, which whddata.h uses and WASI's libc does not have
#ifndef __STRING
#define __STRING(x) #x
#endif
#ifndef __CONCAT
#define __CONCAT(x, y) x##y
#endif

// __builtin_clz(0) is undefined, and whd_gen does reach it (e.g. a code-length range of 0).
// x86 compiles clz as BSR, which leaves its register unchanged for 0: gcc's code then
// yields 31 (31 ^ 0), while wasm's i32.clz gives 32. Do what the native build does, or
// the .whd differs (encoding choices) and an assert in convert_flats fires.
static inline int whd_clz_x86(unsigned x) { return x ? __builtin_clz(x) : 31; }
#define __builtin_clz(x) whd_clz_x86(x)

#ifdef __cplusplus
#include <algorithm>
#include <array>
#include <cassert>
#include <cctype>
#include <cmath>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <iostream>
#include <limits>
#include <map>
#include <memory>
#include <ostream>
#include <queue>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

// std::priority_queue as GCC's libstdc++ has it. whd_gen builds Huffman codes with one, and
// counts often tie: libc++ breaks the ties another way, which gives codes just as short but
// different, and so another .whd. These are libstdc++'s push_heap / pop_heap steps, so the
// order is the native build's.
namespace std {
template <class T, class C = vector<T>, class Cmp = less<typename C::value_type>>
class gnu_priority_queue {
    C c; Cmp comp;
    void sift_up(size_t hole, size_t top, T value) {
        size_t parent = (hole - 1) / 2;
        while (hole > top && comp(c[parent], value)) { c[hole] = std::move(c[parent]); hole = parent; parent = (hole - 1) / 2; }
        c[hole] = std::move(value);
    }
    void adjust(size_t hole, size_t len, T value) {
        const size_t top = hole;
        size_t second = hole;
        while (len > 2 && second < (len - 1) / 2) {
            second = 2 * (second + 1);
            if (comp(c[second], c[second - 1])) second--;
            c[hole] = std::move(c[second]);
            hole = second;
        }
        if ((len & 1) == 0 && second == (len - 2) / 2) {
            second = 2 * (second + 1);
            c[hole] = std::move(c[second - 1]);
            hole = second - 1;
        }
        sift_up(hole, top, std::move(value));
    }
public:
    bool empty() const { return c.empty(); }
    size_t size() const { return c.size(); }
    const T &top() const { return c.front(); }
    void push(const T &v) { c.push_back(v); sift_up(c.size() - 1, 0, c.back()); }
    void push(T &&v) { c.push_back(std::move(v)); T x = std::move(c.back()); sift_up(c.size() - 1, 0, std::move(x)); }
    void pop() {
        size_t len = c.size();
        if (len > 1) {
            T value = std::move(c[len - 1]);
            c[len - 1] = std::move(c[0]);
            adjust(0, len - 1, std::move(value));
        }
        c.pop_back();
    }
};
}
#define priority_queue gnu_priority_queue

struct WasmThrow {
    template <class E> [[noreturn]] void operator<<(const E &e) const {
        std::cerr << e.what();
        std::cerr.flush();
        std::exit(255);                 // (main's `return -1`)
    }
};
#define throw WasmThrow() <<
#define try if (true)
#define catch(decl) else for (decl = *static_cast<std::exception *>(nullptr); false;)
#endif
