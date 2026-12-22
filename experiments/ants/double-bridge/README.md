# The Double Bridge

How a crowd picks the shorter of two ways when nobody in it has compared them.

## The idea

In 1989 Simon Goss and colleagues in Brussels gave a colony of Argentine ants a
bridge to its food that parted in two, one branch twice as long as the other. At
first the ants took either. Some minutes later nearly all were on the short one.

It takes two things. Ants are drawn to the branch that smells of more ants, and
**more than in proportion**: with twice the marks, a branch gets well over twice
the ants. And those who happened on the short branch are **back sooner**, so for a
while it has been marked more. The first makes any small lead snowball; the second
sees to it that the short branch usually has the lead.

Usually. If by chance more of the first ants took the long one, that can snowball
too.

## How it works

[`bridge.ts`](bridge.ts) follows single ants. At each fork one chooses by the rule
measured on real ants,

`P(short) = (k + S)² / [(k + S)² + (k + L)²]`, with `k = 20`,

`S` and `L` counting the marks at that fork. She marks it as she steps on, and marks
the other fork as she steps off. [`main.ts`](main.ts) shows one colony and runs 300
more beside it.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Long branch over short | 1: only chance decides |
| n | How much more than in proportion. At 1 there is no snowball |
| k | How many marks before anyone takes notice |
| Scent fades | The real ants' hardly did, on this scale |
| Short branch opens after | |

## What to look for

After an hour, of 300 colonies:

| Setting | Settled on the short | On the long |
|---|---:|---:|
| Two the same | 48% | 48% |
| 1.4 times as long | 59% | 36% |
| Twice as long | **70%** | 26% |
| Three times | 83% | 14% |
| Twice, four times the ants | 78% | 21% |
| Twice, n = 1 | 0% | 0% |
| Twice, the short one opened 5 minutes late | 0% | **100%** |

- **Two the same** still ends with nearly everyone on one of them. Symmetry breaks;
  which way is a coin's toss.
- **Opened late**, the short branch is ignored for ever. Goss's ants did the same.
  Fading is what could free them, but it is a fine line: at 4% a second no colony
  ever makes up its mind.
- **The first minute decides** most of it. Watch one colony's line leave the middle.

## Limits

- Ants here never turn back half-way. Real ones do, more on the long branch, which
  helps them choose the short.

## References

- Simon Goss, Serge Aron, Jean-Louis Deneubourg and Jacques Pasteels,
  "Self-organized shortcuts in the Argentine ant", Naturwissenschaften 76 (1989).
- Jean-Louis Deneubourg, Serge Aron, Simon Goss and Jacques Pasteels, "The
  self-organizing exploratory pattern of the Argentine ant", Journal of Insect
  Behavior 3 (1990): the rule.
