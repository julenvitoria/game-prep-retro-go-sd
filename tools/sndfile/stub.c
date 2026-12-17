/* FLAC and Opus are left out of sndfile.wasm (GameMaker games use Ogg Vorbis and WAV): an Ogg
 * stream of either is refused as libsndfile refuses a format it was built without. */
#include "sfconfig.h"
#include "common.h"

int flac_open(SF_PRIVATE *psf) { (void)psf; return SFE_UNIMPLEMENTED; }
int ogg_opus_open(SF_PRIVATE *psf) { (void)psf; return SFE_UNIMPLEMENTED; }
