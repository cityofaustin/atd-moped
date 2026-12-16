import React, { useMemo, useState } from "react";
import MapGL, { NavigationControl } from "react-map-gl/mapbox";
import { Box } from "@mui/material";
import ProjectSummaryMapFallback from "./ProjectSummaryMapFallback";
import BaseMapSourceAndLayers from "../ProjectComponents/BaseMapSourceAndLayers";
import BasemapSpeedDial from "../ProjectComponents/BasemapSpeedDial";
import ProjectSourcesAndLayers from "../ProjectComponents/ProjectSourcesAndLayers";
import RelatedProjectSourcesAndLayers from "../ProjectComponents/RelatedProjectSourcesAndLayers";
import {
  basemaps,
  mapParameters,
  initialViewState,
} from "../ProjectComponents/mapSettings";
import { useZoomToExistingComponents } from "../ProjectComponents/utils/map";
import { useAllComponentsFeatureCollection } from "../ProjectComponents/utils/makeFeatureCollections";
import { useProjectComponents } from "../ProjectComponents/utils/useProjectComponents";
import { useHasMapLoaded } from "../ProjectComponents/utils/useHasMapLoaded";
import { useMapRef } from "../ProjectComponents/utils/useMapRef";
import "mapbox-gl/dist/mapbox-gl.css";
import type { ProjectSummaryQuery } from "src/gql/graphql";

interface ProjectSummaryMapProps {
  /** The project summary query data */
  data: ProjectSummaryQuery;
}

const ProjectSummaryMap = ({ data }: ProjectSummaryMapProps) => {
  const [mapRef, mapRefState] = useMapRef();
  const [basemapKey, setBasemapKey] = useState("streets");

  const { projectComponents, childComponents } = useProjectComponents(data);

  const projectComponentsFeatureCollection =
    useAllComponentsFeatureCollection(projectComponents);
  const childComponentsFeatureCollection =
    useAllComponentsFeatureCollection(childComponents);
  // Keep this array stable across rerenders that do not change components.
  // A new array would rebuild the feature collection and refit the map.
  const projectAndChildComponents = useMemo(
    () => [...projectComponents, ...childComponents],
    [projectComponents, childComponents]
  );
  const projectAndChildComponentsFeatureCollection =
    useAllComponentsFeatureCollection(projectAndChildComponents);

  useZoomToExistingComponents(
    mapRefState,
    projectAndChildComponentsFeatureCollection,
    true
  );

  const areThereComponentFeatures =
    // @ts-expect-error - Typing this is captured in issue #31025
    projectComponentsFeatureCollection.features.length > 0 ||
    // @ts-expect-error - Typing this is captured in issue #31025
    childComponentsFeatureCollection.features.length > 0;

  // @ts-expect-error - Typing this is captured in issue #31024
  const { hasMapLoaded, onMapLoad } = useHasMapLoaded();

  return (
    <Box>
      {areThereComponentFeatures ? (
        // @ts-expect-error - Typing this is captured in issue #31024
        <MapGL
          ref={mapRef}
          initialViewState={initialViewState}
          style={{ width: "100%", height: "60vh" }}
          // @ts-expect-error - Typing this is captured in issue #31024
          mapStyle={basemaps[basemapKey].mapStyle}
          {...mapParameters}
          cooperativeGestures={true}
          onLoad={onMapLoad}
        >
          <BasemapSpeedDial
            // @ts-expect-error - Typing this is captured in issue #31028
            basemapKey={basemapKey}
            setBasemapKey={setBasemapKey}
          />
          <NavigationControl position="bottom-left" showCompass={false} />
          {/* @ts-expect-error - Typing this is captured in issue #31028 */}
          <BaseMapSourceAndLayers basemapKey={basemapKey} />
          {/* Wait until the map loads and components-placeholder layer is ready to target */}
          {hasMapLoaded && (
            <>
              {/* @ts-expect-error - Typing this is captured in issue #31029 */}
              <ProjectSourcesAndLayers
                isCreatingComponent={false}
                isEditingComponent={false}
                isDrawing={false}
                linkMode={null}
                clickedComponent={null}
                projectComponentsFeatureCollection={
                  projectComponentsFeatureCollection
                }
                draftEditComponent={null}
              />
              {/* @ts-expect-error - Typing this is captured in issue #31029 */}
              <RelatedProjectSourcesAndLayers
                isCreatingComponent={false}
                isEditingComponent={false}
                featureCollection={childComponentsFeatureCollection}
                shouldShowRelatedProjects={true}
                clickedComponent={null}
              />
            </>
          )}
        </MapGL>
      ) : (
        <ProjectSummaryMapFallback />
      )}
    </Box>
  );
};

export default ProjectSummaryMap;
