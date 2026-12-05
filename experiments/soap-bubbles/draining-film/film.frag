// Draining film: the film itself, a buffer pass over the whole sphere. The
// buffer `film` is a latitude-longitude map (u: longitude, v: latitude,
// bottom to top) holding
//
//   x  the film's thickness, in micrometres
//   yz a stirring flow (east, north), in radians of the sphere per second
//
// Each step:
// - **Drainage.** Gravity pulls the water in the film down along the
//   sphere. A thin film drains like a viscous sheet: its speed grows with
//   the square of its thickness and with the slope, v = −k h² cos φ (φ the
//   latitude). Where that flow spreads out (the top) the film thins, where
//   it gathers (the bottom) it thickens: for a slowly varying film,
//   ∂h/∂t = −2k h³ sin φ, which also makes thinning slow down as the film
//   gets thin, as it does in real bubbles. (The matching thickening at the
//   bottom, ∝ h³, would run away in under a second in this crude form, so
//   only the thinning is applied; the drained water simply flows down.)
// - **Stirring.** Slow swirls (curl noise: the swirling flow of a gently
//   changing noise field, which neither spreads nor gathers) carry the
//   colours round; pressing the pointer on the bubble "blows" on it,
//   adding a vortex there that dies away in a couple of seconds.
// - **Evaporation** thins the film everywhere, a little.
// Everything is carried along the flow by tracing back where it came from
// (semi-Lagrangian advection). When `life` says a new bubble was blown, the
// film starts over: thick, with a little noise.

const float DRAIN = 0.6;

// The sphere point and its east and north directions at map coordinates.
vec3 spherePoint(vec2 uv) {
    float lon = (uv.x - 0.5) * 2.0 * PI;
    float lat = (uv.y - 0.5) * PI;
    return vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
}

// Curl noise: a swirling flow on the map from a noise potential.
vec2 swirlFlow(vec2 uv, float t) {
    vec3 p = spherePoint(uv);
    float e = 0.01;
    vec3 q = p * 2.5 + vec3(0.0, 0.0, t * 0.07);
    float n = noise(q);
    float nu = noise(spherePoint(uv + vec2(e, 0.0)) * 2.5 + vec3(0.0, 0.0, t * 0.07));
    float nv = noise(spherePoint(uv + vec2(0.0, e)) * 2.5 + vec3(0.0, 0.0, t * 0.07));
    return vec2(nv - n, -(nu - n)) / e * 0.012;
}

void main() {
    vec2 uv = fragCoord / iResolution.xy;
    float lat = (uv.y - 0.5) * PI;
    vec4 life_ = texelFetch(life, ivec2(0, 0), 0);
    if (iStep == 0 || life_.x == 0.0) {
        // A freshly blown bubble: 1.2 µm thick, with a little unevenness.
        float h = 1.2 * (0.9 + 0.2 * noise(spherePoint(uv) * 4.0));
        fragColor = vec4(h, 0.0, 0.0, 0.0);
        return;
    }
    float dt = clamp(iTimeDelta, 0.0, 1.0 / 30.0);
    float coslat = max(cos(lat), 0.05);

    // The flow here: the stored stirring, the swirls, and drainage.
    // (Explicit level: sampling with derivatives needs uniform control
    // flow, which the early return above ends.)
    vec4 here = textureLod(film, uv, 0.0);
    vec2 flow = here.yz + swirlFlow(uv, iTime) * swirl;
    flow.y -= DRAIN * drainage * here.x * here.x * cos(lat);
    // Radians per second to map units per second.
    vec2 move = flow / vec2(2.0 * PI * coslat, PI) * dt;
    vec4 from = textureLod(film, uv - move, 0.0);

    float h = from.x;
    // Thinning where drainage spreads out (the upper half).
    h -= 2.0 * DRAIN * drainage * h * h * h * max(sin(lat), 0.0) * dt;
    h -= evaporation * 0.005 * dt;
    h = min(h, 3.0);
    vec2 stir = from.yz * exp(-dt / 2.0);

    // Blowing: a vortex around the point of the bubble under the pointer.
    if (iMouse.z > 0.5 && iMouse.w > 0.5) {
        Ray ray = cameraRay(iMouse.xy);
        vec2 hits = sphereHits(ray, vec3(0.0), 1.0);
        if (hits.x > 0.0) {
            vec3 q = normalize(ray.origin + ray.dir * hits.x);
            vec3 p = spherePoint(uv);
            float angle = acos(clamp(dot(p, q), -1.0, 1.0));
            if (angle < 0.6) {
                vec3 around = cross(q, p) * (1.0 - angle / 0.6) * 3.0;
                float lon = (uv.x - 0.5) * 2.0 * PI;
                vec3 east = vec3(-sin(lon), 0.0, cos(lon));
                vec3 north = vec3(-sin(lat) * cos(lon), cos(lat), -sin(lat) * sin(lon));
                stir += vec2(dot(around, east), dot(around, north)) * dt * 4.0;
            }
        }
    }
    fragColor = vec4(max(h, 0.0), stir, 0.0);
}
