// The photograph so far: every pixel's light, averaged over the rays traced.

void main() {
    vec4 sum = texture(exposed, fragCoord / iResolution.xy);
    fragColor = vec4(develop(sum.rgb / max(sum.a, 1.0)), 1.0);
}
