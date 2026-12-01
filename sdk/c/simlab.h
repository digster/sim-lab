/*
 * simlab.h: helper for C and C++ programs running in Sim Lab.
 *
 * The contract is in docs/native-programs.md. This helper covers the parts
 * that need system APIs; stdin control lines (JSON) are left to the program.
 *
 *   output = "surface"  simlab_request_surfaces() gives two IOSurfaces sized
 *                       to the pane. Wrap each in a Metal texture
 *                       ([device newTextureWithDescriptor:d iosurface:s plane:0],
 *                       BGRA8Unorm), render a frame into one, wait for the GPU,
 *                       then simlab_frame_ready(generation, buffer) and use the
 *                       other buffer next. On a "surface" control line,
 *                       request again.
 *   output = "frames"   simlab_frames_open() + simlab_frames_write() for CPU
 *                       frames (RGBA8, rows top to bottom).
 *
 * Build: cc -c simlab.c; link with -framework IOSurface -framework CoreFoundation.
 */
#ifndef SIMLAB_H
#define SIMLAB_H

#include <IOSurface/IOSurfaceRef.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Two same-sized surfaces from the app (double buffering). */
typedef struct {
    IOSurfaceRef surfaces[2];
    uint32_t generation;
    uint32_t width;
    uint32_t height;
} simlab_grant;

/* Fetches the app's current surfaces through SIMLAB_SURFACE_SERVICE.
 * Returns 0 on success, -1 if the variable is unset, or a Mach error. */
int simlab_request_surfaces(simlab_grant *out);

/* Releases the surfaces of a grant. */
void simlab_release_grant(simlab_grant *grant);

/* Tells the app a frame is complete in `buffer` of `generation`. */
void simlab_frame_ready(uint32_t generation, uint32_t buffer);

/* The CPU frame file. */
typedef struct {
    uint8_t *map;
    size_t size;
    uint32_t width;
    uint32_t height;
    uint32_t next;
} simlab_frames;

/* Creates the frame file at SIMLAB_FRAMES for width x height frames.
 * Returns 0 on success, -1 on failure (errno is set). */
int simlab_frames_open(simlab_frames *frames, uint32_t width, uint32_t height);

/* Copies one RGBA8 frame (width * height * 4 bytes) into the back buffer
 * and announces it. Returns the buffer used. */
uint32_t simlab_frames_write(simlab_frames *frames, const uint8_t *rgba);

void simlab_frames_close(simlab_frames *frames);

/* Initial parameter values as a JSON object (SIMLAB_PARAMS), or "{}". */
const char *simlab_params_json(void);

#ifdef __cplusplus
}
#endif

#endif /* SIMLAB_H */
