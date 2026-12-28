/** 立直麻将小游戏注册入口 */
import { registerMiniGame } from "../host";
import { centerGameWindow } from "../window";
import { mountRiichi } from "./view";

export function registerRiichiGame(): void {
  registerMiniGame({
    id: "riichi",
    name: "立直麻将（双人）",
    emoji: "🀄",
    desc: "和桌宠一对一立直麻将：碰、杠、立直、宝牌、番数算点，桌宠会实时反应",
    mount: (ctx) => {
      let closed = false;
      let restore: (() => void) | null = null;
      void centerGameWindow().then((fn) => {
        if (closed) fn();
        else restore = fn;
      });
      const instance = mountRiichi(ctx);
      return {
        unmount: () => {
          closed = true;
          restore?.();
          instance.unmount?.();
        },
      };
    },
  });
}
