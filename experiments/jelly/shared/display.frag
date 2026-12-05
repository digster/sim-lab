// The image pass of Random Walk: the average of every sample so far, from
// the buffer `accum` (rgb: the sum, a: the count).

void main() {
    vec4 sum = texture(accum, fragCoord / iResolution.xy);
    vec3 col = sum.a > 0.0 ? sum.rgb / sum.a : vec3(0.0);
    fragColor = vec4(finish(max(col, 0.0)), 1.0);
}
