// Used by sdk/rust/tests/c_helper.rs: wraps the app's surfaces as Metal
// textures with simlab_metal.h and renders into them (buffer 0 red, buffer 1
// blue) the way a C++ renderer would, then announces both frames.
#import <Metal/Metal.h>

#include <cstdio>

#include "../simlab_metal.h"

int main() {
    simlab_grant grant;
    if (simlab_request_surfaces(&grant) != 0) {
        std::fprintf(stderr, "no surfaces\n");
        return 1;
    }
    void *device_ref = simlab_metal_default_device();
    void *textures[2];
    if (device_ref == nullptr || simlab_metal_textures(device_ref, &grant, textures) != 0) {
        std::fprintf(stderr, "no textures\n");
        return 1;
    }
    id<MTLDevice> device = (__bridge_transfer id<MTLDevice>)device_ref;
    id<MTLCommandQueue> queue = [device newCommandQueue];
    const MTLClearColor colours[2] = {MTLClearColorMake(1, 0, 0, 1), MTLClearColorMake(0, 0, 1, 1)};
    for (uint32_t buffer = 0; buffer < 2; buffer++) {
        uint32_t width = 0, height = 0;
        simlab_metal_texture_size(textures[buffer], &width, &height);
        std::fprintf(stderr, "texture %u %ux%u\n", buffer, width, height);
        id<MTLTexture> texture = (__bridge_transfer id<MTLTexture>)textures[buffer];
        MTLRenderPassDescriptor *pass = [MTLRenderPassDescriptor renderPassDescriptor];
        pass.colorAttachments[0].texture = texture;
        pass.colorAttachments[0].loadAction = MTLLoadActionClear;
        pass.colorAttachments[0].storeAction = MTLStoreActionStore;
        pass.colorAttachments[0].clearColor = colours[buffer];
        id<MTLCommandBuffer> commands = [queue commandBuffer];
        [[commands renderCommandEncoderWithDescriptor:pass] endEncoding];
        [commands commit];
        [commands waitUntilCompleted];
        simlab_frame_ready(grant.generation, buffer);
    }
    simlab_release_grant(&grant);
    return 0;
}
