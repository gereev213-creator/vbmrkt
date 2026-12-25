# Telegram Mini App and bot

The Telegram bot runs as a Cloudflare Worker on the free plan. The GitHub Pages frontend remains static and calls the Worker only from a Telegram Mini App, sending signed Telegram `initData` with notification events.

## Configure Cloudflare

1. Create a Cloudflare account and an API token with permission to edit Workers. Add it and your Cloudflare account ID to this repository under **Settings → Secrets and variables → Actions → Secrets** as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
2. Create a bot with [@BotFather](https://t.me/BotFather). Add its token as the GitHub Actions secret `TELEGRAM_BOT_TOKEN`. Create a random webhook secret using only letters, numbers, underscores, or hyphens, and add it as `TELEGRAM_WEBHOOK_SECRET`. Never put either value in source code or chat.
3. Run **Deploy Telegram Worker**. Cloudflare assigns a `https://vbmrkt-telegram-bot.<your-subdomain>.workers.dev` URL. Add it without a trailing slash as the GitHub Actions variable `VITE_TELEGRAM_API_URL`.
4. Run **Deploy Telegram Worker** again. The workflow stores the bot credentials as Cloudflare Worker secrets and registers the webhook, commands, and menu button. If the workflow ran before the secrets were added, it safely skips deployment; rerun it after adding them.
5. In **Settings → Pages**, select **GitHub Actions** as the source, then run **Deploy to GitHub Pages**.
6. Open the bot in Telegram and send `/start`.

The bot registers `/start`, `/app`, `/help`, and `/notifications`, shows an app launch button, and sets the Telegram chat menu button to open the Mini App. Notifications are sent for draft saves, publication, boosts, purchases, favorites, likes, comments, and withdrawal requests. Telegram delivery requires that the user has started the bot and opened the app through its button.

The current marketplace itself still keeps projects, purchases, comments, and profile state in the browser. Therefore notifications confirm actions made by the current Telegram user; notifying a project owner about a different user's purchase, comment, or like requires moving those marketplace actions and ownership data to a shared backend.
