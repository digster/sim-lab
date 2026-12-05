// Hair: Marschner's model of light scattering from a hair fibre, on a ball
// of combed hair.
//
// A hair is a long, slightly elliptical cylinder of keratin (index 1.55),
// pigmented inside, with its surface scales tilted a few degrees towards the
// tip. Marschner et al. (2003) followed light round such a fibre and found
// three main ways out, each a cone around the fibre at a slightly shifted
// angle:
//   R    reflected off the surface: white, shifted towards the root;
//   TT   in, through, out the far side: coloured by the pigment, forward;
//   TRT  in, reflected off the inside of the far wall, out: coloured, and
//        shifted towards the tip, so it shows as a second, coloured
//        highlight below the white one.
// Each lobe is a longitudinal Gaussian M(θh − α, β) (θh the mean of the
// light's and the view's angles to the fibre; α the scale tilt's shift; β
// the roughness) times an azimuthal term N(φ) round the fibre (this uses
// the simple forms common in real-time renderers), over cos²θd.
// Kajiya and Kay's older model (1989) is one white lobe and a diffuse term;
// choose it to compare. The ball's hair flows from the crown downwards with
// a gentle swirl; strands differ slightly in tilt and colour. Scene in
// ../shared/fabric.glsl.

float gauss(float x, float width) {
    return exp(-x * x / (2.0 * width * width)) / (width * 2.5066283);
}

// The direction of the hair at a point of the unit sphere, and the ball's
// strand pattern.
vec3 hairTangent(vec3 n) {
    vec3 down = normalize(vec3(0.0, -1.0, 0.0) + n * n.y);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + 1e-4);
    float swirl = 0.35 * sin(atan(n.z, n.x) * 2.0 + n.y * 3.0);
    return normalize(down + east * swirl);
}

void main() {
    Ray r = cameraRay(fragCoord);
    float b = dot(r.origin, r.dir);
    float c = dot(r.origin, r.origin) - 1.0;
    float disc = b * b - c;
    if (disc < 0.0) {
        fragColor = vec4(finish(backdrop(r.dir)), 1.0);
        return;
    }
    vec3 n = normalize(r.origin + r.dir * (-b - sqrt(disc)));
    vec3 t = hairTangent(n);
    vec3 v = -r.dir;
    // Strands: a coordinate across the flow, finely striped.
    // Strands: clumps across the flow (two scales of noise, stretched along
    // the hair), each with its own tilt and shade, and dark gaps between
    // them where the hair behind is shadowed. The hair runs down from the
    // crown, so longitude (bent by the same swirl) is the coordinate across
    // it.
    float longitude = atan(n.z, n.x) - 0.35 * sin(atan(n.z, n.x) * 2.0 + n.y * 3.0) * n.y;
    vec2 q = vec2(longitude * 26.0, n.y * 2.5);
    float strand = 0.6 * noise(q) + 0.4 * noise(q * vec2(3.1, 1.0) + 7.0);
    float gap = smoothstep(0.15, 0.45, strand);
    float tilt = radians(scaleTilt) + (strand - 0.5) * 0.15;
    float rough = radians(roughness);
    vec3 pigment = pow(hairColor, vec3(2.2)) * (0.55 + 0.9 * strand);
    vec3 col = pigment * ambient(n) * 0.6;
    for (int i = 0; i < 2; i++) {
        vec3 l = i == 0 ? keyDirection() : rimDirection();
        vec3 lc = i == 0 ? keyColor() : rimColor();
        float sinI = clamp(dot(l, t), -1.0, 1.0);
        float sinR = clamp(dot(v, t), -1.0, 1.0);
        float thetaI = asin(sinI);
        float thetaR = asin(sinR);
        float thetaH = 0.5 * (thetaI + thetaR);
        float thetaD = 0.5 * (thetaI - thetaR);
        float cosD = max(cos(thetaD), 0.2);
        // The azimuth between light and view round the fibre.
        vec3 lp = normalize(l - t * sinI + 1e-5);
        vec3 vp = normalize(v - t * sinR + 1e-5);
        float cosPhi = clamp(dot(lp, vp), -1.0, 1.0);
        float phi = acos(cosPhi);
        // Fresnel at the fibre's surface, roughly at half the angle.
        float f0 = 0.0458; // ((1.55 − 1)/(1.55 + 1))²
        float F = f0 + (1.0 - f0) * pow(1.0 - cosD * sqrt(0.5 + 0.5 * cosPhi), 5.0);
        float mR = gauss(thetaH + 2.0 * tilt, rough);
        float mTT = gauss(thetaH - tilt, rough * 0.5);
        float mTRT = gauss(thetaH - 4.0 * tilt, rough * 2.0);
        float nR = 0.25 * cos(phi * 0.5) * F;
        vec3 nTT = pigment * 1.4 * exp(-pow(PI - phi, 2.0) / (2.0 * 0.35 * 0.35)) * (1.0 - F);
        vec3 nTRT = pigment * pigment * 2.0 * 0.25 * cos(phi * 0.5) * (1.0 - F);
        vec3 s;
        if (model == 1) {
            // Kajiya-Kay: a diffuse term from sin(t, l) and one white cone.
            float sinTL = sqrt(max(1.0 - sinI * sinI, 0.0));
            float sinTV = sqrt(max(1.0 - sinR * sinR, 0.0));
            float kk = pow(max(sinTL * sinTV - sinI * sinR, 0.0), 80.0);
            s = pigment / PI * sinTL + vec3(0.25) * kk;
        } else {
            vec3 lobeR = vec3(mR * nR);
            vec3 lobeTT = mTT * nTT;
            vec3 lobeTRT = mTRT * nTRT;
            s = show == 1 ? lobeR : (show == 2 ? lobeTT : (show == 3 ? lobeTRT : lobeR + lobeTT + lobeTRT));
            s = s / (cosD * cosD) * max(cos(thetaI), 0.0);
            // Light scattered many times between hairs: a soft pigmented glow.
            if (show == 0) {
                s += pigment * 0.15 * max(dot(n, l) * 0.5 + 0.5, 0.0);
            }
        }
        // Hair facing away from a light is shadowed by the hair in front.
        float shadow = smoothstep(-0.3, 0.3, dot(n, l));
        col += s * lc * shadow * gap;
    }
    fragColor = vec4(finish(col), 1.0);
}
