import type { OrbitCamera } from "./camera";
export class Controller {
  enabled=true;
  private cleanup: AbortController | null = null;
  setup(camera: OrbitCamera): void {
    this.destroy();
    this.cleanup = new AbortController();
    const signal = this.cleanup.signal;
    const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
    let pointer: number | null = null;
    let previous = { x: 0, y: 0 };
    canvas.addEventListener(
      "pointerdown",
      (event) => {
        if (!this.enabled || event.button !== 0 || pointer !== null) return;
        pointer = event.pointerId;
        previous = { x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(pointer);
        canvas.focus();
      },
      { signal },
    );
    canvas.addEventListener(
      "pointermove",
      (event) => {
        if (!this.enabled || event.pointerId !== pointer) return;
        camera.orbit(
          -(event.clientX - previous.x) * 0.008,
          (event.clientY - previous.y) * 0.008,
        );
        previous = { x: event.clientX, y: event.clientY };
      },
      { signal },
    );
    const release = () => {
      pointer = null;
    };
    canvas.addEventListener("pointerup", release, { signal });
    canvas.addEventListener("pointercancel", release, { signal });
    canvas.addEventListener("lostpointercapture", release, { signal });
    canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        if(!this.enabled)return;
        camera.zoom(Math.max(-0.2, Math.min(0.2, event.deltaY * 0.001)));
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      "keydown",
      (event) => {
        if(!this.enabled)return;
        const keys: Record<string, () => void> = {
          ArrowLeft: () => camera.orbit(-0.1, 0),
          ArrowRight: () => camera.orbit(0.1, 0),
          ArrowUp: () => camera.orbit(0, 0.1),
          ArrowDown: () => camera.orbit(0, -0.1),
          Equal: () => camera.zoom(-0.1),
          Minus: () => camera.zoom(0.1),
          KeyR: () => camera.preset("iso"),
        };
        if (keys[event.code]) {
          event.preventDefault();
          keys[event.code]();
        }
      },
      { signal },
    );
  }
  destroy(): void {
    this.cleanup?.abort();
    this.cleanup = null;
  }
}
