export interface ElectronNotificationItem {
  id: number;
  slotId: string;
  title: string;
  body: string;
  at: string;
}

export interface ElectronAPI {
  platform: 'electron';
  db: {
    load(): Promise<Uint8Array | null>;
    save(data: Uint8Array): Promise<boolean>;
  };
  notify: {
    schedule(items: ElectronNotificationItem[]): Promise<void>;
    cancelAll(): Promise<void>;
    test(): Promise<void>;
  };
  autostart: {
    set(enabled: boolean): Promise<boolean>;
    get(): Promise<boolean>;
  };
  onNotificationClick(callback: () => void): () => void;
  onReminderFired(callback: (payload: { id: number; slotId: string }) => void): () => void;
  onTrayAddGlass(callback: () => void): () => void;
  onResume(callback: () => void): () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
