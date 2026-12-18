import { getContrastRatio } from "@mui/material";
import { styleMapping } from "../phases";
import { phaseChipColors, phaseMapColors } from "src/theme";

const WCAG_AA_MIN_CONTRAST = 4.5;

const getChipContrast = (phaseKey) => {
  const { color, background } = styleMapping[phaseKey];
  return getContrastRatio(color, background);
};

const phasesMeetingAA = [
  "potential",
  "on_hold",
  "construction",
  "default",
  "planned",
  "preliminary_engineering",
  "scoping",
  "preliminary_design",
  "design",
  "pre_construction",
  "bid_award_execution",
  "construction_ready",
  "post_construction",
  "canceled",
  "complete",
];

/**
 * Regression coverage for atd-data-tech#30875:
 * "Potential" and "On hold" chips must keep readable text.
 */
describe("phase chip text contrast", () => {
  it.each(phasesMeetingAA)("%s meets WCAG AA", (phaseKey) => {
    expect(getChipContrast(phaseKey)).toBeGreaterThanOrEqual(
      WCAG_AA_MIN_CONTRAST
    );
  });

  it("checks every phase, so a new phase can't skip this test", () => {
    expect([...phasesMeetingAA].sort()).toEqual(
      Object.keys(styleMapping).sort()
    );
  });
});

/**
 * QA sheet row 159: project map features use the color of their status badge.
 * #2012 split chip and map colors into separate palettes, so check each
 * phase's map color comes from the same family as its chip.
 */
describe("phase map colors match their chips", () => {
  const familyOf = (palette, color) =>
    Object.keys(palette).find((family) => palette[family] === color);

  it.each(Object.keys(styleMapping))("%s", (phaseKey) => {
    const { background, mapColor } = styleMapping[phaseKey];
    const chipFamily = familyOf(phaseChipColors, background);

    expect(chipFamily).toBeDefined();
    expect(familyOf(phaseMapColors, mapColor)).toBe(chipFamily);
  });
});
