#!/usr/bin/env python3
"""
Rule 10 of the SRTS migration: renames SRTS projects from "Unfunded Needs" to "Potential Projects", spells out
school types in their names, renames the SRTS Unfunded tag, and removes it from projects it doesn't belong on.
Dry run by default: nothing is written to Moped without --apply. A second run finds nothing to do.

A project counts as an SRTS project when it has the tag or a component with an SRTS ID.
"""
import argparse

from srts_data import SCRIPT_USER_ID, confirm_write, hasura, make_run_dir, write_csv, write_in_batches
from srts_queries import GET_PROJECTS_BY_NAME, GET_SRTS_PROJECTS, REMOVE_PROJECT_TAGS, UPDATE_PROJECTS, UPDATE_TAG
from srts_rules import (
    NEW_TAG,
    OLD_TAG_SLUG,
    PROJECT_IDS_TO_UNTAG,
    new_project_description,
    new_project_name,
)


def plan_renames(projects):
    """
    Returns:
        list: One row for each project whose name or description changes, with both before and after
    """
    rows = []
    for project in projects:
        name_after = new_project_name(project["project_id"], project["project_name"])
        description_after = new_project_description(project["project_description"])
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


def main(args):
    data = hasura(
        args.env,
        GET_SRTS_PROJECTS,
        {
            "tag_slugs": [OLD_TAG_SLUG, NEW_TAG["slug"]],
            "untag_project_ids": PROJECT_IDS_TO_UNTAG,
            "old_tag_slug": OLD_TAG_SLUG,
        },
    )
    renames = plan_renames(data["moped_project"])
    check_new_names(args.env, renames)
    tags_to_remove = data["tags_to_remove"]
    tag_to_rename = data["tag_to_rename"]

    run_dir = make_run_dir("rename", args.env, args.apply)
    write_csv(renames, run_dir / "renames.csv")
    print(
        f"{sum(r['name_changed'] for r in renames)} projects to rename and {sum(r['description_changed'] for r in renames)} descriptions to update. Examples:"
    )
    for row in [r for r in renames if r["name_changed"]][:3]:
        print(f"  {row['project_id']}: {row['name_before']} -> {row['name_after']}")
    print(f"Tag to remove from projects: {[row['project_id'] for row in tags_to_remove]}")
    for tag in tag_to_rename:
        print(f"Tag to rename: {tag['name']} -> {NEW_TAG['name']}")
    print(f"Wrote the plan to {run_dir}.")

    if not args.apply:
        print("Dry run: nothing was written to Moped. Add --apply to write this.")
        return
    if not confirm_write(args.env, f"Update {len(renames)} projects and {len(tag_to_rename)} tag"):
        return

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

    results = write_in_batches(args.env, UPDATE_PROJECTS, renames, make_variables, "projects")
    write_csv(results, run_dir / "renames.csv")
    # Before the tag rename, so a repeat run can still find these by the old slug
    if tags_to_remove:
        hasura(args.env, REMOVE_PROJECT_TAGS, {"ids": [row["id"] for row in tags_to_remove], "user_id": SCRIPT_USER_ID})
    for tag in tag_to_rename:
        hasura(args.env, UPDATE_TAG, {"id": tag["id"], "set": NEW_TAG})
    errors = [row for row in results if row["apply_error"]]
    print(f"Done with {len(errors)} errors. The previous names and descriptions are in {run_dir / 'renames.csv'}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-e", "--env", choices=["local", "staging", "prod"], default="local", help="Environment")
    parser.add_argument(
        "--apply", action="store_true", help="Write the plan to Moped. Without this, nothing is written."
    )
    main(parser.parse_args())
