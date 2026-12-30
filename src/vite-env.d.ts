/// <reference types="vite/client" />

interface HelvetiaPlatformBridge {
  isElectron: boolean;
  platform: string;
  notify?: (title: string, body: string) => Promise<boolean>;
}

declare global {
  const __APP_VERSION__: string;

  interface Window {
    helvetiaPlatform?: HelvetiaPlatformBridge;
  }
}

export {};
