import { memo, useMemo } from "react";
import { View } from "react-native";
import { G, Path, Svg, type GProps } from "react-native-svg";
import { LOGO_RINGS, rosette, type PolicyFacts, type Stroke } from "@policydesk/shared/rosette";
import { useProgress } from "@/lib/motion";
import { useColors } from "@/theme";

// Longer than any line of a drawing. One dash of this length slides into view, which draws all lines at the same
// speed: the short ones in the middle are finished first, so the years appear from the inside outwards.
const LONGEST_LINE = 800;

type Props = {
  facts: PolicyFacts;
  typeName: string;
  /** Width and height on screen. */
  size: number;
  /** Lets the lines draw themselves once, when the drawing appears because somebody opened it. */
  draws?: boolean;
  /** One colour for all lines, in place of the colours of the drawing. */
  ink?: string;
};

/** The drawing of one policy. It has no words of its own, so what it says always has to be written next to it. */
export const Rosette = memo(function Rosette({ facts, typeName, size, draws = false, ink }: Props) {
  const colors = useColors();
  const progress = useProgress(draws, 1000);
  const { years, ring, daysLate } = facts;

  const { viewBox, bands, outer } = useMemo(() => {
    const drawing = rosette({ years, ring, daysLate }, typeName, size);
    const path = (stroke: Stroke, i: number) => (
      <Path
        key={i}
        d={stroke.d}
        fill="none"
        stroke={ink ?? colors[stroke.color]}
        strokeWidth={stroke.width}
        {...(stroke.isDashed && { strokeDasharray: [2, 9] })}
      />
    );
    return {
      viewBox: drawing.viewBox,
      bands: drawing.strokes.filter(({ part }) => part === "band").map(path),
      outer: drawing.strokes.filter(({ part }) => part === "ring").map(path),
    };
  }, [years, ring, daysLate, typeName, size, ink, colors]);

  // The ring starts a little later, because it says how the policy stands now.
  const drawn = (part: number): GProps | null =>
    part < 1 ? { strokeDasharray: [LONGEST_LINE, LONGEST_LINE], strokeDashoffset: LONGEST_LINE * (1 - part) } : null;

  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={viewBox}>
        <G {...drawn(progress)}>{bands}</G>
        <G {...drawn(Math.max(0, (progress - 0.3) / 0.7))}>{outer}</G>
      </Svg>
    </View>
  );
});

/** An empty dotted ring, for places where there is no policy. The seed belongs to a policy, so it is left out. */
export function EmptyRing({ size }: { size: number }) {
  const colors = useColors();
  const { viewBox, strokes } = rosette({ years: 0, ring: "none", daysLate: 0 }, "Health", size);
  const { d, color, width } = strokes.find(({ part }) => part === "ring")!;
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={viewBox}>
        <Path d={d} fill="none" stroke={colors[color]} strokeWidth={width} strokeDasharray={[2, 9]} />
      </Svg>
    </View>
  );
}

export function LogoMark({ size, color }: { size: number; color: string }) {
  return (
    <View aria-hidden>
      <Svg width={size} height={size} viewBox="-100 -100 200 200">
        {LOGO_RINGS.map((d) => (
          <Path key={d} d={d} fill="none" stroke={color} strokeWidth={8} />
        ))}
      </Svg>
    </View>
  );
}
