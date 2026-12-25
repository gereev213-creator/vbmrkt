interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      username?: string;
      first_name: string;
      last_name?: string;
      photo_url?: string;
    };
  };
  viewportHeight: number;
  viewportStableHeight: number;
  ready(): void;
  expand(): void;
  onEvent(eventType: "viewportChanged", eventHandler: () => void): void;
  offEvent(eventType: "viewportChanged", eventHandler: () => void): void;
}

interface Window {
  Telegram?: {
    WebApp?: TelegramWebApp;
  };
}

interface ImportMetaEnv {
  readonly VITE_TELEGRAM_API_URL?: string;
}
