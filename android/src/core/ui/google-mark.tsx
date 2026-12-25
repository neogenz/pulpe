import { Canvas, Group, Path, Skia } from "@shopify/react-native-skia";
import { useMemo } from "react";

const GRID = 48;
/** The four pieces of the « G », in the colours Google gives them. */
const PIECES = [
  {
    color: "#FFC107",
    d: "M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z",
  },
  {
    color: "#FF3D00",
    d: "M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z",
  },
  {
    color: "#4CAF50",
    d: "M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z",
  },
  {
    color: "#1976D2",
    d: "M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z",
  },
] as const;

/** Google's own mark, drawn as the boards draw it: four coloured pieces. */
export function GoogleMark({ size = 18 }: { size?: number }) {
  const paths = useMemo(
    () => PIECES.map((piece) => Skia.Path.MakeFromSVGString(piece.d)),
    [],
  );

  return (
    <Canvas
      style={{ width: size, height: size }}
      importantForAccessibility="no-hide-descendants"
    >
      <Group transform={[{ scale: size / GRID }]}>
        {paths.map((path, index) =>
          path === null ? null : (
            <Path key={index} path={path} color={PIECES[index].color} />
          ),
        )}
      </Group>
    </Canvas>
  );
}
