import theme from "src/theme/index";

export const COLORS = theme.palette.map;

export const pointsCircleRadiusStops = {
  stops: [
    // [zoom level, circle radius]
    [10, 1],
    [20, 12],
  ],
};

export const lineOutlineWidthStops = {
  stops: [
    // [zoom level, line width]
    [10, 2],
    [20, 12],
  ],
};

export const projectViewLineWidthStops = {
  stops: [
    // [zoom level, line width]
    [10, 2],
    [20, 10],
  ],
};

export const projectListViewLineWidthStops = {
  stops: [
    // [zoom level, line width]
    [10, 1.8],
    [20, 8],
  ],
};
