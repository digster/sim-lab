# Sewn and Worn

How do you make a round thing of flat cloth? Tailors know.

## The idea

One could model a dress as a shape. But a dress has no shape. On a hanger it is one thing, on a dancer another. What it *has* is a **pattern**: flat pieces, and which edges are sewn to which. Everything else happens.

So do as a tailor does.

1. **Cut** a front and a back, flat ([`pattern.ts`](pattern.ts)).
2. **Hang** them before and behind the figure, who holds out both arms.
3. **Sew.** Between each pair of corners along a seam goes a thread that gets shorter, until both are in the same place. Meanwhile the cloth weighs nothing.
4. **Join.** The pairs become single corners. Now it is one tube of cloth.
5. **Let go.** Weight comes on, the arms come down, and the figure moves.

## How it works

- The pieces keep their measures. All rest lengths are those on the flat cloth, however bent it is now.
- The figure ([`body.ts`](body.ts)) is fourteen capsules, moved by a dozen angles. In each of fourteen small steps a frame it moves a little, and cloth caught between arm and body is pushed out by both.
- Friction holds it: without, a skirt slides down. (While it is sewn there is none, so that seams find their place.)
- Corners near a seam may come near each other while it is sewn. Elsewhere front and back must not pass through each other ([Cloth on Cloth](../self-collision/README.md)), or they would be sewn up tangled.
- Shoulder seams close *above* the shoulders, for the pieces are hung nine centimetres too high. Otherwise they would close inside the body.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Garment | Summer dress, long gown, skirt, shirt, and a poncho, which is one square with a hole |
| The figure | Stands, walks, twirls, dances |
| Stiffness against folding | From silk to felt |
| Friction, Wind | |
| Show | The garment alone, or how stretched it is |
| Pull at the cloth, R | |

## What to look for

- **The sewing**, in the first second and a half. Yellow threads.
- **Folds.** Nobody put them there. A skirt has more cloth at its hem than fits round the legs, and it has to go somewhere.
- **Twirls.** The hem flies out, and goes on turning when the figure has stopped. Stiff cloth stands out more: a skirt's hem reaches 44 cm from the middle at a stiffness of 3, and 28 cm at 0.
- **The garment alone.** Somebody is plainly inside.
- **How stretched.** Look at shoulders and hips. That is where clothes wear out.

## Limits

- The body moves the cloth, and the cloth never the body.
- A puppet of capsules has no skin that gives, and corners now and then show at an armpit.
- Seams here bend as freely as air. Real ones are stiffer than the cloth, and show.

## References

- Pascal Volino and Nadia Magnenat-Thalmann, *Virtual Clothing* (2000).
- David Baraff and Andrew Witkin, "Large Steps in Cloth Simulation", SIGGRAPH (1998), whose dancers wore shirts sewn like this.
- Nobuyuki Umetani, Danny Kaufman, Takeo Igarashi and Eitan Grinspun, "Sensitive Couture for Interactive Garment Modeling and Editing", SIGGRAPH (2011): change the pattern and see the dress follow.
