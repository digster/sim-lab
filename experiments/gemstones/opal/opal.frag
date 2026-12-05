// Opal: play of colour from a crystal of tiny spheres.
//
// Precious opal is made of silica spheres, 150 to 350 nanometres across,
// stacked in regular layers, with water and silica filling the gaps. The
// layers act like the lines of a diffraction grating in three dimensions:
// light reflecting off stacked planes a distance d apart adds up only at
// the wavelength that fits Bragg's law,
//
//     λ = 2 n d cos θ          (first order)
//
// where θ is the angle between the light and the planes' normal and n ≈ 1.45
// the mean index. And it only reflects towards the eye if the planes are
// oriented to mirror the light there: their normal near the half vector of
// light and eye. An opal is a mosaic of small domains, each a crystal with
// its own spacing and orientation, so as the stone or the light moves,
// patches flash one colour after another.
//
// Here each domain is a cell of a 3D Voronoi pattern just under the dome's
// surface, with a random plane normal (leaning towards vertical, as opal
// layers often do), spacing and brilliance. Each spotlight's light,
// refracted into the stone, lights a domain if the domain's normal is close
// to the half vector; its colour is the Bragg wavelength. The light tent,
// being broad, always lights each domain a little at its own Bragg colour.
// The body is milky (white opal) or dark (black opal, whose dark body makes
// the colours stand out). Scene in ../shared/gem.glsl and dome.glsl.

const float INDEX = 1.45;

vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
}

// The domain at stone-space point q: its id (a cell of a jittered grid),
// and how far q is from the domain's border (the difference of the
// distances to the nearest and second-nearest cell centres).
vec3 domainAt(vec3 q, out float border) {
    vec3 g = floor(q);
    vec3 best = g;
    float nearest = 1e9;
    float second = 1e9;
    for (int z = -1; z <= 1; z++) {
        for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
                vec3 cell = g + vec3(x, y, z);
                vec3 centre = cell + hash33(cell);
                float d = length(q - centre);
                if (d < nearest) {
                    second = nearest;
                    nearest = d;
                    best = cell;
                } else if (d < second) {
                    second = d;
                }
            }
        }
    }
    border = second - nearest;
    return best;
}

// Smooth noise, for bending each domain's layers a little.
float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    float a = hash33(i).x;
    float b = hash33(i + vec3(1, 0, 0)).x;
    float c = hash33(i + vec3(0, 1, 0)).x;
    float d = hash33(i + vec3(1, 1, 0)).x;
    float e = hash33(i + vec3(0, 0, 1)).x;
    float f1 = hash33(i + vec3(1, 0, 1)).x;
    float g = hash33(i + vec3(0, 1, 1)).x;
    float h = hash33(i + vec3(1, 1, 1)).x;
    return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, f1, f.x), mix(g, h, f.x), f.y), f.z);
}

// The colour a domain reflects for light arriving from `towardsLight` to
// the eye at `towardsEye` (both inside the stone): its Bragg colour,
// strong when its planes mirror the light to the eye.
vec3 bragg(vec3 normal, float spacing, vec3 towardsLight, vec3 towardsEye, float sharpness) {
    vec3 h = normalize(towardsLight + towardsEye);
    float align = pow(abs(dot(normal, h)), sharpness);
    float cosTheta = abs(dot(normal, towardsLight));
    vec3 col = vec3(0.0);
    // First and second orders: large spheres also reflect a second, shorter
    // wavelength.
    for (int m = 1; m <= 2; m++) {
        float nm = 2.0 * INDEX * spacing * cosTheta / float(m);
        if (nm > 380.0 && nm < 720.0) {
            col += wavelengthColor(nm) * (m == 1 ? 1.0 : 0.4);
        }
    }
    return col * align;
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
    vec3 p = r.origin + r.dir * t;
    float F = fresnel(clamp(-dot(r.dir, n), 0.0, 1.0), 1.0 / INDEX);
    vec3 reflection = F * studio(toWorld(reflect(r.dir, n)));
    vec3 inward = into(r.dir, n, INDEX);
    vec3 towardsEye = -inward;
    // The domain a little way under the surface.
    vec3 q = (p + inward * 0.06) * patchSize;
    float border;
    vec3 cell = domainAt(q, border);
    vec3 h = hash33(cell + 7.1);
    // Each domain's layers lean its own way (towards vertical, as opal's
    // often do) and are gently bent, so its colour rolls across it.
    vec3 bend = vec3(noise3(q * 2.5), noise3(q * 2.5 + 17.0), noise3(q * 2.5 + 31.0)) - 0.5;
    vec3 normal = normalize(mix(normalize(h * 2.0 - 1.0), vec3(0.0, 1.0, 0.0), 0.45) + bend * 0.5);
    float spacing = mix(190.0, 330.0, hash33(cell + 3.3).x);
    float quality = smoothstep(0.25, 0.6, hash33(cell + 5.9).y);

    vec3 play = vec3(0.0);
    for (int i = 0; i < 8; i++) {
        vec3 l = transpose(turntable()) * spotlight(i);
        vec3 towardsLight = -into(-l, n, INDEX);
        play += SPOT * bragg(normal, spacing, towardsLight, towardsEye, 60.0) * 6.0;
    }
    // The tent: whichever direction a domain mirrors into the eye, the tent
    // is probably there, so each domain glows at its own colour.
    vec3 mirrored = reflect(-towardsEye, normal);
    float fromTent = smoothstep(-0.1, 0.4, toWorld(mirrored).y);
    play += bragg(normal, spacing, mirrored, towardsEye, 1.0) * TENT * 0.6 * fromTent;
    // Domains fade out towards their borders, where the crystal is
    // disordered.
    play *= quality * brilliance * smoothstep(0.0, 0.18, border);

    vec3 body = pow(bodyColor, vec3(2.2)) * TENT * 0.8;
    vec3 col = reflection + (1.0 - F) * (body + play);
    if (show == 1) {
        col = (1.0 - F) * play;
    }
    fragColor = vec4(finish(col), 1.0);
}
