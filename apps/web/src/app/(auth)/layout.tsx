import { rosette } from "@policydesk/shared/rosette";
import { Brand } from "@/components/brand";

// Eleven years of one health policy, all paid.
const drawing = rosette({ years: 11, ring: "paid", daysLate: 0 }, "Health", 600);

/** The pages for agents who are not signed in: the drawing on one side, one form on the other. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-page">
      <div className="auth-stage stage">
        <p className="brand">
          <Brand />
        </p>
        <svg viewBox={drawing.viewBox} aria-hidden="true">
          {drawing.strokes.map((stroke, i) => (
            <path
              key={i}
              className="draws"
              d={stroke.d}
              strokeWidth={stroke.width}
              pathLength={1}
              style={{ animationDelay: `${i * 18}ms` }}
            />
          ))}
        </svg>
      </div>
      {children}
    </main>
  );
}
