import { beforeEach, describe, expect, it, vi } from 'vitest';

const { app, ipcMain, powerMonitor } = vi.hoisted(() => ({
  app: {
    setLoginItemSettings: vi.fn(),
    getLoginItemSettings: vi.fn(() => ({ openAtLogin: false })),
    getPath: vi.fn(() => '.'),
  },
  ipcMain: { handle: vi.fn() },
  powerMonitor: { on: vi.fn() },
}));

vi.mock('electron', () => ({
  app,
  ipcMain,
  powerMonitor,
  Notification: vi.fn(),
}));

import { registerIpcHandlers } from './ipc';

describe('autostart IPC', () => {
  beforeEach(() => {
    ipcMain.handle.mockClear();
    app.setLoginItemSettings.mockClear();
  });

  it('returns success when autostart is disabled', async () => {
    registerIpcHandlers({ getWindow: () => null, showWindow: vi.fn() });
    const handler = ipcMain.handle.mock.calls.find(([channel]) => channel === 'autostart:set')?.[1];

    expect(handler).toBeTypeOf('function');
    await expect(handler?.({}, false)).resolves.toBe(true);
    expect(app.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: false });
  });
});
