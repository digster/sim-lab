// Flat space: light travels in straight lines, as if the black hole had no
// gravity. The horizon is a black ball of radius 2 and the disk a flat ring:
// what a black hole would look like if it did not bend light.

void main() {
    Ray ray = cameraRay(fragCoord);
    vec3 col = vec3(0.0);
    // The light's angular momentum about the y axis (for the disk's shift):
    // the light travels from the scene to the camera, against the ray.
    float L = -cross(ray.origin, ray.dir).y;
    // Where the ray meets the horizon, if it does.
    float b = dot(ray.origin, ray.dir);
    float h = b * b - (dot(ray.origin, ray.origin) - HORIZON * HORIZON);
    float tHorizon = h > 0.0 ? -b - sqrt(h) : 1e9;
    // Where it crosses the disk's plane.
    float tDisk = -ray.origin.y / ray.dir.y;
    vec3 p = ray.origin + ray.dir * tDisk;
    float r = length(p.xz);
    bool disk = tDisk > 0.0 && tDisk < tHorizon && r > DISK_INNER && r < outer;
    if (disk) {
        col = diskLight(p, L);
    } else if (tHorizon < 1e9 && tHorizon > 0.0) {
        col = vec3(0.0);
    } else {
        col = stars(ray.dir, length(fwidth(ray.dir)));
    }
    fragColor = vec4(finish(col), 1.0);
}
