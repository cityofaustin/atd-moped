import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import PauseCircleOutlineOutlinedIcon from "@mui/icons-material/PauseCircleOutlineOutlined";
import RemoveCircleOutlineOutlinedIcon from "@mui/icons-material/RemoveCircleOutlineOutlined";
import PlayCircleOutlineOutlinedIcon from "@mui/icons-material/PlayCircleOutlineOutlined";
import CheckCircleOutlineOutlinedIcon from "@mui/icons-material/CheckCircleOutlineOutlined";
import { type SvgIconComponent } from "@mui/icons-material";
import HelpOutlineOutlinedIcon from "@mui/icons-material/HelpOutlineOutlined";

import theme, { phaseColors } from "src/theme";

export const defaultIcon = HelpOutlineOutlinedIcon;
export const defaultLabel = "Unknown";

/**
 * Font colors
 */
const primary = theme.palette.text.primary;
const white = theme.palette.background.paper;

/**
 * Main style configuration per phase name, containing font `color`, chip `background` color and the icon.
 */
export const styleMapping: Record<
  string,
  { color: string; background: string; icon: SvgIconComponent }
> = {
  planned: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  preliminary_engineering: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  scoping: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  preliminary_design: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  design: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  pre_construction: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  bid_award_execution: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  construction_ready: {
    color: primary,
    background: phaseColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  construction: {
    color: primary,
    background: phaseColors.warning,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  post_construction: {
    color: primary,
    background: phaseColors.info,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  potential: {
    color: primary,
    background: phaseColors.potentialAndOnHold,
    icon: RemoveCircleOutlineOutlinedIcon,
  },
  canceled: {
    color: white,
    background: phaseColors.error,
    icon: CancelOutlinedIcon,
  },
  on_hold: {
    color: primary,
    background: phaseColors.potentialAndOnHold,
    icon: PauseCircleOutlineOutlinedIcon,
  },
  complete: {
    color: primary,
    background: phaseColors.info,
    icon: CheckCircleOutlineOutlinedIcon,
  },
  default: {
    color: primary,
    background: phaseColors.default,
    icon: defaultIcon,
  },
};
