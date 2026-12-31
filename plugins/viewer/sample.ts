import { Builder, type Point } from "./geometry.ts";

// A chamfered, unthreaded ring for trying the controls before choosing a file.
function ring() {
  const mesh = new Builder();
  const profile = [
    [4, -3],
    [7, -3],
    [8, -2],
    [8, 2],
    [7, 3],
    [4, 3],
  ];
  const corner = (step: number, index: number): Point => {
    const [radius, z] = profile[index % profile.length];
    const angle = ((step % 8) * Math.PI) / 4;
    return [radius * Math.cos(angle), radius * Math.sin(angle), z];
  };
  for (let step = 0; step < 8; step++) {
    for (let i = 0; i < profile.length; i++) {
      mesh.add([
        corner(step, i),
        corner(step + 1, i),
        corner(step + 1, i + 1),
        corner(step, i + 1),
      ]);
    }
  }
  return mesh.build("Example ring");
}
export const example = ring();
