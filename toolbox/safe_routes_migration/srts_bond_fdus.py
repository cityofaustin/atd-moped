#!/usr/bin/env python3
"""
Rule 11 of the SRTS migration (experimental): adds FDUs from the 2016 and 2020 SRTS bond list to the delivery
projects holding the components srts_refresh.py updated or created. Run it after srts_refresh.py --apply. Dry run
by default: nothing is written to Moped without --apply.

Each bond FDU is matched to components on its School Name, the street names in its Unit Name, and its Completion
Date. --apply adds only high-confidence FDUs that point to exactly one delivery project and aren't on any project
yet, the way the editor's "Add from eCAPRIS" dialog adds one. Everything else goes to the review list.

This step stands apart: to drop it, delete this file, the bond CSV, and rule 11 in README.md.
"""
import argparse
import re
from datetime import datetime

import pandas as pd

from srts_data import SCRIPT_DIR, SCRIPT_USER_ID, confirm_write, hasura, make_run_dir, write_csv, write_in_batches
from srts_queries import GET_BOND_COMPONENTS, GET_FDU_CONTEXT, INSERT_FUNDING
from srts_rules import CENTRAL_TIME, IMPORT_TAG, QA_PROJECT_NAME, POTENTIALS_PROJECT_NAME, review_row, school_key

BOND_FILE = SCRIPT_DIR / "2016 and 2020 SRTS Bond(Merged).csv"

# ---------------------------------------------------------------------------------------------------------------
# Rule 11. Bond FDUs
# ---------------------------------------------------------------------------------------------------------------

# A bond completion date within this many days of a component's completion date counts as the same work
DATE_MATCH_DAYS = 30
# Bond rows with this instead of a completion date are skipped
SKIPPED_BOND_STATUSES = {"Cancelled"}
# The list mixes 7/16/2018 and 10/24/24
BOND_DATE_FORMATS = ("%m/%d/%Y", "%m/%d/%y")
# Like the editor's "Add from eCAPRIS" dialog: status "Set up", with the amount, source, and program from eCAPRIS
FUNDING_STATUS_SET_UP = 5
FUNDING_DESCRIPTION = "Added from the 2016 and 2020 SRTS bond list"
# Projects that hold components until they're delivered or sorted, so they never get an FDU
NOT_DELIVERY_PROJECT_NAME = rf"{POTENTIALS_PROJECT_NAME}|^{QA_PROJECT_NAME}$"

# School names spelled differently in the bond list and Moped, after school_match_key()
SCHOOL_ALIASES = {"summit": "summitt", "mc bee": "mcbee"}
# school_key() keeps these, but the bond list says "ECHS" where Moped spells out "Early College High School"
EXTRA_SCHOOL_WORDS = r"\b(echs|early college|mid)\b"
# Words in unit names and SRTS text that don't name a street
STREET_STOPWORDS = set(
    """
    a an and at on of in to from for near between along across front side the with
    n s e w north south east west nb sb eb wb
    st street rd road dr drive ln lane ave avenue blvd boulevard pkwy parkway way ct court cir circle trl trail
    hwy highway pl place loop pass xing run
    ped pedestrian peds sidewalk sidewalks crossing crossings cross improvements improvement improve phb rrfb
    raised crosswalk crosswalks ramps ramp ada study design new install installation infill gap gaps
    school schools elementary es ms hs echs middle high mid speed cushion cushions hump humps bike bikeway lane
    lanes shared use path paths sup connection connections connector midblock mid-block block safety safe routes
    signal signals sign signs markings marking striping island islands refuge enhancements enhanced enhance
    upgrade upgrades cost share phase intersection intersections driveway driveways adjustments adjustment
    flex post posts curb extension extensions bulb bulbout bulbouts median medians traffic calming overage
    construction concrete repair repairs replacement project projects srts various multiple ft additional
    location locations area areas campus pick up drop off pickup dropoff walk walking
    beacon beacons zone zones flashing light lights lighting solar static
    """.split()
)
# The description lines that name a component's streets, besides its location description
STREET_LINES = ("SRTS Recommendation", "SRTS Project description")
CONFIDENCE_RANK = {"high": 3, "medium": 2, "low": 1}


def school_match_key(name):
    key = re.sub(r"\s+", " ", re.sub(EXTRA_SCHOOL_WORDS, "", school_key(name))).strip()
    return SCHOOL_ALIASES.get(key, key)


def street_words(text):
    words = re.findall(r"[a-z0-9]+", re.sub(r"\([^)]*\)", " ", (text or "").lower()))
    return {word for word in words if word not in STREET_STOPWORDS and len(word) > 1}


def match_confidence(*, same_school, shared_streets, unit_names_a_street, days_apart):
    """
    - high: street and date match, at the bond row's school
    - medium: street and date match at another school; or school and date match and the unit name names no
      street; or school and street match and one side has no date
    - low: school and street match but the dates differ; or school and date match but the streets differ

    Returns:
        tuple: The confidence and the reason, or None when the FDU and component don't match
    """
    same_date = days_apart is not None and days_apart <= DATE_MATCH_DAYS
    if same_date and shared_streets:
        return ("high" if same_school else "medium"), "street and date"
    if same_date and same_school and not unit_names_a_street:
        return "medium", "school and date, unit names no street"
    if shared_streets and same_school and days_apart is None:
        return "medium", "school and street, no date to compare"
    if shared_streets and same_school:
        return "low", "school and street, dates differ"
    if same_date and same_school:
        return "low", "school and date, streets differ"
    return None


def decide_fdu(matches, existing_projects, ecapris):
    """
    An FDU is based on its best matches. Low-confidence matches never suggest a project.

    Returns:
        tuple: The action (add_to_project, already_on_project, propose_new_project, review_low_confidence, or
            no_match), the confidence, the delivery and Potential Projects project IDs, and why it can't be added
    """
    best = max((CONFIDENCE_RANK[m["confidence"]] for m in matches), default=0)
    selected = [m for m in matches if best >= CONFIDENCE_RANK["medium"] and CONFIDENCE_RANK[m["confidence"]] == best]
    delivery = sorted({m["project_id"] for m in selected if not m["is_potentials"]})
    potentials = sorted({m["project_id"] for m in selected if m["is_potentials"]})
    confidence = next((name for name, rank in CONFIDENCE_RANK.items() if rank == best), "")
    if not matches:
        action = "no_match"
    elif not selected:
        action = "review_low_confidence"
    elif delivery and set(delivery) <= existing_projects:
        action = "already_on_project"
    elif delivery:
        action = "add_to_project"
    else:
        action = "propose_new_project"
    blockers = []
    if action == "add_to_project":
        blockers = [
            reason
            for reason, applies in (
                ("not high confidence", confidence != "high"),
                ("more than one delivery project", len(delivery) > 1),
                ("FDU already on another Moped project", bool(existing_projects)),
                ("FDU not in eCAPRIS", ecapris is None),
            )
            if applies
        ]
    return action, confidence, selected, delivery, potentials, blockers


# ---------------------------------------------------------------------------------------------------------------
# Loading and matching
# ---------------------------------------------------------------------------------------------------------------


def parse_bond_date(value):
    for date_format in BOND_DATE_FORMATS:
        try:
            return datetime.strptime(value.strip(), date_format).date()
        except ValueError:
            continue
    return None


def read_bond_file(path):
    bond = pd.read_csv(path, dtype=str, encoding="utf-8-sig").fillna("")
    bond = bond.loc[:, [column for column in bond.columns if column and not column.startswith("Unnamed")]]
    bond["fdu"] = bond["FDU"].str.replace(r"^\(\d+\)\s*", "", regex=True).str.strip()
    bond["completion_date"] = bond["Completion Date"].apply(parse_bond_date)
    bond["school"] = bond["School Name"].apply(school_match_key)
    # The school's own name doesn't identify a street
    bond["streets"] = [
        street_words(unit) - set(school.split()) for unit, school in zip(bond["Unit Name"], bond["school"])
    ]
    return bond


def description_values(description, labels):
    return [
        line.split(":", 1)[1] for line in (description or "").splitlines() if line.startswith(labels) and ":" in line
    ]


def load_components(env):
    """The components srts_refresh.py updated or created, which have the import tag"""
    rows = hasura(env, GET_BOND_COMPONENTS, {"tag_slug": IMPORT_TAG["slug"]})["moped_proj_components"]
    components = pd.DataFrame(
        [
            {
                "project_component_id": row["project_component_id"],
                "project_id": row["project_id"],
                "project_name": row["moped_project"]["project_name_full"] or "",
                "component_type": row["moped_components"]["component_name_full"],
                "srts_id": row["srts_id"],
                "location_description": row["location_description"],
                "completion_date": row["completion_date"],
                "streets": street_words(
                    " ".join([row["location_description"] or ""] + description_values(row["description"], STREET_LINES))
                ),
                "schools": {
                    school_match_key(school)
                    for line in description_values(row["description"], ("SRTS Schools within half mile",))
                    for school in line.split(",")
                },
            }
            for row in rows
            if row["moped_proj_component_tags"]
        ]
    )
    if components.empty:
        raise ValueError(f"No components have the {IMPORT_TAG['type']} tag. Run srts_refresh.py --apply first.")
    components["completion_date"] = (
        pd.to_datetime(components["completion_date"], utc=True).dt.tz_convert(CENTRAL_TIME).dt.date
    )
    components["is_potentials"] = components["project_name"].str.contains(NOT_DELIVERY_PROJECT_NAME)
    components["project_school_text"] = " " + components["project_name"].apply(school_match_key) + " "
    return components


def find_matches(bond_row, components):
    """Every component the bond row matches, with its confidence and evidence"""
    school = bond_row["school"]
    matches = []
    for component in components.to_dict("records"):
        same_school = bool(school) and (
            school in component["schools"] or f" {school} " in component["project_school_text"]
        )
        shared = sorted(bond_row["streets"] & component["streets"])
        if not same_school and not shared:
            continue
        bond_date, component_date = bond_row["completion_date"], component["completion_date"]
        days_apart = abs((component_date - bond_date).days) if bond_date and pd.notna(component_date) else None
        result = match_confidence(
            same_school=same_school,
            shared_streets=bool(shared),
            unit_names_a_street=bool(bond_row["streets"]),
            days_apart=days_apart,
        )
        if result:
            matches.append(
                {
                    "fdu": bond_row["fdu"],
                    "unit_name": bond_row["Unit Name"],
                    "confidence": result[0],
                    "reason": result[1],
                    "same_school": same_school,
                    "shared_streets": "; ".join(shared),
                    "days_apart": days_apart,
                    **{
                        key: component[key]
                        for key in (
                            "project_id",
                            "project_name",
                            "is_potentials",
                            "project_component_id",
                            "srts_id",
                            "component_type",
                        )
                    },
                }
            )
    return matches


def plan_fdu(bond_row, components, existing_by_fdu, ecapris_by_fdu):
    """
    Returns:
        tuple: The FDU's decision row, its matches, a funding row to add or None, and a review row or None
    """
    fdu = bond_row["fdu"]
    matches = find_matches(bond_row, components) if (bond_row["streets"] or bond_row["school"]) else []
    existing = existing_by_fdu.get(fdu, set())
    ecapris = ecapris_by_fdu.get(fdu)
    action, confidence, selected, delivery, potentials, blockers = decide_fdu(matches, existing, ecapris)
    decision = {
        "fdu": fdu,
        "unit_name": bond_row["Unit Name"],
        "school_name": bond_row["School Name"],
        "completion_date": bond_row["Completion Date"],
        "bond": bond_row["Bond"],
        "action": action,
        "confidence": confidence,
        "can_apply": action == "add_to_project" and not blockers,
        "apply_blockers": "; ".join(blockers),
        "delivery_project_ids": "; ".join(map(str, delivery)),
        "potentials_project_ids": "; ".join(map(str, potentials)),
        "existing_project_ids": "; ".join(map(str, sorted(existing))),
        "matched_components": len(selected),
        "srts_ids": "; ".join(sorted({m["srts_id"] for m in selected})),
        "ecapris_subproject_id": ecapris["ecapris_subproject_id"] if ecapris else None,
    }
    projects = {m["project_id"]: m["project_name"] for m in selected or matches}
    first_project = (delivery or potentials or sorted(projects) or [None])[0]
    fields = {"fdu": fdu, "project_id": first_project, "project_name": projects.get(first_project)}
    unit = f"{bond_row['Unit Name']} ({bond_row['School Name']}, {bond_row['Completion Date']})"

    funding = review = None
    if decision["can_apply"]:
        funding = {
            "project_id": delivery[0],
            "project_name": projects[delivery[0]],
            "fdu": fdu,
            "unit_long_name": ecapris["unit_long_name"],
            "ecapris_subproject_id": ecapris["ecapris_subproject_id"],
            "ecapris_funding_id": ecapris["fao_id"],
            "funding_status_id": FUNDING_STATUS_SET_UP,
            "funding_description": FUNDING_DESCRIPTION,
        }
    elif action == "add_to_project":
        suggestion = f"Add it to {', '.join(map(str, delivery))} by hand if it belongs there"
        review = review_row("bond_fdu_held", f"{unit}. {'; '.join(blockers).capitalize()}.", suggestion, **fields)
    elif action == "propose_new_project":
        detail = f"{unit}. {len(selected)} matched components in project {', '.join(map(str, potentials))}."
        review = review_row(
            "bond_fdu_new_project", detail, f"Create a project for it with components {decision['srts_ids']}", **fields
        )
    elif action == "review_low_confidence":
        review = review_row("bond_fdu_low_confidence", f"{unit}. {len(matches)} low-confidence matches.", **fields)
    elif action == "no_match":
        review = review_row("bond_fdu_no_match", unit, **fields)
    return decision, selected or matches, funding, review


# ---------------------------------------------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------------------------------------------


def main(args):
    bond = read_bond_file(args.bond_file)
    if args.fdu:
        bond = bond[bond["fdu"].isin(args.fdu)]
    to_match = bond[~bond["Completion Date"].isin(SKIPPED_BOND_STATUSES)]
    components = load_components(args.env)
    print(
        f"Loaded {len(bond)} bond FDUs, {len(bond) - len(to_match)} of them Cancelled, and {len(components)} components."
    )
    context = hasura(args.env, GET_FDU_CONTEXT, {"fdus": bond["fdu"].tolist()})
    existing_by_fdu = {}
    for row in context["moped_proj_funding"]:
        existing_by_fdu.setdefault(row["fdu"], set()).add(row["project_id"])
    ecapris_by_fdu = {row["fdu"]: row for row in context["ecapris_subproject_funding"]}

    decisions, matches, funding, review = [], [], [], []
    for bond_row in to_match.to_dict("records"):
        decision, fdu_matches, funding_row, review_item = plan_fdu(
            bond_row, components, existing_by_fdu, ecapris_by_fdu
        )
        decisions.append(decision)
        matches += fdu_matches
        funding += [funding_row] if funding_row else []
        review += [review_item] if review_item else []

    run_dir = make_run_dir("bond_fdus", args.env, args.apply)
    if args.apply and funding and confirm_write(args.env, f"Add {len(funding)} FDUs to projects"):
        fields = (
            "project_id",
            "fdu",
            "unit_long_name",
            "ecapris_subproject_id",
            "ecapris_funding_id",
            "funding_status_id",
            "funding_description",
        )
        rows = [
            {**{f: row[f] for f in fields}, "created_by_user_id": SCRIPT_USER_ID, "updated_by_user_id": SCRIPT_USER_ID}
            for row in funding
        ]
        results = write_in_batches(args.env, INSERT_FUNDING, rows, lambda batch: {"objects": batch}, "FDUs")
        ids = {
            (row["project_id"], row["fdu"]): row["proj_funding_id"]
            for result in results
            if result["response"]
            for row in result["response"]["insert_moped_proj_funding"]["returning"]
        }
        funding = [
            {**row, "proj_funding_id": ids.get((row["project_id"], row["fdu"])), "apply_error": result["apply_error"]}
            for row, result in zip(funding, results)
        ]
    elif not args.apply:
        print("Dry run: nothing was written to Moped. Add --apply to add the FDUs in funding.csv.")
    write_csv(funding, run_dir / "funding.csv")
    write_csv(decisions, run_dir / "fdu_decisions.csv")
    write_csv(sorted(matches, key=lambda m: (m["fdu"], -CONFIDENCE_RANK[m["confidence"]])), run_dir / "fdu_matches.csv")
    write_csv(review, run_dir / "review.csv")
    actions = pd.Series([d["action"] for d in decisions]).value_counts()
    summary = "\n".join(
        [
            "# SRTS bond FDUs (experimental)",
            "",
            f"{len(funding)} FDUs to add to {len({f['project_id'] for f in funding})} projects.",
            "",
        ]
        + [f"- {action}: {count}" for action, count in actions.items()]
    )
    (run_dir / "summary.md").write_text(summary + "\n")
    print(summary)
    print(f"Wrote the plan to {run_dir}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-e", "--env", choices=["local", "staging", "prod"], default="local", help="Environment")
    parser.add_argument("--bond-file", default=BOND_FILE, help="The SRTS bond FDU list, as CSV")
    parser.add_argument(
        "--apply", action="store_true", help="Add the planned FDUs to Moped. Without this, nothing is written."
    )
    parser.add_argument("--fdu", action="append", help="Limit to this FDU, such as '8119 6207 LE02'. Can be repeated.")
    main(parser.parse_args())
