import { registerFeature } from "../../app/featureRegistry";
import { configureAutoSave } from "../data/AutoSave";
import { renderSettingsPanel } from "./SettingsPanel";

export function registerSettingsFeature(): void {
  registerFeature({
    id: "settings",
    panel: {
      id: "settings",
      label: "设置",
      order: 9,
      render: renderSettingsPanel,
    },
    init: () => {
      configureAutoSave();
    },
  });
}
