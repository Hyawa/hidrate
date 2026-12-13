import { Menu, Tray, nativeImage } from 'electron';
import type { BrowserWindow, NativeImage } from 'electron';

export interface CreateTrayOptions {
  getWindow: () => BrowserWindow | null;
  /** Chamado ao clicar em "Bebi um copo de água" (após mostrar a janela). */
  onAddGlass?: () => void;
  /** Chamado ao clicar em "Sair". */
  onQuit: () => void;
  /** Mostra/foca a janela; padrão: usa `getWindow()`. */
  showWindow?: () => void;
}

/**
 * Ícone do tray gerado em código (sem asset externo): círculo azul com
 * gota branca sobre buffer BGRA 32x32, via `nativeImage.createFromBitmap`.
 */
export function createTrayIcon(): NativeImage {
  const size = 32;
  const buffer = Buffer.alloc(size * size * 4, 0);

  const setPixel = (
    x: number,
    y: number,
    r: number,
    g: number,
    b: number,
    a: number,
  ): void => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const offset = (y * size + x) * 4;
    buffer[offset] = b;
    buffer[offset + 1] = g;
    buffer[offset + 2] = r;
    buffer[offset + 3] = a;
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cx = x + 0.5;
      const cy = y + 0.5;

      // Círculo azul (centro 16,16, raio 15).
      const dxCircle = cx - 16;
      const dyCircle = cy - 16;
      const distCircle = Math.sqrt(dxCircle * dxCircle + dyCircle * dyCircle);
      if (distCircle > 15) continue;

      if (distCircle > 13.5) {
        setPixel(x, y, 2, 132, 199, 255);
      } else {
        setPixel(x, y, 14, 165, 233, 255);
      }

      // Gota branca: ponta em (16, ~6) e bulbo centrado em (16, 18.5).
      const bulbDx = cx - 16;
      const bulbDy = cy - 18.5;
      const inBulb = bulbDx * bulbDx + bulbDy * bulbDy <= 7.5 * 7.5;

      let inTip = false;
      if (cy >= 5.5 && cy <= 18.5) {
        const halfWidth = ((cy - 5.5) / 13) * 7;
        inTip = Math.abs(bulbDx) <= halfWidth;
      }

      if (inBulb || inTip) {
        setPixel(x, y, 255, 255, 255, 255);
      }
    }
  }

  return nativeImage.createFromBitmap(buffer, { width: size, height: size });
}

export function createTray(options: CreateTrayOptions): Tray {
  const showWindow = (): void => {
    if (options.showWindow) {
      options.showWindow();
      return;
    }
    const win = options.getWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  };

  const tray = new Tray(createTrayIcon());
  tray.setToolTip('Hidrate');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Abrir Hidrate',
      click: () => {
        showWindow();
      },
    },
    {
      label: 'Bebi um copo de água',
      click: () => {
        showWindow();
        if (options.onAddGlass) options.onAddGlass();
      },
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => {
        options.onQuit();
      },
    },
  ]);
  tray.setContextMenu(menu);

  tray.on('click', () => {
    const win = options.getWindow();
    if (!win || win.isDestroyed()) {
      showWindow();
      return;
    }
    if (win.isVisible() && win.isFocused()) {
      win.hide();
    } else {
      showWindow();
    }
  });

  tray.on('double-click', () => {
    showWindow();
  });

  return tray;
}
