/* lua.wasm's command line: Lua 5.3.6 (the Lua lupa's lua53 module is) running one script.
 *
 *   lua SCRIPT [ARG ...]   -> runs SCRIPT with the standard libraries, ARGs in `arg`
 *                            (arg[1]...); exit 0, or Lua's error message on stderr and 1
 *
 * The page's lupa module (lupa.py, beside it) writes the script: the calls a tool made on
 * its LuaRuntime, played in one run, the values passed in and out through files. */
#include <stdio.h>
#include "lua.h"
#include "lualib.h"
#include "lauxlib.h"

static int traceback(lua_State *L) {
	luaL_traceback(L, L, lua_tostring(L, 1), 1);
	return 1;
}

int main(int argc, char **argv) {
	if (argc < 2) { fprintf(stderr, "usage: lua SCRIPT [ARG ...]\n"); return 2; }
	lua_State *L = luaL_newstate();
	luaL_openlibs(L);
	lua_createtable(L, argc, 0);
	for (int i = 1; i < argc; i++) { lua_pushstring(L, argv[i]); lua_rawseti(L, -2, i - 1); }
	lua_setglobal(L, "arg");
	lua_pushcfunction(L, traceback);
	if (luaL_loadfile(L, argv[1]) != LUA_OK || lua_pcall(L, 0, 0, -2) != LUA_OK) {
		fprintf(stderr, "%s\n", lua_tostring(L, -1));
		lua_close(L);
		return 1;
	}
	lua_close(L);
	return 0;
}
