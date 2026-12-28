import { Loading } from "@/components/loading";

/** As tall as the real thing, so that nothing jumps when the figures arrive. */
export default function LoadingToday() {
  return (
    <div className="today">
      <div className="stage today-stage is-loading">
        <Loading />
      </div>
    </div>
  );
}
