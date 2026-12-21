/* WASI has no processes and no temporary files: os.execute, os.tmpname and io.tmpfile fail. */
#include <stddef.h>
#include <stdio.h>
int system(const char *command) { (void)command; return -1; }
char *tmpnam(char *s) { (void)s; return NULL; }
FILE *tmpfile(void) { return NULL; }
