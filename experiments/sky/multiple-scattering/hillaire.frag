// Hillaire's sky, the image: each pixel reads the sky-view table (table 3)
// in its direction, adds the sun's disk (dimmed by the transmittance from
// table 1) and, below the horizon, the ground.

void main() {
    vec3 dir = viewDirection(fragCoord);
    vec3 sun = sunDirection();
    float sunAz = atan(sun.x, -sun.z);
    float az = atan(dir.x, -dir.z) - sunAz;
    az = abs(mod(az + PI, 2.0 * PI) - PI);
    float elevation = asin(clamp(dir.y, -1.0, 1.0));
    vec3 col = textureLod(skyview, vec2(az / PI, elevationToV(elevation)), 0.0).rgb;
    vec3 o = observer();
    float tGround = raySphere(o, dir, R_GROUND).x;
    if (tGround > 0.0) {
        // The ground, lit by the sun through the air, seen through the air
        // between (roughly: extinction at the ground over the distance).
        vec3 g = o + dir * tGround;
        vec3 n = normalize(g);
        // Drawn in the shared colour; *Ground albedo* is what the light
        // bouncing off the ground adds to the sky (table 2).
        col += groundLight(n, sun, transmittanceToSpace(g, sun)) * exp(-extinction(0.0, true) * tGround);
    } else {
        col += sunDisk(dir, transmittanceToSpace(o, dir));
    }
    fragColor = vec4(finish(col), 1.0);
}
