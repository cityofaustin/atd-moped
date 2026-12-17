import theme from "src/theme/index";

export const COLORS = theme.palette.map;

export const pointsCircleRadiusStops = {
  stops: [
    // [zoom level, circle radius]
    [10, 1],
    [20, 12],
  ],
};

export const projectViewLineWidthStops = {
  stops: [
    // [zoom level, line width]
    [10, 3.6], // 10% narrower than the lineOutlineWidthStops width (4)
    [20, 9.6], // 20% narrower than the lineOutlineWidthStops width (12)
  ],
};

export const projectListViewLineWidthStops = {
  stops: [
    // [zoom level, line width]
    [10, 1.8],
    [20, 8],
  ],
};

export const lineOutlineWidthStops = {
  stops: [
    [10, 4],
    [20, 12],
  ],
};