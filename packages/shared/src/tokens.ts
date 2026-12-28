/** The colours of both apps. The dark set is tuned on its own and is not the light one turned around. */
export type Colors = {
  /** The page, and what is written on it. */
  ground: string;
  text: string;
  dim: string;
  /** A second paper, for the panel next to a list and for the row that is chosen. */
  panel: string;
  rule: string;
  /** The dark band at the top of a screen, which is dark in both themes. */
  stage: string;
  stageText: string;
  stageDim: string;
  stageLate: string;
  /** Late, as a line and as words. Words need more contrast than lines, so on paper they are a little darker. */
  late: string;
  lateText: string;
  /** The one loud colour, only for a payment that was just marked as paid. It always carries dark text. */
  paid: string;
  onPaid: string;
  /** Lines of a drawing, one colour per kind of insurance. */
  motor: string;
  health: string;
  life: string;
  pine: string;
  plum: string;
  umber: string;
  slate: string;
};

export const LIGHT: Colors = {
  ground: "#f1eee7",
  text: "#131114",
  dim: "#5d5860",
  panel: "#e6e2d8",
  rule: "#d5d0c6",
  stage: "#131114",
  stageText: "#f1eee7",
  stageDim: "#a7a1a8",
  stageLate: "#ff7a3d",
  late: "#d9480f",
  lateText: "#b63a08",
  paid: "#cfe04b",
  onPaid: "#131114",
  motor: "#1b6fa0",
  health: "#6d52b0",
  life: "#6c7614",
  pine: "#1d7058",
  plum: "#a0356f",
  umber: "#7d5a2b",
  slate: "#4d5f86"
};

export const DARK: Colors = {
  ground: "#1a171b",
  text: "#f1eee7",
  dim: "#a7a1a8",
  panel: "#242025",
  rule: "#3b363d",
  stage: "#0c0a0d",
  stageText: "#f1eee7",
  stageDim: "#a7a1a8",
  stageLate: "#ff7a3d",
  late: "#ff7a3d",
  lateText: "#ff7a3d",
  paid: "#cfe04b",
  onPaid: "#131114",
  motor: "#63b1dc",
  health: "#ae94ee",
  life: "#b4c04c",
  pine: "#5cc0a0",
  plum: "#ea86b6",
  umber: "#cfa568",
  slate: "#9aabd6"
};
