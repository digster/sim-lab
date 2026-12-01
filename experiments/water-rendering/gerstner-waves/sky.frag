// Background: drawn full screen behind the water mesh. Traces a view ray from
// the camera and shades the sky with the same model the water reflects, so
// the horizon meets the haze seamlessly.

vec3 sky(vec3 dir, vec3 sun) {
    float up = clamp(dir.y, 0.0, 1.0);
    vec3 col = mix(vec3(0.66, 0.76, 0.86), vec3(0.18, 0.38, 0.64), pow(up, 0.45));
    float s = max(dot(dir, sun), 0.0);
    return col + vec3(1.0, 0.86, 0.62) * (pow(s, 1200.0) * 8.0 + pow(s, 10.0) * 0.3);
}

void main() {
    // gl_FragCoord has a top-left origin; clip space has y up.
    vec2 ndc = vec2(gl_FragCoord.x / iResolution.x * 2.0 - 1.0, 1.0 - gl_FragCoord.y / iResolution.y * 2.0);
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    vec3 dir = normalize(far.xyz / far.w - cameraPosition);
    // Below the horizon (past the end of the mesh) shows the horizon colour.
    dir.y = max(dir.y, 0.0);

    float elevation = radians(sunHeight);
    vec3 sun = normalize(vec3(0.55 * cos(elevation), sin(elevation), -0.83 * cos(elevation)));
    vec3 col = sky(normalize(dir), sun);
    col = col / (col + vec3(0.6)) * 1.6;
    fragColor = vec4(col, 1.0);
}
