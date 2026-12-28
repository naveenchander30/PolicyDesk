import { Suspense } from "react";
import { rosette } from "@policydesk/shared/rosette";
import { Brand } from "@/components/brand";
import { Loading } from "@/components/loading";
import { AuthForm } from "@/features/auth/auth-form";

// Eleven years of one health policy, all paid.
const drawing = rosette({ years: 11, ring: "paid", daysLate: 0 }, "Health", 600);

export default function LoginPage() {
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
      <Suspense fallback={<Loading />}>
        <AuthForm />
      </Suspense>
    </main>
  );
}
