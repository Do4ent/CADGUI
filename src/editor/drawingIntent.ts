// Let the browser share an in-flight dynamic import with React.lazy. No editor
// mounts, document mutations or queued commands originate from this path.
export function drawingIntent(load: () => Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let requested = false;
  let pointer = false;
  let keyboard = false;

  function update() {
    if (!pointer && !keyboard) {
      clearTimeout(timer);
      timer = undefined;
    } else if (!requested && timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined;
        const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
        if (document.hidden || connection?.saveData) return;
        requested = true;
        // Only explicit activation should display a load error.
        void load().catch(() => { requested = false; });
      }, 150);
    }
  }

  function cancel() {
    keyboard = pointer = false;
    update();
  }

  return {
    cancel,
    events: {
      onPointerEnter(event: {pointerType: string; buttons: number}) {
        pointer = event.pointerType === 'mouse' && event.buttons === 0;
        update();
      },
      onPointerLeave() { pointer = false; update(); },
      onPointerCancel() { pointer = false; update(); },
      onFocus(event: {currentTarget: HTMLButtonElement}) {
        keyboard = event.currentTarget.matches(':focus-visible');
        update();
      },
      onBlur() { keyboard = false; update(); },
    },
  };
}
