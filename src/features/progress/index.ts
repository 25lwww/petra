import { registerFeature } from "../../app/featureRegistry";
import { renderProgressPanel } from "./ProgressPanel";
import { installProgressSettlement } from "./Settlement";
import { decayAffection } from "./ProgressStore";

export function registerProgressFeature(): void {
  registerFeature({
    id: "progress",
    panel: {
      id: "me",
      label: "信息",
      order: 3,
      render: renderProgressPanel,
    },
    init: () => {
      installProgressSettlement();
      // 启动时补一次自然衰减；之后每小时检查一次（同一天只结算一次）
      decayAffection();
      setInterval(() => decayAffection(), 60 * 60 * 1000);
    },
  });
}
