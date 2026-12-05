export interface TimerInputEvent {
  kind: "toggle" | "start" | "stop";
  timestamp: number;
}

export type TimerInputListener = (event: TimerInputEvent) => void;

/**
 * Timestamps use the performance.now() clock. A V2 Bluetooth source (smart cube or smart timer) emits
 * "start" and "stop" with timestamps mapped to the same clock.
 */
// TODO: add a Bluetooth source (smart timer / smart cube via cubing/bluetooth or gan-web-bluetooth).
export interface TimerInputSource {
  subscribe(listener: TimerInputListener): () => void;
}

function isInteractiveTextTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement && target.matches("input, textarea, select")
  );
}

export class KeyboardInputSource implements TimerInputSource {
  subscribe(listener: TimerInputListener): () => void {
    const handleKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || isInteractiveTextTarget(event.target))
        return;
      // Cancelling both keydown and keyup also stops a focused button from being clicked.
      event.preventDefault();
      if (event.type === "keydown" && !event.repeat)
        listener({ kind: "toggle", timestamp: performance.now() });
    };
    window.addEventListener("keydown", handleKey);
    window.addEventListener("keyup", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("keyup", handleKey);
    };
  }
}

export class TouchInputSource implements TimerInputSource {
  private readonly element: HTMLElement;

  constructor(element: HTMLElement) {
    this.element = element;
  }

  subscribe(listener: TimerInputListener): () => void {
    const handlePointer = (event: PointerEvent) => {
      if (
        event.button !== 0 ||
        (event.target as Element).closest(
          "button, input, select, label, .splits, twisty-player",
        )
      )
        return;
      event.preventDefault();
      listener({ kind: "toggle", timestamp: performance.now() });
    };
    this.element.addEventListener("pointerdown", handlePointer);
    return () => this.element.removeEventListener("pointerdown", handlePointer);
  }
}
