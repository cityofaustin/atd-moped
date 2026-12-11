"""
Measurements that the rules in srts_rules.py are based on: whether a component is drawn on an SRTS feature, which
SRTS features a component is drawn on instead, the nearest street network intersection, and nearby projects.
Everything here takes and returns geometry in meters (METRIC_CRS).
"""

import geopandas as gpd
import pandas as pd
import shapely

from srts_data import METRIC_CRS
from srts_rules import (
    COVERS_OTHER_FEATURE_PCT,
    CTN_SEGMENT_SNAP_M,
    LINE_ON_SEGMENTS_PCT,
    MAX_SNAP_STRETCH,
    ON_FEATURE_PCT,
    SEGMENT_ALONG_PCT,
    SNAP_TO_INTERSECTION_M,
    tolerance_m,
)


def is_missing(geometry):
    return geometry is None or geometry.is_empty


def share_within(geometry, target, tolerance):
    """
    Returns:
        float or None: The percent of geometry within tolerance of target, by length for lines and by count for
            points, or None when either is missing
    """
    if is_missing(geometry) or is_missing(target):
        return None
    if geometry.geom_type in ("Point", "MultiPoint"):
        points = shapely.get_parts(geometry)
        return round(100 * float((shapely.distance(points, target) <= tolerance).mean()), 1)
    if geometry.length == 0:
        return None
    return round(100 * geometry.intersection(target.buffer(tolerance)).length / geometry.length, 1)


def measure(component_geometry, component_type, srts_geometry, srts_type):
    """
    How one component sits on one SRTS feature.

    Returns:
        dict: is_on (drawn on the feature), component_on_pct, srts_covered_pct, and distance_m (the farthest the
            two get from each other), or None when either has no geometry
    """
    if is_missing(component_geometry) or is_missing(srts_geometry):
        return None
    tolerance = tolerance_m(srts_type)
    component_on_pct = share_within(component_geometry, srts_geometry, tolerance)
    if component_type == "Line" and srts_type == "Point":
        # A sidewalk leading to an intersection can't lie mostly within a few meters of it, so reaching it counts
        is_on = component_geometry.distance(srts_geometry) <= tolerance
    else:
        is_on = component_on_pct is not None and component_on_pct >= ON_FEATURE_PCT
    return {
        "is_on": is_on,
        "component_on_pct": component_on_pct,
        "srts_covered_pct": share_within(srts_geometry, component_geometry, tolerance),
        "distance_m": component_geometry.hausdorff_distance(srts_geometry),
    }


def find_features_drawn_on(components, srts, linked_pairs=frozenset(), only_components=None, only_features=None):
    """
    Pair components with SRTS features by location alone. A component is drawn on a feature when it has the same
    geometry type, lies on it, and covers at least COVERS_OTHER_FEATURE_PCT of it.

    Args:
        components (GeoDataFrame): With project_component_id and geometry_type
        srts (GeoDataFrame): Indexed by a feature key, with GIS_FEATURE_TYPE
        linked_pairs (set): (project_component_id, feature key) pairs already linked by ID, which are skipped
        only_components, only_features (set): When given, only pairs with one of these components or one of these
            features are measured. Measuring is slow, so this keeps it to the pairs the caller will use.
    Returns:
        list: (project_component_id, feature key, measurements) for each pair
    """
    mapped_components = components[~components.geometry.isna() & ~components.geometry.is_empty]
    mapped_srts = srts[~srts.geometry.isna() & ~srts.geometry.is_empty]
    buffered = gpd.GeoDataFrame(
        {"feature_key": mapped_srts.index, "srts_type": mapped_srts["GIS_FEATURE_TYPE"].to_numpy()},
        geometry=[g.buffer(tolerance_m(t)) for g, t in zip(mapped_srts.geometry, mapped_srts["GIS_FEATURE_TYPE"])],
        crs=METRIC_CRS,
    )
    nearby = gpd.sjoin(
        mapped_components[["project_component_id", "geometry_type", "geometry"]], buffered, predicate="intersects"
    )
    is_linked = [pair in linked_pairs for pair in zip(nearby["project_component_id"], nearby["feature_key"])]
    keep = (nearby["geometry_type"] == nearby["srts_type"]) & ~pd.Series(is_linked, index=nearby.index)
    if only_components is not None or only_features is not None:
        keep &= nearby["project_component_id"].isin(only_components or ()) | nearby["feature_key"].isin(
            only_features or ()
        )
    nearby = nearby[keep]
    pairs = []
    for component_geometry, component_id, geometry_type, key in zip(
        nearby.geometry, nearby["project_component_id"], nearby["geometry_type"], nearby["feature_key"]
    ):
        measures = measure(component_geometry, geometry_type, mapped_srts.geometry.loc[key], geometry_type)
        if measures and measures["is_on"] and (measures["srts_covered_pct"] or 0) >= COVERS_OTHER_FEATURE_PCT:
            pairs.append((component_id, key, measures))
    return pairs


def find_intersections_to_snap_to(srts, ctn_intersections):
    """
    Returns:
        dict: For each SRTS Intersection point within SNAP_TO_INTERSECTION_M of the street network, the nearest
            intersection's ID and its geometry in WGS84
    """
    points = srts[
        (srts["GIS_FEATURE_TYPE"] == "Point")
        & (srts["SRTS_PROJECT_TYPE"] == "Intersection")
        & ~srts.geometry.isna()
        & ~srts.geometry.is_empty
    ]
    nearest = gpd.sjoin_nearest(
        points[["geometry"]],
        ctn_intersections.to_crs(METRIC_CRS)[["INTERSECTIONID", "geometry"]],
        max_distance=SNAP_TO_INTERSECTION_M,
    )
    nearest = nearest[~nearest.index.duplicated()]
    return {
        key: {
            "intersection_id": int(row["INTERSECTIONID"]),
            "geometry": ctn_intersections.geometry.loc[row["index_right"]],
        }
        for key, row in nearest.iterrows()
    }


def find_segments_to_snap_to(line, segments):
    """
    The CTN street segments a line runs along, for rule 4.

    Args:
        line: A line in meters
        segments (GeoDataFrame): CTN street segments in meters
    Returns:
        list: The index labels of the segments, or None when the line doesn't lie along street segments
    """
    if is_missing(line):
        return None
    near = segments.iloc[segments.sindex.query(line.buffer(CTN_SEGMENT_SNAP_M), predicate="intersects")]
    along = [
        label
        for label, segment in zip(near.index, near.geometry)
        if (share_within(segment, line, CTN_SEGMENT_SNAP_M) or 0) >= SEGMENT_ALONG_PCT
    ]
    if not along:
        return None
    snapped = shapely.union_all(segments.geometry.loc[along].to_numpy())
    if snapped.length > line.length * MAX_SNAP_STRETCH:
        return None
    on_segments = share_within(line, snapped, CTN_SEGMENT_SNAP_M)
    return along if (on_segments or 0) >= LINE_ON_SEGMENTS_PCT else None


def mostly_overlap(geometries, geometry_type):
    """Whether each of these geometries has at least ON_FEATURE_PCT of itself within the tolerance of each other one"""
    if any(is_missing(g) for g in geometries):
        return False
    tolerance = tolerance_m(geometry_type)
    return all(
        (share_within(a, b, tolerance) or 0) >= ON_FEATURE_PCT
        for i, a in enumerate(geometries)
        for j, b in enumerate(geometries)
        if i != j
    )


def nearest_component_by_project(components, geometry, within_m):
    """
    Returns:
        dict: The distance in meters from geometry to each project's nearest component within within_m
    """
    hits = components.iloc[components.sindex.query(geometry.buffer(within_m), predicate="intersects")]
    distances = hits.geometry.distance(geometry)
    return distances.groupby(hits["project_id"]).min().to_dict()


def nearest_component_distance(components, project_id, geometry):
    rows = components[components["project_id"] == project_id]
    return float(rows.geometry.distance(geometry).min()) if len(rows) else None
