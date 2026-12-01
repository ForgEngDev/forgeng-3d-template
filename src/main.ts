import ForgEng from "forgeng";
import { DOM_UI_SHELL_PROVIDER_DESCRIPTOR } from "@forgeng/ui-dom";
import { GameScene } from "./scene/gameScene";

async function boot(): Promise<void> {
  try {
    if(new URLSearchParams(location.search).has('profile')&&typeof GPUDevice!=='undefined'){
      const create=GPUDevice.prototype.createShaderModule;
      GPUDevice.prototype.createShaderModule=function(descriptor){
        const module=create.call(this,descriptor);
        void module.getCompilationInfo().then(info=>{for(const message of info.messages)if(message.type==='error')console.error('Shader compilation:',message.message,'line',message.lineNum);});
        return module;
      };
    }
    const game = await ForgEng.create({
      canvas: { target: "#game", layout: "container" },
      size: { autoResize: false },
      providers: { ui: DOM_UI_SHELL_PROVIDER_DESCRIPTOR },
      render: { startupRenderProfile: "Balanced", backgroundColor: "#111c25" },
      scenes: [GameScene],
      boot: { scene: "main" },
    });
    const viewport = document.querySelector<HTMLElement>("#viewport")!;
    // Resize through the engine so render targets are updated before the canvas
    // dimensions change (the pinned game's resize helper reverses that order).
    const observer = new ResizeObserver(() => {
      game.engine.resize(
        Math.max(1, viewport.clientWidth),
        Math.max(1, viewport.clientHeight),
      );
    });
    observer.observe(viewport);
    import.meta.hot?.dispose(() => {
      observer.disconnect();
      void game.destroy();
    });
    document.querySelector("#loading")?.remove();
  } catch (error) {
    console.error("ForgeNG startup failed", error);
    const status = document.querySelector<HTMLElement>("#loading")!;
    status.setAttribute("role", "alert");
    status.classList.add("error");
    status.textContent =
      "The scene could not start. Use a WebGPU-compatible browser with GPU acceleration enabled. " +
      (error instanceof Error ? error.message : String(error));
  }
}
void boot();
