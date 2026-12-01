import { describe, expect, it } from "vitest";
import { initialNav, navReducer, type Route } from "./navigation";

const exp: Route = { screen: "experiment", experimentId: "water" };
const alg = (id: string): Route => ({ screen: "algorithm", experimentId: "water", algorithmId: id });

describe("navReducer", () => {
  it("pushes on go and pops on back", () => {
    let s = navReducer(initialNav, { type: "go", route: exp });
    s = navReducer(s, { type: "go", route: alg("a") });
    expect(s.history).toHaveLength(2);
    s = navReducer(s, { type: "back" });
    expect(s.route).toEqual(exp);
    s = navReducer(s, { type: "back" });
    expect(s.route).toEqual({ screen: "gallery" });
    expect(navReducer(s, { type: "back" })).toBe(s);
  });

  it("does not stack the same route twice", () => {
    const s = navReducer(navReducer(initialNav, { type: "go", route: exp }), { type: "go", route: exp });
    expect(s.history).toHaveLength(1);
  });

  it("replace keeps Back pointing at the experiment", () => {
    let s = navReducer(navReducer(initialNav, { type: "go", route: exp }), { type: "go", route: alg("a") });
    s = navReducer(s, { type: "replace", route: alg("b") });
    expect(s.route).toEqual(alg("b"));
    expect(navReducer(s, { type: "back" }).route).toEqual(exp);
  });
});
