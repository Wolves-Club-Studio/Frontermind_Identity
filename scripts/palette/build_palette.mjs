/* 
  * Role: Build palette CSS from color and gradient tokens
  * Input: design/palette/tokens/colors.tokens.json, design/palette/tokens/gradients.json
  * Output: design/palette/css/palette.css
*/
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const paletteDir = path.join(repositoryRoot, "design", "palette");
const colorsPath = path.join(paletteDir, "tokens", "colors.tokens.json");
const gradientsPath = path.join(paletteDir, "tokens", "gradients.json");
const outputPath = path.join(paletteDir, "css", "palette.css");

const colorsDocument = JSON.parse(await readFile(colorsPath, "utf8"));
const gradientsDocument = JSON.parse(await readFile(gradientsPath, "utf8"));
const colorTokens = new Map();

function collectColorTokens(group, segments = []) {
  for (const [key, value] of Object.entries(group)) {
    if (key.startsWith("$")) continue;

    const tokenPath = [...segments, key];
    if (Object.hasOwn(value, "$value")) {
      const color = value.$value;
      if (
        color.colorSpace !== "srgb" ||
        !Array.isArray(color.components) ||
        color.components.length !== 3 ||
        color.components.some((component) => !Number.isFinite(component) || component < 0 || component > 1) ||
        (color.alpha ?? 1) !== 1
      ) {
        throw new Error(`Unsupported sRGB color token: ${tokenPath.join(".")}`);
      }

      const hex = `#${color.components
        .map((component) => Math.round(component * 255).toString(16).padStart(2, "0"))
        .join("")}`;
      colorTokens.set(tokenPath.join("."), hex);
      continue;
    }

    collectColorTokens(value, tokenPath);
  }
}

collectColorTokens(colorsDocument.color, ["color"]);

const cssLines = [":root {"];
for (const [tokenPath, hex] of colorTokens) {
  cssLines.push(`  --fm-${tokenPath.replaceAll(".", "-")}: ${hex};`);
}

for (const [name, gradient] of Object.entries(gradientsDocument.gradients)) {
  if (
    gradient.type !== "linear" ||
    !Number.isFinite(gradient.angleDeg) ||
    !Array.isArray(gradient.stops) ||
    gradient.stops.length < 2
  ) {
    throw new Error(`Invalid linear gradient: ${name}`);
  }

  const stops = gradient.stops.map(({ color, positionPercent }) => {
    if (!colorTokens.has(color) || !Number.isFinite(positionPercent) || positionPercent < 0 || positionPercent > 100) {
      throw new Error(`Invalid stop in gradient: ${name}`);
    }
    return `var(--fm-${color.replaceAll(".", "-")}) ${positionPercent}%`;
  });

  cssLines.push(`  --fm-gradient-${name.replaceAll(".", "-")}: linear-gradient(${gradient.angleDeg}deg,`);
  cssLines.push(`    ${stops.join(",\n    ")}`);
  cssLines.push("  );");
}

cssLines.push("}", "");
await writeFile(outputPath, cssLines.join("\n"), "utf8");
