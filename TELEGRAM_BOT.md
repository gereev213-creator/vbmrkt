# Telegram Mini App and bot

The Telegram bot runs as a Cloudflare Worker on the free plan. The GitHub Pages frontend remains static and calls the Worker only from a Telegram Mini App, sending signed Telegram `initData` with notification events.

## Configure Cloudflare

1. Create a Cloudflare API token with **Workers Scripts: Edit** and **D1: Edit** permissions. Add it and your Cloudflare account ID to this repository under **Settings → Secrets and variables → Actions → Secrets** as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Create a D1 database named `vbmrkt-marketplace` in Cloudflare before running the deployment workflow; the workflow applies its migrations and deploys the Worker.
2. Create a bot with [@BotFather](https://t.me/BotFather). Add its token as the GitHub Actions secret `TELEGRAM_BOT_TOKEN`. Create a random webhook secret using only letters, numbers, underscores, or hyphens, and add it as `TELEGRAM_WEBHOOK_SECRET`. Never put either value in source code or chat.
3. Run **Deploy Telegram Worker**. The workflow deploys the Worker, stores the bot credentials as Cloudflare Worker secrets, and registers the webhook, commands, and menu button. If it ran before the secrets were added, it safely skips deployment; rerun it after adding them.
4. In **Settings → Pages**, select **GitHub Actions** as the source, then run **Deploy to GitHub Pages**. The known Worker URL is configured in the workflow; no separate GitHub variable is required.
5. Open the bot in Telegram and send `/start`.

The bot registers `/start`, `/app`, `/help`, and `/notifications`, shows an app launch button, and sets the Telegram chat menu button to open the Mini App. Notifications are sent for draft saves, publication, boosts, purchases, favorites, likes, comments, and withdrawal requests. Telegram delivery requires that the user has started the bot and opened the app through its button.

Projects, comments, likes, and favorites are stored in Cloudflare D1 and shared between Telegram users. The profile uses the signed Telegram Mini App identity. Project authors receive Telegram alerts for new comments and likes if they have started the bot. Drafts remain on the device where they were created.

Purchases, real payments, boosts, sales balances, and withdrawals are intentionally unavailable until a payment provider is connected. The app does not create fake purchases, boosts, or balances.
