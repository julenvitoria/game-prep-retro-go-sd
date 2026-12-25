/* sndfile.wasm's command line: what Python's `soundfile` asks libsndfile for when gmrunner's
 * pack.py calls it, made the same calls in the same order (soundfile 0.13 / 0.14).
 *
 *   sndfile info  IN             -> stdout "samplerate channels frames seekable"
 *                                   (soundfile.info(BytesIO))
 *   sndfile read  IN OUT.raw     -> OUT: the int16 samples, interleaved, as
 *                                   soundfile.read(BytesIO, dtype="int16") reads them; but
 *                                   a Vorbis sample past full scale is clipped (see below)
 *   sndfile readf IN OUT.f32     -> OUT: the float32 samples, interleaved and not clipped,
 *                                   as soundfile.read(BytesIO, dtype="float32") reads them
 *   sndfile write IN.f32 OUT RATE CHANNELS FORMAT LEVEL
 *                                -> OUT: IN's float32 frames (interleaved) written as
 *                                   SoundFile(OUT, "w", RATE, CHANNELS, format=..,
 *                                   subtype=.., compression_level=LEVEL) does, 65536
 *                                   frames a call (FORMAT: libsndfile's format number)
 *
 * IN is read whole and opened with sf_open_virtual over memory, as soundfile opens a BytesIO;
 * OUT of write is a file (sf_open), as pack.py names one. Exit 0 on success; else libsndfile's
 * message on stderr and exit 1. */
#include <math.h>
#include <sndfile.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { unsigned char *d; sf_count_t n, at; } Mem;

static sf_count_t m_len(void *u) { return ((Mem *)u)->n; }
static sf_count_t m_seek(sf_count_t off, int whence, void *u) {
	Mem *m = u;
	sf_count_t to = whence == SEEK_SET ? off : whence == SEEK_CUR ? m->at + off : m->n + off;
	m->at = to < 0 ? 0 : to;
	return m->at;
}
static sf_count_t m_read(void *p, sf_count_t count, void *u) {
	Mem *m = u;
	sf_count_t left = m->n - m->at;
	if (count > left) count = left < 0 ? 0 : left;
	memcpy(p, m->d + m->at, (size_t)count);
	m->at += count;
	return count;
}
static sf_count_t m_write(const void *p, sf_count_t count, void *u) { (void)p; (void)count; (void)u; return 0; }
static sf_count_t m_tell(void *u) { return ((Mem *)u)->at; }

static int load(const char *path, Mem *m) {
	FILE *f = fopen(path, "rb");
	if (!f) { fprintf(stderr, "%s: cannot open\n", path); return 0; }
	fseek(f, 0, SEEK_END);
	long n = ftell(f);
	fseek(f, 0, SEEK_SET);
	m->d = malloc(n ? n : 1);
	m->n = fread(m->d, 1, n, f);
	m->at = 0;
	fclose(f);
	return 1;
}

/* soundfile.SoundFile(BytesIO) in "r": sf_open_virtual, then SFC_SET_CLIPPING on */
static SNDFILE *open_read(const char *path, Mem *m, SF_INFO *info) {
	static SF_VIRTUAL_IO vio = { m_len, m_seek, m_read, m_write, m_tell };
	if (!load(path, m)) return NULL;
	memset(info, 0, sizeof *info);
	SNDFILE *f = sf_open_virtual(&vio, SFM_READ, info, m);
	if (!f) { fprintf(stderr, "%s\n", sf_strerror(NULL)); return NULL; }
	sf_command(f, SFC_SET_CLIPPING, NULL, SF_TRUE);
	return f;
}

/* sf_readf_short of a Vorbis file, with the samples past full scale clipped. libsndfile 1.2.2
 * makes them with lrintf(x * 32767) into a short, SFC_SET_CLIPPING or not, so a loud sample
 * changes its sign: a click. The rest are the same numbers. */
static sf_count_t read_vorbis(SNDFILE *f, short *out, sf_count_t frames, int channels) {
	enum { BLOCK = 4096 };
	float *buf = malloc((size_t)BLOCK * channels * sizeof(float));
	sf_count_t done = 0;
	if (!buf) return 0;
	while (done < frames) {
		sf_count_t n = sf_readf_float(f, buf, frames - done < BLOCK ? frames - done : BLOCK);
		if (n <= 0) break;
		for (sf_count_t i = 0; i < n * channels; i++) {
			float x = buf[i] * 32767.0f;
			*out++ = x >= 32767.0f ? 32767 : x <= -32768.0f ? -32768 : (short)lrintf(x);
		}
		done += n;
	}
	free(buf);
	return done;
}

int main(int argc, char **argv) {
	if (argc >= 3 && !strcmp(argv[1], "info")) {
		Mem m; SF_INFO info;
		SNDFILE *f = open_read(argv[2], &m, &info);
		if (!f) return 1;
		printf("%d %d %lld %d\n", info.samplerate, info.channels, (long long)info.frames, info.seekable);
		sf_close(f);
		return 0;
	}
	if (argc >= 4 && (!strcmp(argv[1], "read") || !strcmp(argv[1], "readf"))) {
		int as_float = !strcmp(argv[1], "readf");
		Mem m; SF_INFO info;
		SNDFILE *f = open_read(argv[2], &m, &info);
		if (!f) return 1;
		/* soundfile.read(): _prepare_read (seek to 0 when seekable), _check_frames (what
		 * is left after tell()), then one sf_readf_short (or _float) of that many
		 * frames */
		sf_count_t frames = info.frames;
		if (info.seekable) {
			sf_seek(f, 0, SEEK_SET);
			sf_count_t left = info.frames - sf_seek(f, 0, SEEK_CUR);
			if (frames > left) frames = left;
		}
		if (frames < 0) frames = 0;
		size_t size = as_float ? sizeof(float) : sizeof(short);
		void *buf = malloc((size_t)(frames * info.channels + 1) * size);
		if (!buf) { fprintf(stderr, "out of memory\n"); return 1; }
		sf_count_t got = as_float ? sf_readf_float(f, buf, frames)
			: (info.format & SF_FORMAT_SUBMASK) == SF_FORMAT_VORBIS ? read_vorbis(f, buf, frames, info.channels)
			: sf_readf_short(f, buf, frames);
		sf_close(f);
		FILE *o = fopen(argv[3], "wb");
		if (!o) { fprintf(stderr, "%s: cannot write\n", argv[3]); return 1; }
		fwrite(buf, size * info.channels, (size_t)got, o);
		fclose(o);
		printf("%d %d %lld\n", info.samplerate, info.channels, (long long)got);
		return 0;
	}
	if (argc >= 8 && !strcmp(argv[1], "write")) {
		Mem m;
		if (!load(argv[2], &m)) return 1;
		SF_INFO info;
		memset(&info, 0, sizeof info);
		info.samplerate = atoi(argv[4]);
		info.channels = atoi(argv[5]);
		info.format = (int)strtol(argv[6], NULL, 0);
		if (!sf_format_check(&info)) { fprintf(stderr, "invalid format\n"); return 1; }
		SNDFILE *f = sf_open(argv[3], SFM_WRITE, &info);
		if (!f) { fprintf(stderr, "%s\n", sf_strerror(NULL)); return 1; }
		sf_command(f, SFC_SET_CLIPPING, NULL, SF_TRUE);
		if (strcmp(argv[7], "-")) {
			double level = atof(argv[7]);
			if (sf_command(f, SFC_SET_COMPRESSION_LEVEL, &level, sizeof level) != SF_TRUE) {
				fprintf(stderr, "%s\n", sf_strerror(f)); sf_close(f); return 1;
			}
		}
		const float *s = (const float *)m.d;
		sf_count_t frames = m.n / (sizeof(float) * info.channels);
		for (sf_count_t i = 0; i < frames; i += 65536) {
			sf_count_t n = frames - i < 65536 ? frames - i : 65536;
			if (sf_writef_float(f, s + i * info.channels, n) != n) {
				fprintf(stderr, "%s\n", sf_strerror(f)); sf_close(f); return 1;
			}
		}
		sf_close(f);
		return 0;
	}
	fprintf(stderr, "usage: sndfile info IN | read IN OUT.raw | readf IN OUT.f32 | write IN.f32 OUT RATE CHANNELS FORMAT LEVEL\n");
	return 2;
}
