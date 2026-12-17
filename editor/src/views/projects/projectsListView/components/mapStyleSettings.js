import {
  COLORS,
  pointsCircleRadiusStops,
  projectListViewLineWidthStops,
  projectViewLineWidthStops as lineOutlineWidthStops,
} from "src/styles/reusableMapStyles";

export const MAP_STYLES = {
  "project-points": {
    layerProps: {
      type: "circle",
      paint: {
        "circle-radius": pointsCircleRadiusStops,
        "circle-stroke-color": COLORS.white,
        "circle-stroke-width": 1,
        "circle-stroke-opacity": 0.9,
        "circle-color": ["get", "color"],
        "circle-opacity": 0.9,
      },
    },
  },
  "project-lines": {
    layerProps: {
      type: "line",
      paint: {
        "line-width": projectListViewLineWidthStops,
        "line-color": ["get", "color"],
        "line-opacity": 0.9,
      },
      layout: {
        "line-cap": "round",
      },
    },
  },
  "project-lines-outline": {
    layerProps: {
      type: "line",
      paint: {
        "line-width": lineOutlineWidthStops,
        "line-color": COLORS.black,
      },
      layout: {
        "line-cap": "round",
      },
    },
  },
  "project-points-muted": {
    layerProps: {
      type: "circle",
      paint: {
        "circle-radius": pointsCircleRadiusStops,
        "circle-stroke-color": COLORS.white,
        "circle-stroke-width": 1,
        "circle-stroke-opacity": 0.9,
        "circle-color": COLORS.grey,
        "circle-opacity": 0.9,
      },
    },
  },
  "project-lines-muted": {
    layerProps: {
      type: "line",
      paint: {
        "line-width": projectListViewLineWidthStops,
        "line-color": COLORS.grey,
        "line-opacity": 0.9,
      },
      layout: {
        "line-cap": "round",
      },
    },
  },
};
