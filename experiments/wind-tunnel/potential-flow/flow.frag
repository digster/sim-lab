// Potential flow: the textbook solution, worked out exactly at every pixel.
//
// For an ideal fluid (no viscosity) that does not rotate, the flow is the
// gradient of a potential, and in 2D the velocity is the derivative of a
// complex potential W(z). Round a circle of radius R centred at μ, in a
// stream of speed U coming in at angle α, with circulation Γ:
//
//     W(ζ) = U ((ζ − μ) e^{−iα} + R² e^{iα} / (ζ − μ)) + (iΓ / 2π) log(ζ − μ)
//
// The Joukowski transform z = ζ + c²/ζ maps the circle onto an airfoil
// (or a flat plate), and the flow with it: the velocity there is
// dW/dz = (dW/dζ) / (dz/dζ). One more condition fixes Γ: the flow must
// leave the sharp trailing edge smoothly (the Kutta condition), which
// gives Γ = 4πUR sin(α + β), β the angle of the trailing edge seen from μ.
// For the cylinder there is no sharp edge, so Γ is free: spin it and the
// flow is deflected (the Magnus effect).
//
// Streamlines are contours of ψ = Im W; dashes along them move with the
// potential φ = Re W, so they flow; pressure follows from Bernoulli,
// Cp = 1 − |v|²/U². What this cannot have: viscosity, so no boundary layer,
// no drag and no wake (d'Alembert's paradox). Shared code in
// ../shared/tunnel.glsl.

const float U = 1.0;

void main() {
    bool inTunnel;
    vec2 p = tunnelAt(fragCoord, inTunnel);
    if (!inTunnel) {
        fragColor = vec4(BACKGROUND, 1.0);
        return;
    }
    vec2 z = toLocal(p);
    vec2 zeta = shape == SHAPE_CYLINDER ? z : preimage(z);
    vec2 mu = shape == SHAPE_CYLINDER ? vec2(0.0) : circleCentre();
    float R = shape == SHAPE_CYLINDER ? CYLINDER : circleRadius();
    if (zeta.x > 1e8 || length(zeta - mu) < R) {
        fragColor = vec4(OBSTACLE_COLOR, 1.0);
        return;
    }
    float a = radians(angle);
    float gamma;
    if (shape == SHAPE_CYLINDER) {
        // Spin: up to the circulation where the two stagnation points meet.
        gamma = spin * 4.0 * PI * U * R;
    } else {
        vec2 te = vec2(JC, 0.0) - mu;
        float beta = -atan(te.y, te.x);
        gamma = 4.0 * PI * U * R * sin(a + beta);
    }
    vec2 s = zeta - mu;
    // W and dW/dζ.
    vec2 W = U * (cmul(s, cexp_i(-a)) + R * R * cdiv(cexp_i(a), s));
    // (iΓ/2π) log s = (iΓ/2π)(ln|s| + i arg s) = (−Γ arg s / 2π, Γ ln|s| / 2π)
    W += gamma / (2.0 * PI) * vec2(-atan(s.y, s.x), log(length(s)));
    vec2 dW = U * (cexp_i(-a) - R * R * cdiv(cexp_i(a), cmul(s, s))) + cdiv(vec2(0.0, gamma / (2.0 * PI)), s);
    if (shape != SHAPE_CYLINDER) {
        dW = cdiv(dW, vec2(1.0, 0.0) - cdiv(vec2(JC * JC, 0.0), cmul(zeta, zeta)));
    }
    // dW/dz = u − iv, in the obstacle's frame; turn back to the tunnel's.
    vec2 local = vec2(dW.x, -dW.y);
    vec2 v = vec2(cos(a) * local.x + sin(a) * local.y, -sin(a) * local.x + cos(a) * local.y);
    float speed = length(v);
    float psi = W.y;
    float phi = W.x;

    vec3 col;
    if (view == 1) {
        col = ramp(speed / (2.0 * U));
    } else if (view == 2) {
        float cp = 1.0 - speed * speed / (U * U);
        col = diverging(cp * 0.5);
    } else {
        // Dim, tinted by speed: faster flow is bluer.
        col = mix(BACKGROUND, vec3(0.08, 0.2, 0.38), clamp(speed / (2.0 * U), 0.0, 1.0));
    }
    // Streamlines (contours of ψ, a pixel wide at any zoom), with dashes
    // moving along them at the flow's pace.
    float lines = psi * 24.0;
    float line = 1.0 - smoothstep(0.5, 1.5, abs(fract(lines + 0.5) - 0.5) / max(fwidth(lines), 1e-4));
    float dash = smoothstep(0.35, 0.5, fract(phi * 6.0 - iTime * 1.2));
    col = mix(col, vec3(0.92, 0.95, 1.0), line * (0.35 + 0.65 * dash));
    fragColor = vec4(col, 1.0);
}
