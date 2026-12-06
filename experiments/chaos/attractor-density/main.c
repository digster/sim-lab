/*
 * Strange attractors drawn by density, in C.
 *
 * A two-dimensional map, iterated: (x, y) → (f(x, y), g(x, y)). For the
 * right coefficients, the orbit never settles and never repeats, but stays
 * on a fractal set, a strange attractor. One orbit visits every part of it,
 * some parts far more often than others; counting the visits per pixel
 * over hundreds of millions of iterations and shading by the count (on a
 * log scale) shows the attractor's fine structure, its folds and its
 * filaments, which a scatter of a few thousand points cannot.
 *
 * Two families of maps (both from Clifford Pickover's and Peter de Jong's
 * experiments, popularised by Paul Bourke):
 *
 *   Clifford: x' = sin(a y) + c cos(a x),  y' = sin(b x) + d cos(b y)
 *   de Jong:  x' = sin(a y) − cos(b x),    y' = sin(c x) − cos(d y)
 *
 * Why C: the work is one tight loop of four sines and cosines and a counter,
 * run tens of millions of times a second; this is the kind of program C
 * makes simple and fast. The picture refines frame by frame: each frame
 * spends ~25 ms iterating, then redraws the counts.
 *
 * The Sim Lab contract (docs/native-programs.md): starting parameters in
 * SIMLAB_PARAMS, later ones as JSON lines on stdin; frames through the C
 * helper (../../../sdk/c/simlab.h). The helper leaves stdin to the program,
 * so a small reader below picks out the few fields this program needs.
 */
#include "../../../sdk/c/simlab.h"

#include <ctype.h>
#include <fcntl.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

enum { WIDTH = 1200, HEIGHT = 800 };

typedef struct {
    int system;      /* 0 Clifford, 1 de Jong */
    double a, b, c, d;
    int palette;     /* 0 Ember, 1 Ice, 2 Ink */
    double contrast; /* exponent applied to the log density */
} Params;

static uint32_t counts[WIDTH * HEIGHT];
static uint8_t rgba[WIDTH * HEIGHT * 4];

/* ---- A minimal JSON reader: just enough for "key": number and
 * "key": "text" in the app's control lines. ---- */

/* Where the value of "key" starts in json, or NULL. */
static const char *json_value(const char *json, const char *key) {
    char pattern[64];
    snprintf(pattern, sizeof pattern, "\"%s\"", key);
    const char *at = strstr(json, pattern);
    while (at) {
        const char *p = at + strlen(pattern);
        while (isspace((unsigned char)*p)) p++;
        if (*p == ':') {
            p++;
            while (isspace((unsigned char)*p)) p++;
            return p;
        }
        at = strstr(at + 1, pattern);
    }
    return NULL;
}

static double json_number(const char *json, const char *key, double fallback) {
    const char *p = json_value(json, key);
    if (!p) return fallback;
    char *end;
    double v = strtod(p, &end);
    return end == p ? fallback : v;
}

/* Whether the string value of "key" starts with prefix. */
static int json_text_starts(const char *json, const char *key, const char *prefix) {
    const char *p = json_value(json, key);
    return p && *p == '"' && strncmp(p + 1, prefix, strlen(prefix)) == 0;
}

static Params read_params(const char *json, Params p) {
    if (json_value(json, "system")) p.system = json_text_starts(json, "system", "de Jong") ? 1 : 0;
    p.a = json_number(json, "a", p.a);
    p.b = json_number(json, "b", p.b);
    p.c = json_number(json, "c", p.c);
    p.d = json_number(json, "d", p.d);
    if (json_value(json, "palette")) {
        p.palette = json_text_starts(json, "palette", "Ice") ? 1 : json_text_starts(json, "palette", "Ink") ? 2 : 0;
    }
    p.contrast = json_number(json, "contrast", p.contrast);
    return p;
}

/* ---- Control lines on stdin, read without blocking. ---- */

static char inbox[1 << 16];
static size_t inbox_len;

/* Reads what has arrived; applies params, pause and quit. Returns 1 if the
 * attractor itself changed (the counts must start over). */
static int poll_stdin(Params *p, int *paused, int *running) {
    int changed = 0;
    for (;;) {
        ssize_t n = read(STDIN_FILENO, inbox + inbox_len, sizeof inbox - 1 - inbox_len);
        if (n == 0) {
            *running = 0; /* stdin closed: the app is done with us */
            break;
        }
        if (n < 0) break; /* nothing more for now */
        inbox_len += (size_t)n;
        if (inbox_len >= sizeof inbox - 1) inbox_len = 0; /* an absurd line: drop it */
    }
    inbox[inbox_len] = '\0';
    char *line = inbox;
    char *newline;
    while ((newline = strchr(line, '\n'))) {
        *newline = '\0';
        if (strstr(line, "\"params\"")) {
            Params next = read_params(line, *p);
            changed |= next.system != p->system || next.a != p->a || next.b != p->b || next.c != p->c || next.d != p->d;
            *p = next;
        } else if (strstr(line, "\"pause\"")) {
            *paused = strstr(line, "true") != NULL;
        } else if (strstr(line, "\"quit\"")) {
            *running = 0;
        }
        line = newline + 1;
    }
    /* Keep a partial last line for next time. */
    inbox_len = strlen(line);
    memmove(inbox, line, inbox_len);
    return changed;
}

/* ---- The maps. ---- */

static inline void iterate(const Params *p, double *x, double *y) {
    double nx, ny;
    if (p->system == 1) {
        nx = sin(p->a * *y) - cos(p->b * *x);
        ny = sin(p->c * *x) - cos(p->d * *y);
    } else {
        nx = sin(p->a * *y) + p->c * cos(p->a * *x);
        ny = sin(p->b * *x) + p->d * cos(p->b * *y);
    }
    *x = nx;
    *y = ny;
}

/* ---- Colour. ---- */

static void palette(int which, double t, uint8_t *out) {
    double r, g, b;
    if (which == 2) {
        /* Ink on paper: dense is dark. */
        r = 0.96 - 0.90 * t;
        g = 0.94 - 0.88 * t;
        b = 0.90 - 0.80 * t;
    } else if (which == 1) {
        /* Ice: black, deep blue, cyan, white. */
        r = t * t * t;
        g = pow(t, 1.6);
        b = sqrt(t) * 0.95 + 0.03;
    } else {
        /* Ember: black, deep red, orange, pale yellow. */
        r = sqrt(t);
        g = pow(t, 1.5);
        b = pow(t, 3.5) * 0.85;
    }
    out[0] = (uint8_t)(255.0 * fmin(fmax(r, 0.0), 1.0));
    out[1] = (uint8_t)(255.0 * fmin(fmax(g, 0.0), 1.0));
    out[2] = (uint8_t)(255.0 * fmin(fmax(b, 0.0), 1.0));
    out[3] = 255;
}

static double now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec * 1e-9;
}

int main(void) {
    Params p = {0, -1.4, 1.6, 1.0, 0.7, 0, 0.6};
    p = read_params(simlab_params_json(), p);
    fcntl(STDIN_FILENO, F_SETFL, fcntl(STDIN_FILENO, F_GETFL) | O_NONBLOCK);

    simlab_frames frames;
    if (simlab_frames_open(&frames, WIDTH, HEIGHT) != 0) {
        perror("attractor: opening the frame file (run from Sim Lab)");
        return 1;
    }

    int running = 1, paused = 0;
    double x = 0.1, y = 0.1;
    uint64_t total = 0;
    double started = now(), last_report = started;
    int fresh = 1;
    /* The frame's centre (in the map's units) and pixels per unit. */
    double cx = 0.0, cy = 0.0, scale = 1.0;

    while (running) {
        if (poll_stdin(&p, &paused, &running)) fresh = 1;
        if (fresh) {
            memset(counts, 0, sizeof counts);
            x = 0.1;
            y = 0.1;
            /* Let the orbit fall onto the attractor before counting, then
             * measure where it goes, to frame it (an attractor may use only
             * part of the box the sines and cosines allow). */
            for (int i = 0; i < 1000; i++) iterate(&p, &x, &y);
            double lo_x = x, hi_x = x, lo_y = y, hi_y = y;
            for (int i = 0; i < 200000; i++) {
                iterate(&p, &x, &y);
                lo_x = fmin(lo_x, x);
                hi_x = fmax(hi_x, x);
                lo_y = fmin(lo_y, y);
                hi_y = fmax(hi_y, y);
            }
            cx = 0.5 * (lo_x + hi_x);
            cy = 0.5 * (lo_y + hi_y);
            scale = 0.9 * fmin(WIDTH / fmax(hi_x - lo_x, 1e-6), HEIGHT / fmax(hi_y - lo_y, 1e-6));
            total = 0;
            started = last_report = now();
            fresh = 0;
            fprintf(stderr, "attractor: %s a=%.3f b=%.3f c=%.3f d=%.3f\n", p.system ? "de Jong" : "Clifford", p.a, p.b, p.c, p.d);
        }

        if (!paused) {
            double until = now() + 0.025;
            do {
                for (int i = 0; i < 100000; i++) {
                    iterate(&p, &x, &y);
                    int px = (int)(WIDTH * 0.5 + (x - cx) * scale);
                    int py = (int)(HEIGHT * 0.5 - (y - cy) * scale);
                    if ((unsigned)px < WIDTH && (unsigned)py < HEIGHT) counts[py * WIDTH + px]++;
                }
                total += 100000;
            } while (now() < until);
        } else {
            usleep(30000);
        }

        /* Shade by log density, relative to the busiest pixel. */
        uint32_t most = 1;
        for (int i = 0; i < WIDTH * HEIGHT; i++) {
            if (counts[i] > most) most = counts[i];
        }
        double norm = 1.0 / log1p((double)most);
        for (int i = 0; i < WIDTH * HEIGHT; i++) {
            double t = counts[i] ? pow(log1p((double)counts[i]) * norm, p.contrast) : 0.0;
            palette(p.palette, t, rgba + i * 4);
        }
        simlab_frames_write(&frames, rgba);

        double t = now();
        if (t - last_report > 5.0) {
            fprintf(stderr, "attractor: %.0f million points, %.1f million a second\n", total / 1e6, total / 1e6 / (t - started));
            last_report = t;
        }
    }
    simlab_frames_close(&frames);
    return 0;
}
