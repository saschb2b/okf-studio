import { describe, expect, it } from "vitest";
import { inkOn } from "@/features/viz/labels.ts";
import { VIZ_FALLBACK } from "@/features/viz/nivoTheme.ts";
import { buildTypePalette } from "@/shared/theme.ts";

describe("chart label contrast", () => {
  const types = Array.from({ length: 24 }, (_, i) => String(i));

  it("uses dark ink on the pale fills in a dark workspace", () => {
    const dark = { ...VIZ_FALLBACK, bg: VIZ_FALLBACK.text, text: VIZ_FALLBACK.bg };
    const palette = buildTypePalette(types, true);
    for (const type of types) expect(inkOn(palette.color(type), dark)).toBe(dark.bg);
  });

  it("uses the lightest available ink on dark type fills", () => {
    const palette = buildTypePalette(types, false);
    for (const type of types) {
      expect(inkOn(palette.color(type), VIZ_FALLBACK)).toBe(VIZ_FALLBACK.bgElev);
    }
  });

  it("keeps the normal text role on translucent group backgrounds", () => {
    expect(inkOn("transparent", VIZ_FALLBACK)).toBe(VIZ_FALLBACK.text);
  });
});
