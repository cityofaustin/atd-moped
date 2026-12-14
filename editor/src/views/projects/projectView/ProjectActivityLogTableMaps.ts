type FieldType = "text" | "boolean" | "int4" | "timestamptz" | "bpchar";

type FieldConfig = {
  icon?: string;
  label: string;
  type?: FieldType;
  lookup?: string; // should be actually one of the table names?
};

type TableConfig = {
  label: string;
  fields: Record<string, FieldConfig>;
};

type ActivityLogTableMapType = Record<string, TableConfig>;


export const ProjectActivityLogTableMaps: ActivityLogTableMapType = {
  moped_project: {
    label: "Project",
    fields: {
      project_name: {
        label: "name",
      },
      project_description: {
        label: "description",
      },
      ecapris_subproject_id: {
        label: "eCAPRIS subproject ID",
      },
      should_sync_ecapris_statuses: {
        label: "eCAPRIS status sync",
      },
      should_sync_ecapris_funding: {
        label: "eCAPRIS funding sync",
      },
      current_status: {
        label: "current status",
      },
      current_phase: {
        label: "phase",
      },
      is_deleted: {
        label: "soft delete status",
      },
      milestone_id: {
        label: "milestone ID",
      },
      status_id: {
        label: "status ID",
      },
      // deprecated column, but keeping because historical activities depend on it
      contractor: {
        label: "contractor",
      },
      project_sponsor: {
        label: "project sponsor",
        lookup: "moped_entity",
      },
      public_process_status_id: {
        label: "public process status",
        lookup: "moped_public_process_statuses",
      },
      project_website: {
        label: "project website",
      },
      knack_project_id: {
        label: "Knack internal ID",
      },
      // deprecated column, but keeping because historical activities depend on it
      purchase_order_number: {
        label: "purchase order number",
      },
      task_order: {
        label: "task order",
      },
      // deprecated column, but keeping because historical activities depend on it
      work_assignment_id: {
        label: "work assignment ID",
      },
      parent_project_id: {
        label: "parent project id",
      },
      interim_project_id: {
        label: "Interim MPD (Access) ID",
      },
      project_lead_id: {
        label: "project lead",
        lookup: "moped_entity",
      },
      capitally_funded: {
        label: "capitally funded",
      },
      is_retired: {
        label: "is retired",
      },
      project_name_secondary: {
        label: "secondary project name",
      },
      project_name_full: {
        label: "full project name",
      },
    },
  },
  moped_proj_entities: {
    label: "Entity",
    fields: {
      project_sponsors: {
        icon: "",
        label: "sponsor",
        type: "text",
      },
      entity_list_id: {
        icon: "",
        label: "list ID",
        type: "int4",
      },
      date_added: {
        icon: "",
        label: "date added",
        type: "timestamptz",
      },
      project_id: {
        icon: "",
        label: "ID",
        type: "int4",
      },
      project_personnel: {
        icon: "",
        label: "personnel",
        type: "text",
      },
      workgroups: {
        icon: "",
        label: "work groups",
        type: "int4",
      },
      partners: {
        icon: "",
        label: "partners",
        type: "text",
      },
      project_groups: {
        icon: "",
        label: "groups",
        type: "bpchar",
      },
    },
  },
  moped_proj_milestones: {
    label: "Milestone",
    fields: {
      milestone_end: {
        label: "date actual",
      },
      date_actual: {
        label: "date actual",
      },
      project_id: {
        label: "project ID",
      },
      milestone_id: {
        label: "milestone",
      },
      project_milestone_id: {
        label: "ID",
      },
      completed: {
        label: "completion",
      },
      milestone_order: {
        label: "order",
      },
      milestone_description: {
        label: "description",
      },
      description: {
        label: "description",
      },
      milestone_name: {
        label: "name",
      },
      milestone_estimate: {
        label: "completion estimate",
      },
      date_estimate: {
        label: "completion estimate",
      },
      is_deleted: {
        label: "is deleted",
      },
      created_at: {
        label: "date added",
      },
      created_by_user_id: {
        label: "added by",
      },
    },
  },
  moped_proj_notes: {
    label: "Note",
    fields: {
      // todo: this column has been deprecated. we should remove it from here and use a gracefull fallback handler
      added_by: {
        label: "added by",
      },
      project_id: {
        label: "project ID",
      },
      project_note_id: {
        label: "note ID",
      },
      project_note: {
        label: "note",
      },
      is_deleted: {
        label: "is deleted",
      },
      project_note_type: {
        label: "note type",
      },
    },
  },
  moped_proj_partners: {
    label: "Partner",
    fields: {
      date_added: {
        icon: "",
        label: "date added",
        type: "timestamptz",
      },
      created_at: {
        icon: "",
        label: "created at",
        type: "timestamptz",
      },
      added_by: {
        icon: "",
        label: "added by",
        type: "int4",
      },
      added_by_user_id: {
        icon: "",
        label: "added by user",
        type: "int4",
      },
      proj_partner_id: {
        icon: "",
        label: "partner ID",
        type: "int4",
      },
      // deprecated column, but keeping because historical activities depend on it
      partner_name: {
        icon: "",
        label: "name",
        type: "text",
      },
      entity_id: {
        icon: "",
        label: "entity ID",
        type: "int4",
      },
      project_id: {
        icon: "",
        label: "project ID",
        type: "int4",
      },
      is_deleted: {
        icon: "",
        label: "is deleted",
        type: "boolean",
      },
    },
  },
  moped_proj_personnel: {
    label: "Team",
    fields: {
      added_by: {
        label: "added by",
      },
      date_added: {
        label: "date added",
      },
      project_personnel_id: {
        label: "ID",
      },
      notes: {
        label: "notes",
      },
      is_deleted: {
        label: "is deleted",
      },
      project_id: {
        label: "project ID",
      },
      role_id: {
        label: "role",
      },
      user_id: {
        label: "user",
      },
    },
  },
  moped_proj_phases: {
    label: "Phases",
    fields: {
      phase_order: {
        label: "order",
      },
      phase_id: {
        label: "phase",
      },
      phase_description: {
        label: "description",
      },
      completion_percentage: {
        label: "completion percentage",
      },
      phase_status: {
        label: "status",
      },
      phase_privacy: {
        label: "privacy",
      },
      phase_start: {
        label: "start date",
      },
      phase_end: {
        label: "end date",
      },
      phase_priority: {
        label: "priority",
      },
      is_current_phase: {
        label: "current phase marker",
      },
      completed: {
        label: "completed",
      },
      project_id: {
        label: "project ID",
      },
      started_by_user_id: {
        label: "started by user ID",
      },
      completed_by_user_id: {
        label: "completed by user ID",
      },
      date_added: {
        label: "date added",
      },
      project_phase_id: {
        label: "ID",
      },
      is_deleted: {
        label: "is deleted",
      },
      subphase_id: {
        label: "subphase",
      },
      is_phase_start_confirmed: {
        label: "start date confirmation",
      },
      is_phase_end_confirmed: {
        label: "end date confirmation",
      },
    },
  },
  moped_proj_components: {
    label: "Component",
    fields: {
      project_id: {
        label: "ID",
      },
      project_component_id: {
        label: "component ID",
      },
      component_id: {
        label: "component type",
      },
      description: {
        label: "description",
      },
      is_deleted: {
        label: "is deleted",
      },
      phase_id: {
        label: "component phase",
      },
      subphase_id: {
        label: "component subphase",
      },
      completion_date: {
        label: "completion date",
      },
      location_description: {
        label: "location description",
      },
      srts_id: {
        label: "Safe Routes to School infrastructure plan record identifier",
      },
      // we don't render these audit fields in the activity log UI
      created_at: {
        label: "creation date",
      },
      created_by_user_id: {
        label: "created by user",
      },
      updated_at: {
        label: "update date",
      },
      updated_by_user_id: {
        label: "updated by user",
      },
    },
  },
  moped_project_files: {
    label: "File",
    fields: {
      project_file_id: {
        icon: "",
        label: "ID",
      },
      project_id: {
        icon: "",
        label: "Project ID",
      },
      file_key: {
        icon: "",
        label: "file name",
      },
      file_name: {
        icon: "",
        label: "title",
      },
      file_description: {
        icon: "",
        label: "description",
      },
      file_size: {
        icon: "",
        label: "size",
      },
      file_permissions: {
        icon: "",
        label: "permissions",
      },
      file_metadata: {
        icon: "",
        label: "metadata",
      },
      api_response: {
        icon: "",
        label: "API response",
      },
      created_by: {
        icon: "",
        label: "created by",
      },
      create_date: {
        icon: "",
        label: "create date",
      },
      is_scanned: {
        icon: "",
        label: "scanned flag",
      },
      is_deleted: {
        icon: "",
        label: "deleted flag",
      },
      file_type: {
        icon: "",
        label: "file type",
      },
      file_url: {
        icon: "",
        label: "file link",
      },
    },
  },
  moped_proj_funding: {
    label: "Fund",
    fields: {
      proj_funding_id: {
        label: "ID",
      },
      project_id: {
        label: "project ID",
      },

      // The following two pairs fields represent the same conceptual idea, however,
      // the first pair were the original names of the fields and the second pair
      // are names we later migrated to for these columns. Both need to be defined
      // as part of this object to support activity log records which contain the
      // older field names.

      // original field names
      date_added: {
        label: "date added",
      },
      added_by: {
        label: "added by",
      },

      // new field names
      created_at: {
        label: "date added",
      },
      created_by_user_id: {
        label: "added by",
      },

      funding_source_id: {
        label: "source",
        lookup: "fundingSources",
      },
      funding_program_id: {
        label: "program",
        lookup: "fundingPrograms",
      },
      funding_amount: {
        label: "amount",
      },
      fund_dept_unit: {
        label: "fund department unit",
      },
      funding_description: {
        label: "fund description",
      },
      funding_status_id: {
        label: "status",
        lookup: "fundingStatus",
      },
      is_deleted: {
        label: "is deleted",
      },
      fund: {
        label: "fund",
      },
      dept_unit: {
        label: "department unit",
      },
      fdu: {
        label: "FDU",
      },
      unit_long_name: {
        label: "unit name",
      },
      should_use_ecapris_amount: {
        label: "usage of eCAPRIS amount",
      },
    },
  },
  moped_project_types: {
    label: "Type",
    fields: {
      project_id: {
        icon: "",
        label: "project ID",
      },
      project_type_id: {
        icon: "",
        label: "project type ID",
      },
      date_added: {
        icon: "",
        label: "date added",
      },
      created_at: {
        icon: "",
        label: "created at",
      },
      added_by: {
        icon: "",
        label: "added by",
      },
      added_by_user_id: {
        icon: "",
        label: "added by user",
      },
      id: {
        icon: "",
        label: "ID",
      },
      is_deleted: {
        icon: "",
        label: "is deleted",
      },
    },
  },
  moped_proj_tags: {
    label: "Project tags",
    fields: {
      tag_id: {
        label: "Tag ID",
      },
    },
  },
  moped_proj_work_activity: {
    label: "Contract",
    fields: {
      id: {
        label: "ID",
      },
      workgroup_contractor: {
        label: "workgroup/contractor",
      },
      contract_number: {
        label: "contract number",
      },
      description: {
        label: "description",
      },
      project_id: {
        label: "project ID",
      },
      work_assignment_id: {
        label: "work assignment ID",
      },
      contract_amount: {
        label: "contract amount",
      },
      is_deleted: {
        label: "is deleted",
      },
      interim_work_activity_id: {
        label: "interim work activity ID",
      },
      task_orders: {
        label: "task orders",
      },
      status_id: {
        label: "status",
      },
      status_note: {
        label: "status note",
      },
      work_order_url: {
        label: "work order link",
      },
    },
  },
};
