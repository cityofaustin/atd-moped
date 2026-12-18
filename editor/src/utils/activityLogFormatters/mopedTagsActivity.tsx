import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import {
  type ActivityLogEntry,
  type LookupDataType,
} from "../activityLogHelpers";

export const formatTagsActivity = (
  change: ActivityLogEntry,
  tagList: LookupDataType["tagList"]
) => {
  const changeIcon = <LocalOfferOutlinedIcon />;

  // Adding a new tag
  if (change.description.length === 0) {
    return {
      changeIcon,
      changeText: [
        { text: "Project tagged with ", style: null },
        {
          text: tagList[change.record_data.event.data.new.tag_id as number],
          style: "boldText",
        },
      ],
    };
  } else {
    // Soft deleting a tag is the only update a user can do (is_deleted is set to true)
    return {
      changeIcon,
      changeText: [
        { text: "Project tag removed  ", style: null },
        {
          text: tagList[change.record_data.event.data.new.tag_id as number],
          style: "boldText",
        },
      ],
    };
  }
};
