import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import PauseCircleOutlineOutlinedIcon from "@mui/icons-material/PauseCircleOutlineOutlined";
import RemoveCircleOutlineOutlinedIcon from "@mui/icons-material/RemoveCircleOutlineOutlined";
import PlayCircleOutlineOutlinedIcon from "@mui/icons-material/PlayCircleOutlineOutlined";
import CheckCircleOutlineOutlinedIcon from "@mui/icons-material/CheckCircleOutlineOutlined";
import { type SvgIconComponent } from "@mui/icons-material";
import HelpOutlineOutlinedIcon from "@mui/icons-material/HelpOutlineOutlined";

import theme, { phaseChipColors, phaseMapColors } from "src/theme";

export const defaultIcon = HelpOutlineOutlinedIcon;
export const defaultLabel = "Unknown";

/**
 * Font colors
 */
const primary = theme.palette.text.primary;
/**
 * Main style configuration per phase name, containing chip text, chip background, map color, and icon.
 */
export const styleMapping: Record<
  string,
  {
    color: string;
    background: string;
    mapColor: string;
    icon: SvgIconComponent;
  }
> = {
  planned: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  preliminary_engineering: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  scoping: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  preliminary_design: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  design: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  pre_construction: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  bid_award_execution: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  construction_ready: {
    color: primary,
    background: phaseChipColors.success,
    mapColor: phaseMapColors.success,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  construction: {
    color: primary,
    background: phaseChipColors.warning,
    mapColor: phaseMapColors.warning,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  post_construction: {
    color: primary,
    background: phaseChipColors.info,
    mapColor: phaseMapColors.info,
    icon: PlayCircleOutlineOutlinedIcon,
  },
  potential: {
    color: primary,
    background: phaseChipColors.potentialAndOnHold,
    mapColor: phaseMapColors.potentialAndOnHold,
    icon: RemoveCircleOutlineOutlinedIcon,
  },
  canceled: {
    color: primary,
    background: phaseChipColors.error,
    mapColor: phaseMapColors.error,
    icon: CancelOutlinedIcon,
  },
  on_hold: {
    color: primary,
    background: phaseChipColors.potentialAndOnHold,
    mapColor: phaseMapColors.potentialAndOnHold,
    icon: PauseCircleOutlineOutlinedIcon,
  },
  complete: {
    color: primary,
    background: phaseChipColors.info,
    mapColor: phaseMapColors.info,
    icon: CheckCircleOutlineOutlinedIcon,
  },
  default: {
    color: primary,
    background: phaseChipColors.default,
    mapColor: phaseMapColors.default,
    icon: defaultIcon,
  },
};
