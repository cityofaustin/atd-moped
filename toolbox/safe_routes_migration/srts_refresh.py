#!/usr/bin/env python3
"""
Rules 1 and 3 to 10 of the SRTS migration (atd-data-tech#30641): updates Moped components from the SRTS layer, matched
by SRTS ID, creates components for SRTS features missing from Moped, links SRTS photos, and lists everything a
person should look at. Dry run by default: nothing is written to Moped without --apply.

The rules are in srts_rules.py. This script gathers the values each rule needs, applies the rules, writes the plan
to output/refresh/<run>/, and with --apply writes the plan to Moped.
"""

import argparse
import json
import uuid
from datetime import datetime

import geopandas as gpd
import pandas as pd
from shapely.geometry import mapping

import srts_rules as rules
from srts_data import (
    METRIC_CRS,
    SCRIPT_USER_ID,
    WGS84,
    add_srts_source_args,
    confirm_write,
    hasura,
    load_ctn_intersections,
    load_ctn_segments,
    load_srts,
    make_run_dir,
    read_components,
    srts_path_from_args,
    write_csv,
    write_in_batches,
)
from srts_geometry import (
    find_features_drawn_on,
    find_intersections_to_snap_to,
    find_segments_to_snap_to,
    is_missing,
    measure,
    mostly_overlap,
    nearest_component_by_project,
    nearest_component_distance,
)
from srts_queries import (
    GET_COMPONENTS_BY_GIS_ID,
    GET_LOOKUPS,
    GET_PHOTO_FILES,
    GET_PROJECTS_FOR_NOTES,
    GET_SRTS_COMPONENTS,
    INSERT_COMPONENT,
    INSERT_IMPORT_TAG,
    INSERT_NOTES,
    INSERT_PHOTO_FILES,
    INSERT_PROJECT,
    UPDATE_COMPONENTS,
)

REPLACEABLE_FEATURE_TABLES = (
    "feature_drawn_points",
    "feature_drawn_lines",
    "feature_intersections",
    "feature_street_segments",
)
FIXED_FEATURE_TABLES = ("feature_signals", "feature_school_beacons")
DRAWN_FEATURE_TABLES = {
    "Point": ("feature_drawn_points", "drawnByUserPoint"),
    "Line": ("feature_drawn_lines", "drawnByUserLine"),
}
INTERSECTION_SOURCE_LAYER = "ATD_ADMIN.CTN_Intersections"
STREET_SEGMENT_SOURCE_LAYER = "ATD_ADMIN.CTN"


# ---------------------------------------------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------------------------------------------


def load_moped(env):
    """
    Returns:
        tuple: Every component, indexed by project_component_id, in WGS84; the stored fields and geometry rows of
            each component with an SRTS ID; and the lookups
    """
    components = read_components(env)
    details = {row["project_component_id"]: row for row in hasura(env, GET_SRTS_COMPONENTS)["moped_proj_components"]}
    lookups = hasura(
        env,
        GET_LOOKUPS,
        {
            "school_potentials_name": rules.SCHOOL_POTENTIALS_PROJECT_NAME,
            "qa_project_name": rules.QA_PROJECT_NAME,
            "tag_slug": rules.IMPORT_TAG["slug"],
            "photo_slug": rules.PHOTO_FILE_TYPE_SLUG,
            "note_slug": rules.NOTE_TYPE_SLUG,
        },
    )
    if len(lookups["qa_project"]) > 1:
        raise ValueError(f"Several projects are named {rules.QA_PROJECT_NAME}")
    return components, details, lookups


# ---------------------------------------------------------------------------------------------------------------
# Rule 1. Matching
# ---------------------------------------------------------------------------------------------------------------


def match_components(components, srts):
    """
    Returns:
        DataFrame: Each component with an SRTS ID, with srts_key (the SRTS ID it means) and match (rule 1)
    """
    split_ids = {rules.split_base_id(srts_id) for srts_id in srts.index} - {None}
    srts_ids = set(srts.index)
    matched = components[components["srts_id"].notna()].copy()
    results = [rules.match_srts_id(srts_id, srts_ids, split_ids) for srts_id in matched["srts_id"]]
    matched["srts_key"] = [key for key, _ in results]
    matched["match"] = [match for _, match in results]
    return matched


def link_components(matched, srts):
    """
    Returns:
        DataFrame: One row per component and SRTS feature its ID points to. A split ID points to each lettered part.
    """
    parts_by_base = (
        srts.index.to_series()
        .groupby(srts.index.map(lambda srts_id: rules.split_base_id(srts_id) or srts_id))
        .apply(list)
    )
    links = []
    for component in matched.itertuples():
        if component.match == "split":
            keys = parts_by_base[component.srts_key]
        elif component.match in ("exact", "mistyped"):
            keys = [component.srts_key]
        else:
            keys = []
        links += [{"project_component_id": component.project_component_id, "srts_id": key} for key in keys]
    return pd.DataFrame(links, columns=["project_component_id", "srts_id"])


def measure_links(links, components_metric, srts_metric):
    """Adds how each linked component sits on its SRTS feature"""
    measures = [
        measure(
            components_metric.geometry.loc[link.project_component_id],
            components_metric.at[link.project_component_id, "geometry_type"],
            srts_metric.geometry.loc[link.srts_id],
            srts_metric.at[link.srts_id, "GIS_FEATURE_TYPE"],
        )
        for link in links.itertuples()
    ]
    links = links.copy()
    links["measures"] = measures
    links["is_on"] = [bool(m and m["is_on"]) for m in measures]
    return links


def same_location_suggestion(location, srts):
    """For an ID that isn't in SRTS: the SRTS features at the same location, which it may mean"""
    key = rules.location_key(location)
    if not key:
        return None
    same = [
        srts_id
        for srts_id, srts_location in zip(srts.index, srts["LOCATION"])
        if rules.location_key(srts_location) == key
    ]
    if not same:
        return None
    return (
        f"SRTS has {', '.join(same[:3])} at {srts.at[same[0], 'LOCATION']}. Change the SRTS ID if it's the same work."
    )


def find_id_problems(matched, links, components, details, srts, components_metric, srts_metric):
    """
    Rule 1 review rows, and the components the script holds back because they may have the wrong ID.

    Returns:
        tuple: Review rows, the IDs of held components, and the SRTS IDs that a component is drawn on although
            no component has their ID
    """
    rows = []
    for component in matched[matched["match"] != "exact"].itertuples():
        issue = rules.ID_ISSUE_FOR_MATCH[component.match]
        detail = suggestion = None
        if component.match == "mistyped":
            suggestion = f"Change the SRTS ID to {component.srts_key}"
        elif component.match == "not_in_srts":
            detail = f"{component.srts_key} isn't in SRTS" if component.srts_key else "Doesn't look like an SRTS ID"
            location = details.get(component.project_component_id, {}).get("location_description")
            suggestion = same_location_suggestion(location, srts)
        else:
            parts = links[links["project_component_id"] == component.project_component_id]
            detail = f"SRTS has {', '.join(parts['srts_id'])}"
            on = parts[parts["is_on"]]["srts_id"].tolist()
            suggestion = f"Change the SRTS ID to {on[0]}, the part it's drawn on" if on else None
        rows.append(
            rules.review_row(
                issue, detail, suggestion, **component_fields(components.loc[component.project_component_id])
            )
        )

    # A component drawn on a different SRTS feature than its ID may have the wrong ID
    measured = links[links["measures"].notna()]
    on_own_feature = set(measured.loc[measured["is_on"], "project_component_id"])
    off_own_feature = set(measured["project_component_id"]) - on_own_feature
    linked_ids = set(links["srts_id"])
    held = set()
    missing_drawn_on = set()
    linked_pairs = set(zip(links["project_component_id"], links["srts_id"]))
    # Only components off their own feature, and features no component has the ID of, are worth measuring
    unlinked_ids = set(srts.index) - linked_ids
    drawn_on = find_features_drawn_on(components_metric, srts_metric, linked_pairs, off_own_feature, unlinked_ids)
    for component_id, other_id, measures in drawn_on:
        component = components.loc[component_id]
        detail = f"{measures['component_on_pct']}% of it is on {other_id}, covering {measures['srts_covered_pct']}% of that feature"
        if other_id not in linked_ids:
            missing_drawn_on.add(other_id)
            suggestion = f"{other_id} has no component. Give this component that ID if it's the same work."
            rows.append(rules.review_row("id_on_missing_feature", detail, suggestion, **component_fields(component)))
        elif component_id in off_own_feature:
            held.add(component_id)
            rows.append(
                rules.review_row(
                    "id_maybe_wrong", detail, f"Change the SRTS ID to {other_id}", **component_fields(component)
                )
            )
    return rows, held, missing_drawn_on


def find_ids_in_several_projects(matched, components):
    rows = []
    for srts_id, group in matched.groupby("srts_id"):
        if group["project_id"].nunique() < 2:
            continue
        for component in group.itertuples():
            others = sorted(set(group["project_id"]) - {component.project_id})
            detail = f"Also in project {', '.join(map(str, others))}"
            rows.append(
                rules.review_row(
                    "id_in_several_projects", detail, **component_fields(components.loc[component.project_component_id])
                )
            )
    return rows


def component_fields(component):
    """The columns that locate a component on a review row"""
    return {
        "srts_id": component["srts_id"],
        "project_id": component["project_id"],
        "project_name": component["project_name_full"],
        "project_component_id": component["project_component_id"],
        "component_type": component["component_name_full"],
    }


# ---------------------------------------------------------------------------------------------------------------
# Rules 4 to 8. Updates
# ---------------------------------------------------------------------------------------------------------------


def as_multi(geometry):
    geometry = mapping(geometry)
    if geometry["type"] in ("Point", "LineString"):
        geometry = {"type": f"Multi{geometry['type']}", "coordinates": [geometry["coordinates"]]}
    return geometry


def whole_number(value):
    return None if value is None or pd.isna(value) else int(value)


def geometry_rows(table_feature_type, srts_geometry, intersection=None, segments=None):
    """
    Returns:
        tuple: The feature table to insert into and its rows: a CTN intersection, the CTN street segments a line
            runs along, or the SRTS shape
    """
    writer = {"created_by_user_id": SCRIPT_USER_ID, "updated_by_user_id": SCRIPT_USER_ID}
    if intersection:
        row = {
            "intersection_id": intersection["intersection_id"],
            "geography": as_multi(intersection["geometry"]),
            "source_layer": INTERSECTION_SOURCE_LAYER,
        }
        return "feature_intersections", [{**row, **writer}]
    if segments is not None:
        rows = [
            {
                "ctn_segment_id": int(segment["CTN_SEGMENT_ID"]),
                "full_street_name": rules.clean_text(segment["FULL_STREET_NAME"]),
                "from_address_min": whole_number(segment["FROM_ADDRESS_MIN"]),
                "to_address_max": whole_number(segment["TO_ADDRESS_MAX"]),
                "line_type": rules.clean_text(segment["LINE_TYPE"]),
                "geography": as_multi(segment.geometry),
                "source_layer": STREET_SEGMENT_SOURCE_LAYER,
                **writer,
            }
            for _, segment in segments.iterrows()
        ]
        return "feature_street_segments", rows
    table, source_layer = DRAWN_FEATURE_TABLES[table_feature_type]
    row = {"geography": as_multi(srts_geometry), "source_layer": source_layer, "project_extent_id": str(uuid.uuid4())}
    return table, [{**row, **writer}]


def snap_line(srts_id, srts_project_type, context):
    """The CTN street segments to write instead of the SRTS line, or None (rule 4)"""
    if not rules.should_snap_to_segments(srts_project_type):
        return None
    segments, segments_metric = context["segments"]
    labels = find_segments_to_snap_to(context["srts_metric"].geometry.loc[srts_id], segments_metric)
    return segments.loc[labels] if labels else None


def describe_geometry(intersection, srts_type, segments=None):
    if intersection:
        return f"Linked to intersection {intersection['intersection_id']}"
    if segments is not None:
        return f"Linked to CTN segments {', '.join(str(int(i)) for i in segments['CTN_SEGMENT_ID'])}"
    return f"SRTS {srts_type.lower()}"


def plan_component_update(component, detail, feature, link_measures, context):
    """
    Apply rules 4 to 8 to one component that matches exactly one SRTS feature.

    Returns:
        tuple: The update row, or None when nothing changes, and review rows
    """
    fields = component_fields(component)
    status = rules.clean_text(feature["STATUS"])
    moped_phase = component["current_phase_name_simple"]
    moped_date = rules.moped_calendar_date(component["substantial_completion_date"])
    srts_date = rules.srts_calendar_date(feature["PROJECT_END_DATE"])
    review = []
    changes = {}

    # Rules 5 and 6. Phase and completion date
    phase_id, date, issues = rules.plan_phase_and_date(status, srts_date, moped_phase, moped_date)
    for issue in issues:
        details = {
            "srts_complete_no_date": f"Moped date is {moped_date or 'blank'}",
            "date_but_not_complete": f"SRTS is {status}. SRTS date {srts_date or 'blank'}, Moped date {moped_date or 'blank'}.",
        }
        review.append(
            rules.review_row(issue, details.get(issue, f"SRTS is {status} and Moped is {moped_phase}"), **fields)
        )
    if phase_id:
        changes["phase_id"] = phase_id
        if pd.notna(detail["subphase_id"]):
            # A subphase belongs to the phase being replaced. The editor clears it the same way.
            changes["subphase_id"] = None
    if date:
        changes["completion_date"] = rules.to_moped_timestamp(date)
        if "phase_id" not in changes and detail["phase_id"] is None:
            # The component view ignores completion_date on a component without its own phase, so the component
            # takes its project's phase to show the date. Its phase doesn't change.
            changes["phase_id"] = int(component["project_phase_id"])

    # Rule 7. Location description
    location, issue = rules.plan_location(feature["LOCATION"], detail["location_description"])
    if location:
        changes["location_description"] = location
    if issue:
        srts_location = rules.clean_text(feature["LOCATION"])
        review.append(
            rules.review_row(issue, f"SRTS: {srts_location} | Moped: {detail['location_description']}", **fields)
        )

    # Rule 8. Description lines
    description, changed_lines, differing = rules.plan_description(detail["description"], feature)
    if description != (detail["description"] or ""):
        changes["description"] = description
    for label in differing:
        review.append(rules.review_row("description_line_differs", f"{label} differs. Moped text kept.", **fields))

    # Rule 4. Geometry
    geometry_write, geometry_issues, existing = plan_component_geometry(
        component, detail, feature, link_measures, context
    )
    for issue in geometry_issues:
        review.append(
            rules.review_row(issue, geometry_issue_detail(issue, component, detail, feature, link_measures), **fields)
        )

    if not changes and not geometry_write:
        return None, review
    update = {
        **fields,
        "srts_status": status,
        "phase_before": component["current_phase_name"],
        "phase_after": context["phase_names"][phase_id] if phase_id else component["current_phase_name"],
        "phase_changed": bool(phase_id),
        "completion_date_before": moped_date.isoformat() if moped_date else None,
        "completion_date_after": (date or moped_date).isoformat() if (date or moped_date) else None,
        "completion_date_changed": bool(date),
        "location_before": detail["location_description"],
        "location_after": changes.get("location_description", detail["location_description"]),
        "location_changed": "location_description" in changes,
        "description_lines_changed": "\n".join(changed_lines),
        "description_changed": "description" in changes,
        "geometry_change": geometry_write["summary"] if geometry_write else None,
        "geometry_changed": bool(geometry_write),
        # The stored values before the update, for undoing it
        "undo_phase_id": detail["phase_id"],
        "undo_subphase_id": detail["subphase_id"],
        "undo_completion_date": detail["completion_date"],
        "undo_description": detail["description"],
        "undo_feature_ids": (
            json.dumps({table: [row["id"] for row in rows] for table, rows in existing.items()})
            if geometry_write
            else None
        ),
        "set": changes,
        "geometry_write": geometry_write,
    }
    return update, review


def plan_component_geometry(component, detail, feature, link_measures, context):
    """Gather the values rule 4 needs, apply it, and build the feature rows to write"""
    srts_id = feature.name
    srts_type = feature["GIS_FEATURE_TYPE"]
    component_id = int(component["project_component_id"])
    existing = {table: detail[table] for table in REPLACEABLE_FEATURE_TABLES if detail[table]}
    intersection = context["intersections"].get(srts_id)
    measures = link_measures or {}
    group = (srts_id, component["project_id"], component["component_name_full"])
    component_geometry = context["components_metric"].geometry.loc[component_id]
    srts_geometry = context["srts_metric"].geometry.loc[srts_id]
    # The CTN segments an SRTS line would be written as. A component already linked to exactly them is unchanged.
    segments = None
    if srts_type == "Line" and component["geometry_type"] == "Line":
        segments = snap_line(srts_id, feature["SRTS_PROJECT_TYPE"], context)
    linked_segment_ids = {row["ctn_segment_id"] for row in detail["feature_street_segments"]}
    already_snapped = (
        segments is not None
        and list(existing) == ["feature_street_segments"]
        and linked_segment_ids == {int(i) for i in segments["CTN_SEGMENT_ID"]}
    )
    target, issues = rules.plan_geometry(
        srts_has_geometry=not is_missing(feature.geometry),
        srts_feature_type=srts_type,
        component_geometry_type=component["geometry_type"],
        is_on_srts=bool(measures.get("is_on")),
        has_signal_or_beacon=any(detail[table] for table in FIXED_FEATURE_TABLES),
        same_type_twice_in_project=group in context["same_type_twice"],
        same_type_overlapping=group in context["same_type_overlapping"],
        has_geometry=bool(existing),
        snap_intersection_id=intersection["intersection_id"] if intersection else None,
        linked_intersection_ids=[row["intersection_id"] for row in detail["feature_intersections"]],
        only_linked_to_intersections=list(existing) == ["feature_intersections"],
        distance_m=measures.get("distance_m") if existing else None,
        overlaps=(measures.get("component_on_pct") or 0) > 0 or (measures.get("srts_covered_pct") or 0) > 0,
        component_length_m=0 if is_missing(component_geometry) else component_geometry.length,
        srts_length_m=0 if is_missing(srts_geometry) else srts_geometry.length,
        srts_covered_pct=measures.get("srts_covered_pct"),
        already_snapped=already_snapped,
    )
    if not target:
        return None, issues, existing
    intersection = intersection if target == "intersection" else None
    table, rows = geometry_rows(srts_type, feature.geometry, intersection, segments)
    if not existing:
        summary = f"{describe_geometry(intersection, srts_type, segments)} (had no geometry)"
    elif target == "srts_shape" and srts_type == "Line":
        summary = (
            f"{describe_geometry(intersection, srts_type, segments)} (replaced a shorter line: "
            f"{round(component_geometry.length)} m, SRTS {round(srts_geometry.length)} m)"
        )
    else:
        away = f", was up to {round(measures['distance_m'])} m away" if measures.get("distance_m") is not None else ""
        summary = f"{describe_geometry(intersection, srts_type, segments)} (replaced{away})"
    return (
        {
            "delete_ids": {name: [item["id"] for item in rows] for name, rows in existing.items()},
            "table": table,
            "rows": [{**row, "component_id": component_id} for row in rows],
            "summary": summary,
        },
        issues,
        existing,
    )


def geometry_issue_detail(issue, component, detail, feature, link_measures):
    if issue == "geometry_point_vs_line":
        return f"SRTS is a {feature['GIS_FEATURE_TYPE'].lower()} and this component is a {str(component['geometry_type']).lower()}"
    if issue == "geometry_short_line_replaced":
        return f"Covered {link_measures['srts_covered_pct']}% of the SRTS line"
    if issue == "geometry_apart":
        distance = link_measures.get("distance_m") if link_measures else None
        return f"Up to {round(distance)} m apart. Moped geometry kept." if distance is not None else None
    return {
        "geometry_srts_missing": "SRTS has no geometry to copy",
        "geometry_signal": "Linked to a signal or beacon record, so it isn't moved",
        "same_type_twice_in_project": f"Each would get the whole SRTS {feature['GIS_FEATURE_TYPE'].lower()}",
        "same_type_overlapping": "Drawn in the same place, so one may be a duplicate",
    }.get(issue)


# ---------------------------------------------------------------------------------------------------------------
# Rule 9. New components
# ---------------------------------------------------------------------------------------------------------------


def make_suggestion_context(components, lookups, qa_project_id):
    others = components[components["project_id"] != qa_project_id]
    mapped = others[~others.geometry.isna() & ~others.geometry.is_empty].to_crs(METRIC_CRS)
    project_names = others.drop_duplicates("project_id").set_index("project_id")["project_name_full"].to_dict()
    school_projects = {}
    for project in lookups["school_potentials"]:
        project_names[project["project_id"]] = project["project_name"]
        school = pd.Series(project["project_name"]).str.replace(
            rules.SCHOOL_POTENTIALS_PROJECT_NAME, "", case=False, regex=True
        )[0]
        school_projects.setdefault(rules.school_key(school), []).append(project["project_id"])
    return {"components": mapped, "project_names": project_names, "school_projects": school_projects}


def suggest_projects(geometry, schools, srts_status, context):
    """
    Rule 9's suggested projects for a new component, most certain first.

    Args:
        geometry: The feature, in METRIC_CRS
    """
    distances = nearest_component_by_project(context["components"], geometry, rules.SUGGEST_NEARBY_M)
    school_list_ids = [context["school_projects"].get(rules.school_key(school), []) for school in schools]
    listed = {project_id for ids in school_list_ids for project_id in ids}
    first_listed = set(school_list_ids[0]) if school_list_ids else set()
    named = {project_id for project_id, name in context["project_names"].items() if rules.names_school(name, schools)}
    suggestions = []
    for project_id in set(distances) | listed | named:
        name = context["project_names"][project_id]
        distance = distances.get(project_id)
        if distance is None:
            distance = nearest_component_distance(context["components"], project_id, geometry)
        names_school = project_id in listed or project_id in named
        certainty = rules.suggestion_certainty(
            names_school=names_school,
            fits_status=rules.is_potentials_project(name) == (srts_status == "Potential"),
            distance_m=distance,
            is_first_schools_potentials=project_id in first_listed,
        )
        suggestions.append(
            {
                "project_id": project_id,
                "project_name": name,
                "certainty": certainty,
                # Whole meters, so projects at the same distance sort by project ID
                "distance_m": None if distance is None else round(distance),
                "names_school": names_school,
            }
        )
    suggestions.sort(
        key=lambda s: (
            rules.CERTAINTIES.index(s["certainty"]),
            not s["names_school"],
            s["distance_m"] if s["distance_m"] is not None else float("inf"),
            s["project_id"],
        )
    )
    return suggestions[: rules.SUGGESTIONS_IN_REVIEW]


def describe_suggestions(suggestions):
    def describe(s):
        distance = "no mapped components" if s["distance_m"] is None else f"{round(s['distance_m']):,} m"
        return f"{s['project_id']} - {s['project_name']} ({s['certainty']}, {distance})"

    return "\n".join(describe(s) for s in suggestions) or "None found"


def select_new_features(srts, without_id, linked_ids, missing_drawn_on, components_metric, env):
    """
    The SRTS features to create components for: those with an SRTS ID that no component has and that no
    component is drawn on, and those without an SRTS ID that haven't been created yet and that no component is
    drawn on. A feature without an SRTS ID is recognized on later runs by the SRTS GIS ID line in its description.

    Returns:
        tuple: The features, and review rows for the features without an SRTS ID that are left out
    """
    new_ids = sorted(set(srts.index) - linked_ids - missing_drawn_on)
    gis_ids = [rules.format_srts_value("GIS_ID", value) for value in without_id["GIS_ID"] if pd.notna(value)]
    created = set()
    if gis_ids:
        rows = hasura(env, GET_COMPONENTS_BY_GIS_ID, {"pattern": f"SRTS GIS ID: ({'|'.join(gis_ids)})"})[
            "moped_proj_components"
        ]
        created = {gis_id for row in rows for gis_id in rules.GIS_ID_LINE.findall(row["description"] or "")}
    drawn_on = {}
    for component_id, key, _ in find_features_drawn_on(components_metric, without_id.to_crs(METRIC_CRS)):
        drawn_on.setdefault(key, []).append(str(component_id))

    keep = []
    review = []
    for key, feature in without_id.iterrows():
        gis_id = rules.format_srts_value("GIS_ID", feature["GIS_ID"])
        fields = new_feature_fields(key)
        if gis_id in created:
            continue
        if not gis_id:
            review.append(
                rules.review_row("new_feature_not_created", "SRTS feature has no SRTS ID or GIS ID", **fields)
            )
        elif key in drawn_on:
            review.append(
                rules.review_row(
                    "new_feature_already_drawn", f"Component {', '.join(drawn_on[key])} is drawn on it", **fields
                )
            )
        else:
            keep.append(key)
    features = pd.concat([srts.loc[new_ids], without_id.loc[keep]])
    return gpd.GeoDataFrame(features, geometry="geometry", crs=WGS84), review


def new_feature_fields(key):
    return {"srts_id": key, "project_name": rules.QA_PROJECT_NAME, "component_type": None}


def plan_inserts(features, lookups, context, qa_project_id, suggestion_context):
    """
    Returns:
        tuple: A component to create in the SRTS QA project for each new feature, and a review row for each one
    """
    component_types = {row["component_id"]: row for row in lookups["moped_components"]}
    metric = features.to_crs(METRIC_CRS)
    inserts = []
    review = []
    for key, feature in features.iterrows():
        status = rules.clean_text(feature["STATUS"])
        component_id = rules.COMPONENT_TYPE_FOR_NEW_FEATURE.get(
            (feature["GIS_FEATURE_TYPE"], feature["SRTS_PROJECT_TYPE"])
        )
        fields = new_feature_fields(key)
        if is_missing(feature.geometry):
            review.append(rules.review_row("new_feature_not_created", "SRTS feature has no geometry", **fields))
            continue
        if component_id is None:
            detail = f"No component type for an SRTS {feature['SRTS_PROJECT_TYPE']} {feature['GIS_FEATURE_TYPE']}"
            review.append(rules.review_row("new_feature_not_created", detail, **fields))
            continue
        component_type = component_types[component_id]
        if component_type["line_representation"] != (feature["GIS_FEATURE_TYPE"] == "Line"):
            raise ValueError(f"Component type {component_id} can't hold a {feature['GIS_FEATURE_TYPE']} ({key})")
        type_name = " - ".join(filter(None, (component_type["component_name"], component_type["component_subtype"])))

        schools = rules.split_school_names(rules.clean_text(feature["SCHOOLS_WITHIN_HALF_MILE"]))
        suggestions = suggest_projects(metric.geometry.loc[key], schools, status, suggestion_context)
        description, _, _ = rules.plan_description(None, feature)
        description = f"{rules.suggestion_line(suggestions)}\n{description}"
        intersection = context["intersections"].get(key)
        segments = None
        if feature["GIS_FEATURE_TYPE"] == "Line" and key in context["srts_metric"].index:
            segments = snap_line(key, feature["SRTS_PROJECT_TYPE"], context)
        table, rows = geometry_rows(feature["GIS_FEATURE_TYPE"], feature.geometry, intersection, segments)
        srts_date = rules.srts_calendar_date(feature["PROJECT_END_DATE"])
        completion_date = srts_date if status == "Complete" else None
        srts_id = rules.clean_text(feature["SRTS_ID"])
        phase_id = rules.SRTS_STATUS_TO_PHASE_ID.get(status)
        new_component = {
            "project_id": qa_project_id,
            "component_id": component_id,
            **({"srts_id": srts_id} if srts_id else {}),
            "description": description,
            "location_description": rules.clean_text(feature["LOCATION"]),
            "phase_id": phase_id,
            "completion_date": rules.to_moped_timestamp(completion_date) if completion_date else None,
            "created_by_user_id": SCRIPT_USER_ID,
            "updated_by_user_id": SCRIPT_USER_ID,
            table: {"data": rows},
        }
        top = suggestions[0] if suggestions else None
        inserts.append(
            {
                "srts_id": key,
                "project_id": qa_project_id,
                "project_name": rules.QA_PROJECT_NAME,
                "project_component_id": None,
                "component_type": type_name,
                "srts_status": status,
                "phase_after": lookups_phase_name(lookups, phase_id),
                "completion_date_after": completion_date.isoformat() if completion_date else None,
                "location_after": new_component["location_description"],
                "geometry_change": describe_geometry(intersection, feature["GIS_FEATURE_TYPE"], segments),
                "description": description,
                "suggested_project": f"{top['project_id']} - {top['project_name']}" if top else None,
                "certainty": top["certainty"] if top else "Low",
                "photo_url": rules.photo_url(feature["PHOTO_URL"]),
                "object": new_component,
            }
        )
        review.append(
            rules.review_row(
                "new_component_to_move",
                f"Top suggestion is {top['certainty'] if top else 'Low'}",
                describe_suggestions(suggestions),
                **{**fields, "component_type": type_name},
            )
        )
    return inserts, review


def lookups_phase_name(lookups, phase_id):
    return next((row["phase_name"] for row in lookups["moped_phases"] if row["phase_id"] == phase_id), None)


def review_qa_project(qa_project, components, srts, suggestion_context):
    """A review row with fresh suggestions for each component still in the SRTS QA project"""
    if not qa_project:
        return []
    schools_label = f"{rules.FILL_ONLY_LINES['SCHOOLS_WITHIN_HALF_MILE']}:"
    rows = []
    for item in qa_project["moped_proj_components"]:
        component_id = item["project_component_id"]
        if component_id not in components.index:
            continue
        component = components.loc[component_id]
        lines = (item["description"] or "").split("\n")
        schools_line = next((line for line in lines if line.startswith(schools_label)), schools_label)
        srts_id = item["srts_id"]
        status = (
            rules.clean_text(srts.at[srts_id, "STATUS"])
            if srts_id in srts.index
            else component["current_phase_name_simple"]
        )
        geometry = (
            gpd.GeoSeries([component.geometry], crs=WGS84).to_crs(METRIC_CRS).iloc[0]
            if not is_missing(component.geometry)
            else None
        )
        schools = rules.split_school_names(schools_line[len(schools_label) :])
        suggestions = suggest_projects(geometry, schools, status, suggestion_context) if geometry is not None else []
        detail = f"Top suggestion is {suggestions[0]['certainty'] if suggestions else 'Low'}"
        rows.append(
            rules.review_row(
                "new_component_to_move", detail, describe_suggestions(suggestions), **component_fields(component)
            )
        )
    return rows


# ---------------------------------------------------------------------------------------------------------------
# Rules 10 and 3. Photos, and the tag and note
# ---------------------------------------------------------------------------------------------------------------


def plan_photo_files(env, writable, srts, inserts, file_type_id):
    """A link in a project's files for each SRTS photo of a component in it, once per project and URL"""
    photos = {}
    for component in writable.itertuples():
        url = rules.photo_url(srts.at[component.srts_key, "PHOTO_URL"])
        if url:
            photos.setdefault((int(component.project_id), url), {})[component.srts_key] = rules.clean_text(
                srts.at[component.srts_key, "LOCATION"]
            )
    for insert in inserts:
        if insert["photo_url"]:
            photos.setdefault((insert["project_id"], insert["photo_url"]), {})[insert["srts_id"]] = insert[
                "location_after"
            ]
    existing = hasura(env, GET_PHOTO_FILES, {"urls": sorted({url for _, url in photos})})["moped_project_files"]
    existing = {(row["project_id"], row["file_url"]) for row in existing}
    rows = []
    for (project_id, url), locations in sorted(photos.items(), key=lambda item: (item[0][0] or 0, item[0][1])):
        if (project_id, url) in existing:
            continue
        keys = sorted(locations)
        rows.append(
            {
                "project_id": project_id,
                "srts_ids": "; ".join(keys),
                "file_name": rules.photo_file_name(keys),
                "file_description": locations[keys[0]],
                "file_url": url,
                "file_type": file_type_id,
            }
        )
    return rows


def plan_notes(env, updates, inserts, note_type_id):
    """An internal note for each project with changes, unless it already has the same note"""
    projects = {}
    for row in updates:
        projects.setdefault(row["project_id"], ([], []))[0].append(row)
    for row in inserts:
        projects.setdefault(row["project_id"], ([], []))[1].append(row)
    notes = {project_id: rules.project_note(*rows) for project_id, rows in projects.items()}
    known = [int(project_id) for project_id in notes if project_id is not None]
    data = hasura(env, GET_PROJECTS_FOR_NOTES, {"project_ids": known, "notes": sorted(set(notes.values()))})[
        "moped_project"
    ]
    rows = []
    if None in notes:  # The SRTS QA project, in a dry run before it exists
        rows.append({"project_id": None, "project_note": notes[None], "project_note_type": note_type_id})
    for project in data:
        note = notes[project["project_id"]]
        if note not in {row["project_note"] for row in project["moped_proj_notes"]}:
            phase_id = (project["current_phase_view"] or {}).get("phase_id")
            rows.append(
                {
                    "project_id": project["project_id"],
                    "project_note": note,
                    "project_note_type": note_type_id,
                    "phase_id": phase_id,
                }
            )
    return rows


# ---------------------------------------------------------------------------------------------------------------
# The plan
# ---------------------------------------------------------------------------------------------------------------


def ctn_segments():
    segments = load_ctn_segments()
    return segments, segments.to_crs(METRIC_CRS)


def make_plan(env, srts, without_id, components, details, lookups):
    srts_metric = srts.to_crs(METRIC_CRS)
    components_metric = components.to_crs(METRIC_CRS)
    qa_project = lookups["qa_project"][0] if lookups["qa_project"] else None
    qa_project_id = qa_project["project_id"] if qa_project else None

    # Rule 1
    matched = match_components(components, srts)
    links = measure_links(link_components(matched, srts), components_metric, srts_metric)
    review, held, missing_drawn_on = find_id_problems(
        matched, links, components, details, srts, components_metric, srts_metric
    )
    review += find_ids_in_several_projects(matched, components)
    writable = matched[(matched["match"] == "exact") & ~matched["project_component_id"].isin(held)]

    # Rules 4 to 8
    linked = links.merge(
        components[["project_component_id", "project_id", "component_name_full"]].reset_index(drop=True),
        on="project_component_id",
    )
    groups = linked.groupby(["srts_id", "project_id", "component_name_full"])["project_component_id"].apply(set)
    groups = groups[groups.map(len) > 1]
    context = {
        "intersections": find_intersections_to_snap_to(srts_metric, load_ctn_intersections()),
        "same_type_twice": set(groups.index),
        "same_type_overlapping": {
            key
            for key, ids in groups.items()
            if mostly_overlap(
                [components_metric.geometry.loc[i] for i in sorted(ids)],
                components.at[min(ids), "geometry_type"],
            )
        },
        "segments": ctn_segments(),
        "components_metric": components_metric,
        "srts_metric": srts_metric,
        "phase_names": {row["phase_id"]: row["phase_name"] for row in lookups["moped_phases"]},
    }
    measures_by_component = links.set_index("project_component_id")["measures"]
    updates = []
    for component in writable.itertuples():
        update, rows = plan_component_update(
            components.loc[component.project_component_id],
            details[component.project_component_id],
            srts.loc[component.srts_key],
            measures_by_component.get(component.project_component_id),
            context,
        )
        review += rows
        if update:
            updates.append(update)

    # Rule 9
    new_features, rows = select_new_features(
        srts, without_id, set(links["srts_id"]), missing_drawn_on, components_metric, env
    )
    review += rows
    if len(without_id):
        context["intersections"].update(
            find_intersections_to_snap_to(without_id.to_crs(METRIC_CRS), load_ctn_intersections())
        )
    suggestion_context = make_suggestion_context(components, lookups, qa_project_id)
    inserts, rows = plan_inserts(new_features, lookups, context, qa_project_id, suggestion_context)
    review += rows + review_qa_project(qa_project, components, srts, suggestion_context)

    # Rules 10 and 3
    file_type_id = lookups["moped_file_types"][0]["id"] if lookups["moped_file_types"] else None
    photos = plan_photo_files(env, writable, srts, inserts, file_type_id)
    return {"updates": updates, "inserts": inserts, "photos": photos, "review": review, "qa_project_id": qa_project_id}


def limit_to_srts_ids(plan, srts_ids):
    """Keep only the writes for these SRTS IDs, for a small test"""
    plan["updates"] = [row for row in plan["updates"] if row["srts_id"] in srts_ids]
    plan["inserts"] = [row for row in plan["inserts"] if row["srts_id"] in srts_ids]
    plan["photos"] = [row for row in plan["photos"] if srts_ids & set(row["srts_ids"].split("; "))]


# ---------------------------------------------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------------------------------------------


def tag_row(tag_id, project_component_id=None):
    row = {"component_tag_id": tag_id, "created_by_user_id": SCRIPT_USER_ID, "updated_by_user_id": SCRIPT_USER_ID}
    return {**row, "project_component_id": int(project_component_id)} if project_component_id else row


def create_qa_project(env):
    """The SRTS QA project, in the Potential phase like a project made in the editor"""
    phase = {
        "phase_id": rules.SRTS_STATUS_TO_PHASE_ID["Potential"],
        "is_current_phase": True,
        "phase_start": rules.to_moped_timestamp(datetime.now().date()),
        "is_phase_start_confirmed": True,
        "created_by_user_id": SCRIPT_USER_ID,
        "updated_by_user_id": SCRIPT_USER_ID,
    }
    project = {
        "project_name": rules.QA_PROJECT_NAME,
        "project_description": rules.QA_PROJECT_DESCRIPTION,
        "added_by": SCRIPT_USER_ID,
        "updated_by_user_id": SCRIPT_USER_ID,
        "moped_proj_phases": {"data": [phase]},
    }
    project_id = hasura(env, INSERT_PROJECT, {"object": project})["insert_moped_project_one"]["project_id"]
    print(f"Created project {project_id} {rules.QA_PROJECT_NAME}.")
    return project_id


def apply_updates(env, updates, tag_id):
    def make_variables(batch):
        writes = [row["geometry_write"] for row in batch if row["geometry_write"]]
        return {
            "updates": [
                {
                    "where": {"project_component_id": {"_eq": int(row["project_component_id"])}},
                    "_set": {**row["set"], "updated_by_user_id": SCRIPT_USER_ID},
                }
                for row in batch
            ],
            "tags": [tag_row(tag_id, row["project_component_id"]) for row in batch],
            "user_id": SCRIPT_USER_ID,
            **{
                f"{table}_ids": [i for write in writes for i in write["delete_ids"].get(table, [])]
                for table in REPLACEABLE_FEATURE_TABLES
            },
            **{
                f"{table}_rows": [row for write in writes if write["table"] == table for row in write["rows"]]
                for table in REPLACEABLE_FEATURE_TABLES
            },
        }

    return write_in_batches(env, UPDATE_COMPONENTS, updates, make_variables, "component updates")


def apply_inserts(env, inserts, tag_id, qa_project_id):
    results = []
    for insert in inserts:
        component = {
            **insert["object"],
            "project_id": qa_project_id,
            "moped_proj_component_tags": {"data": [tag_row(tag_id)]},
        }
        try:
            data = hasura(env, INSERT_COMPONENT, {"object": component})
            results.append(
                {
                    **insert,
                    "project_id": qa_project_id,
                    "project_component_id": data["insert_moped_proj_components_one"]["project_component_id"],
                    "apply_error": None,
                }
            )
        except Exception as e:  # Record it and carry on
            print(f"Error creating a component for {insert['srts_id']}: {e}")
            results.append({**insert, "project_id": qa_project_id, "apply_error": str(e)})
    print(f"Created {sum(not row['apply_error'] for row in results)} of {len(inserts)} components.")
    return results


def with_writer(rows):
    return [{**row, "created_by_user_id": SCRIPT_USER_ID, "updated_by_user_id": SCRIPT_USER_ID} for row in rows]


def apply_plan(env, plan, lookups):
    tags = lookups["moped_component_tags"]
    tag_id = (
        tags[0]["id"]
        if tags
        else hasura(env, INSERT_IMPORT_TAG, {"object": rules.IMPORT_TAG})["insert_moped_component_tags_one"]["id"]
    )
    qa_project_id = plan["qa_project_id"]
    if plan["inserts"] and qa_project_id is None:
        qa_project_id = create_qa_project(env)
    for photo in plan["photos"]:
        photo["project_id"] = photo["project_id"] or qa_project_id

    updates = apply_updates(env, plan["updates"], tag_id)
    inserts = apply_inserts(env, plan["inserts"], tag_id, qa_project_id)
    photo_fields = ("project_id", "file_name", "file_description", "file_url", "file_type")
    photos = write_in_batches(
        env,
        INSERT_PHOTO_FILES,
        plan["photos"],
        lambda batch: {
            "objects": with_writer([{**{f: row[f] for f in photo_fields}, "file_size": 0} for row in batch])
        },
        "photo links",
    )
    written_updates = [row for row in updates if not row["apply_error"]]
    written_inserts = [row for row in inserts if not row["apply_error"]]
    notes = plan_notes(env, written_updates, written_inserts, lookups["moped_note_types"][0]["id"])
    notes = write_in_batches(env, INSERT_NOTES, notes, lambda batch: {"objects": with_writer(batch)}, "notes")
    return {
        **plan,
        "updates": updates,
        "inserts": inserts,
        "photos": photos,
        "notes": notes,
        "qa_project_id": qa_project_id,
    }


# ---------------------------------------------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------------------------------------------


def write_plan(run_dir, plan, srts_path):
    write_csv(
        [{k: v for k, v in row.items() if k not in ("set", "geometry_write")} for row in plan["updates"]],
        run_dir / "updates.csv",
    )
    write_csv(
        [{k: v for k, v in row.items() if k not in ("object", "photo_url")} for row in plan["inserts"]],
        run_dir / "inserts.csv",
    )
    write_csv(plan["photos"], run_dir / "photo_files.csv")
    write_csv(plan["notes"], run_dir / "notes.csv")
    review = sorted(
        plan["review"],
        key=lambda row: (
            row["priority"],
            row["topic"],
            row["issue"],
            str(row.get("project_name")),
            str(row.get("srts_id")),
        ),
    )
    write_csv(review, run_dir / "review.csv")

    updates = pd.DataFrame(plan["updates"])
    counts = [
        f"SRTS file: {srts_path.name}",
        "",
        f"- {len(plan['updates'])} components updated, on {updates['project_id'].nunique() if len(updates) else 0} projects",
    ]
    for column, what in (
        ("phase_changed", "phase"),
        ("completion_date_changed", "completion date"),
        ("location_changed", "location description"),
        ("description_changed", "description lines"),
        ("geometry_changed", "geometry"),
    ):
        counts.append(f"  - {int(updates[column].sum()) if len(updates) else 0} {what}")
    counts += [
        f"- {len(plan['inserts'])} components created in {rules.QA_PROJECT_NAME}",
        f"- {len(plan['photos'])} photo links",
        f"- {len(plan['notes'])} project notes",
        "",
        "Review rows:",
        "",
    ]
    review_counts = pd.DataFrame(review, columns=["priority", "issue"]).value_counts(sort=False) if review else []
    counts += [
        f"- {rules.PRIORITY_NAMES[priority]}: {issue}: {count}"
        for (priority, issue), count in dict(review_counts).items()
    ]
    text = "\n".join(["# SRTS refresh", ""] + counts) + "\n"
    (run_dir / "summary.md").write_text(text)
    print(text)


def main(args):
    srts_path = srts_path_from_args(args)
    srts, without_id = load_srts(srts_path)
    components, details, lookups = load_moped(args.env)
    print(
        f"Loaded {len(srts)} SRTS features with an SRTS ID, {len(without_id)} without, and {len(components)} components."
    )

    plan = make_plan(args.env, srts, without_id, components, details, lookups)
    if args.srts_id:
        limit_to_srts_ids(plan, set(args.srts_id))
    note_type_id = lookups["moped_note_types"][0]["id"]
    plan["notes"] = plan_notes(args.env, plan["updates"], plan["inserts"], note_type_id)
    run_dir = make_run_dir("refresh", args.env, args.apply)

    if plan["photos"] and plan["photos"][0]["file_type"] is None:
        print("Warning: the Photo file type doesn't exist yet. Run the add_photo_file_type migration first.")
        if args.apply:
            write_plan(run_dir, plan, srts_path)
            raise ValueError("Nothing was written to Moped.")
    if args.apply and confirm_write(
        args.env,
        f"Write {len(plan['updates'])} updates, {len(plan['inserts'])} new components, and {len(plan['photos'])} photo links",
    ):
        plan = apply_plan(args.env, plan, lookups)
    elif args.apply:
        return
    else:
        print("Dry run: nothing was written to Moped. Add --apply to write the plan.")
    write_plan(run_dir, plan, srts_path)
    print(f"Wrote the plan to {run_dir}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-e", "--env", choices=["local", "staging", "prod"], default="local", help="Environment")
    add_srts_source_args(parser)
    parser.add_argument(
        "--apply", action="store_true", help="Write the plan to Moped. Without this, nothing is written."
    )
    parser.add_argument(
        "--srts-id", action="append", help="Limit the writes to this SRTS ID, for a small test. Can be repeated."
    )
    main(parser.parse_args())
