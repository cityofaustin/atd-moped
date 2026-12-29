import { formatComponentsActivity } from "src/utils/activityLogFormatters/mopedComponentsActivity";
import { formatFilesActivity } from "src/utils/activityLogFormatters/mopedFilesActivity";
import type { ActivityLogEntry } from "src/utils/activityLogHelpers";

/**
 * Covers the activity log text that #2037 (TypeScript migration of the
 * formatters) touched, including entries whose old record is null.
 * QA sheet rows 46, 47, 48, 124.
 */

type ActivityRecord = Record<string, string | number | boolean>;

/** Build an activity log entry the way Hasura's event trigger stores it */
const entry = ({
  newRecord,
  oldRecord = null,
  fields = [],
}: {
  newRecord: ActivityRecord;
  oldRecord?: ActivityRecord | null;
  fields?: string[];
}) =>
  ({
    description: fields.length
      ? [{ fields, new: newRecord, old: oldRecord }]
      : [],
    record_data: {
      event: { data: { new: newRecord, old: oldRecord }, op: "UPDATE" },
    },
  }) as unknown as ActivityLogEntry;

/** Join the text pieces of a formatted entry into the sentence users see */
const sentence = (result: {
  changeText: { text: unknown }[] | null;
}): string | null =>
  result.changeText
    ? result.changeText.map(({ text }) => String(text)).join("")
    : null;

describe("formatComponentsActivity()", () => {
  const componentList = { 7: "Signal - Traffic" };
  const phaseList = { 9: "Construction" };
  const subphaseList = { 3: "Design by contract" };
  const projectId = 100;

  const format = (change: ActivityLogEntry) =>
    formatComponentsActivity(
      change,
      componentList,
      phaseList,
      subphaseList,
      projectId
    );

  const component = { component_id: 7, project_component_id: 55 };

  it("describes a new component and links to it on the map tab", () => {
    const result = format(entry({ newRecord: { ...component, project_id: 100 } }));

    expect(sentence(result)).toBe("Added a component: Signal - Traffic (#55)");
    expect(result.changeText?.[1]).toMatchObject({
      link: "/moped/projects/100?tab=map&project_component_id=55",
    });
  });

  it("describes a deleted component without a link, since it no longer exists", () => {
    const result = format(
      entry({
        newRecord: { ...component, is_deleted: true },
        oldRecord: { ...component, is_deleted: false },
        fields: ["is_deleted"],
      })
    );

    expect(sentence(result)).toBe("Removed a component: Signal - Traffic (#55)");
    expect(result.changeText?.[1]).not.toHaveProperty("link");
  });

  it("describes a restored component", () => {
    const result = format(
      entry({
        newRecord: { ...component, is_deleted: false },
        oldRecord: { ...component, is_deleted: true },
        fields: ["is_deleted"],
      })
    );

    expect(sentence(result)).toBe(
      "Restored a deleted component: Signal - Traffic (#55)"
    );
  });

  it("describes a component moved from this project to another", () => {
    const result = format(
      entry({
        newRecord: { ...component, project_id: 200 },
        oldRecord: { ...component, project_id: 100 },
        fields: ["project_id"],
      })
    );

    expect(sentence(result)).toBe(
      "Moved component Signal - Traffic (#55) to project #200"
    );
  });

  it("describes a component moved here from another project", () => {
    const result = format(
      entry({
        newRecord: { ...component, project_id: 100 },
        oldRecord: { ...component, project_id: 200 },
        fields: ["project_id"],
      })
    );

    expect(sentence(result)).toBe(
      "Added component Signal - Traffic (#55) from project #200"
    );
  });

  it("doesn't crash when the old record is missing from a move", () => {
    const result = format(
      entry({
        newRecord: { ...component, project_id: 100 },
        oldRecord: null,
        fields: ["project_id"],
      })
    );

    expect(sentence(result)).toBe(
      "Added component Signal - Traffic (#55) from project #unknown"
    );
  });

  it("names the phase and subphase added to a component", () => {
    const result = format(
      entry({
        newRecord: { ...component, phase_id: 9, subphase_id: 3 },
        oldRecord: { ...component },
        fields: ["phase_id", "subphase_id"],
      })
    );

    expect(sentence(result)).toBe(
      "Added the phase Construction - Design by contract to component Signal - Traffic (#55)"
    );
  });

  it("describes a phase removed from a component", () => {
    const result = format(
      entry({
        newRecord: { ...component },
        oldRecord: { ...component, phase_id: 9 },
        fields: ["phase_id"],
      })
    );

    expect(sentence(result)).toBe(
      "Removed the phase from component Signal - Traffic (#55)"
    );
  });

  it("lists the labels of edited fields", () => {
    const result = format(
      entry({
        newRecord: { ...component, description: "New text" },
        oldRecord: { ...component, description: "Old text" },
        fields: ["description"],
      })
    );

    expect(sentence(result)).toMatch(
      /^Edited Signal - Traffic \(#55\) by updating the description$/
    );
  });

  it("returns nothing when only ignored audit fields changed", () => {
    const result = format(
      entry({
        newRecord: { ...component, updated_at: "2026-12-02" },
        oldRecord: { ...component, updated_at: "2026-12-01" },
        fields: ["updated_at"],
      })
    );

    expect(result).toEqual({ changeIcon: null, changeText: null });
  });
});

describe("formatFilesActivity()", () => {
  it("describes a new file by its title", () => {
    const result = formatFilesActivity(
      entry({ newRecord: { file_name: "Plans.pdf" } })
    );

    expect(sentence(result)).toBe("Added Plans.pdf as a new file");
  });

  it("describes a removed file", () => {
    const result = formatFilesActivity(
      entry({
        newRecord: { file_name: "Plans.pdf", is_deleted: true },
        oldRecord: { file_name: "Plans.pdf", is_deleted: false },
        fields: ["is_deleted"],
      })
    );

    expect(sentence(result)).toBe("Removed the file Plans.pdf");
  });

  it("names a renamed file by its old title and lists the changed fields", () => {
    const result = formatFilesActivity(
      entry({
        newRecord: {
          file_name: "Final plans.pdf",
          file_description: "Signed",
          updated_at: "2026-12-02",
        },
        oldRecord: {
          file_name: "Plans.pdf",
          file_description: "Draft",
          updated_at: "2026-12-01",
        },
        fields: ["file_name", "file_description"],
      })
    );

    expect(sentence(result)).toBe(
      "Edited the file Plans.pdf by updating the title, description"
    );
  });

  it("falls back to the new title when the old record is missing", () => {
    const result = formatFilesActivity(
      entry({
        newRecord: { file_name: "Plans.pdf", file_description: "Signed" },
        oldRecord: null,
        fields: ["file_description"],
      })
    );

    expect(sentence(result)).toMatch(/^Edited the file Plans\.pdf by updating/);
  });
});
