export interface InputState {
  x: number; // -1..1
  z: number; // -1..1
  action: boolean;
  actionJustPressed: boolean;
}

export class InputController {
  private keys = new Set<string>();
  private touchVec = { x: 0, z: 0 };
  private touchAction = false;
  private prevAction = false;
  public enabled = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          e.preventDefault();
        }
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchVec.x = 0;
      this.touchVec.z = 0;
      this.touchAction = false;
    });
  }

  public setTouchStick(x: number, z: number) {
    this.touchVec.x = Math.max(-1, Math.min(1, x));
    this.touchVec.z = Math.max(-1, Math.min(1, z));
  }

  public setTouchAction(pressed: boolean) {
    this.touchAction = pressed;
  }

  public sample(): InputState {
    if (!this.enabled) {
      this.prevAction = false;
      return { x: 0, z: 0, action: false, actionJustPressed: false };
    }

    let kx = 0;
    let kz = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kz += 1;

    let x = Math.abs(this.touchVec.x) > 0.05 ? this.touchVec.x : kx;
    let z = Math.abs(this.touchVec.z) > 0.05 ? this.touchVec.z : kz;

    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }

    const action =
      this.touchAction ||
      this.keys.has('Space') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyJ') ||
      this.keys.has('Enter');

    const actionJustPressed = action && !this.prevAction;
    this.prevAction = action;

    return { x, z, action, actionJustPressed };
  }
}
