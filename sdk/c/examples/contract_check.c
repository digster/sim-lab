/* Used by sdk/rust/tests/c_helper.rs: fetches the surfaces, prints their
 * IOSurface ids, announces a frame, then writes two CPU frames. */
#include "../simlab.h"
#include <stdio.h>

int main(void) {
    simlab_grant grant;
    int status = simlab_request_surfaces(&grant);
    if (status != 0) {
        fprintf(stderr, "simlab_request_surfaces failed: %d\n", status);
        return 1;
    }
    fprintf(stderr, "surfaces %u %u generation %u size %ux%u\n", IOSurfaceGetID(grant.surfaces[0]),
            IOSurfaceGetID(grant.surfaces[1]), grant.generation, grant.width, grant.height);
    simlab_frame_ready(grant.generation, 1);
    simlab_release_grant(&grant);

    simlab_frames frames;
    if (simlab_frames_open(&frames, 2, 1) != 0) {
        perror("simlab_frames_open");
        return 1;
    }
    const uint8_t a[8] = {1, 2, 3, 4, 5, 6, 7, 8};
    const uint8_t b[8] = {9, 9, 9, 9, 8, 8, 8, 8};
    simlab_frames_write(&frames, a);
    simlab_frames_write(&frames, b);
    simlab_frames_close(&frames);
    return 0;
}
