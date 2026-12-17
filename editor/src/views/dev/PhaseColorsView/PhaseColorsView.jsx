import React, { useMemo, useState } from "react";
import MapGL, { Layer, NavigationControl, Source } from "react-map-gl/mapbox";
import {
  Box,
  Chip,
  Container,
  FormControlLabel,
  Grid,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  darken,
  getContrastRatio,
  lighten,
} from "@mui/material";
import "mapbox-gl/dist/mapbox-gl.css";

import Page from "src/components/Page";
import theme, { phaseColors } from "src/theme";
import { styleMapping } from "src/utils/phases";
import BasemapSpeedDial from "src/views/projects/projectView/ProjectComponents/BasemapSpeedDial";
import BaseMapSourceAndLayers from "src/views/projects/projectView/ProjectComponents/BaseMapSourceAndLayers";
import {
  basemaps,
  mapParameters,
  initialViewState,
} from "src/views/projects/projectView/ProjectComponents/mapSettings";
import { MAP_STYLES } from "src/views/projects/projectsListView/components/mapStyleSettings";

/**
 * Dev playground for phase colors. Pick a map palette, then either keep the
 * current chip colors or derive each chip color from its map color by
 * lightening (dark text) or darkening (white text) until it meets the target
 * contrast. The map uses the project list view's layer styles on demo features.
 */

/* Phase color groups, in the same keys as phaseColors in src/theme */
const GROUPS = [
  { key: "success", label: "Active (green)", phaseKey: "design" },
  { key: "warning", label: "Construction (orange)", phaseKey: "construction" },
  { key: "info", label: "Complete (blue)", phaseKey: "complete" },
  { key: "error", label: "Canceled (red)", phaseKey: "canceled" },
  { key: "potentialAndOnHold", label: "On hold (grey)", phaseKey: "on_hold" },
  { key: "default", label: "Unknown (light grey)", phaseKey: "default" },
];

const PHASE_LABELS = {
  design: "Design",
  construction: "Construction",
  complete: "Complete",
  canceled: "Canceled",
  on_hold: "On hold",
  default: "Unknown",
};

const DARK_TEXT = theme.palette.text.primary;
const WHITE_TEXT = "#ffffff";

/* Chip backgrounds on main, before PR #2012, which the production map still uses.
 * These are MUI defaults: success.light, warning.light, info.main, grey[500], grey[300],
 * plus our theme's error.main. */
const PRODUCTION_COLORS = {
  success: "#4caf50",
  warning: "#ff9800",
  info: "#0288d1",
  error: "#f44336",
  potentialAndOnHold: "#9e9e9e",
  default: "#e0e0e0",
};

const toHex = (color) => {
  // MUI's lighten and darken return rgb(r, g, b); convert so it fits a color input
  const match = color.match(/\d+/g);
  if (!color.startsWith("rgb") || !match) return color;
  return `#${match
    .slice(0, 3)
    .map((n) => Number(n).toString(16).padStart(2, "0"))
    .join("")}`;
};

const mapValues = (fn) =>
  Object.fromEntries(GROUPS.map(({ key }) => [key, fn(key)]));

/* Chip colors in PR #2012, with the text color each one uses */
const PR_CHIPS = mapValues((key) => ({
  background: phaseColors[key],
  color: styleMapping[GROUPS.find((g) => g.key === key).phaseKey].color,
  adjustment: "PR #2012",
}));

const MAP_STRATEGIES = {
  production: { label: "Production (main)", colors: PRODUCTION_COLORS },
  chips: {
    label: "Same as PR chips",
    colors: mapValues((key) => phaseColors[key]),
  },
  lighten20: {
    label: "PR chips lightened 20%",
    colors: mapValues((key) => toHex(lighten(phaseColors[key], 0.2))),
  },
};

const CONTRAST_TARGETS = { aa: 4.5, aaa: 7 };

/**
 * Derive a chip color from a map color. Lighten it until dark text meets the
 * target, and darken it until white text meets the target, then keep whichever
 * needed the smaller change so the chip stays closest to the map color.
 */
const deriveChip = (base, target) => {
  const step = 0.01;
  let lighter = null;
  let darker = null;

  for (let amount = 0; amount <= 1 + step / 2; amount += step) {
    const candidate = toHex(lighten(base, amount));
    if (getContrastRatio(candidate, DARK_TEXT) >= target) {
      lighter = { amount, background: candidate, color: DARK_TEXT };
      break;
    }
  }
  for (let amount = 0; amount <= 1 + step / 2; amount += step) {
    const candidate = toHex(darken(base, amount));
    if (getContrastRatio(candidate, WHITE_TEXT) >= target) {
      darker = { amount, background: candidate, color: WHITE_TEXT };
      break;
    }
  }

  const pick =
    !darker || (lighter && lighter.amount <= darker.amount) ? lighter : darker;
  const percent = Math.round(pick.amount * 100);
  const direction = pick === lighter ? "lightened" : "darkened";

  return {
    background: pick.background,
    color: pick.color,
    adjustment: percent === 0 ? "unchanged" : `${direction} ${percent}%`,
  };
};

/* Basemap reference colors for non-text contrast (WCAG 1.4.11, 3:1).
 * Approximations of Mapbox light-v10; adjust if they drift. */
const DEFAULT_LAND = "#f4f4f4";
const ROAD = "#ffffff";
const NON_TEXT_MIN = 3;

/* Deterministic pseudo-random generator so the demo network is stable between renders */
const seededRandom = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

/* Build a stable set of demo lines and points around downtown Austin, tagged by group */
const buildDemoFeatures = () => {
  const random = seededRandom(42);
  const { longitude, latitude } = initialViewState;
  const spread = 0.05;
  const lines = [];
  const points = [];
  let id = 1;

  GROUPS.forEach(({ key }) => {
    for (let i = 0; i < 14; i++) {
      let lng = longitude + (random() - 0.5) * spread * 2;
      let lat = latitude + (random() - 0.5) * spread * 1.5;
      const coordinates = [[lng, lat]];
      const segments = 2 + Math.floor(random() * 4);
      for (let s = 0; s < segments; s++) {
        // mostly grid-aligned steps, like street segments
        const step = 0.003 + random() * 0.008;
        if (random() > 0.5) lng += random() > 0.5 ? step : -step;
        else lat += random() > 0.5 ? step : -step;
        coordinates.push([lng, lat]);
      }
      lines.push({
        type: "Feature",
        id: id++,
        properties: { group: key },
        geometry: { type: "LineString", coordinates },
      });
    }
    for (let i = 0; i < 24; i++) {
      points.push({
        type: "Feature",
        id: id++,
        properties: { group: key },
        geometry: {
          type: "Point",
          coordinates: [
            longitude + (random() - 0.5) * spread * 2,
            latitude + (random() - 0.5) * spread * 1.5,
          ],
        },
      });
    }
  });

  return {
    lines: { type: "FeatureCollection", features: lines },
    points: { type: "FeatureCollection", features: points },
  };
};

const DEMO_FEATURES = buildDemoFeatures();

/* Mapbox expression that picks each feature's color from its group */
const colorByGroup = (colors) => [
  "match",
  ["get", "group"],
  ...GROUPS.flatMap(({ key }) => [key, colors[key]]),
  colors.default,
];

const RatioCell = ({ ratio, min }) => {
  const passes = ratio >= min;
  return (
    <TableCell
      sx={{
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
        color: passes ? "success.dark" : "error.main",
        fontWeight: 500,
      }}
    >
      {ratio.toFixed(2)} {passes ? "pass" : "fail"}
    </TableCell>
  );
};

/* Mirrors ProjectStatusBadge's condensed chip, but takes colors directly */
const DemoChip = ({ phaseKey, background, color }) => {
  const Icon = styleMapping[phaseKey].icon;
  return (
    <Chip
      component="span"
      icon={<Icon sx={{ color: `${color} !important` }} />}
      label={PHASE_LABELS[phaseKey]}
      sx={{
        fontWeight: 500,
        fontSize: "12px",
        borderRadius: "2rem",
        height: "1.75rem",
        backgroundColor: background,
        color,
      }}
    />
  );
};

const PhaseColorsView = () => {
  const [mapStrategy, setMapStrategy] = useState("production");
  const [customColors, setCustomColors] = useState(PRODUCTION_COLORS);
  const [chipMode, setChipMode] = useState("derived");
  const [targetKey, setTargetKey] = useState("aaa");
  const [landColor, setLandColor] = useState(DEFAULT_LAND);
  const [showOutline, setShowOutline] = useState(true);
  const [basemapKey, setBasemapKey] = useState("streets");

  const mapColors =
    mapStrategy === "custom"
      ? customColors
      : MAP_STRATEGIES[mapStrategy].colors;
  const target = CONTRAST_TARGETS[targetKey];

  const chips = useMemo(
    () =>
      chipMode === "pr"
        ? PR_CHIPS
        : mapValues((key) => deriveChip(mapColors[key], target)),
    [chipMode, mapColors, target]
  );

  const handleMapStrategyChange = (_event, value) => {
    if (!value) return;
    // Start custom editing from whatever is showing now
    if (value === "custom" && mapStrategy !== "custom") {
      setCustomColors(mapColors);
    }
    setMapStrategy(value);
  };

  const handleColorChange = (key, value) => {
    setCustomColors({ ...mapColors, [key]: value });
    setMapStrategy("custom");
  };

  const lineColor = colorByGroup(mapColors);

  const output = `export const phaseMapColors = ${JSON.stringify(
    mapValues((key) => toHex(mapColors[key])),
    null,
    2
  )};

export const phaseChipColors = ${JSON.stringify(
    mapValues((key) => ({
      background: chips[key].background,
      text: chips[key].color === WHITE_TEXT ? "white" : "textPrimary",
    })),
    null,
    2
  )};`;

  return (
    <Page sx={{ minHeight: "100%", py: 3 }} title="Phase Colors">
      <Container maxWidth="xl">
        <Stack spacing={3}>
          <Box>
            <Typography variant="h1" component="h2">
              Phase colors
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 760 }}>
              Choose a map palette, then derive chip colors from it. Map lines
              and points carry no text, so they target 3:1 against the basemap
              (WCAG 1.4.11). Chips carry text, so they target 4.5:1 (AA) or 7:1
              (AAA). The map uses the project list view&apos;s layer styles on
              demo features.
            </Typography>
          </Box>

          <Stack spacing={2}>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              sx={{ alignItems: { md: "center" } }}
            >
              <Typography variant="subtitle2" sx={{ minWidth: 90 }}>
                Map colors
              </Typography>
              <ToggleButtonGroup
                value={mapStrategy}
                exclusive
                onChange={handleMapStrategyChange}
                size="small"
                aria-label="Map color palette"
              >
                {Object.entries(MAP_STRATEGIES).map(([key, { label }]) => (
                  <ToggleButton key={key} value={key}>
                    {label}
                  </ToggleButton>
                ))}
                <ToggleButton value="custom">Custom</ToggleButton>
              </ToggleButtonGroup>
            </Stack>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              sx={{ alignItems: { md: "center" } }}
            >
              <Typography variant="subtitle2" sx={{ minWidth: 90 }}>
                Chip colors
              </Typography>
              <ToggleButtonGroup
                value={chipMode}
                exclusive
                onChange={(_event, value) => value && setChipMode(value)}
                size="small"
                aria-label="Chip color source"
              >
                <ToggleButton value="derived">
                  Derived from map color
                </ToggleButton>
                <ToggleButton value="pr">PR #2012 chips</ToggleButton>
              </ToggleButtonGroup>
              <ToggleButtonGroup
                value={targetKey}
                exclusive
                onChange={(_event, value) => value && setTargetKey(value)}
                size="small"
                aria-label="Chip contrast target"
                disabled={chipMode === "pr"}
              >
                <ToggleButton value="aa">AA 4.5</ToggleButton>
                <ToggleButton value="aaa">AAA 7</ToggleButton>
              </ToggleButtonGroup>
            </Stack>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              sx={{ alignItems: { md: "center" } }}
            >
              <FormControlLabel
                control={
                  <Switch
                    checked={showOutline}
                    onChange={(event) => setShowOutline(event.target.checked)}
                  />
                }
                label="Black line outline"
              />
              <TextField
                id="phase-colors-land"
                label="Basemap land color"
                size="small"
                value={landColor}
                onChange={(event) => setLandColor(event.target.value)}
                sx={{ width: 180 }}
              />
            </Stack>
          </Stack>

          <Grid container spacing={3}>
            <Grid size={{ xs: 12, lg: 7 }}>
              <Paper sx={{ overflowX: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Group</TableCell>
                      <TableCell>Map color</TableCell>
                      <TableCell>Map vs land</TableCell>
                      <TableCell>Map vs road</TableCell>
                      <TableCell>Chip</TableCell>
                      <TableCell>Chip text</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {GROUPS.map(({ key, label, phaseKey }) => {
                      const chip = chips[key];
                      return (
                        <TableRow key={key}>
                          <TableCell sx={{ whiteSpace: "nowrap" }}>
                            {label}
                          </TableCell>
                          <TableCell>
                            <Stack
                              direction="row"
                              spacing={1}
                              sx={{ alignItems: "center" }}
                            >
                              <input
                                id={`phase-colors-${key}`}
                                type="color"
                                value={toHex(mapColors[key])}
                                onChange={(event) =>
                                  handleColorChange(key, event.target.value)
                                }
                                aria-label={`${label} map color`}
                                style={{
                                  width: 36,
                                  height: 28,
                                  padding: 0,
                                  border: "none",
                                  background: "none",
                                }}
                              />
                              <Typography
                                variant="body2"
                                sx={{ fontFamily: "monospace" }}
                              >
                                {toHex(mapColors[key])}
                              </Typography>
                            </Stack>
                          </TableCell>
                          <RatioCell
                            ratio={getContrastRatio(mapColors[key], landColor)}
                            min={NON_TEXT_MIN}
                          />
                          <RatioCell
                            ratio={getContrastRatio(mapColors[key], ROAD)}
                            min={NON_TEXT_MIN}
                          />
                          <TableCell>
                            <DemoChip
                              phaseKey={phaseKey}
                              background={chip.background}
                              color={chip.color}
                            />
                            <Typography
                              variant="caption"
                              component="div"
                              color="text.secondary"
                              sx={{ fontFamily: "monospace", mt: 0.5 }}
                            >
                              {chip.background} · {chip.adjustment}
                            </Typography>
                          </TableCell>
                          <RatioCell
                            ratio={getContrastRatio(
                              chip.color,
                              chip.background
                            )}
                            min={target}
                          />
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Paper>

              <Paper sx={{ mt: 3, p: 2 }}>
                <Typography variant="h6" component="h3" gutterBottom>
                  Current palette
                </Typography>
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    fontSize: 13,
                    overflowX: "auto",
                    userSelect: "all",
                  }}
                >
                  {output}
                </Box>
              </Paper>
            </Grid>

            <Grid size={{ xs: 12, lg: 5 }}>
              <Paper sx={{ height: 640, overflow: "hidden" }}>
                <MapGL
                  initialViewState={{ ...initialViewState, zoom: 12.5 }}
                  mapStyle={basemaps[basemapKey].mapStyle}
                  {...mapParameters}
                  style={{ width: "100%", height: "100%" }}
                >
                  <BasemapSpeedDial
                    basemapKey={basemapKey}
                    setBasemapKey={setBasemapKey}
                  />
                  <NavigationControl
                    position="bottom-left"
                    showCompass={false}
                  />
                  <BaseMapSourceAndLayers basemapKey={basemapKey} />

                  <Source
                    id="phase-colors-lines"
                    type="geojson"
                    data={DEMO_FEATURES.lines}
                  >
                    <Layer
                      {...MAP_STYLES["project-lines-outline"].layerProps}
                      id="phase-colors-lines-outline"
                      layout={{
                        ...MAP_STYLES["project-lines-outline"].layerProps
                          .layout,
                        visibility: showOutline ? "visible" : "none",
                      }}
                    />
                    <Layer
                      {...MAP_STYLES["project-lines"].layerProps}
                      id="phase-colors-lines"
                      paint={{
                        ...MAP_STYLES["project-lines"].layerProps.paint,
                        "line-color": lineColor,
                      }}
                    />
                  </Source>

                  <Source
                    id="phase-colors-points"
                    type="geojson"
                    data={DEMO_FEATURES.points}
                  >
                    <Layer
                      {...MAP_STYLES["project-points"].layerProps}
                      id="phase-colors-points"
                      paint={{
                        ...MAP_STYLES["project-points"].layerProps.paint,
                        "circle-color": lineColor,
                      }}
                    />
                  </Source>
                </MapGL>
              </Paper>
            </Grid>
          </Grid>
        </Stack>
      </Container>
    </Page>
  );
};

export default PhaseColorsView;
