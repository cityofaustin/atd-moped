import {
  getFeatureCollectionExtentKey,
  shouldZoomToExistingComponents,
} from "../map";

const point = (coordinates) => ({
  type: "Feature",
  properties: {},
  geometry: { type: "Point", coordinates },
});

const collection = (features) => ({
  type: "FeatureCollection",
  features,
});

describe("getFeatureCollectionExtentKey()", () => {
  it("returns null when there are no features", () => {
    expect(getFeatureCollectionExtentKey(collection([]))).toBeNull();
    expect(getFeatureCollectionExtentKey(null)).toBeNull();
  });

  it("returns the same key for equal geometries in different collection objects", () => {
    const features = [point([-97.74, 30.27]), point([-97.75, 30.28])];

    expect(getFeatureCollectionExtentKey(collection(features))).toBe(
      getFeatureCollectionExtentKey(collection([...features]))
    );
  });

  it("returns a different key when the extent changes", () => {
    const initial = getFeatureCollectionExtentKey(
      collection([point([-97.74, 30.27])])
    );
    const expanded = getFeatureCollectionExtentKey(
      collection([point([-97.74, 30.27]), point([-97.8, 30.3])])
    );

    expect(expanded).not.toBe(initial);
  });
});

describe("shouldZoomToExistingComponents()", () => {
  const readyMap = {
    hasMap: true,
    hasFeatures: true,
    hasZoomedInitially: false,
    refreshOnComponentsUpdate: true,
    extentChanged: true,
  };

  it("fits on the first load when the map and features are ready", () => {
    expect(shouldZoomToExistingComponents(readyMap)).toBe(true);
  });

  it("waits until the map and features are ready", () => {
    expect(
      shouldZoomToExistingComponents({ ...readyMap, hasMap: false })
    ).toBe(false);
    expect(
      shouldZoomToExistingComponents({ ...readyMap, hasFeatures: false })
    ).toBe(false);
  });

  it("keeps the current zoom when the extent has not changed", () => {
    expect(
      shouldZoomToExistingComponents({
        ...readyMap,
        hasZoomedInitially: true,
        extentChanged: false,
      })
    ).toBe(false);
  });

  it("fits again when component updates move the extent", () => {
    expect(
      shouldZoomToExistingComponents({
        ...readyMap,
        hasZoomedInitially: true,
        extentChanged: true,
      })
    ).toBe(true);
  });

  it("does not fit again when refresh on update is off", () => {
    expect(
      shouldZoomToExistingComponents({
        ...readyMap,
        hasZoomedInitially: true,
        refreshOnComponentsUpdate: false,
        extentChanged: true,
      })
    ).toBe(false);
  });
});
