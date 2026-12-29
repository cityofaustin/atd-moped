import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import {
  type ActivityLogEntry,
  type LookupDataType,
} from "src/utils/activityLogHelpers";

export const formatPersonnelActivity = (
  change: ActivityLogEntry,
  userList: LookupDataType["userList"]
) => {
  const changeIcon = <PeopleOutlinedIcon />;

  const changeData = change.record_data.event.data;
  const newIsDeleted = changeData.new.is_deleted;

  // Adding a new person to project team
  if (change.description.length === 0) {
    return {
      changeIcon,
      changeText: [
        { text: "Added ", style: null },
        { text: userList[changeData.new.user_id as number], style: "boldText" },
        { text: " to the team", style: null },
      ],
    };
  }

  if (change.description[0].fields.includes("user_id")) {
    const changedUser = changeData.old?.user_id
      ? userList[changeData.old?.user_id as number]
      : "Unknown";
    return {
      changeIcon,
      changeText: [
        { text: "Replaced team member " },
        { text: changedUser, style: "boldText" },
        { text: " with ", style: null },
        { text: userList[changeData.new.user_id as number], style: "boldText" },
      ],
    };
  }

  // remove a person from the team
  if (
    change.description[0].fields.includes("is_deleted") &&
    newIsDeleted === true
  ) {
    const removedUser = changeData.old?.user_id
      ? userList[changeData.old?.user_id as number]
      : "Unknown";
    return {
      changeIcon,
      changeText: [
        { text: "Removed ", style: null },
        {
          text: removedUser,
          style: "boldText",
        },
        { text: " from the team", style: null },
      ],
    };
  }

  // update the notes field
  if (change.description[0].fields.includes("notes")) {
    return {
      changeIcon,
      changeText: [
        { text: "Updated team member notes for " },
        { text: userList[changeData.new.user_id as number], style: "boldText" },
      ],
    };
    // the only other change that would be reflected here is adding or removing roles
  } else {
    return {
      changeIcon,
      changeText: [
        { text: "Updated personnel role for " },
        { text: userList[changeData.new.user_id as number], style: "boldText" },
      ],
    };
  }
};
