# Sim Lab

A Mac desktop lab for trying out algorithms, materials, graphics effects and simulations. Each algorithm shows its source code next to the output it produces, rendered natively on the GPU, and the source can be in whatever language suits it.

## Status

Planning, plus a throwaway prototype (P0) of the native output pane. No application code exists yet.

- Plan: [docs/PLAN.md](docs/PLAN.md)
- Architecture notes: [ARCHITECTURE.md](ARCHITECTURE.md)
- P0 prototype: [prototype/README.md](prototype/README.md). Build with `cargo build --workspace` inside `prototype/`, run with `cargo run -p p0-app`.

## Requirements (macOS)

- Xcode (for the Metal toolchain) and its command line tools
- Rust 1.92 or newer (via rustup)
- Node and pnpm, from milestone M0 on (the prototype's interface is plain HTML)

## Intended structure

1. **Experiments gallery:** every experiment as a thumbnail and a title.
2. **Experiment page:** the algorithms inside one experiment, each a thumbnail and a title.
3. **Algorithm view:** the code in one pane and its output, still or moving, in another.

## License

[MIT](LICENSE)
