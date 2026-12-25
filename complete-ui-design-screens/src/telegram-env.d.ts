interface TelegramWebApp {
  initData: string;
  ready(): void;
  expand(): void;
}

interface Window {
  Telegram?: {
    WebApp?: TelegramWebApp;
  };
}

interface ImportMetaEnv {
  readonly VITE_TELEGRAM_API_URL?: string;
}
