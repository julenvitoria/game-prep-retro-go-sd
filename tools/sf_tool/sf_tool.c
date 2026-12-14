/*
 * sf_tool: what gmrunner's pack.py asks of soundfile (Python's libsndfile binding), as a
 * command-line program, so the page can give gmr_prep.py a `soundfile` module that runs this
 * as WebAssembly (games/gmr/web/soundfile.py). Same libsndfile (1.2.2), libvorbis (1.3.7) and
 * libogg (1.3.5) as PyPI's soundfile 0.14 wheels, called the way soundfile calls them:
 * SFC_SET_CLIPPING on open, the compression level after it, the seeks around each read and
 * write.
 *
 *   sf_tool info IN                         -> "frames samplerate channels format seekable"
 *   sf_tool read IN OUT                     all frames as int16 (sf_readf_short) to OUT
 *   sf_tool write IN OUT RATE CHANNELS LEVEL BLOCK
 *                                           IN: float32 frames, written BLOCK frames per call
 *                                           (sf_writef_float) to OUT as Ogg Vorbis at LEVEL
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sndfile.h>

static int fail(const char *what, SNDFILE *f)
{
    fprintf(stderr, "sf_tool: %s: %s\n", what, sf_strerror(f));
    return 1;
}

static SNDFILE *open_read(const char *path, SF_INFO *info)
{
    memset(info, 0, sizeof *info);
    SNDFILE *f = sf_open(path, SFM_READ, info);
    if (f) sf_command(f, SFC_SET_CLIPPING, NULL, SF_TRUE);
    return f;
}

static int cmd_info(const char *in)
{
    SF_INFO info;
    SNDFILE *f = open_read(in, &info);
    if (!f) return fail(in, NULL);
    printf("%lld %d %d %d %d\n", (long long)info.frames, info.samplerate, info.channels,
           info.format, info.seekable);
    sf_close(f);
    return 0;
}

static int cmd_read(const char *in, const char *out)
{
    SF_INFO info;
    SNDFILE *f = open_read(in, &info);
    if (!f) return fail(in, NULL);
    sf_count_t frames = info.frames;
    if (info.seekable) frames = info.frames - sf_seek(f, 0, SEEK_CUR);
    short *buf = malloc((size_t)(frames > 0 ? frames : 1) * info.channels * sizeof(short));
    if (!buf) { fprintf(stderr, "sf_tool: out of memory\n"); return 1; }
    sf_count_t cur = info.seekable ? sf_seek(f, 0, SEEK_CUR) : 0;
    sf_count_t got = sf_readf_short(f, buf, frames);
    if (sf_error(f)) return fail("read", f);
    if (info.seekable) sf_seek(f, cur + got, SEEK_SET);
    FILE *o = fopen(out, "wb");
    if (!o || fwrite(buf, sizeof(short) * info.channels, (size_t)got, o) != (size_t)got) {
        fprintf(stderr, "sf_tool: %s: cannot write\n", out);
        return 1;
    }
    fclose(o);
    printf("%lld %d %d\n", (long long)got, info.samplerate, info.channels);
    sf_close(f);
    free(buf);
    return 0;
}

static int cmd_write(const char *in, const char *out, int rate, int channels, double level, long block)
{
    FILE *i = fopen(in, "rb");
    if (!i) { fprintf(stderr, "sf_tool: %s: cannot open\n", in); return 1; }
    fseek(i, 0, SEEK_END);
    long n = ftell(i) / (long)(sizeof(float) * channels);
    fseek(i, 0, SEEK_SET);
    float *buf = malloc((size_t)(n > 0 ? n : 1) * channels * sizeof(float));
    if (!buf || fread(buf, sizeof(float) * channels, (size_t)n, i) != (size_t)n) {
        fprintf(stderr, "sf_tool: %s: cannot read\n", in);
        return 1;
    }
    fclose(i);
    SF_INFO info = { 0 };
    info.samplerate = rate;
    info.channels = channels;
    info.format = SF_FORMAT_OGG | SF_FORMAT_VORBIS;
    SNDFILE *f = sf_open(out, SFM_WRITE, &info);
    if (!f) return fail(out, NULL);
    sf_command(f, SFC_SET_CLIPPING, NULL, SF_TRUE);
    if (level >= 0 && sf_command(f, SFC_SET_COMPRESSION_LEVEL, &level, sizeof level) != SF_TRUE)
        return fail("compression level", f);
    for (long p = 0; p < n; p += block) {
        long len = n - p < block ? n - p : block;
        sf_count_t cur = info.seekable ? sf_seek(f, 0, SEEK_CUR) : 0;
        sf_count_t w = sf_writef_float(f, buf + p * channels, len);
        if (sf_error(f)) return fail("write", f);
        if (info.seekable) {
            sf_seek(f, cur + w, SEEK_SET);
            cur = sf_seek(f, 0, SEEK_CUR);
            sf_seek(f, 0, SEEK_END);
            sf_seek(f, cur, SEEK_SET);
        }
    }
    if (sf_close(f)) return fail("close", NULL);
    free(buf);
    return 0;
}

int main(int argc, char **argv)
{
    if (argc == 3 && !strcmp(argv[1], "info")) return cmd_info(argv[2]);
    if (argc == 4 && !strcmp(argv[1], "read")) return cmd_read(argv[2], argv[3]);
    if (argc == 8 && !strcmp(argv[1], "write"))
        return cmd_write(argv[2], argv[3], atoi(argv[4]), atoi(argv[5]), atof(argv[6]), atol(argv[7]));
    if (argc == 2 && !strcmp(argv[1], "version")) { puts(sf_version_string()); return 0; }
    fprintf(stderr, "usage: sf_tool info IN | read IN OUT | write IN OUT RATE CHANNELS LEVEL BLOCK | version\n");
    return 2;
}
