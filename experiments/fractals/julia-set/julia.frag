// Julia sets of z → z² + c, in a pannable plane.
//
// The Mandelbrot set fixes the start z₀ = 0 and varies c across the plane;
// a Julia set fixes c and varies the start z₀ instead. Points whose orbit
// stays bounded form the filled Julia set K(c). Whether K(c) is one
// connected piece or a cloud of dust depends only on whether c is in the
// Mandelbrot set, which the inset in the corner shows. See README.md.
//
// Provided by Sim Lab: fragCoord, iResolution, iTime, planePoint() and the
// [[params]]: cReal, cImag, animate, speed, iterations, inset, glow.

const float BAILOUT = 64.0;

vec2 square(vec2 z) {
    return vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y);
}

// The parameter c: from the sliders, or travelling just outside the main
// cardioid of the Mandelbrot set, where Julia sets change most.
vec2 parameter() {
    if (animate == 0) {
        return vec2(cReal, cImag);
    }
    float t = iTime * speed;
    // The cardioid's boundary is c(θ) = e^{iθ}/2 − e^{2iθ}/4; scaling it by
    // a little over 1 walks along the set's edge, in and out of the bulbs.
    vec2 w = vec2(cos(t), sin(t));
    vec2 edge = 0.5 * w - 0.25 * square(w);
    return edge * (1.03 + 0.03 * sin(3.7 * t));
}

// Escape-time colour of the start point z for parameter c.
vec3 julia(vec2 z, vec2 c) {
    // Orbit trap: how close the orbit comes to the origin colours the inside.
    float trap = 1e9;
    for (int i = 0; i < iterations; i++) {
        z = square(z) + c;
        float r2 = dot(z, z);
        trap = min(trap, r2);
        if (r2 > BAILOUT * BAILOUT) {
            // Continuous escape count (see the Mandelbrot shader).
            float n = float(i) + 1.0 - log2(log(sqrt(r2)));
            float t = clamp(log2(n + 1.0) / log2(float(iterations)), 0.0, 1.0);
            // Dark far away, the glow colour near the set, white at its edge.
            vec3 col = mix(vec3(0.02, 0.025, 0.05), glow, smoothstep(0.08, 0.6, t));
            return mix(col, vec3(1.0), smoothstep(0.55, 0.95, t));
        }
    }
    // Inside: deep blue, lighter where the orbit passed close to 0.
    float inner = clamp(sqrt(trap), 0.0, 1.0);
    return mix(vec3(0.10, 0.18, 0.42), vec3(0.01, 0.02, 0.06), inner);
}

// Whether c' is in the Mandelbrot set (a quick, low-iteration test).
float mandelbrot(vec2 c) {
    vec2 z = vec2(0.0);
    for (int i = 0; i < 80; i++) {
        z = square(z) + c;
        if (dot(z, z) > 4.0) {
            return float(i) / 80.0;
        }
    }
    return -1.0;
}

// The inset: a small Mandelbrot set in the bottom-right corner, with a
// ring at c. Returns the colour and how much of it covers the pixel.
vec4 inset(vec2 pixel, vec2 c) {
    float size = 0.3 * iResolution.y;
    float margin = 0.03 * iResolution.y;
    vec2 corner = vec2(iResolution.x - margin - 1.4 * size, margin);
    vec2 local = (pixel - corner) / size; // 0..1.4 by 0..1
    if (local.x < 0.0 || local.y < 0.0 || local.x > 1.4 || local.y > 1.0) {
        return vec4(0.0);
    }
    // The inset spans re −2.1..0.7, im −1..1.
    vec2 point = vec2(-2.1 + local.x * 2.0, -1.0 + local.y * 2.0);
    float m = mandelbrot(point);
    vec3 col = m < 0.0 ? vec3(0.85) : vec3(0.05, 0.07, 0.12) + vec3(0.15, 0.25, 0.4) * sqrt(m);
    // The ring around c, two pixels wide.
    float ring = abs(length(point - c) * size / 2.0 - 5.0);
    col = mix(col, glow, smoothstep(2.0, 0.5, ring));
    // A thin frame.
    vec2 edge = min(local, vec2(1.4, 1.0) - local) * size;
    col = mix(vec3(0.5), col, smoothstep(0.5, 1.5, min(edge.x, edge.y)));
    return vec4(col, 0.92);
}

void main() {
    vec2 c = parameter();
    // Two-by-two supersampling: the boundary is infinitely detailed.
    vec3 col = vec3(0.0);
    for (int s = 0; s < 4; s++) {
        vec2 offset = vec2(float(s & 1), float(s >> 1)) * 0.5 - 0.25;
        col += julia(planePoint(fragCoord + offset), c);
    }
    col *= 0.25;
    if (inset != 0) {
        vec4 over = inset(fragCoord, c);
        col = mix(col, over.rgb, over.a);
    }
    fragColor = vec4(col, 1.0);
}
