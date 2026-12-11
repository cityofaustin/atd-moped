#!/usr/bin/env python3
"""
Builds the SRTS migration review workbook from the latest applied run of each step in output/:

- Read me: what the workbook is, the rules, and counts
- Changes: every project the migration changes, with each component under it and what changes on it
- Needs review: everything flagged for a person, most important first

Each row links to production (today, before the migration) and to local (after the migration). Build it after
applying the migration to a local copy of production, so the local links show the result:

    python srts_review_workbook.py
"""

import argparse
from datetime import datetime

import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from srts_data import SCRIPT_DIR, find_latest_run, moped_url
from srts_rules import ISSUES, PRIORITY_NAMES, QA_PROJECT_NAME

OUTPUT_FILE = SCRIPT_DIR / "srts_migration_review.xlsx"

FONT = "Arial"
FILLS = {
    "header": PatternFill("solid", fgColor="1F3864"),
    "project": PatternFill("solid", fgColor="D9E1F2"),
    "changed": PatternFill("solid", fgColor="E2EFDA"),
    1: PatternFill("solid", fgColor="F8CBAD"),
    2: PatternFill("solid", fgColor="FFF2CC"),
    3: PatternFill("solid", fgColor="EDEDED"),
}
ISSUE_ORDER = {code: index for index, code in enumerate(ISSUES)}

RULES = [
    (
        "1. Matching",
        "First, IDs typed differently than in SRTS are rewritten the way SRTS has them ('2k - 626' to '2K - 626', 'EarlyOut-01' to 'EO - 001'). An ID SRTS splits into lettered parts becomes the part the component is drawn on, and a component drawn across several parts is copied for each other part. Then a component is updated only when its SRTS ID exactly matches one SRTS feature and it isn't drawn on a different SRTS feature. Every other ID is listed for review and the component isn't changed.",
    ),
    (
        "2. Project names",
        "Run by srts_normalize.py, before the refresh. 'Unfunded Needs' becomes 'Potential Projects' in SRTS project names and descriptions, school types are spelled out, and the SRTS Unfunded tag becomes SRTS Potentials.",
    ),
    (
        "3. Tag and note",
        "Every component updated or created gets the SRTS Import 2026 tag. Each project with changes gets one internal note counting them.",
    ),
    (
        "4. Geometry",
        "Neither side wins by default. An SRTS Intersection point within 50 m of a street network (CTN) intersection is linked to it and takes the CTN point. For lines, the longer of Moped and SRTS is kept when they overlap; lines that don't overlap are listed (Check). A written SRTS Street line is linked to the CTN segments it runs along when it lies within 10 m of them; sidewalks and trails aren't snapped. Other points keep Moped's point, and are listed when over 20 m from SRTS's. Missing geometry is filled in. Two components of the same type with one ID in one project are updated when they mostly overlap (Check) and left alone otherwise (Review first). Not written: point vs. line, signals and beacons, and SRTS features with no geometry. Old geometry is soft deleted.",
    ),
    (
        "5. Phase",
        "SRTS moves a component's phase forward or fills in a blank one, and never moves it back. If Moped is further along, on hold, or canceled, it's listed for review. A Potential Projects copy behind SRTS, when a delivery project has the same ID, is changed too.",
    ),
    (
        "6. Completion date",
        "When SRTS is Complete, its date fills in or replaces the Moped date. When SRTS isn't Complete, no date is written and any date on either side is listed for review.",
    ),
    (
        "7. Location description",
        "SRTS LOCATION fills in a blank location description. Different text already there stays and is listed as FYI.",
    ),
    (
        "8. Description lines",
        "SRTS fields with no Moped column are added as 'SRTS <Field>: value' lines in the component description. Other text is left alone. The Recommendation and Schools lines from the 2023 import are only added when missing or blank, and are compared ignoring the import's trailing ' +' or ' ~' and the order of schools.",
    ),
    (
        "9. New components",
        "An SRTS feature that no component has the ID of, and that no component is drawn on, becomes a component in the SRTS QA project, with up to three suggested projects on the first line of its description. Someone then moves it.",
    ),
    (
        "10. Photos",
        "Each SRTS PHOTO_URL becomes a Photo link in the Files tab of each project with a component for that feature.",
    ),
    (
        "11. Bond FDUs (experimental)",
        "A bond FDU that matches one delivery project with high confidence, and isn't on any project yet, is added to it from eCAPRIS. Other FDUs are listed for review.",
    ),
]

CHANGE_COLUMNS = [
    ("Project ID", 11),
    ("Project", 44),
    ("Component ID", 13),
    ("SRTS ID", 22),
    ("Component type", 30),
    ("Action", 10),
    ("Phase", 26),
    ("Completion date", 24),
    ("Location description", 32),
    ("Geometry", 40),
    ("Description lines added or changed", 60),
    ("Flagged for review", 50),
    ("Prod (today)", 12),
    ("Local (after)", 12),
]
REVIEW_COLUMNS = [
    ("Priority", 16),
    ("Topic", 15),
    ("Issue", 50),
    ("What the script does", 30),
    ("Project ID", 11),
    ("Project", 44),
    ("Component ID", 13),
    ("SRTS ID or FDU", 16),
    ("Component type", 28),
    ("Detail", 60),
    ("Suggestion", 60),
    ("Prod (today)", 12),
    ("Local (after)", 12),
    ("Owner", 14),
    ("Decision", 30),
]


# ---------------------------------------------------------------------------------------------------------------
# Reading the runs
# ---------------------------------------------------------------------------------------------------------------


def read_run_csv(run_dir, name):
    path = run_dir / name if run_dir else None
    if not path or not path.exists() or path.stat().st_size <= 1:
        return pd.DataFrame()
    frame = pd.read_csv(path, dtype=object, keep_default_na=False).replace("", None)
    for column in frame.columns:
        if column in ("project_id", "project_component_id"):
            frame[column] = pd.to_numeric(frame[column], errors="coerce").astype("Int64")
    return frame


def to_bool(value):
    return str(value).lower() == "true"


def as_id(value):
    return None if value is None or pd.isna(value) else int(value)


def change_text(before, after):
    return f"{before or 'blank'} → {after}"


# ---------------------------------------------------------------------------------------------------------------
# Sheets
# ---------------------------------------------------------------------------------------------------------------


def style_header(sheet, columns):
    for index, (title, width) in enumerate(columns, start=1):
        cell = sheet.cell(row=1, column=index, value=title)
        cell.font = Font(name=FONT, bold=True, color="FFFFFF")
        cell.fill = FILLS["header"]
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        sheet.column_dimensions[get_column_letter(index)].width = width
    sheet.row_dimensions[1].height = 30
    sheet.freeze_panes = "C2"
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(columns))}1"


def add_link(cell, url):
    if url:
        cell.value = "Open"
        cell.hyperlink = url
        cell.font = Font(name=FONT, color="0563C1", underline="single")


def write_row(sheet, row, values, fill=None, bold=False, color=None):
    for column, value in enumerate(values, start=1):
        cell = sheet.cell(row=row, column=column, value=value)
        cell.font = Font(name=FONT, bold=bold, color=color)
        if fill:
            cell.fill = fill


def project_summary(project_id, rename, counts, photos, fdus):
    parts = []
    if counts.get("Update"):
        parts.append(f"{counts['Update']} components updated")
    if counts.get("Copy"):
        parts.append(f"{counts['Copy']} components copied for split SRTS IDs")
    if counts.get("ID fixed"):
        parts.append(f"{counts['ID fixed']} SRTS IDs fixed")
    if counts.get("Create"):
        parts.append(f"{counts['Create']} components created")
    if rename is not None and to_bool(rename["name_changed"]):
        parts.append(f"Renamed to: {rename['name_after']}")
    if rename is not None and to_bool(rename["description_changed"]):
        parts.append("Description: 'Unfunded needs' → 'Potential Projects'")
    if photos:
        parts.append(f"{photos} photo links added")
    for fdu in fdus:
        parts.append(f"FDU {fdu} added")
    return " · ".join(parts)


def write_changes(
    sheet, updates, inserts, photos, renames, id_changes, copies, funding, review, qa_project_id, today_name
):
    style_header(sheet, CHANGE_COLUMNS)
    sheet.sheet_properties.outlinePr.summaryBelow = False

    flags = {}
    for row in review.to_dict("records") if len(review) else []:
        if row["project_component_id"] is not None and not pd.isna(row["project_component_id"]):
            flags.setdefault(int(row["project_component_id"]), []).append((int(row["priority"]), row["issue"]))

    # From srts_normalize.py: SRTS IDs it changed, and the copies it made, by component
    id_change_rows = (
        {as_id(row["project_component_id"]): row for row in id_changes.to_dict("records")} if len(id_changes) else {}
    )
    copy_rows = (
        {as_id(row["new_project_component_id"]): row for row in copies.to_dict("records")} if len(copies) else {}
    )

    def srts_id_text(component_id, srts_id):
        change = id_change_rows.get(component_id)
        if change is not None:
            return change_text(change["srts_id_before"], change["srts_id_after"])
        copy = copy_rows.get(component_id)
        if copy is not None:
            return f"{copy['srts_id']} (copy of {copy['copy_of']})"
        return srts_id

    components = []
    for row in updates.to_dict("records") if len(updates) else []:
        component_id = as_id(row["project_component_id"])
        components.append(
            {
                "project_id": as_id(row["project_id"]),
                "project_component_id": component_id,
                "srts_id": srts_id_text(component_id, row["srts_id"]),
                "component_type": row["component_type"],
                "action": "Copy" if component_id in copy_rows else "Update",
                "phase": (
                    change_text(row["phase_before"], row["phase_after"]) if to_bool(row["phase_changed"]) else None
                ),
                "date": (
                    change_text(row["completion_date_before"], row["completion_date_after"])
                    if to_bool(row["completion_date_changed"])
                    else None
                ),
                "location": change_text(None, row["location_after"]) if to_bool(row["location_changed"]) else None,
                "geometry": row["geometry_change"],
                "description": (row["description_lines_changed"] or "").replace("\n", " | ") or None,
            }
        )
    for row in inserts.to_dict("records") if len(inserts) else []:
        components.append(
            {
                "project_id": as_id(row["project_id"]) or qa_project_id,
                "project_component_id": as_id(row["project_component_id"]),
                "srts_id": row["srts_id"],
                "component_type": row["component_type"],
                "action": "Create",
                "phase": change_text("new", row["phase_after"]) if row["phase_after"] else None,
                "date": change_text("new", row["completion_date_after"]) if row["completion_date_after"] else None,
                "location": change_text("new", row["location_after"]) if row["location_after"] else None,
                "geometry": row["geometry_change"],
                "description": (row["description"] or "").replace("\n", " | "),
            }
        )
    listed = {c["project_component_id"] for c in components}
    for component_id, row in list(id_change_rows.items()) + list(copy_rows.items()):
        if component_id in listed or component_id is None:
            continue
        is_copy = component_id in copy_rows
        components.append(
            {
                "project_id": as_id(row["project_id"]),
                "project_component_id": component_id,
                "srts_id": srts_id_text(component_id, None),
                "component_type": row["component_type"],
                "action": "Copy" if is_copy else "ID fixed",
                **dict.fromkeys(("phase", "date", "location", "geometry", "description")),
            }
        )
    by_project = {}
    for component in components:
        by_project.setdefault(component["project_id"], []).append(component)
    photo_counts = photos["project_id"].value_counts().to_dict() if len(photos) else {}
    fdus = funding.groupby("project_id")["fdu"].apply(list).to_dict() if len(funding) else {}
    rename_rows = {int(row["project_id"]): row for row in renames.to_dict("records")} if len(renames) else {}
    project_ids = set(by_project) | set(photo_counts) | set(fdus) | set(rename_rows)
    order = sorted(project_ids, key=lambda pid: (pid != qa_project_id, today_name(pid).casefold(), pid or 0))

    row_number = 2
    for project_id in order:
        rows = sorted(by_project.get(project_id, []), key=lambda c: (c["action"], str(c["srts_id"])))
        counts = pd.Series([c["action"] for c in rows]).value_counts().to_dict() if rows else {}
        is_new_project = project_id == qa_project_id
        name = today_name(project_id) + (" (new project)" if is_new_project else "")
        summary = project_summary(
            project_id, rename_rows.get(project_id), counts, photo_counts.get(project_id), fdus.get(project_id, [])
        )
        write_row(sheet, row_number, [project_id, name, summary], fill=FILLS["project"], bold=True)
        for column in range(4, len(CHANGE_COLUMNS) + 1):
            sheet.cell(row=row_number, column=column).fill = FILLS["project"]
        sheet.cell(row=row_number, column=3).font = Font(name=FONT, italic=True)
        add_link(sheet.cell(row=row_number, column=13), None if is_new_project else moped_url("prod", project_id))
        add_link(sheet.cell(row=row_number, column=14), moped_url("local", project_id))
        row_number += 1

        for c in rows:
            component_flags = sorted(set(flags.get(c["project_component_id"], [])))
            values = [
                project_id,
                None,
                c["project_component_id"],
                c["srts_id"],
                c["component_type"],
                c["action"],
                c["phase"],
                c["date"],
                c["location"],
                c["geometry"],
                c["description"],
                "; ".join(f"{priority}: {issue}" for priority, issue in component_flags) or None,
            ]
            write_row(sheet, row_number, values)
            sheet.cell(row=row_number, column=1).font = Font(name=FONT, color="808080")
            for column in range(7, 12):
                if values[column - 1]:
                    sheet.cell(row=row_number, column=column).fill = FILLS["changed"]
            if "→" in str(c["srts_id"]) or c["action"] == "Copy":
                sheet.cell(row=row_number, column=4).fill = FILLS["changed"]
            if component_flags:
                sheet.cell(row=row_number, column=12).fill = FILLS[component_flags[0][0]]
            if c["action"] in ("Update", "ID fixed"):
                add_link(
                    sheet.cell(row=row_number, column=13), moped_url("prod", project_id, c["project_component_id"])
                )
            add_link(sheet.cell(row=row_number, column=14), moped_url("local", project_id, c["project_component_id"]))
            sheet.row_dimensions[row_number].outline_level = 1
            row_number += 1
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(CHANGE_COLUMNS))}{row_number - 1}"
    return row_number - 1


def write_review(sheet, review, inserts, qa_project_id, today_name):
    style_header(sheet, REVIEW_COLUMNS)
    sheet.freeze_panes = "D2"
    # New components only have IDs once they're created, so take them from the applied inserts
    new_ids = (
        {row["srts_id"]: as_id(row["project_component_id"]) for row in inserts.to_dict("records")}
        if len(inserts)
        else {}
    )
    rows = review.to_dict("records") if len(review) else []
    rows.sort(
        key=lambda r: (
            int(r["priority"]),
            ISSUE_ORDER[r["issue_code"]],
            today_name(as_id(r["project_id"])).casefold(),
            str(r["srts_id"]),
        )
    )
    for row_number, row in enumerate(rows, start=2):
        project_id = as_id(row["project_id"])
        component_id = as_id(row["project_component_id"])
        if row["issue_code"] == "new_component_to_move" and component_id is None:
            project_id, component_id = qa_project_id, new_ids.get(row["srts_id"])
        is_new = project_id == qa_project_id
        priority = int(row["priority"])
        values = [
            PRIORITY_NAMES[priority],
            row["topic"],
            row["issue"],
            row["script_result"],
            project_id,
            today_name(project_id) if project_id else row["project_name"],
            component_id,
            row.get("fdu") or row["srts_id"],
            row["component_type"],
            row["detail"],
            row["suggestion"],
        ]
        write_row(sheet, row_number, values)
        sheet.cell(row=row_number, column=1).fill = FILLS[priority]
        for column in (10, 11):
            sheet.cell(row=row_number, column=column).alignment = Alignment(wrap_text=False)
        if not is_new:
            add_link(sheet.cell(row=row_number, column=12), moped_url("prod", project_id, component_id))
        add_link(sheet.cell(row=row_number, column=13), moped_url("local", project_id, component_id))
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(REVIEW_COLUMNS))}{len(rows) + 1}"


def write_readme(sheet, runs, changes_last_row):
    sheet.column_dimensions["A"].width = 30
    sheet.column_dimensions["B"].width = 100
    sheet.column_dimensions["C"].width = 14
    sheet.column_dimensions["D"].width = 30
    bold = Font(name=FONT, bold=True)
    plain = Font(name=FONT)
    row = 1

    def line(a=None, b=None, c=None, d=None, font=plain, fill=None):
        nonlocal row
        for column, value in enumerate((a, b, c, d), start=1):
            cell = sheet.cell(row=row, column=column, value=value)
            cell.font = font
            cell.alignment = Alignment(wrap_text=column == 2, vertical="top")
            if fill:
                cell.fill = fill
        row += 1

    sheet.cell(row=1, column=1, value="SRTS migration review").font = Font(name=FONT, bold=True, size=16)
    row = 2
    line("For", "atd-data-tech#30641: refresh Moped components from the Safe Routes to School (SRTS) layer")
    line("Built", f"{datetime.now():%Y-%m-%d %H:%M} by toolbox/safe_routes_migration/srts_review_workbook.py")
    for step, run_dir in runs.items():
        line(f"{step} run", run_dir.name if run_dir else "none")
    line()
    line("How to read this", font=bold)
    line(
        "Changes",
        "Every project the migration changes, as a blue row, with each of its components under it. Green cells are the values the migration writes. Action is Update, Copy (a copy made for another lettered part of a split SRTS ID), ID fixed (only the SRTS ID changed), or Create (a new component in SRTS QA). Use the 1 and 2 buttons at the top left to collapse or expand the components.",
    )
    line(
        "Needs review",
        "Everything the script flagged for a person, most important first. 1. Review first: IDs the script can't use, geometry drawn by hand that SRTS replaces, and IDs shared by several components. 2. Check: decisions the script left alone and new components to move. 3. FYI: text where Moped's version is kept. Owner and Decision are for the reviewer.",
    )
    line(
        "Links",
        "Prod (today) opens production Moped, which hasn't been migrated. Local (after) opens a local copy of production with the migration applied, so a component can be compared before and after.",
    )
    line()

    line("Counts", "", "Count", font=bold, fill=FILLS["project"])
    changes = "Changes!$F$2:$F$" + str(max(changes_last_row, 2))

    def count_changed(column):
        """Components already in Moped, updated or copied, with something written in this column"""
        return (
            f'=COUNTIFS({changes},"<>",{changes},"<>Create",'
            f'Changes!${column}$2:${column}${max(changes_last_row, 2)},"<>")'
        )

    srts_ids = "Changes!$D$2:$D$" + str(max(changes_last_row, 2))
    for label, formula in (
        ("Components updated", f'=COUNTIF({changes},"Update")'),
        ("Components copied for split SRTS IDs", f'=COUNTIF({changes},"Copy")'),
        ("Components with only their SRTS ID fixed", f'=COUNTIF({changes},"ID fixed")'),
        ("   SRTS ID fixed (old → new)", f'=COUNTIF({srts_ids},"*→*")'),
        ("   Phase changed", count_changed("G")),
        ("   Completion date added or replaced", count_changed("H")),
        ("   Location description filled in", count_changed("I")),
        ("   Geometry replaced or added", count_changed("J")),
        ("   Description lines added or changed", count_changed("K")),
        ("Components created in " + QA_PROJECT_NAME, f'=COUNTIF({changes},"Create")'),
        (
            "Projects changed",
            f'=COUNTIFS(Changes!$A$2:$A${max(changes_last_row, 2)},"<>",Changes!$B$2:$B${max(changes_last_row, 2)},"<>")',
        ),
    ):
        line(label, None, formula)
        sheet.cell(row=row - 1, column=3).number_format = "#,##0"
    line()

    line("Needs review", "Issue", "Rows", "What the script does", font=bold, fill=FILLS["project"])
    for priority, name in PRIORITY_NAMES.items():
        for code, (issue_priority, topic, label, result) in ISSUES.items():
            if issue_priority != priority:
                continue
            line(name, label, f"=COUNTIF('Needs review'!$C:$C,B{row})", result)
            sheet.cell(row=row - 1, column=1).fill = FILLS[priority]
            sheet.cell(row=row - 1, column=3).number_format = "#,##0"
    line()

    line("Rules", "", font=bold, fill=FILLS["project"])
    for title, text in RULES:
        line(title, text)
    line()
    line(
        "Every write",
        "Is a dry run until --apply. Every previous value is kept in the run's CSV files in output/, replaced geometry is soft deleted, and every changed component has the SRTS Import 2026 tag, so the migration can be found and undone.",
    )


def main(args):
    runs = {
        "Normalize": args.normalize_dir or find_latest_run("normalize", args.env, not args.dry_runs),
        "Refresh": args.refresh_dir or find_latest_run("refresh", args.env, not args.dry_runs),
        "Bond FDUs": args.bond_dir or find_latest_run("bond_fdus", args.env, not args.dry_runs),
    }
    if not runs["Refresh"]:
        raise SystemExit("No refresh run found. Run srts_refresh.py --apply first, or pass --dry-runs.")
    for step, run_dir in runs.items():
        print(f"{step}: {run_dir}")

    renames = read_run_csv(runs["Normalize"], "renames.csv")
    id_changes = read_run_csv(runs["Normalize"], "srts_ids.csv")
    copies = read_run_csv(runs["Normalize"], "copies.csv")
    updates = read_run_csv(runs["Refresh"], "updates.csv")
    inserts = read_run_csv(runs["Refresh"], "inserts.csv")
    photos = read_run_csv(runs["Refresh"], "photo_files.csv")
    funding = read_run_csv(runs["Bond FDUs"], "funding.csv")
    review = pd.concat(
        [read_run_csv(runs[step], "review.csv") for step in ("Normalize", "Refresh", "Bond FDUs")], ignore_index=True
    )
    for column in ("fdu", "project_component_id", "component_type", "suggestion"):
        if column not in review.columns:
            review[column] = None
    review = review.astype(object).where(review.notna(), None)

    qa_ids = inserts["project_id"].dropna().unique() if len(inserts) else []
    qa_project_id = int(qa_ids[0]) if len(qa_ids) else None
    # Names as they are in production today, before the rename
    names = {}
    for frame in (id_changes, updates, review, funding):
        if len(frame):
            for project_id, name in zip(frame["project_id"], frame["project_name"]):
                if project_id is not None and not pd.isna(project_id) and name:
                    names[int(project_id)] = name
    if len(renames):
        names.update({int(pid): name for pid, name in zip(renames["project_id"], renames["name_before"])})
    names[qa_project_id] = QA_PROJECT_NAME

    def today_name(project_id):
        return names.get(project_id, "") if project_id is not None else ""

    workbook = Workbook()
    readme = workbook.active
    readme.title = "Read me"
    changes_last_row = write_changes(
        workbook.create_sheet("Changes"),
        updates,
        inserts,
        photos,
        renames,
        id_changes,
        copies,
        funding,
        review,
        qa_project_id,
        today_name,
    )
    write_review(workbook.create_sheet("Needs review"), review, inserts, qa_project_id, today_name)
    write_readme(readme, runs, changes_last_row)
    workbook.save(args.output)
    print(f"Wrote {args.output}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument(
        "-e", "--env", choices=["local", "staging", "prod"], default="local", help="The environment the runs wrote to"
    )
    parser.add_argument(
        "--dry-runs", action="store_true", help="Use the latest run of each step even if it's a dry run"
    )
    parser.add_argument(
        "--normalize-dir", type=lambda p: SCRIPT_DIR / p, help="A run folder to use instead of the latest"
    )
    parser.add_argument(
        "--refresh-dir", type=lambda p: SCRIPT_DIR / p, help="A run folder to use instead of the latest"
    )
    parser.add_argument("--bond-dir", type=lambda p: SCRIPT_DIR / p, help="A run folder to use instead of the latest")
    parser.add_argument("--output", default=OUTPUT_FILE, help="The workbook to write")
    main(parser.parse_args())
