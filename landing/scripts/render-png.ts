import { Resvg } from "@resvg/resvg-js";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import satori from "satori";
import { fileURLToPath } from "url";

const FONTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "fonts");

const POPPINS = {
  400: "Poppins-Regular.ttf",
  500: "Poppins-Medium.ttf",
  600: "Poppins-SemiBold.ttf",
  700: "Poppins-Bold.ttf",
} as const;

export function loadPoppins(weights: (keyof typeof POPPINS)[]) {
  return weights.map((weight) => ({
    name: "Poppins",
    data: readFileSync(join(FONTS_DIR, POPPINS[weight])),
    weight,
    style: "normal" as const,
  }));
}

export async function renderPng(
  element: unknown,
  {
    width,
    height,
    fonts,
  }: Pick<
    Extract<Parameters<typeof satori>[1], { width: number; height: number }>,
    "width" | "height" | "fonts"
  >,
) {
  const svg = await satori(element as React.ReactNode, {
    width,
    height,
    fonts,
  });
  return new Resvg(svg, { fitTo: { mode: "width", value: width } })
    .render()
    .asPng();
}
