// Shared by the source map and error location tests.

// What the core serves for this TypeScript (simlab_core::typescript):
//   1 interface P { x: number }
//   2
//   3 export function draw(lab: { width: number }): void {
//   4   const p: P = { x: 1 };
//   5   // line 5
//   6   (lab as any).boom(p.x);
//   7 }
// Vite rewrites source-map comments in modules it transforms, even inside
// strings, so the comment is put together from parts.
export const MAP =
  "eyJ2ZXJz" +
  "aW9uIjozLCJuYW1lcyI6W10sInNvdXJjZXMiOlsibWFpbi50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbnRlcmZhY2UgUCB7IHg6IG51bWJlciB9XG5cbmV4cG9ydCBmdW5jdGlvbiBkcmF3KGxhYjogeyB3aWR0aDogbnVtYmVyIH0pOiB2b2lkIHtcbiAgY29uc3QgcDogUCA9IHsgeDogMSB9O1xuICAvLyBsaW5lIDVcbiAgKGxhYiBhcyBhbnkpLmJvb20ocC54KTtcbn1cbiJdLCJtYXBwaW5ncyI6IkFBRUEsT0FBTyxTQUFTLEtBQUssS0FBOEI7Q0FDakQsTUFBTSxJQUFPLEVBQUUsR0FBRyxHQUFHOztBQUVyQixDQUFDLElBQVksS0FBSyxFQUFFLEVBQUUifQ==";
export const SERVED = `export function draw(lab) {
\tconst p = { x: 1 };
\t// line 5
\tlab.boom(p.x);
}

${["//# source", "MappingURL=data:application/json;charset=utf-8;base64,"].join("")}${MAP}
`;
