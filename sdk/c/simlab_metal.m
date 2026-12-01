// simlab_metal.m: see simlab_metal.h. Compiled with -fobjc-arc.

#import <Metal/Metal.h>

#include "simlab_metal.h"

void *simlab_metal_default_device(void) {
    id<MTLDevice> device = MTLCreateSystemDefaultDevice();
    return device ? (__bridge_retained void *)device : NULL;
}

void *simlab_metal_texture(void *device_ref, IOSurfaceRef surface) {
    if (device_ref == NULL || surface == NULL) {
        return NULL;
    }
    id<MTLDevice> device = (__bridge id<MTLDevice>)device_ref;
    MTLTextureDescriptor *descriptor =
        [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm
                                                           width:IOSurfaceGetWidth(surface)
                                                          height:IOSurfaceGetHeight(surface)
                                                       mipmapped:NO];
    descriptor.usage = MTLTextureUsageRenderTarget | MTLTextureUsageShaderRead;
    id<MTLTexture> texture = [device newTextureWithDescriptor:descriptor iosurface:surface plane:0];
    return texture ? (__bridge_retained void *)texture : NULL;
}

int simlab_metal_textures(void *device, const simlab_grant *grant, void *textures[2]) {
    textures[0] = textures[1] = NULL;
    for (int i = 0; i < 2; i++) {
        textures[i] = simlab_metal_texture(device, grant->surfaces[i]);
        if (textures[i] == NULL) {
            for (int j = 0; j < i; j++) {
                CFRelease(textures[j]);
                textures[j] = NULL;
            }
            return -1;
        }
    }
    return 0;
}

void simlab_metal_texture_size(void *texture_ref, uint32_t *width, uint32_t *height) {
    id<MTLTexture> texture = (__bridge id<MTLTexture>)texture_ref;
    *width = (uint32_t)texture.width;
    *height = (uint32_t)texture.height;
}
