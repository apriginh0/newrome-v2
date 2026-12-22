export interface DesktopServerConfig {
  baseUrl: string;
  token: string;
  storageBackend: string;
  storageSecure: boolean;
  storageWarning: string | null;
}

export interface NewRomeDesktopBridge {
  platform: string;
  getServerConfig: () => Promise<DesktopServerConfig>;
  getTrayStatus: () => Promise<{ available: boolean; minimizeToTray: boolean }>;
}

declare global {
  interface Window {
    newromeDesktop?: NewRomeDesktopBridge;
  }
}

export {};
