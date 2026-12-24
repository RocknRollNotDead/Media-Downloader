# Личный Telegram-бот

Присылаете ссылку, выбираете качество или MP3/M4A и получаете файл в чат.
Фрагмент: `ссылка 1:30-2:00`. Бот отвечает только пользователям из `TELEGRAM_ALLOWED_IDS`.

1. В Telegram напишите @BotFather, команда `/newbot`, скопируйте токен.
2. В корне проекта создайте файл `.env` (не коммитьте его):

       TELEGRAM_BOT_TOKEN=токен
       TELEGRAM_ALLOWED_IDS=

3. Добавьте в `docker-compose.yml`, внутрь `services`:

         bot:
           build: ./bot
           profiles: [bot]
           restart: unless-stopped
           depends_on: [backend]
           environment:
             TELEGRAM_BOT_TOKEN: ${TELEGRAM_BOT_TOKEN:-}
             TELEGRAM_ALLOWED_IDS: ${TELEGRAM_ALLOWED_IDS:-}
             TELEGRAM_PROXY: ${TELEGRAM_PROXY:-}

4. Запустите: `docker compose --profile bot up -d --build`
5. Напишите боту что-нибудь. Он промолчит, а в `docker compose logs bot` появится
   `Ignored user ID 123456`. Впишите это число в `TELEGRAM_ALLOWED_IDS`
   (несколько через запятую) и повторите команду из пункта 4.

Если Telegram доступен только через прокси, добавьте в `.env`:
`TELEGRAM_PROXY=http://адрес:порт` (только HTTP-прокси).

Бот отправляет файлы до 50 МБ: это ограничение обычного Bot API.
