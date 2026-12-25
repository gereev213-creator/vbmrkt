# Telegram Mini App and bot

The bot is a separate Render web service. The GitHub Pages frontend remains static; it calls the bot service only from a Telegram Mini App and sends signed Telegram `initData` with notification events.

## Configure the bot

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token. Do not commit the token or put it in frontend variables.
2. In Render, create a **Blueprint** for this repository and branch `main`. The root `render.yaml` defines the bot service. Add the BotFather token as `TELEGRAM_BOT_TOKEN`; Render generates `TELEGRAM_WEBHOOK_SECRET`.
3. After the service is deployed, copy its `https://...onrender.com` URL.
4. In the repository's **Settings → Secrets and variables → Actions → Variables**, create `VITE_TELEGRAM_API_URL` with that service URL (no trailing slash). Rerun the **Deploy to GitHub Pages** workflow to rebuild the Mini App with the API URL.
5. In **Settings → Pages**, select **GitHub Actions** as the source if it is not already selected. Run the Pages workflow. Open the bot in Telegram and send `/start`.

The bot registers `/start`, `/app`, `/help`, and `/notifications`, shows an app launch button, and sets the Telegram chat menu button to open the Mini App. Notifications are sent for draft saves, publication, boosts, purchases, favorites, likes, comments, and withdrawal requests. Telegram delivery requires that the user has started the bot and opened the app through its button.

The Blueprint uses Render's free web-service plan, which can sleep when idle; the first notification after inactivity may be delayed. Use an always-on plan for reliable immediate delivery.

The current marketplace itself still keeps projects, purchases, comments, and profile state in the browser. Therefore notifications confirm actions made by the current Telegram user; notifying a project owner about a different user's purchase, comment, or like requires moving those marketplace actions and ownership data to a shared backend.
