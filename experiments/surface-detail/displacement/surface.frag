// Ray-marched displacement: the reference. The relief is real geometry.
//
// Inside the slab's square, the solid is everything below the height field,
// y < −depth · (1 − h(x, z)). A ray from the camera is stepped through the
// box that holds the relief, in `steps` equal steps, until a sample is
// inside the solid; a binary search then pins the crossing down. Entering
// through the box's side below the surface means hitting the slab's side
// wall. Shadows march the same way towards the sun.
//
// Nothing is faked: bumps hide what is behind them, the slab's edge shows
// the real profile of the bricks or ripples, and shadows fall on the
// relief. It costs a march per pixel through real geometry, where normal
// mapping costs one lookup. (Games tessellate the polygon and move its
// vertices instead; the picture is the same.)

float surfaceY(vec2 xz) {
    return -depth * (1.0 - heightAt(xz * SCALE));
}

bool solid(vec3 p) {
    return max(abs(p.x), abs(p.z)) <= HALF && p.y < surfaceY(p.xz) && p.y > GROUND;
}

// Distance along the ray to the relief or the slab's sides, or −1.
float traceRelief(Ray ray, out bool side) {
    // The box holding the relief: the slab's square, from y = −depth to 0.
    vec3 lo = vec3(-HALF, -depth - 0.002, -HALF);
    vec3 hi = vec3(HALF, 0.0, HALF);
    vec3 inv = 1.0 / ray.dir;
    vec3 t0 = (lo - ray.origin) * inv;
    vec3 t1 = (hi - ray.origin) * inv;
    float near = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z));
    float far = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
    side = false;
    if (near > far || far < 0.0) {
        return -1.0;
    }
    near = max(near, 0.0);
    vec3 entry = ray.origin + ray.dir * (near + 1e-4);
    if (solid(entry)) {
        // Came in through a side wall below the surface.
        side = true;
        return near;
    }
    float dt = (far - near) / float(steps);
    float a = near;
    for (int i = 1; i <= 512; i++) {
        if (i > steps) {
            break;
        }
        float b = near + dt * float(i);
        if (solid(ray.origin + ray.dir * b)) {
            for (int k = 0; k < 8; k++) {
                float m = 0.5 * (a + b);
                if (solid(ray.origin + ray.dir * m)) {
                    b = m;
                } else {
                    a = m;
                }
            }
            return b;
        }
        a = b;
    }
    return -1.0;
}

float sunShadow(vec3 p) {
    vec3 l = sunDirection();
    float reach = (0.0 - p.y) / max(l.y, 0.05) + 0.01;
    for (int i = 1; i <= 64; i++) {
        float s = reach * float(i) / 64.0;
        if (solid(p + l * s)) {
            return 0.0;
        }
    }
    return 1.0;
}

void main() {
    Ray ray = cameraRay(fragCoord);
    bool side;
    float t = traceRelief(ray, side);
    if (t < 0.0) {
        fragColor = vec4(finish(besideTop(ray)), 1.0);
        return;
    }
    vec3 p = ray.origin + ray.dir * t;
    if (side) {
        vec3 n;
        sides(ray, n);
        vec3 col = shade(albedoAt(p.xz * SCALE + p.y * 3.0) * 0.8, n, 1.0);
        fragColor = vec4(finish(col), 1.0);
        return;
    }
    vec2 uv = p.xz * SCALE;
    vec3 n = heightNormal(uv);
    float shadow = sunShadow(p + n * 0.003);
    if (show == 1) {
        fragColor = vec4(vec3(shadow), 1.0);
        return;
    }
    fragColor = vec4(finish(shade(albedoAt(uv), n, shadow)), 1.0);
}
