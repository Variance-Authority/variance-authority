import { PNG } from 'pngjs';

/** A PNG no renderer here painted: `paint` answers the red, green and blue of each pixel. */
export function screenshot(
  paint: (x: number, y: number) => readonly [number, number, number],
  { width, height }: { readonly width: number; readonly height: number } = { width: 40, height: 24 },
): Buffer {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      image.data.set([...paint(x, y), 255], (y * width + x) * 4);
    }
  }
  return PNG.sync.write(image);
}
