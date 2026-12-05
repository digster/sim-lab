// Cat's eye and star: light scattered by needles inside a domed stone.
//
// Chrysoberyl cat's eye holds countless fine parallel needles; star
// sapphires hold three sets of rutile needles ("silk") at 60° to each
// other, following the crystal. A thin fibre scatters light into a cone
// around its own axis: the light leaves at the same angle to the fibre as
// it arrived (as on hair; Kajiya and Kay's model). So for light from
// direction L to reach the eye at V via a fibre along t,
//
//     V·t = −L·t.
//
// On a flat surface that condition picks out one direction; under a dome,
// the light and the view reach each point bent through a differently
// tilted surface, so the condition holds along a line across the stone: a
// bright band perpendicular to the needles. One set of needles makes the
// cat's eye; three make three bands crossing at 60°: a six-rayed star. As
// the stone or the light moves, the line slides across the dome.
//
// Here the needles' glint at a point is a Gaussian in (V·t + L·t), with V
// and L refracted into the stone at that point, for the key spotlight (and
// a second one, if asked: two lights split the eye in two, the "milk and
// honey" effect jewellers look for). Scene in ../shared/gem.glsl and
// dome.glsl.

const float INDEX = 1.76;

vec3 needle(int k) {
    float a = float(k) * PI / 3.0;
    return vec3(cos(a), 0.0, sin(a));
}

void main() {
    Ray world = cameraRay(fragCoord);
    Ray r = toStone(world);
    float t;
    vec3 n;
    if (!hitDome(r, t, n)) {
        fragColor = vec4(finish(studio(world.dir)), 1.0);
        return;
    }
    float F = fresnel(clamp(-dot(r.dir, n), 0.0, 1.0), 1.0 / INDEX);
    vec3 reflection = F * studio(toWorld(reflect(r.dir, n)));
    vec3 towardsEye = -into(r.dir, n, INDEX);
    int sets = kind == 0 ? 1 : 3;
    vec3 glint = vec3(0.0);
    for (int light = 0; light < 2; light++) {
        if (light >= lights) {
            break;
        }
        // The key spotlight is straight overhead-ish; a second one off to
        // the side.
        vec3 l = light == 0 ? normalize(vec3(0.15, 1.0, 0.25)) : normalize(vec3(-0.6, 0.8, -0.2));
        vec3 towardsLight = -into(-transpose(turntable()) * l, n, INDEX);
        for (int k = 0; k < 3; k++) {
            if (k >= sets) {
                break;
            }
            float s = dot(towardsEye, needle(k)) + dot(towardsLight, needle(k));
            glint += vec3(exp(-s * s / (2.0 * sharpness * sharpness)));
        }
    }
    vec3 body = pow(bodyColor, vec3(2.2)) * TENT;
    // The silk is pale and reflects white light, softly tinted by the body.
    vec3 silkColor = mix(vec3(1.0), pow(bodyColor, vec3(1.0)), 0.3);
    vec3 col = reflection + (1.0 - F) * (body * (1.0 - 0.3 * silk) + silkColor * glint * silk * 1.6);
    fragColor = vec4(finish(col), 1.0);
}
