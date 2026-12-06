// The Preetham sky (Preetham, Shirley and Smits, 1999): a formula fitted to
// a physically based simulation of clear skies, so the sky costs a few
// exponentials per pixel.
//
// Brightness and colour (in the CIE xyY colour space) follow the Perez
// distribution, which describes how a clear sky brightens towards the
// horizon and around the sun:
//   F(θ, γ) = (1 + A e^(B / cos θ)) (1 + C e^(Dγ) + E cos²γ),
// θ the view's angle from the zenith and γ its angle from the sun. For each
// of Y, x and y the value is its zenith value times F(θ, γ) / F(0, θs).
// The five coefficients and the zenith values are polynomials in the sun's
// angle θs and the **turbidity** T (how hazy the air is: 2 very clear,
// 3 clear, 6 hazy, 10 thick haze), fitted by Preetham et al. (their
// appendix). The model only covers the sun above the horizon. Here the
// shared *Haze* parameter sets the turbidity: T = 2 + 1.5 × haze (3.5 at
// the default).

float perez(float cosTheta, float gamma, float cosGamma, float A, float B, float C, float D, float E) {
    return (1.0 + A * exp(B / max(cosTheta, 0.01))) * (1.0 + C * exp(D * gamma) + E * cosGamma * cosGamma);
}

void main() {
    vec3 dir = viewDirection(fragCoord);
    vec3 sun = sunDirection();
    float T = 2.0 + 1.5 * haze;
    // The sun's zenith angle; the model has no answer below the horizon,
    // so the sun is held at it.
    float thetaS = min(acos(clamp(sun.y, -1.0, 1.0)), PI / 2.0 - 0.001);
    float cosThetaS = cos(thetaS);
    // Looking below the horizon: the view at the horizon (the ground is
    // drawn over it below).
    float cosTheta = max(dir.y, 0.001);
    float cosGamma = clamp(dot(dir, sun), -1.0, 1.0);
    float gamma = acos(cosGamma);

    // Perez coefficients for Y, x and y (Preetham et al., Appendix A.2).
    vec3 A = vec3(0.1787 * T - 1.4630, -0.0193 * T - 0.2592, -0.0167 * T - 0.2608);
    vec3 B = vec3(-0.3554 * T + 0.4275, -0.0665 * T + 0.0008, -0.0950 * T + 0.0092);
    vec3 C = vec3(-0.0227 * T + 5.3251, -0.0004 * T + 0.2125, -0.0079 * T + 0.2102);
    vec3 D = vec3(0.1206 * T - 2.5771, -0.0641 * T - 0.8989, -0.0441 * T - 1.6537);
    vec3 E = vec3(-0.0670 * T + 0.3703, -0.0033 * T + 0.0452, -0.0109 * T + 0.0529);

    // Zenith luminance (kcd/m²) and chromaticity (Appendix A.2).
    float chi = (4.0 / 9.0 - T / 120.0) * (PI - 2.0 * thetaS);
    float Yz = (4.0453 * T - 4.9710) * tan(chi) - 0.2155 * T + 2.4192;
    float t2 = thetaS * thetaS;
    float t3 = t2 * thetaS;
    float xz = T * T * (0.00166 * t3 - 0.00375 * t2 + 0.00209 * thetaS)
        + T * (-0.02903 * t3 + 0.06377 * t2 - 0.03202 * thetaS + 0.00394)
        + (0.11693 * t3 - 0.21196 * t2 + 0.06052 * thetaS + 0.25886);
    float yz = T * T * (0.00275 * t3 - 0.00610 * t2 + 0.00317 * thetaS)
        + T * (-0.04214 * t3 + 0.08970 * t2 - 0.04153 * thetaS + 0.00516)
        + (0.15346 * t3 - 0.26756 * t2 + 0.06670 * thetaS + 0.26688);

    vec3 zenith = vec3(Yz, xz, yz);
    vec3 Yxy;
    for (int i = 0; i < 3; i++) {
        float f = perez(cosTheta, gamma, cosGamma, A[i], B[i], C[i], D[i], E[i]);
        float f0 = perez(1.0, thetaS, cosThetaS, A[i], B[i], C[i], D[i], E[i]);
        Yxy[i] = zenith[i] * f / f0;
    }
    // xyY to XYZ to linear sRGB; luminance scaled to this lab's sky units.
    float Y = Yxy.x * 0.03;
    vec3 XYZ = vec3(Yxy.y / Yxy.z * Y, Y, (1.0 - Yxy.y - Yxy.z) / Yxy.z * Y);
    vec3 col = vec3(3.2406 * XYZ.x - 1.5372 * XYZ.y - 0.4986 * XYZ.z, -0.9689 * XYZ.x + 1.8758 * XYZ.y + 0.0415 * XYZ.z,
        0.0557 * XYZ.x - 0.2040 * XYZ.y + 1.0570 * XYZ.z);
    col = max(col, 0.0);
    // Fade to night as the sun sets past the model's range.
    col *= smoothstep(-6.0, 0.0, sunElevation);
    // The sun, dimmed and reddened roughly by the air mass it shines through.
    float airMass = 1.0 / max(cosThetaS + 0.15 * pow(93.885 - degrees(thetaS), -1.253), 0.03);
    vec3 sunT = exp(-vec3(0.08, 0.16, 0.34) * airMass * (T / 3.0));
    col += sunDisk(dir, sunT) * step(0.0, sunElevation);
    if (dir.y < 0.0) {
        // The ground (shared colour), lit through the same rough air mass.
        col = groundLight(vec3(0.0, 1.0, 0.0), sun, sunT * step(0.0, sunElevation));
    }
    fragColor = vec4(finish(col), 1.0);
}
