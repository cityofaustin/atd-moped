# Safe Routes to School migration

Updates Moped components from the Safe Routes to School (SRTS) AGOL layer, matched by SRTS ID, for [atd-data-tech#30641](https://github.com/cityofaustin/atd-data-tech/issues/30641). Every script is a dry run unless you pass `--apply`. Running a script again after `--apply` finds little or nothing left to do.

## Files

| File | What it holds |
|---|---|
| `srts_rules.py` | **Every rule**, numbered as below, as small functions that take plain values. Start here to review the rules. |
| `test_srts_rules.py` | Worked examples of each rule. Run `python -m unittest test_srts_rules`. |
| `srts_normalize.py` | Step 1: fixes SRTS IDs (the first part of rule 1) and project names (rule 2), so the refresh matches on clean IDs |
| `srts_refresh.py` | Runs rules 1 and 3 to 10: gathers the values each rule needs, writes the plan, and with `--apply` writes it to Moped |
| `srts_bond_fdus.py` | Runs rule 11 (experimental). Its matching rules are at the top of the file, so it can be dropped on its own. |
| `srts_review_workbook.py` | Builds `srts_migration_review.xlsx` from the runs in `output/` |
| `srts_geometry.py` | Measurements the rules use, such as whether a component is drawn on an SRTS feature |
| `srts_data.py` | Reading AGOL and Hasura, batched writes, and run folders |
| `srts_queries.py` | Every GraphQL query and mutation |
| `2016 and 2020 SRTS Bond(Merged).csv` | The SRTS bond FDU list for rule 11 |
| `v1/` | The first pass, kept to compare against. Delete it once this version is accepted. |

The `Photo` file type that rule 10 uses comes from the migration in `database/migrations/default/1794301283000_add_photo_file_type`.

## Setup

1. Copy `hasura_secrets_template.py` to `hasura_secrets.py` and fill in the environment you're running against. For staging and production, see the 1PW entry **Moped Hasura Admin**. It's gitignored.
1. Create a virtual environment and `pip install -r requirements.txt`.

## Running the migration

Run from this folder. Writes to staging or prod ask you to type the environment name.

```shell
# 1. Fix SRTS IDs and project names first, so the refresh matches clean IDs and suggests projects by their final
#    names. --source agol downloads the SRTS layer and saves it in data/. Later steps read the newest saved file.
python srts_normalize.py -e local --source agol          # dry run: review output/normalize/<run>/
python srts_normalize.py -e local --apply

# 2. Refresh components
python srts_refresh.py -e local                          # dry run: review output/refresh/<run>/
python srts_refresh.py -e local --apply

# 3. Check for a second pass. It should plan nothing or very little.
python srts_refresh.py -e local

# 4. Bond FDUs (experimental), after the refresh is applied
python srts_bond_fdus.py -e local --apply

# 5. Build the review workbook from the latest applied runs
python srts_review_workbook.py
```

To try a few IDs first: `python srts_refresh.py -e local --apply --srts-id "1G - 801" --srts-id "NR - 004"`.

### Review before production

1. Load a fresh copy of production locally (`./hasura-cluster replicate` from `database/`).
1. Run steps 1 to 5 above with `-e local`.
1. Share `srts_migration_review.xlsx`. Its **Changes** tab lists every project and component the migration changes, and its **Needs review** tab lists everything flagged for a person, most important first. Each row links to production (today) and to local (after).
1. Once the review is settled, run steps 1 to 4 with `-e prod`.

## Output

Each run writes to its own folder, `output/<step>/<env>_<time>_<dry_run|applied>/`, so an applied run's previous values are never overwritten.

| File | Contents |
|---|---|
| `normalize/<run>/srts_ids.csv` | Each component whose SRTS ID changed, with the ID before and after and why |
| `normalize/<run>/copies.csv` | Each copy made for another lettered part of a split SRTS ID, with the component it copies and, once applied, its ID |
| `normalize/<run>/renames.csv` | Each renamed project, with its name and description before and after |
| `refresh/<run>/updates.csv` | Each updated component: before and after for each field, and the `undo_*` values to restore it |
| `refresh/<run>/inserts.csv` | Each new component in `SRTS QA`, with its suggested project and, once applied, its ID |
| `refresh/<run>/photo_files.csv`, `notes.csv` | Photo links and internal notes |
| `*/<run>/review.csv` | Everything flagged for a person, with a priority, issue, detail, and suggestion |
| `bond_fdus/<run>/funding.csv` | The FDUs to add, and once applied, their `proj_funding_id` |
| `bond_fdus/<run>/fdu_decisions.csv`, `fdu_matches.csv` | The decision for each bond FDU and the components it's based on |
| `*/<run>/summary.md` | Counts |

An applied run also records `apply_error` for each row.

### Undoing a run

Nothing is erased. `srts_ids.csv` and `renames.csv` keep the previous IDs, names, and descriptions, and copies can be soft deleted by their ID in `copies.csv`. `updates.csv` keeps every previous value in its `undo_*` columns, and replaced geometry is soft deleted, with the old feature IDs in `undo_feature_ids`. New components are in `inserts.csv` and the `SRTS QA` project. Photo links have the `Photo` file type and names starting with `SRTS photo:`. Notes start with `Migrated from SRTS AGOL`. Every component the refresh touched has the `SRTS Import 2026` tag. Bond FDUs have the description `Added from the 2016 and 2020 SRTS bond list`.

## Rules

The numbers match the sections of `srts_rules.py`. Anything flagged goes to the review list with one of three priorities: **1. Review first**, **2. Check**, or **3. FYI**. `ISSUES` in `srts_rules.py` lists every issue with its priority.

### 1. Matching

- `srts_normalize.py` first rewrites an ID typed differently than in SRTS the way SRTS has it: case, spacing, zero padding, and the `EarlyOut` prefix, so `2k - 626` becomes `2K - 626` and `EarlyOut-01` becomes `EO - 001`. An ID SRTS has both on its own and in lettered parts, like `2K - 020` and `2K - 020A`, is the one on its own.
- When SRTS splits an ID into lettered parts, like `1C - 006` into `1C - 006A` and `1C - 006B`, a component gets the part it's drawn on (90% of it within the tolerance) or covers at least half of. A component that covers several parts gets the one it's most on and is copied for each of the others, with its type, description, phase, work types, subcomponents, and tags, but not its geometry, which the refresh draws from the part. Both are listed as *Check*.
- The refresh then updates a component only when its SRTS ID exactly matches one SRTS feature, and it isn't drawn on a different SRTS feature.
- Not updated, and listed as *Review first*: IDs not in SRTS, with a suggestion when an SRTS feature has the same `LOCATION`; split IDs on none of their parts; and components drawn on a different SRTS feature than their ID, which may have the wrong ID.
- A component drawn on an SRTS feature that no component has the ID of is listed as *Review first*, and that feature isn't created. The component itself is still updated if its own ID matches.
- Components in several projects with the same ID are each updated, including a Potential Projects copy when a delivery project has the same ID, and listed as *Review first*.

### 2. Project names

Run by `srts_normalize.py`.

- "Unfunded Needs" becomes "Potential Projects" in the names and descriptions of projects with the SRTS tag or SRTS components.
- School types in their names are spelled out: Elem, ES, and Elementary to Elementary School; Mid., MS, and Middle to Middle School; HS to High School; ECHS to Early College High School. `SCHOOL_TYPE_CORRECTIONS` fixes projects with the wrong school type.
- The `SRTS Unfunded` tag becomes `SRTS Potentials`, and it's removed from Sims Elem. Phase 1 (2573), a canceled project with no components.

### 3. Tag and note

- Each component updated or created gets the `SRTS Import 2026` component tag.
- Each project with changes gets one internal note starting `Migrated from SRTS AGOL` that counts them.

### 4. Geometry

Neither side wins by default. Replaced geometry is soft deleted.

- An SRTS Intersection point within 50 m of a street network intersection in the public `CTN_Intersections_MOPED_FS` layer is linked to that intersection: the component gets the CTN intersection's ID and point, not the SRTS point.
- For lines that overlap, the longer of the Moped and SRTS lines is kept. Lines that don't overlap aren't written (*Check*).
- A Moped line replaced by an SRTS line it covered less than half of is listed (*Check*).
- Two components of the same type with one ID in one project are updated like any other when they mostly overlap each other (*Check*). Otherwise their geometry isn't written (*Review first*).
- A line the script writes is linked to the `CTN_Segments_MOPED_FS` street segments it runs along when it's an SRTS `Street` line and it lies along them: each segment has half its length within 10 m of the line, the segments come within 10 m of 90% of the line, and they're at most 1.5 times its length. Sidewalk and trail lines aren't snapped, so a sidewalk drawn beside a street stays where it is. A component already linked to exactly those segments is left alone.
- Midblock, signage, and other points, and Intersection points over 50 m from a CTN intersection, keep Moped's point, and are listed when over 20 m from SRTS's (*Check*).
- Missing geometry is filled in.
- Not written: point components with line features or the reverse, signals and beacons, and features with no geometry (*Check* when the component is off the feature).

### 5. Phase

- SRTS moves a component's phase forward or fills in a blank one, and never moves it back: Potential to Potential, In Design to Design, Construction to Construction, Complete to Complete. A subphase is cleared when the phase changes, as the editor does.
- The phase is written on the component, since a project can hold many SRTS features. A component with no phase of its own is compared using its project's phase.
- If Moped is further along, on hold, or canceled, the phase isn't changed (*Check*).
- A Potential Projects copy that's behind SRTS, when a delivery project has the same ID, is changed like any other (listed under rule 1).

### 6. Completion date

- When SRTS is Complete, its date fills in or replaces the Moped date. A component with no phase of its own takes its project's phase, so the date shows.
- When SRTS isn't Complete, no date is written, and a date on either side is listed (*Check*). SRTS Complete with no date is listed too (*Check*).

### 7. Location description

- SRTS `LOCATION` fills in a blank location description. Different text already there stays (*FYI*).

### 8. Description lines

- SRTS fields with no Moped column are added as `SRTS <Field>: value` lines in the component description and kept in step with SRTS.
- Text anyone else wrote is left alone.
- The Recommendation and Schools lines from the 2023 import are only added when missing or blank, and a different value stays (*FYI*). They're compared ignoring the ` +` or ` ~` the import left at the end, Moped text after SRTS's, and the order of schools.

### 9. New components

- An SRTS feature that no component has the ID of, and that no component is drawn on, becomes a component in `SRTS QA`, a project the first `--apply` creates.
- A feature without an SRTS ID is created too, unless a component is drawn on it, and later runs recognize it by its `SRTS GIS ID` line.
- The component type comes from `COMPONENT_TYPE_FOR_NEW_FEATURE`.
- The first line of its description suggests up to three projects as `ID - Name (Certainty)`, and each new component is listed as *Check* until someone moves it.
    - Candidates: the Potential Projects project of each school SRTS lists, any project that names a listed school, and any project with a component within 100 m.
    - **High:** names a listed school and fits the SRTS status, and has a component within 30 m or is the first school's Potential Projects project. A Potential feature fits a Potential Projects project, and any other status fits a delivery project.
    - **Medium:** names a listed school, or has a component within 30 m and fits the status.
    - **Low:** has a component within 100 m.

### 10. Photos

- Each SRTS `PHOTO_URL` becomes a link in the Files tab of every project with an updated or new component for that feature, with the `Photo` file type, once per project and URL.

### 11. Bond FDUs (experimental)

- Each FDU in the 2016 and 2020 SRTS bond list is matched to the components with the `SRTS Import 2026` tag on its school, the street names in its unit name, and a completion date within 30 days.
    - *High* is street and date at the FDU's school.
    - *Medium* is street and date at another school, school and date when the unit name names no street, or school and street with no date to compare.
    - *Low* is school with either the street or the date.
- A high-confidence FDU that points to one delivery project, and isn't on any Moped project yet, is added to it the way the editor's "Add from eCAPRIS" dialog adds one: status "Set up", with the amount, source, and program from eCAPRIS.
- Everything else is listed as *Check*, or *FYI* when nothing matched. Cancelled FDUs are skipped.

### SRTS fields

| SRTS field | Treatment |
|---|---|
| `SRTS_ID` | Rule 1. Written on new components. |
| `STATUS` | Rule 5. Component `phase_id`: Potential 1, In Design 6, Construction 9, Complete 11 |
| `PROJECT_END_DATE` | Rule 6. Component `completion_date`, as midnight Central on the SRTS calendar date |
| `LOCATION` | Rule 7 |
| `RECOMMENDATION`, `SCHOOLS_WITHIN_HALF_MILE` | Rule 8, only when missing or blank |
| `SCHOOL_DISTRICT`, `SRTS_PROJECT_TYPE`, `PROJECT_DESCRIPTION`, `PERCENT_BARRIER_COMPLETE`, `CONCRETE_CONSTRUCT_END_DATE`, `PROJECT_START_DATE`, `FUNDING_GROUPS`, `EAZ_TRACT_NAME`, `EAZ_TYPE`, `GIS_ID`, `PHOTO_URL` | Rule 8, kept in step with SRTS |
| `PHOTO_URL` | Also rule 10 |
| `COUNCIL_DISTRICT`, `SHAPE_LENGTH` | Not written. Moped calculates them from the geometry. |
| `GIS_FEATURE_TYPE` | Follows from the component type |
| `CREATED_USER`, `CREATED_DATE`, `LAST_EDITED_USER`, `LAST_EDITED_DATE` | Not written. They hold the publisher account and the nightly republish time, not edit history. |
