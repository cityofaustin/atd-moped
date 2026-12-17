import { useMemo, useEffect, useRef, useState } from "react";
import { useMediaQuery, useTheme } from "@mui/material";
import booleanIntersects from "@turf/boolean-intersects";
import circle from "@turf/circle";
import { MAP_STYLES } from "../mapStyleSettings";
import { fitBoundsOptions } from "../mapSettings";
import bbox from "@turf/bbox";

/**
 * Iterate through the map styles config to create an array of interactive layers
 */
export const interactiveLayerIds = Object.entries(MAP_STYLES).reduce(
  (acc, [key, value]) => {
    if (value.isInteractive) {
      acc.push(key);
    }

    return acc;
  },
  []
);

/**
 * Get interactive layers based on whether the user is drawing or not.
 * This prevents draw tool clicks from triggering selects and deselects
 * in the interactive layers below the draw tool layer.
 * @param {Boolean} isDrawing - is the user currently drawing
 * @returns {Array} - array of interactive layers IDs for the map
 */
export const getInteractiveLayers = (isDrawing) =>
  isDrawing ? [] : interactiveLayerIds;

/* Filters a feature collection down to one type of geometry */
export const useFeatureTypes = (featureCollection, geomType) =>
  useMemo(() => {
    if (!featureCollection)
      return {
        type: "FeatureCollection",
        features: [],
      };

    const features = featureCollection.features.filter((feature) => {
      const thisGeom = feature.geometry.type.toLowerCase();
      return thisGeom.includes(geomType);
    });

    return { type: "FeatureCollection", features: features };
  }, [featureCollection, geomType]);

/*
Bit of a hack to generate intersection labels from nearby streets. 
this relies on nearby lines being available in-memory, which 
is not guaranteed. a reliable solution would be query the AGOL streets
layer on-the-fly to grab street names - not sure if this is worth it TBH 
*/
export const getIntersectionLabel = (point, lines) => {
  const radius = 10;
  const options = {
    steps: 10,
    units: "meters",
  };
  const circ = circle(point.geometry.coordinates, radius, options);
  const streets = lines.features
    .filter((lineFeature) =>
      booleanIntersects(lineFeature.geometry, circ.geometry)
    )
    .map((street) => street.properties.FULL_STREET_NAME);
  const uniqueStreets = [...new Set(streets)].sort();
  return uniqueStreets.join(" / ");
};

/**
 * Use MUI-exposed breakpoints and toolbar height to size content below the toolbar
 * @returns {number} Current pixel height of the toolbar
 * @see https://github.com/mui/material-ui/issues/10739#issuecomment-1001530270
 */
export function useAppBarHeight() {
  const {
    mixins: { toolbar },
    breakpoints,
  } = useTheme();
  const toolbarDesktopQuery = breakpoints.up("sm");
  const toolbarLandscapeQuery = `${breakpoints.up(
    "xs"
  )} and (orientation: landscape)`;
  const isDesktop = useMediaQuery(toolbarDesktopQuery);
  const isLandscape = useMediaQuery(toolbarLandscapeQuery);
  let currentToolbarMinHeight;
  if (isDesktop) {
    currentToolbarMinHeight = toolbar[toolbarDesktopQuery];
  } else if (isLandscape) {
    currentToolbarMinHeight = toolbar[toolbarLandscapeQuery];
  } else {
    currentToolbarMinHeight = toolbar;
  }

  return currentToolbarMinHeight?.minHeight;
}

/**
 * Zoom to a feature collection using Mapbox fitBounds on a map instance
 * @param {Object} mapRef - React ref that stores the Mapbox map instance (mapRef.current)
 * @param {Object} featureCollection - GeoJSON feature collection
 * @param {Object} fitBoundsOptions - Mapbox fitBounds options
 */
export const zoomMapToFeatureCollection = (
  mapRef,
  featureCollection,
  fitBoundsOptions
) => {
  if (!mapRef?.current) return;

  const bboxOfFeatureCollection = bbox(featureCollection);

  /**
   * There is a known issue with fitBounds throwing an error with padding on smaller screens
   * So, we try to fitBounds with padding, and if that fails, we try again without padding
   * @see https://stackoverflow.com/a/76011418
   * */
  try {
    return mapRef.current.fitBounds(bboxOfFeatureCollection, fitBoundsOptions);
  } catch {
    console.log("fitBounds failed, trying again without padding", {
      fitBoundsOptions,
      screenWidth: window.innerWidth,
    });
  }

  try {
    mapRef.current.fitBounds(bboxOfFeatureCollection);
  } catch {
    console.log("Unable to fitBounds to feature collection", featureCollection);
  }
};

/**
 * Stable key for the geographic extent of a feature collection.
 * Identical geometries produce the same key even when the collection object is new.
 * @param {Object} featureCollection - GeoJSON feature collection
 * @returns {string|null}
 */
export const getFeatureCollectionExtentKey = (featureCollection) => {
  if (!featureCollection?.features?.length) return null;
  return bbox(featureCollection).join(",");
};

/**
 * Decide whether the map should fit to the component extent.
 * Fit on the first load. Fit again only when the caller asked to follow
 * component updates and those updates move the extent. A new collection
 * object with the same geometries (for example after a basemap change)
 * does not move the camera.
 * @param {Object} options
 * @param {boolean} options.hasMap - map instance is ready
 * @param {boolean} options.hasFeatures - collection has at least one feature
 * @param {boolean} options.hasZoomedInitially - map has already fit once
 * @param {boolean} options.refreshOnComponentsUpdate - follow later extent changes
 * @param {boolean} options.extentChanged - extent key differs from the last fit
 * @returns {boolean}
 */
export const shouldZoomToExistingComponents = ({
  hasMap,
  hasFeatures,
  hasZoomedInitially,
  refreshOnComponentsUpdate,
  extentChanged,
}) => {
  if (!hasFeatures || !hasMap) return false;
  if (!hasZoomedInitially) return true;
  return refreshOnComponentsUpdate && extentChanged;
};

/**
 * Use Mapbox fitBounds to zoom to existing project components feature collection
 * @param {Object} mapRef - React ref that stores the Mapbox map instance (mapRef.current)
 * @param {Object} featureCollection - feature collection of project components
 * @param {boolean} refreshOnComponentsUpdate - if true, zoom again when the component extent changes
 */
export const useZoomToExistingComponents = (
  mapRef,
  featureCollection,
  refreshOnComponentsUpdate = false
) => {
  const hasMapZoomedInitially = useRef(false);
  const previousExtentKey = useRef(null);

  useEffect(() => {
    // Components map fits once. Skip extent work on later renders.
    if (hasMapZoomedInitially.current && !refreshOnComponentsUpdate) return;

    const extentKey = getFeatureCollectionExtentKey(featureCollection);
    const extentChanged = previousExtentKey.current !== extentKey;
    const shouldZoom = shouldZoomToExistingComponents({
      hasMap: Boolean(mapRef?.current),
      hasFeatures: featureCollection.features.length > 0,
      hasZoomedInitially: hasMapZoomedInitially.current,
      refreshOnComponentsUpdate,
      extentChanged,
    });

    if (!shouldZoom) return;

    zoomMapToFeatureCollection(
      mapRef,
      featureCollection,
      fitBoundsOptions.zoomToExtent
    );

    previousExtentKey.current = extentKey;
    hasMapZoomedInitially.current = true;
  }, [featureCollection, mapRef, refreshOnComponentsUpdate]);
};

/**
 * Adds or removes custom css class based on if drawn features are selected
 * returns function to update trashbutton state
 */
export const useTrashButtonClickable = () => {
  const [isTrashButtonClickable, setTrashButtonClickable] = useState(false);
  useEffect(() => {
    if (isTrashButtonClickable) {
      document
        .getElementsByClassName("mapbox-gl-draw_trash")[0]
        .classList.remove("disable-trash");
    } else {
      document
        .getElementsByClassName("mapbox-gl-draw_trash")[0]
        .classList.add("disable-trash");
    }
  }, [isTrashButtonClickable]);
  return setTrashButtonClickable;
};
