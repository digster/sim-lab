/* The 3D tunnel's step (car-3d/shaders.ts, STEP_FS and FORCE_FS) in plain C,
 * to measure settled flows without a graphics card: the same lattice, the
 * same collision, walls, sponge and force, on several cores.
 *
 *   cc -O3 -march=native -fopenmp -ffast-math -fno-finite-math-only tunnel.c -o tunnel -lm
 *   node --experimental-strip-types mask.mjs "Sports car" Medium '{}' > car.mask
 *   ./tunnel car.mask <Reynolds> <belt 0|1> <car lengths of wind> [print every]
 *
 * mask.mjs writes the header (nx ny nz scale area) and one byte a cell.
 */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define Q 19
static const int C[Q][3] = {{0,0,0},{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1},{1,1,0},{-1,-1,0},{1,-1,0},{-1,1,0},{1,0,1},{-1,0,-1},{1,0,-1},{-1,0,1},{0,1,1},{0,-1,-1},{0,1,-1},{0,-1,1}};
static const float WIND = 0.1f;
#ifndef MIX
#define MIX 0.08f
#endif

int main(int argc, char **argv) {
    if (argc < 5) return fprintf(stderr, "tunnel <mask> <reynolds> <belt> <lengths> [every]\n"), 1;
    FILE *in = fopen(argv[1], "rb");
    int nx, ny, nz;
    float scale, area;
    if (!in || fscanf(in, "%d %d %d %f %f\n", &nx, &ny, &nz, &scale, &area) != 5) return fprintf(stderr, "bad mask\n"), 1;
    size_t n = (size_t)nx * ny * nz;
    unsigned char *solid = malloc(n);
    if (fread(solid, 1, n, in) != n) return fprintf(stderr, "short mask\n"), 1;
    fclose(in);
    float re = atof(argv[2]), belt = atoi(argv[3]) ? WIND : 0, lengths = atof(argv[4]), every = argc > 5 ? atof(argv[5]) : 1;
    float tau = 0.5f + 3 * WIND * scale / re;
    float W[Q];
    for (int i = 0; i < Q; i++) W[i] = i == 0 ? 1.f / 3 : i < 7 ? 1.f / 18 : 1.f / 36;
    float *f = malloc(n * Q * sizeof *f), *s = malloc(n * 10 * sizeof *s), *old = malloc(n * 3 * sizeof *old);
#define AT(x, y, z) (((size_t)(z) * ny + (y)) * nx + (x))
    for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
        float *m = s + AT(x, y, z) * 10;
        memset(m, 0, 40);
        m[0] = 1; m[1] = WIND; m[3] = 0.002f * sinf(x * 0.31f) * sinf(y * 0.4f + 1);
    }
    int steps = (int)(lengths * scale / WIND);
    double drag = 0, lift = 0, dragSum = 0, liftSum = 0;
    long count = 0;
    float q0 = 0.5f * WIND * WIND * area, next = every;
    for (int step = 0; step <= steps; step++) {
        /* The populations every cell sends. */
#pragma omp parallel for schedule(static)
        for (size_t k = 0; k < n; k++) {
            const float *m = s + k * 10;
            float r = m[0], u = m[1], v = m[2], w = m[3], uu = 1.5f * (u * u + v * v + w * w), tr = (m[4] + m[5] + m[6]) / 3;
            for (int i = 0; i < Q; i++) {
                float x = C[i][0], y = C[i][1], z = C[i][2], cu = x * u + y * v + z * w;
                float st = x * x * m[4] + y * y * m[5] + z * z * m[6] + 2 * (x * y * m[7] + x * z * m[8] + y * z * m[9]) - tr;
                f[k * Q + i] = W[i] * (r * (1 + 3 * cu + 4.5f * cu * cu - uu) + 4.5f * st);
            }
        }
        /* The push on the car. */
        double fx = 0, fy = 0;
#pragma omp parallel for reduction(+ : fx, fy) schedule(static)
        for (int z = 1; z < nz - 1; z++) for (int y = 0; y < ny - 1; y++) for (int x = 1; x < nx - 1; x++) {
            size_t k = AT(x, y, z);
            if (solid[k]) continue;
            for (int i = 1; i < Q; i++) {
                int b = y + C[i][1];
                if (b < 0 || solid[AT(x + C[i][0], b, z + C[i][2])] != 1) continue;
                fx += 2 * (f[k * Q + i] - W[i]) * C[i][0];
                fy += 2 * (f[k * Q + i] - W[i]) * C[i][1];
            }
        }
        drag = fx / q0; lift = fy / q0;
        float gone = step * WIND / scale;
        if (gone > lengths * 0.6f) dragSum += drag, liftSum += lift, count++;
        if (gone >= next) { printf("%6.2f lengths: drag %.3f lift %.3f\n", gone, drag, lift); fflush(stdout); next += every; }
        if (!isfinite(drag)) return printf("blew up\n"), 2;
#pragma omp parallel for schedule(static)
        for (size_t k = 0; k < n; k++) memcpy(old + k * 3, s + k * 10 + 1, 12);
        /* Gather, and relax towards balance. */
#pragma omp parallel for schedule(static)
        for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
            size_t k = AT(x, y, z);
            float *m = s + k * 10;
            if (solid[k]) { memset(m, 0, 40); m[0] = 1; continue; }
            if (x == 0) { memset(m, 0, 40); m[0] = 1; m[1] = WIND; continue; }
            if (x == nx - 1 || y == ny - 1 || z == 0 || z == nz - 1) continue; /* below, once their neighbours are done */
            float r = 0, jx = 0, jy = 0, jz = 0, p[6] = {0};
            for (int i = 0; i < Q; i++) {
                int a = x - C[i][0], b = y - C[i][1], c = z - C[i][2], back = i == 0 ? 0 : i & 1 ? i + 1 : i - 1;
                float v;
                if (b < 0) v = f[k * Q + back] + 6 * W[i] * m[0] * C[i][0] * belt;
                else if (solid[AT(a, b, c)]) v = f[k * Q + back];
                else v = f[AT(a, b, c) * Q + i];
                r += v; jx += v * C[i][0]; jy += v * C[i][1]; jz += v * C[i][2];
                p[0] += v * C[i][0] * C[i][0]; p[1] += v * C[i][1] * C[i][1]; p[2] += v * C[i][2] * C[i][2];
                p[3] += v * C[i][0] * C[i][1]; p[4] += v * C[i][0] * C[i][2]; p[5] += v * C[i][1] * C[i][2];
            }
            float u = jx / r, v = jy / r, w = jz / r;
            p[0] -= r * (u * u + 1.f / 3); p[1] -= r * (v * v + 1.f / 3); p[2] -= r * (w * w + 1.f / 3);
            p[3] -= r * u * v; p[4] -= r * u * w; p[5] -= r * v * w;
            /* The same stress from the differences of the neighbours' velocities
             * (as they were a step ago): a little of it is mixed in below. */
            float d[3][3];
            for (int a = 0; a < 3; a++) {
                float far_[2][3];
                for (int side = 0; side < 2; side++) {
                    int o[3] = {x, y, z};
                    o[a] += side ? 1 : -1;
                    float wall[3] = {o[1] < 0 ? belt : 0, 0, 0};
                    const float *from = o[1] < 0 || solid[AT(o[0], o[1], o[2])] ? wall : old + AT(o[0], o[1], o[2]) * 3;
                    memcpy(far_[side], from, 12);
                }
                for (int b = 0; b < 3; b++) d[a][b] = 0.5f * (far_[1][b] - far_[0][b]);
            }
            float strain = sqrtf(p[0] * p[0] + p[1] * p[1] + p[2] * p[2] + 2 * (p[3] * p[3] + p[4] * p[4] + p[5] * p[5]));
            float t = 0.5f * (tau + sqrtf(tau * tau + 18 * 1.41421356f * 0.0225f * strain / r));
            float e = fminf(nx - 1 - x, fminf(ny - 1 - y, fminf(z, nz - 1 - z))), o = 1 - fminf(e / 10, 1);
            t += 0.3f * o * o;
            float keep = 1 - 1 / t, mu = -2.f / 3 * r * t;
            float fd[6] = {d[0][0], d[1][1], d[2][2], 0.5f * (d[0][1] + d[1][0]), 0.5f * (d[0][2] + d[2][0]), 0.5f * (d[1][2] + d[2][1])};
            for (int i = 0; i < 6; i++) p[i] += MIX * (mu * fd[i] - p[i]);
            float g = 1 - fminf(x / 10.f, 1);
            float calm = 0.12f * g * g, level = fmaxf(calm, 0.12f * o * o);
            r += (1 - r) * level; u += (WIND - u) * calm; v -= v * calm; w -= w * calm;
            m[0] = r; m[1] = u; m[2] = v; m[3] = w;
            for (int i = 0; i < 6; i++) m[4 + i] = p[i] * keep;
        }
        /* The open sides, the top and the outlet: whatever comes, goes, at the pressure outside. */
#pragma omp parallel for schedule(static)
        for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 1; x < nx; x++) {
            if (x != nx - 1 && y != ny - 1 && z != 0 && z != nz - 1) { x = nx - 2; continue; }
            int a = x < nx - 1 ? x : nx - 2, b = y < ny - 1 ? y : ny - 2, c = z == 0 ? 1 : z == nz - 1 ? nz - 2 : z;
            float *m = s + AT(x, y, z) * 10;
            memcpy(m, s + AT(a, b, c) * 10, 40);
            m[0] = 1;
            if (x == nx - 1) m[1] = fmaxf(m[1], 0);
        }
    }
    printf("mean over the last 40%%: drag %.3f lift %.3f\n", dragSum / count, liftSum / count);
    if (argc > 6) {
        /* The speed on the middle slice, as a grey picture. */
        FILE *out = fopen(argv[6], "wb");
        fprintf(out, "P5\n%d %d\n255\n", nx, ny);
        for (int y = ny - 1; y >= 0; y--) for (int x = 0; x < nx; x++) {
            size_t k = AT(x, y, nz / 2);
            float *m = s + k * 10, v = sqrtf(m[1] * m[1] + m[2] * m[2] + m[3] * m[3]) / WIND * 140;
            fputc(solid[k] ? 255 : v > 250 ? 250 : (int)v, out);
        }
        fclose(out);
    }
    return 0;
}
