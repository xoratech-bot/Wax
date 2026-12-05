// Lists resolved dependencies the Solana platform-tools Cargo (1.84) can't build:
// crates on Rust edition 2024 or with rust-version above 1.84.
// Run inside the toolchain container:
//   cargo metadata --format-version 1 | node scripts/check-deps.js
// Fix offenders with `cargo update -p <crate> --precise <older version>`.
const MAX = [1, 84];

const tooNew = (v) => {
  if (!v) return false;
  const [maj, min] = v.split(".").map(Number);
  return maj > MAX[0] || (maj === MAX[0] && min > MAX[1]);
};

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  const meta = JSON.parse(input);
  const used = new Set(meta.resolve.nodes.map((n) => n.id));
  const bad = meta.packages.filter(
    (p) => used.has(p.id) && (p.edition === "2024" || tooNew(p.rust_version)),
  );
  for (const p of bad) {
    console.log(`${p.name} ${p.version} (edition ${p.edition}, rust-version ${p.rust_version ?? "-"})`);
  }
  console.log(bad.length ? `${bad.length} crates need a newer Rust` : "OK: all crates build with Rust 1.84");
});
