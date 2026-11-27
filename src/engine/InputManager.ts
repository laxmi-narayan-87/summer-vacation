export interface DragVector {
  active: boolean;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  deltaX: number;
  deltaY: number;
  totalDistance: number;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly keysDown = new Set<string>();
  private readonly keysPressed = new Set<string>();

  public pointerNormX = 0;
  public pointerNormY = 0;
  public lookDeltaX = 0;
  public lookDeltaY = 0;

  public drag: DragVector = {
    active: false,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
    deltaX: 0,
    deltaY: 0,
    totalDistance: 0
  };

  public releasedDrag: DragVector | null = null;
  private touchJumpQueued = false;
  private activePointerId: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  public isDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  public consumePress(code: string): boolean {
    if (this.keysPressed.has(code)) {
      this.keysPressed.delete(code);
      return true;
    }
    return false;
  }

  public triggerVirtualJump(): void {
    this.touchJumpQueued = true;
  }

  public consumeJump(): boolean {
    if (this.touchJumpQueued) {
      this.touchJumpQueued = false;
      return true;
    }
    return this.consumePress('Space');
  }

  /**
   * Normalized movement vector in camera space:
   * x = strafe (-1 left .. +1 right), z = forward (-1 back .. +1 forward)
   */
  public getMovementAxes(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) z += 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) z -= 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;

    // Virtual joystick fallback when dragging significantly vertically on canvas
    if (x === 0 && z === 0 && this.drag.active && this.drag.totalDistance > 18) {
      const dy = (this.drag.startY - this.drag.currentY) / 70;
      const dx = (this.drag.currentX - this.drag.startX) / 90;
      z = Math.max(-1, Math.min(1, dy));
      x = Math.max(-0.85, Math.min(0.85, dx));
    }

    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  public endFrame(): void {
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.drag.deltaX = 0;
    this.drag.deltaY = 0;
    this.releasedDrag = null;
    this.keysPressed.clear();
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) {
      e.preventDefault();
    }
    if (!this.keysDown.has(e.code)) {
      this.keysPressed.add(e.code);
    }
    this.keysDown.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.drag.active = false;
    this.activePointerId = null;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.activePointerId = e.pointerId;
    this.drag = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      deltaX: 0,
      deltaY: 0,
      totalDistance: 0
    };
    this.updateNormalizedPointer(e.clientX, e.clientY);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    this.updateNormalizedPointer(e.clientX, e.clientY);
    if (!this.drag.active || e.pointerId !== this.activePointerId) return;

    const dx = e.clientX - this.drag.currentX;
    const dy = e.clientY - this.drag.currentY;
    this.drag.currentX = e.clientX;
    this.drag.currentY = e.clientY;
    this.drag.deltaX += dx;
    this.drag.deltaY += dy;
    this.drag.totalDistance += Math.hypot(dx, dy);
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.drag.active || e.pointerId !== this.activePointerId) return;
    this.releasedDrag = { ...this.drag, active: false };
    this.drag.active = false;
    this.activePointerId = null;
  };

  private updateNormalizedPointer(clientX: number, clientY: number): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.pointerNormX = (clientX / w) * 2 - 1;
    this.pointerNormY = -(clientY / h) * 2 + 1;
  }
}
