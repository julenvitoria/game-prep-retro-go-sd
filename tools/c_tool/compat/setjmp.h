/* setjmp / longjmp for a port's tool built as WebAssembly without exception handling (WASI's
 * own setjmp.h needs it). Only for code whose tool path never jumps: Tyrian's ty_render
 * (setjmp is in the game's main loop, which the music renderer does not run). setjmp
 * returns 0, as it does when called; a longjmp would be a bug, so it stops the tool. */
#ifndef GWX_SETJMP_H
#define GWX_SETJMP_H
#include <stdlib.h>
typedef int jmp_buf[1];
#define setjmp(env) ((void)(env), 0)
#define longjmp(env, val) ((void)(env), (void)(val), abort())
#endif
