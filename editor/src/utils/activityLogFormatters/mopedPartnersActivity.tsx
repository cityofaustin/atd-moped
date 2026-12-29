import GroupOutlined from "@mui/icons-material/GroupOutlined";
import {
  type ActivityLogEntry,
  type LookupDataType,
} from "src/utils/activityLogHelpers";

export const formatPartnersActivity = (
  change: ActivityLogEntry,
  entityList: LookupDataType["entityList"]
) => {
  const changeIcon = <GroupOutlined />;
  const newIsDeleted = change.record_data.event.data.new.is_deleted;

  // Adding a new partner
  if (change.description.length === 0) {
    return {
      changeIcon,
      changeText: [
        { text: "Added project partner ", style: null },
        {
          text: entityList[
            change.record_data.event.data.new.entity_id as number
          ],
          style: "boldText",
        },
      ],
    };
  } else {
    const description = change?.description?.[0];
    const changedFields = description?.fields;

    // If the changed field is is_deleted, then the partner was removed
    if (changedFields.includes("is_deleted") && newIsDeleted === true) {
      return {
        changeIcon,
        changeText: [
          { text: "Removed project partner ", style: null },
          {
            text: entityList[
              change.record_data.event.data.new.entity_id as number
            ],
            style: "boldText",
          },
        ],
      };
    }

    // Otherwise, the partner was changed. For example, the partner's name was changed.
    return {
      changeIcon,
      changeText: [
        { text: "Changed project partner ", style: null },
        {
          text: entityList[
            change.record_data.event.data.new.entity_id as number
          ],
          style: "boldText",
        },
      ],
    };
  }
};
