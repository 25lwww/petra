import { registerFeature } from "../../app/featureRegistry";
import { renderShopPanel } from "./ShopPanel";
import { seedDefaultShopItems } from "./ShopStore";

export function registerShopFeature(): void {
  registerFeature({
    id: "shop",
    panel: {
      id: "shop",
      label: "商店",
      order: 2,
      render: renderShopPanel,
    },
    init: () => {
      seedDefaultShopItems();
    },
  });
}
