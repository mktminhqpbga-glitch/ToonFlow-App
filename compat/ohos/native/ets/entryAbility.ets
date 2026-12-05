import UIAbility from "@ohos.app.ability.UIAbility";
import window from "@ohos.window";
import runtime from "libtoonflowRuntime.so";

export default class entryAbility extends UIAbility {
  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent("pages/index").catch((error: Error) => console.error(`Không thể tải Toonflow: ${error.message}`));
    windowStage.getMainWindow().then((mainWindow: window.Window) => {
      mainWindow.setPreferredOrientation(window.Orientation.AUTO_ROTATION_LANDSCAPE)
        .catch((error: Error) => console.error(`Không thể đặt chế độ ngang: ${error.message}`));
      mainWindow.setWindowLayoutFullScreen(true)
        .catch((error: Error) => console.error(`Không thể đặt chế độ toàn màn hình: ${error.message}`));
      mainWindow.setWindowSystemBarEnable([])
        .catch((error: Error) => console.error(`Không thể ẩn thanh hệ thống: ${error.message}`));
    }).catch((error: Error) => console.error(`Không thể lấy cửa sổ ứng dụng: ${error.message}`));
  }

  onDestroy(): void {
    // ACT: 本地服务随 Ability 运行；需要后台长任务时再接入鸿蒙后台任务机制。
    runtime.stop();
  }
}
