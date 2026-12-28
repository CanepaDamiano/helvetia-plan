/// <reference types="vite/client" />

interface HelvetiaPlatformBridge {
  isElectron: boolean;
  platform: string;
  notify?: (title: string, body: string) => Promise<boolean>;
}

declare global {
  interface Window {
    helvetiaPlatform?: HelvetiaPlatformBridge;
  }
}

export {};
