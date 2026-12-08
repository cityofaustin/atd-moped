"""
Every rule of the SRTS migration, numbered as in README.md. Each rule is a small function that takes plain
values and returns what to write and which review issue to raise, so a rule can be read and checked without
following the data loading or the writes. The scripts gather the values and do the writing.

The bond FDU rules are in srts_bond_fdus.py, since that step is experimental and can be dropped on its own.
"""

import re

import pandas as pd

CENTRAL_TIME = "America/Chicago"

# ---------------------------------------------------------------------------------------------------------------
# Review issues
#
# Anything a person should look at becomes one row on the review list, with one of these issues. The priority
# sets the order of the "Needs review" tab.
# ---------------------------------------------------------------------------------------------------------------

REVIEW_FIRST = 1
CHECK = 2
FYI = 3
PRIORITY_NAMES = {REVIEW_FIRST: "1. Review first", CHECK: "2. Check", FYI: "3. FYI"}

# code: (priority, topic, what was found, what the script does about it)
ISSUES = {
    # Wrong or mistyped IDs: the script can't tell which SRTS feature these components are, so it leaves them alone
    "id_mistyped": (REVIEW_FIRST, "SRTS ID", "SRTS ID is typed differently than in SRTS", "Not updated"),
    "id_not_in_srts": (REVIEW_FIRST, "SRTS ID", "SRTS ID isn't in SRTS", "Not updated"),
    "id_split_in_srts": (REVIEW_FIRST, "SRTS ID", "SRTS splits this ID into lettered parts", "Not updated"),
    "id_maybe_wrong": (REVIEW_FIRST, "SRTS ID", "Drawn on a different SRTS feature than its ID", "Not updated"),
    "id_on_missing_feature": (
        REVIEW_FIRST,
        "SRTS ID",
        "Drawn on an SRTS feature that no component has the ID of",
        "No component created for that feature",
    ),
    # Geometry someone drew by hand that SRTS replaces
    "geometry_moped_edit_replaced": (
        REVIEW_FIRST,
        "Geometry",
        "Geometry drawn in Moped since January 2024 is replaced",
        "Updated. Check the result.",
    ),
    "geometry_short_line_replaced": (
        REVIEW_FIRST,
        "Geometry",
        "Line covered less than half of the SRTS line and is replaced by all of it",
        "Updated. Check the result.",
    ),
    # One SRTS ID on several components
    "potentials_copy_behind": (
        REVIEW_FIRST,
        "Same ID",
        "Potential Projects copy is behind SRTS and a delivery project has the same ID",
        "Phase and date not updated",
    ),
    "same_type_twice_in_project": (
        REVIEW_FIRST,
        "Same ID",
        "Two components of the same type have this ID in one project",
        "Geometry not updated",
    ),
    "id_in_several_projects": (
        REVIEW_FIRST,
        "Same ID",
        "Components in several projects have this ID",
        "Each one updated",
    ),
    # New components
    "new_component_to_move": (
        CHECK,
        "New component",
        "New component in SRTS QA. Move it to the project it belongs in.",
        "Created in SRTS QA",
    ),
    "new_feature_already_drawn": (
        CHECK,
        "New component",
        "SRTS feature with no SRTS ID already has a component on it",
        "Not created",
    ),
    "new_feature_not_created": (CHECK, "New component", "SRTS feature can't become a component", "Not created"),
    # Phase and date disagreements the script doesn't settle
    "moped_phase_ahead": (CHECK, "Phase", "Moped phase is further along than SRTS", "Phase not updated"),
    "moped_on_hold": (CHECK, "Phase", "Moped phase is On hold or Canceled", "Phase and date not updated"),
    "srts_no_status": (CHECK, "Phase", "SRTS has no status", "Phase not updated"),
    "srts_complete_no_date": (CHECK, "Completion date", "SRTS is Complete with no date", "Date not updated"),
    "date_but_not_complete": (
        CHECK,
        "Completion date",
        "A completion date is set but SRTS isn't Complete",
        "Date not updated",
    ),
    # Geometry the script doesn't write
    "geometry_point_vs_line": (
        CHECK,
        "Geometry",
        "Point and line don't match, and the component is off the SRTS feature",
        "Geometry not updated",
    ),
    "geometry_signal": (CHECK, "Geometry", "Signal or beacon is off the SRTS feature", "Geometry not updated"),
    "geometry_srts_missing": (CHECK, "Geometry", "SRTS feature has no geometry", "Geometry not updated"),
    # Bond FDUs, from srts_bond_fdus.py
    "bond_fdu_held": (CHECK, "Bond FDU", "FDU matches a delivery project but wasn't added", "Not added"),
    "bond_fdu_new_project": (
        CHECK,
        "Bond FDU",
        "FDU's components are only in Potential Projects or SRTS QA",
        "Not added. Proposed as a new project.",
    ),
    "bond_fdu_low_confidence": (CHECK, "Bond FDU", "FDU has only low-confidence matches", "Not added"),
    # Text that differs, where Moped's text is kept
    "location_differs": (FYI, "Text", "Location description differs from SRTS", "Moped text kept"),
    "description_line_differs": (
        FYI,
        "Text",
        "SRTS Recommendation or Schools line differs from SRTS",
        "Moped text kept",
    ),
    "bond_fdu_no_match": (FYI, "Bond FDU", "FDU matches no component", "Not added"),
}


def review_row(issue, detail=None, suggestion=None, **fields):
    """
    One row of a review list. fields are the IDs and names that locate it: srts_id, project_id, project_name,
    project_component_id, component_type, and fdu.
    """
    priority, topic, label, result = ISSUES[issue]
    return {
        "priority": priority,
        "topic": topic,
        "issue": label,
        "script_result": result,
        "issue_code": issue,
        **fields,
        "detail": detail,
        "suggestion": suggestion,
    }


# ---------------------------------------------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------------------------------------------


def clean_text(value):
    """Collapse whitespace, and treat blanks and the literal "None" that SRTS uses in places as no value"""
    if value is None or (not isinstance(value, str) and pd.isna(value)):
        return None
    text = re.sub(r"\s+", " ", str(value)).strip()
    return None if text in ("", "None") else text


def squash(text):
    """Text for comparing, since old SRTS text often differs only in spacing, line breaks, or case"""
    return re.sub(r"\s+", "", text or "").casefold()


def srts_calendar_date(timestamp):
    """SRTS stores calendar dates as midnight UTC, so the UTC date is the one meant"""
    return timestamp.date() if pd.notna(timestamp) else None


def moped_calendar_date(timestamp):
    """The calendar date in Austin of a Moped timestamp"""
    return timestamp.tz_convert(CENTRAL_TIME).date() if pd.notna(timestamp) else None


def to_moped_timestamp(calendar_date):
    """Midnight in Austin, the way toolbox/backfill_complete_srts_ids stored completion dates"""
    return pd.Timestamp(calendar_date, tz=CENTRAL_TIME).isoformat()


# ---------------------------------------------------------------------------------------------------------------
# Rule 1. Matching
#
# A component is updated only when its SRTS ID exactly matches one SRTS feature, and it isn't drawn on a different
# SRTS feature. Every other ID goes to review and the component isn't changed.
# ---------------------------------------------------------------------------------------------------------------

# How far a component can be from its SRTS feature and still be drawn "on" it
POINT_TOLERANCE_M = 15
LINE_TOLERANCE_M = 20
# A component is on an SRTS feature when this share of it is within the tolerance
ON_FEATURE_PCT = 90
# A component drawn on another SRTS feature must also cover this share of that feature to suggest the other ID
COVERS_OTHER_FEATURE_PCT = 50

ID_ISSUE_FOR_MATCH = {"mistyped": "id_mistyped", "split": "id_split_in_srts", "not_in_srts": "id_not_in_srts"}


def tolerance_m(srts_feature_type):
    return POINT_TOLERANCE_M if srts_feature_type == "Point" else LINE_TOLERANCE_M


def normalize_srts_id(raw_id):
    """
    Fix case, spacing, and known aliases, so '4b-014', 'SRTS  ID 1D-003', and 'EarlyOut-07' read as the SRTS IDs
    '4B - 014', '1D - 003', and 'EO - 007'.

    Returns:
        str or None: The normalized ID, or None when the value doesn't look like an SRTS ID
    """
    value = re.sub(r"\s+", " ", raw_id.strip().upper())
    match = re.fullmatch(r"(?:SRTS ID )?([0-9][A-Z]|NR|EO|EARLYOUT) ?- ?(\d{1,3})", value)
    if not match:
        return None
    prefix, number = match.groups()
    return f"{'EO' if prefix == 'EARLYOUT' else prefix} - {int(number):03d}"


def split_base_id(srts_id):
    """'3G - 011A' -> '3G - 011'. SRTS splits some features into lettered parts that Moped has under one ID."""
    match = re.fullmatch(r"(.+ - \d{3})[A-Z]", srts_id)
    return match.group(1) if match else None


def match_srts_id(raw_id, srts_ids, split_ids):
    """
    Args:
        srts_ids (set): Every SRTS ID
        split_ids (set): IDs that SRTS splits into lettered parts, like '3G - 011' for '3G - 011A' and '3G - 011B'
    Returns:
        tuple: The SRTS ID the component means, or None, and how it matched: exact, mistyped, split, or
            not_in_srts. Only exact matches are updated.
    """
    key = raw_id if raw_id in srts_ids else normalize_srts_id(raw_id)
    if key in split_ids:
        return key, "split"
    if raw_id in srts_ids:
        return raw_id, "exact"
    if key in srts_ids:
        return key, "mistyped"
    return key, "not_in_srts"


# ---------------------------------------------------------------------------------------------------------------
# Rules 2 and 3. Phase and completion date
#
# SRTS moves a component's phase forward or fills in a blank one, and never moves it back. When SRTS is Complete,
# its date is written. The phase is written on the component, since one project can hold many SRTS features.
# ---------------------------------------------------------------------------------------------------------------

SRTS_STATUS_TO_PHASE_ID = {"Potential": 1, "In Design": 6, "Construction": 9, "Complete": 11}
# SRTS statuses and Moped's simple phase names on one scale, to tell which side is further along
SRTS_STATUS_RANK = {"Potential": 0, "In Design": 1, "Construction": 2, "Complete": 3}
MOPED_PHASE_RANK = {"Potential": 0, "Active": 1, "Construction": 2, "Complete": 3}


def plan_phase(srts_status, moped_phase):
    """
    Rule 2.

    Args:
        moped_phase: The component's simple phase name, or None when it has none
    Returns:
        tuple: The phase_id to write, or None, and an issue, or None
    """
    if moped_phase in ("On hold", "Canceled"):
        return None, "moped_on_hold"
    if srts_status not in SRTS_STATUS_TO_PHASE_ID:
        return None, "srts_no_status"
    if moped_phase not in MOPED_PHASE_RANK or SRTS_STATUS_RANK[srts_status] > MOPED_PHASE_RANK[moped_phase]:
        return SRTS_STATUS_TO_PHASE_ID[srts_status], None
    if MOPED_PHASE_RANK[moped_phase] > SRTS_STATUS_RANK[srts_status]:
        return None, "moped_phase_ahead"
    return None, None


def plan_completion_date(srts_status, srts_date, moped_date):
    """
    Rule 3. A Complete SRTS feature's date fills in or replaces the Moped date. When SRTS isn't Complete,
    nothing is written, and any date on either side goes to review.

    Returns:
        tuple: The calendar date to write, or None, and an issue, or None
    """
    if srts_status == "Complete":
        if srts_date is None:
            return None, "srts_complete_no_date"
        return (srts_date if srts_date != moped_date else None), None
    if srts_date or moped_date:
        return None, "date_but_not_complete"
    return None, None


def plan_phase_and_date(srts_status, srts_date, moped_phase, moped_date, is_potentials_copy_of_delivery):
    """
    Rules 2 and 3 together. A Potential Projects copy of an ID that a delivery project also has isn't updated,
    since one of the two copies is likely stale. A component on hold or canceled gets neither.

    Returns:
        tuple: The phase_id to write or None, the calendar date to write or None, and a list of issues
    """
    phase_id, phase_issue = plan_phase(srts_status, moped_phase)
    if phase_id and is_potentials_copy_of_delivery:
        return None, None, ["potentials_copy_behind"]
    if phase_issue == "moped_on_hold":
        return None, None, [phase_issue]
    date, date_issue = plan_completion_date(srts_status, srts_date, moped_date)
    return phase_id, date, [issue for issue in (phase_issue, date_issue) if issue]


# ---------------------------------------------------------------------------------------------------------------
# Rule 4. Location description
#
# SRTS LOCATION fills in a blank location description. Text already there stays, and a difference goes to review.
# ---------------------------------------------------------------------------------------------------------------


def plan_location(srts_location, moped_location):
    """
    Returns:
        tuple: The location description to write, or None, and an issue, or None
    """
    srts_location, moped_location = clean_text(srts_location), clean_text(moped_location)
    if not srts_location:
        return None, None
    if not moped_location:
        return srts_location, None
    return None, ("location_differs" if squash(srts_location) != squash(moped_location) else None)


# ---------------------------------------------------------------------------------------------------------------
# Rule 5. Description lines
#
# SRTS fields with no Moped column become "SRTS <Field>: value" lines in the component description. Other text
# is left alone.
# ---------------------------------------------------------------------------------------------------------------

# These two lines came from the 2023 import and may have been edited since, so SRTS only adds them when missing
FILL_ONLY_LINES = {
    "RECOMMENDATION": "SRTS Recommendation",
    "SCHOOLS_WITHIN_HALF_MILE": "SRTS Schools within half mile",
}
# These lines belong to the migration and are kept in step with SRTS
SYNCED_LINES = {
    "SCHOOL_DISTRICT": "SRTS School district",
    "SRTS_PROJECT_TYPE": "SRTS Project type",
    "PROJECT_DESCRIPTION": "SRTS Project description",
    "PERCENT_BARRIER_COMPLETE": "SRTS Percent barrier complete",
    "CONCRETE_CONSTRUCT_END_DATE": "SRTS Concrete construction end date",
    "PROJECT_START_DATE": "SRTS Project start date",
    "FUNDING_GROUPS": "SRTS Funding groups",
    "EAZ_TRACT_NAME": "SRTS EAZ tract",
    "EAZ_TYPE": "SRTS EAZ type",
    "GIS_ID": "SRTS GIS ID",
    "PHOTO_URL": "SRTS Photo URL",
}
GIS_ID_LINE = re.compile(r"^SRTS GIS ID: (\d+)\s*$", re.MULTILINE)


def format_srts_value(field, value):
    if field in ("CONCRETE_CONSTRUCT_END_DATE", "PROJECT_START_DATE"):
        timestamp = pd.to_datetime(value, utc=True, errors="coerce")
        return timestamp.date().isoformat() if pd.notna(timestamp) else None
    if value is None or (not isinstance(value, str) and pd.isna(value)):
        return None
    if field == "PERCENT_BARRIER_COMPLETE":
        return f"{float(value) * 100:g}%"
    if field == "GIS_ID":
        return str(int(value))
    return clean_text(value)


def plan_description(description, feature):
    """
    Args:
        feature: The SRTS feature's fields, by SRTS field name
    Returns:
        tuple: The new description, the lines added or changed, and the labels of fill-only lines that differ
            from SRTS, which go to review as description_line_differs
    """
    lines = description.split("\n") if description else []
    changed = []
    differing = []
    for field, label in {**FILL_ONLY_LINES, **SYNCED_LINES}.items():
        value = format_srts_value(field, feature.get(field))
        if value is None:
            continue
        new_line = f"{label}: {value}"
        index = next((i for i, line in enumerate(lines) if line.startswith(f"{label}:")), None)
        if index is None:
            lines.append(new_line)
            changed.append(new_line)
        elif squash(lines[index]) == squash(new_line):
            continue
        elif field in FILL_ONLY_LINES:
            differing.append(label)
        else:
            lines[index] = new_line
            changed.append(new_line)
    return "\n".join(lines), changed, differing


# ---------------------------------------------------------------------------------------------------------------
# Rule 6. Geometry
#
# SRTS replaces where a component is drawn, unless the two are within 1 m. An SRTS Intersection point near a
# street network intersection is linked to that intersection. Every other point and line uses the SRTS shape.
# The old geometry is soft deleted, so it can be restored.
# ---------------------------------------------------------------------------------------------------------------

SAME_GEOMETRY_M = 1
SNAP_TO_INTERSECTION_M = 30
SHORT_LINE_COVERED_PCT = 50
# Features were rebuilt in a January 2024 migration, so one created later was drawn by someone in Moped
FEATURES_MIGRATED_AT = pd.Timestamp("2024-02-01", tz="UTC")


def plan_geometry(
    *,
    srts_has_geometry,
    srts_feature_type,
    component_geometry_type,
    is_on_srts,
    has_signal_or_beacon,
    same_type_twice_in_project,
    has_geometry,
    snap_intersection_id,
    linked_intersection_ids,
    only_linked_to_intersections,
    distance_m,
    srts_covered_pct,
    drawn_in_moped_since_migration,
):
    """
    Args:
        is_on_srts: Whether the component is drawn on its SRTS feature (see rule 1)
        has_signal_or_beacon: Signals and school beacons link to asset records, so they're never moved
        has_geometry: Whether the component has any geometry this script can replace
        snap_intersection_id: The street network intersection to link to, or None
        distance_m: The farthest the component and the SRTS feature get from each other, or None
    Returns:
        tuple: What to write: "intersection", "srts_shape", or None, and a list of issues
    """
    if not srts_has_geometry:
        return None, ["geometry_srts_missing"]
    if component_geometry_type != srts_feature_type:
        # A sidewalk component at an intersection point is normal. Only one that's off the feature is listed.
        return None, ([] if is_on_srts else ["geometry_point_vs_line"])
    if has_signal_or_beacon:
        return None, ([] if is_on_srts else ["geometry_signal"])
    if same_type_twice_in_project:
        # Copying the SRTS shape to each component would count the same work twice
        return None, ["same_type_twice_in_project"]

    if snap_intersection_id is not None:
        if only_linked_to_intersections and linked_intersection_ids == [snap_intersection_id]:
            return None, []
    elif distance_m is not None and distance_m <= SAME_GEOMETRY_M:
        return None, []

    issues = []
    if (
        has_geometry
        and srts_feature_type == "Line"
        and srts_covered_pct is not None
        and srts_covered_pct < SHORT_LINE_COVERED_PCT
    ):
        issues.append("geometry_short_line_replaced")
    if drawn_in_moped_since_migration:
        issues.append("geometry_moped_edit_replaced")
    return ("intersection" if snap_intersection_id is not None else "srts_shape"), issues


# ---------------------------------------------------------------------------------------------------------------
# Rule 7. New components
#
# An SRTS feature that no component has the ID of, and that no component is drawn on, becomes a component in the
# SRTS QA project. Its description starts with the projects it may belong in, for a person to move it.
# ---------------------------------------------------------------------------------------------------------------

QA_PROJECT_NAME = "SRTS QA"
QA_PROJECT_DESCRIPTION = (
    "Components the SRTS migration (atd-data-tech#30641) created for SRTS features that had no Moped component. "
    "The first line of each component's description suggests the projects it may belong in, with a level of "
    "certainty. Move each component to the right project, then delete that line."
)

# Moped component type for a new SRTS feature, by its geometry and SRTS project type. SRTS doesn't say which
# treatment was built, so these are the most general types.
COMPONENT_TYPE_FOR_NEW_FEATURE = {
    ("Point", "Intersection"): 66,  # Intersection - Improvement
    ("Point", "Midblock"): 75,  # Pedestrian - Crossing Improvements
    ("Point", "Signage"): 39,  # Beacon - School Zone
    ("Point", "Street"): 101,  # Project Extent - Generic
    ("Line", "Sidewalk"): 41,  # Sidewalk
    ("Line", "Street"): 0,  # Project Extent - Generic (linear)
    ("Line", "Trail"): 85,  # Trail - Shared Use Path (Paved)
}

SUGGESTION_LABEL = "Suggested project"
SUGGESTIONS_IN_DESCRIPTION = 5
SUGGESTIONS_IN_REVIEW = 10
SUGGEST_NEARBY_M = 100
SUGGEST_CLOSE_M = 30
CERTAINTIES = ("High", "Medium", "Low")


def suggestion_certainty(*, names_school, fits_status, distance_m, is_first_schools_potentials):
    """
    How sure a suggested project is. Candidates are the Potential Projects project of each school SRTS lists, any
    project that names a listed school, and any project with a component within SUGGEST_NEARBY_M.

    - High: names a listed school and fits the status, and either has a component within SUGGEST_CLOSE_M or is
      the first listed school's Potential Projects project
    - Medium: names a listed school, or has a component within SUGGEST_CLOSE_M and fits the status
    - Low: anything else, which has a component within SUGGEST_NEARBY_M

    Args:
        fits_status: A Potential feature fits a Potential Projects project, and any other status fits a
            delivery project
    """
    is_close = distance_m is not None and distance_m <= SUGGEST_CLOSE_M
    if names_school and fits_status and (is_close or is_first_schools_potentials):
        return "High"
    if names_school or (is_close and fits_status):
        return "Medium"
    return "Low"


def suggestion_line(suggestions):
    """The first line of a new component's description"""
    if not suggestions:
        return f"{SUGGESTION_LABEL}: none found within {SUGGEST_NEARBY_M} m or by school name (Low)"
    return f"{SUGGESTION_LABEL}: " + "; ".join(
        f"{s['project_id']} - {s['project_name']} ({s['certainty']})" for s in suggestions[:SUGGESTIONS_IN_DESCRIPTION]
    )


# School projects were named "SRTS Unfunded Needs" and are renamed "SRTS Potential Projects" by rule 10. Both match.
POTENTIALS_PROJECT_NAME = "Unfunded Needs|Potential Projects"
SCHOOL_POTENTIALS_PROJECT_NAME = "SRTS (Unfunded Needs|Potential Projects)"
SCHOOL_TYPE_WORDS = r"\b(elem|elementary|es|middle|ms|high|hs|school)\b"
# A project names a school when the school's name is followed by one of these words, or ends in one. That rules
# out streets and other schools that start with a school's name, like Lamar Blvd or Anderson Mill for Anderson HS.
SCHOOL_PROJECT_WORDS = r"(elem|elementary|es|middle|ms|high|hs|school|academy|montessori|ecc|center|prek)"


def is_potentials_project(project_name):
    return bool(re.search(POTENTIALS_PROJECT_NAME, project_name or ""))


def school_key(name):
    """A school's name without punctuation or its type, like 'deerpark live oak' for 'Deerpark/Live Oak MS'"""
    without_punctuation = re.sub(r"[^a-z0-9 ]", "", name.lower().replace("/", " "))
    return re.sub(r"\s+", " ", re.sub(SCHOOL_TYPE_WORDS, "", without_punctuation)).strip()


def split_school_names(schools):
    """The schools in an SRTS schools list, which separates them with commas"""
    return [name for name in (clean_text(part) for part in (schools or "").split(",")) if name]


def names_school(project_name, schools):
    name = re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", project_name.lower().replace("/", " ")))
    for school in schools:
        for key in filter(None, (school_key(part) for part in school.split("/"))):
            if re.search(rf"\b{SCHOOL_PROJECT_WORDS}$", key):
                pattern = rf"\b{re.escape(key)}\b"
            else:
                pattern = rf"\b{re.escape(key)} {SCHOOL_PROJECT_WORDS}\b"
            if re.search(pattern, name):
                return True
    return False


# ---------------------------------------------------------------------------------------------------------------
# Rule 8. Photos
#
# Each SRTS PHOTO_URL becomes a link in the Files tab of each project with a component for that feature, once per
# project and URL, with the Photo file type.
# ---------------------------------------------------------------------------------------------------------------

PHOTO_FILE_TYPE_SLUG = "photo"


def photo_url(value):
    url = clean_text(value)
    return url if url and url.startswith("http") else None


def photo_file_name(feature_keys):
    return f"SRTS photo: {'; '.join(sorted(feature_keys))}"


# ---------------------------------------------------------------------------------------------------------------
# Rule 9. Tag and note
#
# Each component updated or created gets the SRTS Import 2026 tag, so the import can be found and filtered. Each
# project with changes gets one internal note counting them.
# ---------------------------------------------------------------------------------------------------------------

IMPORT_TAG = {"type": "SRTS Import 2026", "slug": "srts_import_2026"}
NOTE_TYPE_SLUG = "internal_note"
NOTE_PREFIX = "Migrated from SRTS AGOL"


def plural(count, noun):
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def project_note(updates, inserts):
    """
    Args:
        updates (list): The project's component updates, with the *_changed flags from the refresh plan
        inserts (list): The project's new components, with their srts_status
    Returns:
        str: The internal note
    """
    summary = []
    if updates:
        summary.append(f"updated {plural(len(updates), 'existing component')}")
    if inserts:
        counts = pd.Series([clean_text(row["srts_status"]) or "no status" for row in inserts]).value_counts()
        summary.append(
            f"created {plural(len(inserts), 'new component')} ({', '.join(f'{n} {s}' for s, n in counts.items())})"
        )
    text = f"{NOTE_PREFIX}: {' and '.join(summary)}."

    phase_changes = [row for row in updates if row["phase_changed"]]
    dates_added = [row for row in updates if row["completion_date_changed"] and not row["completion_date_before"]]
    dates_replaced = [row for row in updates if row["completion_date_changed"] and row["completion_date_before"]]
    details = []
    if phase_changes:
        counts = pd.Series([row["phase_after"] for row in phase_changes]).value_counts()
        details.append(f"phase changed on {len(phase_changes)} ({', '.join(f'{n} {p}' for p, n in counts.items())})")
    for rows, what in (
        (dates_added, "completion date added"),
        (dates_replaced, "completion date replaced"),
        ([row for row in updates if row["location_changed"]], "location added"),
        ([row for row in updates if row["geometry_changed"]], "geometry updated"),
        ([row for row in updates if row["description_changed"]], "SRTS details added to the description"),
    ):
        if rows:
            details.append(f"{what} on {len(rows)}")
    if details:
        text += f" Updates: {'; '.join(details)}."
    return text


# ---------------------------------------------------------------------------------------------------------------
# Rule 10. Project names and the project tag (srts_rename_potentials.py)
#
# SRTS project names and descriptions change from "Unfunded Needs" to "Potential Projects", and school types in
# SRTS project names are spelled out. The SRTS Unfunded tag becomes SRTS Potentials.
# ---------------------------------------------------------------------------------------------------------------

OLD_NAME_ENDING = "Unfunded Needs"
NEW_NAME_ENDING = "Potential Projects"
OLD_DESCRIPTION_PHRASE = re.compile("unfunded needs", re.IGNORECASE)
OLD_TAG_SLUG = "srts_unfunded"
NEW_TAG = {"name": "SRTS Potentials", "slug": "srts_potentials"}
# Applied in order. The first three fix names that the 2023 import gave a second suffix, like "Del Valle Es Elem."
SCHOOL_NAME_REPLACEMENTS = [
    (r"\bElementary Elementary\b", "Elementary"),
    (r"\bEs Elem\b\.?", "Elementary School"),
    (r"\bMs Elem\b\.?", "Middle School"),
    (r"\bElem\b\.?", "Elementary School"),
    (r"\bES\b", "Elementary School"),
    (r"\bMidd?\.", "Middle School"),
    (r"\bMS\b", "Middle School"),
    (r"\bHS\b", "High School"),
    (r"\bECHS\b", "Early College High School"),
    (r"\bElementary\b(?! School)", "Elementary School"),
    (r"\bMiddle\b(?! School)", "Middle School"),
]
# Projects with the wrong school type, as confirmed in the SRTS review. Applied after the replacements above.
SCHOOL_TYPE_CORRECTIONS = {
    2637: ("Dobie Elementary School", "Dobie Middle School"),
    2701: ("Dobie Elementary School", "Dobie Middle School"),
    2712: ("Grisham Elementary School", "Grisham Middle School"),
    2743: ("Murchison Elementary School", "Murchison Middle School"),
    2784: ("Webb Elementary School", "Webb Middle School"),
    2785: ("Westview Elementary School", "Westview Middle School"),
    2695: ("Deerpark Elementary School", "Deerpark Middle School"),
    2696: ("Deerpark/Live Oak Elementary School", "Deerpark Middle School / Live Oak Elementary School"),
    2878: ("Dessau Elementary School - Delco Primary", "Dessau Middle School - Delco Elementary School"),
}
# Sims Elem. Phase 1: a canceled project with no components, the only tagged project that isn't a school list
PROJECT_IDS_TO_UNTAG = [2573]


def new_project_name(project_id, name):
    """The name of a project with the SRTS tag or SRTS components"""
    name = re.sub(f"{OLD_NAME_ENDING}$", NEW_NAME_ENDING, name)
    for pattern, replacement in SCHOOL_NAME_REPLACEMENTS:
        name = re.sub(pattern, replacement, name)
    if project_id in SCHOOL_TYPE_CORRECTIONS:
        name = name.replace(*SCHOOL_TYPE_CORRECTIONS[project_id])
    return name


def new_project_description(description):
    """The description of a project with the SRTS tag or SRTS components"""
    return OLD_DESCRIPTION_PHRASE.sub(NEW_NAME_ENDING, description) if description else description
