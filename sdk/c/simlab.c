/*
 * simlab.c: implementation of simlab.h. Mirrors sdk/rust/src/rendezvous.rs
 * (message layout and ids) and sdk/rust/src/frames.rs (file layout).
 */
#include "simlab.h"

#include <errno.h>
#include <fcntl.h>
#include <mach/mach.h>
#include <servers/bootstrap.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

#define SIMLAB_REQUEST_ID 0x53494d00 /* "SIM\0" */
#define SIMLAB_REPLY_ID (SIMLAB_REQUEST_ID + 1)
#define SIMLAB_TIMEOUT_MS 2000

#pragma pack(push, 4)
typedef struct {
    mach_msg_header_t header;
} simlab_request_msg;

typedef struct {
    mach_msg_header_t header;
    mach_msg_body_t body;
    mach_msg_port_descriptor_t surfaces[2];
    uint32_t generation;
    uint32_t width;
    uint32_t height;
} simlab_reply_msg;

typedef struct {
    simlab_reply_msg reply;
    uint8_t trailer[256];
} simlab_reply_buffer;
#pragma pack(pop)

int simlab_request_surfaces(simlab_grant *out) {
    memset(out, 0, sizeof *out);
    const char *service = getenv("SIMLAB_SURFACE_SERVICE");
    if (!service) return -1;

    mach_port_t server = MACH_PORT_NULL;
    kern_return_t kr = bootstrap_look_up(bootstrap_port, service, &server);
    if (kr != KERN_SUCCESS) return kr;

    mach_port_t reply_port = MACH_PORT_NULL;
    kr = mach_port_allocate(mach_task_self(), MACH_PORT_RIGHT_RECEIVE, &reply_port);
    if (kr != KERN_SUCCESS) {
        mach_port_deallocate(mach_task_self(), server);
        return kr;
    }

    simlab_request_msg request = {0};
    request.header.msgh_bits = MACH_MSGH_BITS(MACH_MSG_TYPE_COPY_SEND, MACH_MSG_TYPE_MAKE_SEND_ONCE);
    request.header.msgh_size = sizeof request;
    request.header.msgh_remote_port = server;
    request.header.msgh_local_port = reply_port;
    request.header.msgh_id = SIMLAB_REQUEST_ID;
    kr = mach_msg(&request.header, MACH_SEND_MSG | MACH_SEND_TIMEOUT, sizeof request, 0, MACH_PORT_NULL,
                  SIMLAB_TIMEOUT_MS, MACH_PORT_NULL);

    simlab_reply_buffer buffer;
    if (kr == KERN_SUCCESS) {
        memset(&buffer, 0, sizeof buffer);
        kr = mach_msg(&buffer.reply.header, MACH_RCV_MSG | MACH_RCV_TIMEOUT, 0, sizeof buffer, reply_port,
                      SIMLAB_TIMEOUT_MS, MACH_PORT_NULL);
    }
    mach_port_mod_refs(mach_task_self(), reply_port, MACH_PORT_RIGHT_RECEIVE, -1);
    mach_port_deallocate(mach_task_self(), server);
    if (kr != KERN_SUCCESS) return kr;

    simlab_reply_msg *reply = &buffer.reply;
    int complex = (reply->header.msgh_bits & MACH_MSGH_BITS_COMPLEX) != 0;
    if (reply->header.msgh_id != SIMLAB_REPLY_ID || !complex || reply->body.msgh_descriptor_count != 2) {
        return KERN_INVALID_ARGUMENT;
    }
    for (int i = 0; i < 2; i++) {
        mach_port_t port = reply->surfaces[i].name;
        out->surfaces[i] = IOSurfaceLookupFromMachPort(port);
        mach_port_deallocate(mach_task_self(), port);
    }
    if (!out->surfaces[0] || !out->surfaces[1]) {
        simlab_release_grant(out);
        return KERN_FAILURE;
    }
    out->generation = reply->generation;
    out->width = reply->width;
    out->height = reply->height;
    return 0;
}

void simlab_release_grant(simlab_grant *grant) {
    for (int i = 0; i < 2; i++) {
        if (grant->surfaces[i]) CFRelease(grant->surfaces[i]);
        grant->surfaces[i] = NULL;
    }
}

void simlab_frame_ready(uint32_t generation, uint32_t buffer) {
    printf("{\"type\":\"frame\",\"generation\":%u,\"buffer\":%u}\n", generation, buffer);
    fflush(stdout);
}

#define SIMLAB_HEADER_BYTES 32

int simlab_frames_open(simlab_frames *frames, uint32_t width, uint32_t height) {
    memset(frames, 0, sizeof *frames);
    const char *path = getenv("SIMLAB_FRAMES");
    if (!path || width == 0 || height == 0) {
        errno = EINVAL;
        return -1;
    }
    size_t buffer_bytes = (size_t)width * height * 4;
    size_t size = SIMLAB_HEADER_BYTES + 2 * buffer_bytes;
    int fd = open(path, O_RDWR | O_CREAT, 0600);
    if (fd < 0) return -1;
    if (ftruncate(fd, (off_t)size) != 0) {
        close(fd);
        return -1;
    }
    void *map = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    close(fd);
    if (map == MAP_FAILED) return -1;

    uint32_t header[8] = {0, 1, width, height, 2, 1, 0, 0};
    memcpy(header, "SLFR", 4);
    memcpy(map, header, sizeof header);
    frames->map = map;
    frames->size = size;
    frames->width = width;
    frames->height = height;
    return 0;
}

uint32_t simlab_frames_write(simlab_frames *frames, const uint8_t *rgba) {
    size_t buffer_bytes = (size_t)frames->width * frames->height * 4;
    uint32_t buffer = frames->next;
    memcpy(frames->map + SIMLAB_HEADER_BYTES + buffer * buffer_bytes, rgba, buffer_bytes);
    frames->next = (frames->next + 1) % 2;
    printf("{\"type\":\"frame\",\"buffer\":%u}\n", buffer);
    fflush(stdout);
    return buffer;
}

void simlab_frames_close(simlab_frames *frames) {
    if (frames->map) munmap(frames->map, frames->size);
    frames->map = NULL;
}

const char *simlab_params_json(void) {
    const char *params = getenv("SIMLAB_PARAMS");
    return params ? params : "{}";
}
