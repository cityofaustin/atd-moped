"""Every GraphQL query and mutation the SRTS migration runs, grouped by script"""

# ---------------------------------------------------------------------------------------------------------------
# srts_refresh.py: reads
# ---------------------------------------------------------------------------------------------------------------

# Every component, including those without an SRTS ID, so components can also be matched by location
GET_COMPONENTS = """
query GetComponents {
  component_arcgis_online_view {
    project_id
    project_component_id
    srts_id
    project_name_full
    component_name_full
    geometry_type
    geometry
    current_phase_name
    current_phase_name_simple
    project_phase_id
    substantial_completion_date
  }
}
"""

# The stored values of components with an SRTS ID, which the view doesn't show, and their geometry rows
GET_SRTS_COMPONENTS = """
query GetSrtsComponents {
  moped_proj_components(where: { is_deleted: { _eq: false }, srts_id: { _is_null: false } }) {
    project_component_id
    description
    location_description
    phase_id
    subphase_id
    completion_date
    feature_drawn_points(where: { is_deleted: { _eq: false } }) { id created_at created_by_user_id }
    feature_drawn_lines(where: { is_deleted: { _eq: false } }) { id created_at created_by_user_id }
    feature_intersections(where: { is_deleted: { _eq: false } }) { id intersection_id created_at created_by_user_id }
    feature_street_segments(where: { is_deleted: { _eq: false } }) { id ctn_segment_id created_at created_by_user_id }
    feature_signals(where: { is_deleted: { _eq: false } }) { id }
    feature_school_beacons(where: { is_deleted: { _eq: false } }) { id }
  }
}
"""

GET_LOOKUPS = """
query GetLookups(
  $school_potentials_name: String!
  $qa_project_name: String!
  $tag_slug: String!
  $photo_slug: String!
  $note_slug: String!
) {
  school_potentials: moped_project(
    where: { is_deleted: { _eq: false }, project_name: { _iregex: $school_potentials_name } }
  ) {
    project_id
    project_name
  }
  qa_project: moped_project(where: { is_deleted: { _eq: false }, project_name: { _eq: $qa_project_name } }) {
    project_id
    moped_proj_components(where: { is_deleted: { _eq: false } }) {
      project_component_id
      srts_id
      description
    }
  }
  moped_components {
    component_id
    component_name
    component_subtype
    line_representation
  }
  moped_phases {
    phase_id
    phase_name
  }
  moped_component_tags(where: { slug: { _eq: $tag_slug } }) {
    id
  }
  moped_file_types(where: { slug: { _eq: $photo_slug } }) {
    id
  }
  moped_note_types(where: { slug: { _eq: $note_slug } }) {
    id
  }
}
"""

# Components made for SRTS features without an SRTS ID, which have an SRTS GIS ID line instead
GET_COMPONENTS_BY_GIS_ID = """
query GetComponentsByGisId($pattern: String!) {
  moped_proj_components(where: { is_deleted: { _eq: false }, description: { _regex: $pattern } }) {
    description
  }
}
"""

GET_PHOTO_FILES = """
query GetPhotoFiles($urls: [String!]!) {
  moped_project_files(where: { is_deleted: { _eq: false }, file_url: { _in: $urls } }) {
    project_id
    file_url
  }
}
"""

GET_PROJECTS_FOR_NOTES = """
query GetProjectsForNotes($project_ids: [Int!]!, $notes: [String!]!) {
  moped_project(where: { project_id: { _in: $project_ids }, is_deleted: { _eq: false } }) {
    project_id
    current_phase_view {
      phase_id
    }
    moped_proj_notes(where: { project_note: { _in: $notes }, is_deleted: { _eq: false } }) {
      project_note
    }
  }
}
"""

# ---------------------------------------------------------------------------------------------------------------
# srts_refresh.py: writes
# ---------------------------------------------------------------------------------------------------------------

INSERT_IMPORT_TAG = """
mutation InsertImportTag($object: moped_component_tags_insert_input!) {
  insert_moped_component_tags_one(object: $object) {
    id
  }
}
"""

INSERT_PROJECT = """
mutation InsertProject($object: moped_project_insert_input!) {
  insert_moped_project_one(object: $object) {
    project_id
  }
}
"""

# One mutation is one transaction, so a batch is tagged only if its updates succeed
UPDATE_COMPONENTS = """
mutation UpdateComponents(
  $updates: [moped_proj_components_updates!]!
  $tags: [moped_proj_component_tags_insert_input!]!
  $user_id: Int!
  $feature_drawn_points_ids: [Int!]!
  $feature_drawn_lines_ids: [Int!]!
  $feature_intersections_ids: [Int!]!
  $feature_street_segments_ids: [Int!]!
  $feature_drawn_points_rows: [feature_drawn_points_insert_input!]!
  $feature_drawn_lines_rows: [feature_drawn_lines_insert_input!]!
  $feature_intersections_rows: [feature_intersections_insert_input!]!
  $feature_street_segments_rows: [feature_street_segments_insert_input!]!
) {
  update_moped_proj_components_many(updates: $updates) {
    affected_rows
  }
  update_feature_drawn_points(where: { id: { _in: $feature_drawn_points_ids } }, _set: { is_deleted: true, updated_by_user_id: $user_id }) {
    affected_rows
  }
  update_feature_drawn_lines(where: { id: { _in: $feature_drawn_lines_ids } }, _set: { is_deleted: true, updated_by_user_id: $user_id }) {
    affected_rows
  }
  update_feature_intersections(where: { id: { _in: $feature_intersections_ids } }, _set: { is_deleted: true, updated_by_user_id: $user_id }) {
    affected_rows
  }
  update_feature_street_segments(where: { id: { _in: $feature_street_segments_ids } }, _set: { is_deleted: true, updated_by_user_id: $user_id }) {
    affected_rows
  }
  insert_feature_drawn_points(objects: $feature_drawn_points_rows) {
    affected_rows
  }
  insert_feature_drawn_lines(objects: $feature_drawn_lines_rows) {
    affected_rows
  }
  insert_feature_intersections(objects: $feature_intersections_rows) {
    affected_rows
  }
  insert_feature_street_segments(objects: $feature_street_segments_rows) {
    affected_rows
  }
  insert_moped_proj_component_tags(
    objects: $tags
    on_conflict: { constraint: unique_component_and_tag, update_columns: [is_deleted] }
  ) {
    affected_rows
  }
}
"""

INSERT_COMPONENT = """
mutation InsertComponent($object: moped_proj_components_insert_input!) {
  insert_moped_proj_components_one(object: $object) {
    project_component_id
  }
}
"""

INSERT_PHOTO_FILES = """
mutation InsertPhotoFiles($objects: [moped_project_files_insert_input!]!) {
  insert_moped_project_files(objects: $objects) {
    affected_rows
  }
}
"""

INSERT_NOTES = """
mutation InsertNotes($objects: [moped_proj_notes_insert_input!]!) {
  insert_moped_proj_notes(objects: $objects) {
    affected_rows
  }
}
"""

# ---------------------------------------------------------------------------------------------------------------
# srts_normalize.py
# ---------------------------------------------------------------------------------------------------------------

# What a copy of a component for another lettered part of its split SRTS ID carries over. Geometry isn't copied:
# srts_refresh.py draws each copy from its own part.
GET_COMPONENTS_TO_COPY = """
query GetComponentsToCopy($ids: [Int!]!) {
  moped_proj_components(where: { project_component_id: { _in: $ids } }) {
    project_component_id
    project_id
    component_id
    description
    location_description
    phase_id
    subphase_id
    completion_date
    moped_proj_component_work_types(where: { is_deleted: { _eq: false } }) { work_type_id }
    moped_proj_components_subcomponents(where: { is_deleted: { _eq: false } }) { subcomponent_id }
    moped_proj_component_tags(where: { is_deleted: { _eq: false } }) { component_tag_id }
  }
}
"""

UPDATE_SRTS_IDS = """
mutation UpdateSrtsIds($updates: [moped_proj_components_updates!]!) {
  update_moped_proj_components_many(updates: $updates) {
    affected_rows
  }
}
"""

# Projects with the SRTS tag (by its slug before or after the rename) or with SRTS components
GET_SRTS_PROJECTS = """
query GetSrtsProjects($tag_slugs: [String!]!, $untag_project_ids: [Int!]!, $old_tag_slug: String!) {
  moped_project(
    where: {
      is_deleted: { _eq: false }
      _or: [
        { moped_proj_tags: { is_deleted: { _eq: false }, moped_tag: { slug: { _in: $tag_slugs } } } }
        { moped_proj_components: { is_deleted: { _eq: false }, srts_id: { _is_null: false } } }
      ]
    }
    order_by: { project_id: asc }
  ) {
    project_id
    project_name
    project_description
  }
  tags_to_remove: moped_proj_tags(
    where: { project_id: { _in: $untag_project_ids }, is_deleted: { _eq: false }, moped_tag: { slug: { _in: $tag_slugs } } }
  ) {
    id
    project_id
  }
  tag_to_rename: moped_tags(where: { slug: { _eq: $old_tag_slug } }) {
    id
    name
    slug
  }
}
"""

GET_PROJECTS_BY_NAME = """
query GetProjectsByName($names: [String!]!) {
  moped_project(where: { is_deleted: { _eq: false }, project_name: { _in: $names } }) {
    project_id
    project_name
  }
}
"""

UPDATE_PROJECTS = """
mutation UpdateProjects($updates: [moped_project_updates!]!) {
  update_moped_project_many(updates: $updates) {
    affected_rows
  }
}
"""

REMOVE_PROJECT_TAGS = """
mutation RemoveProjectTags($ids: [Int!]!, $user_id: Int!) {
  update_moped_proj_tags(where: { id: { _in: $ids } }, _set: { is_deleted: true, updated_by_user_id: $user_id }) {
    affected_rows
  }
}
"""

UPDATE_TAG = """
mutation UpdateTag($id: Int!, $set: moped_tags_set_input!) {
  update_moped_tags_by_pk(pk_columns: { id: $id }, _set: $set) {
    id
  }
}
"""

# ---------------------------------------------------------------------------------------------------------------
# srts_bond_fdus.py
# ---------------------------------------------------------------------------------------------------------------

GET_BOND_COMPONENTS = """
query GetBondComponents($tag_slug: String!) {
  moped_proj_components(
    where: { is_deleted: { _eq: false }, srts_id: { _is_null: false }, moped_project: { is_deleted: { _eq: false } } }
  ) {
    project_component_id
    project_id
    srts_id
    description
    location_description
    completion_date
    moped_proj_component_tags(where: { is_deleted: { _eq: false }, moped_component_tag: { slug: { _eq: $tag_slug } } }) {
      id
    }
    moped_project {
      project_name_full
    }
    moped_components {
      component_name_full
    }
  }
}
"""

GET_FDU_CONTEXT = """
query GetFduContext($fdus: [String!]!) {
  moped_proj_funding(where: { fdu: { _in: $fdus }, is_deleted: { _eq: false } }) {
    project_id
    fdu
  }
  ecapris_subproject_funding(where: { fdu: { _in: $fdus } }) {
    fdu
    fao_id
    ecapris_subproject_id
    unit_long_name
    subproject_name
  }
}
"""

INSERT_FUNDING = """
mutation InsertFunding($objects: [moped_proj_funding_insert_input!]!) {
  insert_moped_proj_funding(objects: $objects) {
    returning {
      proj_funding_id
      project_id
      fdu
    }
  }
}
"""
