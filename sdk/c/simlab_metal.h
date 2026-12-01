/*
 * simlab_metal.h: Metal textures over Sim Lab's shared surfaces, for C, C++
 * and Objective-C programs with output = "surface".
 *
 * simlab_request_surfaces() (simlab.h) gives two IOSurfaces; these functions
 * wrap them as BGRA8 render targets on your Metal device. A frame is then:
 * render into textures[buffer], wait for the GPU to finish, and call
 * simlab_frame_ready(generation, buffer); use the other buffer next. On a
 * "surface" control line, request the surfaces again and wrap the new pair.
 *
 * Metal objects cross the C boundary as `void *`, each holding one
 * reference (+1) that is yours:
 *   C            release with CFRelease();
 *   C++          with metal-cpp they are MTL::Device * / MTL::Texture *
 *                (the same objects): cast, use, ->release();
 *   Objective-C  take them over with (__bridge_transfer id<MTLTexture>).
 *
 * Build: clang -fobjc-arc -c simlab_metal.m, and link with
 * -framework Metal -framework IOSurface -framework CoreFoundation
 * -framework Foundation. See examples/metal_check.mm.
 */
#ifndef SIMLAB_METAL_H
#define SIMLAB_METAL_H

#include "simlab.h"

#ifdef __cplusplus
extern "C" {
#endif

/* The system's default Metal device (MTLCreateSystemDefaultDevice), or NULL. */
void *simlab_metal_default_device(void);

/* A render-target texture (BGRA8Unorm, also readable by shaders) over
 * `surface`, on `device`; NULL on failure. */
void *simlab_metal_texture(void *device, IOSurfaceRef surface);

/* Both buffers of a grant as textures, in `textures[0]` and `textures[1]`.
 * Returns 0 on success, -1 on failure (and sets both to NULL). */
int simlab_metal_textures(void *device, const simlab_grant *grant, void *textures[2]);

/* A texture's size in pixels. */
void simlab_metal_texture_size(void *texture, uint32_t *width, uint32_t *height);

#ifdef __cplusplus
}
#endif

#endif /* SIMLAB_METAL_H */
