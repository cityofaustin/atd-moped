#!/usr/bin/env python3
"""
Step 1 of the SRTS migration (atd-data-tech#30641), before srts_refresh.py: puts SRTS IDs and SRTS project names
into the form the rest of the migration expects. Dry run by default: nothing is written to Moped without --apply.
A second run finds nothing to do.

- SRTS IDs (rule 1): an ID typed differently than in SRTS is rewritten the way SRTS has it, so '2k - 626' becomes
  '2K - 626' and 'EarlyOut-01' becomes 'EO - 001'. An ID that SRTS splits into lettered parts, like '1C - 006'
  into '1C - 006A' and '1C - 006B', becomes the part the component is drawn on, and a component drawn across
  several parts is copied for each other part. IDs this can't settle are left for srts_refresh.py to list.
- Project names (rule 2): "Unfunded Needs" becomes "Potential Projects", school types are spelled out, the SRTS
  Unfunded tag becomes SRTS Potentials, and it's removed from projects it doesn't belong on.
"""
import argparse
import time

import srts_rules as rules
from srts_data import (
    METRIC_CRS,
    SCRIPT_USER_ID,
    SECONDS_BETWEEN_WRITES,
    add_srts_source_args,
    confirm_write,
    hasura,
    load_srts,
    make_run_dir,
    read_components,
    srts_path_from_args,
    write_csv,
    write_in_batches,
)
from srts_geometry import measure
from srts_queries import (
    GET_COMPONENTS_TO_COPY,
    GET_PROJECTS_BY_NAME,
    GET_SRTS_PROJECTS,
    INSERT_COMPONENT,
    REMOVE_PROJECT_TAGS,
    UPDATE_PROJECTS,
    UPDATE_SRTS_IDS,
    UPDATE_TAG,
)

# ---------------------------------------------------------------------------------------------------------------
# Rule 1. SRTS IDs
# ---------------------------------------------------------------------------------------------------------------


def find_split_parts(srts_ids):
    """
    Returns:
        dict: For each ID that SRTS has only in lettered parts, its parts. '2K - 020' isn't split when SRTS has
            both it and '2K - 020A'.
    """
    parts = {}
    for srts_id in sorted(srts_ids):
        base = rules.split_base_id(srts_id)
        if base and base not in srts_ids:
            parts.setdefault(base, []).append(srts_id)
    return parts


def describe_part(part, m):
    on, covered = m["component_on_pct"] or 0, m["srts_covered_pct"] or 0
    return f"{part}: {on:g}% of the component is on it, covering {covered:g}% of it"


def plan_srts_ids(components, srts):
    """
    Returns:
        tuple: A row for each component whose SRTS ID changes, a row for each copy to make, and review rows
    """
    srts_ids = set(srts.index)
    split_parts = find_split_parts(srts_ids)
    with_id = components[components["srts_id"].notna()]
    components_metric = with_id.to_crs(METRIC_CRS)
    srts_metric = srts.to_crs(METRIC_CRS)
    changes, copies, review = [], [], []
    for component in with_id.itertuples():
        key, match = rules.match_srts_id(component.srts_id, srts_ids, set(split_parts))
        fields = {
            "project_component_id": component.project_component_id,
            "project_id": component.project_id,
            "project_name": component.project_name_full,
            "component_type": component.component_name_full,
        }
        if match == "mistyped":
            changes.append({**fields, "srts_id_before": component.srts_id, "srts_id_after": key, "reason": "mistyped"})
            continue
        if match != "split":
            continue
        part_measures = {
            part: measure(
                components_metric.geometry.loc[component.project_component_id],
                component.geometry_type,
                srts_metric.geometry.loc[part],
                srts_metric.at[part, "GIS_FEATURE_TYPE"],
            )
            for part in split_parts[key]
        }
        parts = rules.plan_split_id(part_measures)
        if not parts:
            continue
        reason = "split_copied" if len(parts) > 1 else "split_assigned"
        changes.append({**fields, "srts_id_before": component.srts_id, "srts_id_after": parts[0], "reason": reason})
        copies += [{**fields, "copy_of": component.project_component_id, "srts_id": part} for part in parts[1:]]
        detail = f"Was {component.srts_id}. " + "; ".join(describe_part(p, part_measures[p]) for p in parts)
        others = sorted(set(split_parts[key]) - set(parts))
        if others:
            detail += f". Not on {', '.join(others)}."
        suggestion = f"Copies were made for {', '.join(parts[1:])}." if len(parts) > 1 else None
        review.append(rules.review_row(f"id_{reason}", detail, suggestion, srts_id=parts[0], **fields))
    return changes, copies, review


def plan_copy_objects(env, copies):
    """The component to insert for each copy: the original's type, text, phase, work types, subcomponents, and tags"""
    if not copies:
        return copies
    ids = sorted({row["copy_of"] for row in copies})
    originals = {
        row["project_component_id"]: row
        for row in hasura(env, GET_COMPONENTS_TO_COPY, {"ids": ids})["moped_proj_components"]
    }
    writer = {"created_by_user_id": SCRIPT_USER_ID, "updated_by_user_id": SCRIPT_USER_ID}
    planned = []
    for row in copies:
        original = originals[row["copy_of"]]
        fields = ("project_id", "component_id", "description", "location_description", "phase_id", "subphase_id")
        planned.append(
            {
                **row,
                "object": {
                    **{field: original[field] for field in fields},
                    "completion_date": original["completion_date"],
                    "srts_id": row["srts_id"],
                    **writer,
                    "moped_proj_component_work_types": {
                        "data": [{**w, **writer} for w in original["moped_proj_component_work_types"]]
                    },
                    "moped_proj_components_subcomponents": {
                        "data": [{**s, **writer} for s in original["moped_proj_components_subcomponents"]]
                    },
                    "moped_proj_component_tags": {
                        "data": [{**t, **writer} for t in original["moped_proj_component_tags"]]
                    },
                },
            }
        )
    return planned


def apply_srts_ids(env, changes, copies):
    def make_variables(batch):
        return {
            "updates": [
                {
                    "where": {"project_component_id": {"_eq": row["project_component_id"]}},
                    "_set": {"srts_id": row["srts_id_after"], "updated_by_user_id": SCRIPT_USER_ID},
                }
                for row in batch
            ]
        }

    changes = write_in_batches(env, UPDATE_SRTS_IDS, changes, make_variables, "SRTS IDs")
    # One at a time, so each copy's new ID is known for sure
    results = []
    for row in copies:
        try:
            response = hasura(env, INSERT_COMPONENT, {"object": row["object"]})
            results.append(
                {
                    **row,
                    "new_project_component_id": response["insert_moped_proj_components_one"]["project_component_id"],
                    "apply_error": None,
                }
            )
        except Exception as e:  # Record it and carry on, so one bad copy doesn't stop the rest
            print(f"Error copying component {row['copy_of']} for {row['srts_id']}: {e}")
            results.append({**row, "new_project_component_id": None, "apply_error": str(e)})
        time.sleep(SECONDS_BETWEEN_WRITES)
    print(f"Made {sum(1 for r in results if not r['apply_error'])} of {len(copies)} copies.")
    return changes, results


# ---------------------------------------------------------------------------------------------------------------
# Rule 2. Project names
# ---------------------------------------------------------------------------------------------------------------


def plan_renames(projects):
    """
    Returns:
        list: One row for each project whose name or description changes, with both before and after
    """
    rows = []
    for project in projects:
        name_after = rules.new_project_name(project["project_id"], project["project_name"])
        description_after = rules.new_project_description(project["project_description"])
        if name_after != project["project_name"] or description_after != project["project_description"]:
            rows.append(
                {
                    "project_id": project["project_id"],
                    "name_before": project["project_name"],
                    "name_after": name_after,
                    "name_changed": name_after != project["project_name"],
                    "description_before": project["project_description"],
                    "description_after": description_after,
                    "description_changed": description_after != project["project_description"],
                }
            )
    return rows


def check_new_names(env, renames):
    """Stop before writing if two projects would end up with one name, or a new name is already taken"""
    renamed = [row for row in renames if row["name_changed"]]
    names_before = {}
    for row in renamed:
        names_before.setdefault(row["name_after"], set()).add(row["name_before"])
    collisions = [name for name, before in names_before.items() if len(before) > 1]
    if collisions:
        raise ValueError(f"These renames would collide: {collisions}")
    taken = hasura(env, GET_PROJECTS_BY_NAME, {"names": [row["name_after"] for row in renamed]})["moped_project"]
    if taken:
        raise ValueError(f"These project names already exist: {[p['project_name'] for p in taken]}")


def apply_renames(env, renames, tags_to_remove, tag_to_rename):
    def make_variables(batch):
        updates = []
        for row in batch:
            changes = {"updated_by_user_id": SCRIPT_USER_ID}
            if row["name_changed"]:
                changes["project_name"] = row["name_after"]
            if row["description_changed"]:
                changes["project_description"] = row["description_after"]
            updates.append({"where": {"project_id": {"_eq": row["project_id"]}}, "_set": changes})
        return {"updates": updates}

    results = write_in_batches(env, UPDATE_PROJECTS, renames, make_variables, "projects")
    # Before the tag rename, so a repeat run can still find these by the old slug
    if tags_to_remove:
        hasura(env, REMOVE_PROJECT_TAGS, {"ids": [row["id"] for row in tags_to_remove], "user_id": SCRIPT_USER_ID})
    for tag in tag_to_rename:
        hasura(env, UPDATE_TAG, {"id": tag["id"], "set": rules.NEW_TAG})
    return results


# ---------------------------------------------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------------------------------------------


def write_summary(run_dir, renames, tags_to_remove, tag_to_rename, changes, copies, review):
    reasons = {"mistyped": 0, "split_assigned": 0, "split_copied": 0}
    for row in changes:
        reasons[row["reason"]] += 1
    lines = [
        "# SRTS normalize",
        "",
        f"- SRTS IDs typed differently than in SRTS, rewritten: {reasons['mistyped']}",
        f"- Split SRTS IDs given the part the component is drawn on: {reasons['split_assigned']}",
        f"- Split SRTS IDs drawn across several parts: {reasons['split_copied']}, with {len(copies)} copies",
        f"- Projects renamed: {sum(r['name_changed'] for r in renames)}",
        f"- Project descriptions updated: {sum(r['description_changed'] for r in renames)}",
        f"- SRTS tag removed from projects: {[row['project_id'] for row in tags_to_remove]}",
        f"- Tag renamed: {', '.join(tag['name'] + ' -> ' + rules.NEW_TAG['name'] for tag in tag_to_rename) or 'none'}",
        f"- Rows for review: {len(review)}",
    ]
    errors = [row for row in renames + changes + copies if row.get("apply_error")]
    if errors:
        lines.append(f"- Errors: {len(errors)}")
    (run_dir / "summary.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines[2:]))


def main(args):
    srts, _ = load_srts(srts_path_from_args(args))
    components = read_components(args.env)
    changes, copies, review = plan_srts_ids(components, srts)
    copies = plan_copy_objects(args.env, copies)

    projects = hasura(
        args.env,
        GET_SRTS_PROJECTS,
        {
            "tag_slugs": [rules.OLD_TAG_SLUG, rules.NEW_TAG["slug"]],
            "untag_project_ids": rules.PROJECT_IDS_TO_UNTAG,
            "old_tag_slug": rules.OLD_TAG_SLUG,
        },
    )
    renames = plan_renames(projects["moped_project"])
    check_new_names(args.env, renames)
    tags_to_remove, tag_to_rename = projects["tags_to_remove"], projects["tag_to_rename"]

    run_dir = make_run_dir("normalize", args.env, args.apply)
    if args.apply and confirm_write(
        args.env, f"Change {len(changes)} SRTS IDs, make {len(copies)} copies, and update {len(renames)} projects"
    ):
        changes, copies = apply_srts_ids(args.env, changes, copies)
        renames = apply_renames(args.env, renames, tags_to_remove, tag_to_rename)
    elif args.apply:
        return
    else:
        print("Dry run: nothing was written to Moped. Add --apply to write this.")
    write_csv(changes, run_dir / "srts_ids.csv")
    write_csv([{k: v for k, v in row.items() if k != "object"} for row in copies], run_dir / "copies.csv")
    write_csv(renames, run_dir / "renames.csv")
    write_csv(review, run_dir / "review.csv")
    write_summary(run_dir, renames, tags_to_remove, tag_to_rename, changes, copies, review)
    print(f"Wrote the plan to {run_dir}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-e", "--env", choices=["local", "staging", "prod"], default="local", help="Environment")
    add_srts_source_args(parser)
    parser.add_argument(
        "--apply", action="store_true", help="Write the plan to Moped. Without this, nothing is written."
    )
    main(parser.parse_args())
