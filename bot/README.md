# Личный Telegram-бот для скачивания видео

Отправляете боту ссылку и получаете видео или звук прямо в чат. Бот слушается только вас.

## Что понадобится

- Компьютер, который включён, пока вы пользуетесь ботом.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/): установите и запустите.
- Telegram.

## Установка

**1. Скачайте проект.** На странице проекта на GitHub: Code → Download ZIP. Распакуйте архив.

**2. Создайте бота.** В Telegram найдите `@BotFather`, отправьте `/newbot`, придумайте имя.
Он пришлёт **токен** (длинную строку). Никому его не показывайте.

**3. Откройте терминал в папке проекта.** Windows: откройте папку в Проводнике,
напишите `powershell` в адресной строке и нажмите Enter.

**4. Создайте файл настроек.** Выполните `notepad .env` (Linux: `nano .env`), согласитесь
создать файл, впишите две строки и сохраните:

    TELEGRAM_BOT_TOKEN=ваш_токен
    TELEGRAM_ALLOWED_IDS=

**5. Запустите** (первый раз это занимает несколько минут):

    docker compose -f docker-compose.bot.yml up -d --build

**6. Разрешите себе доступ.** Напишите своему боту любое сообщение, он промолчит. Выполните

    docker compose -f docker-compose.bot.yml logs bot

Найдите строку `Ignored user ID 123456789`. Это ваш номер. Впишите его в `.env` после
`TELEGRAM_ALLOWED_IDS=` (несколько людей через запятую) и повторите команду из пункта 5.

Готово: пришлите боту ссылку. Чтобы вырезать кусок, добавьте время: `ссылка 1:30-2:00`.

## Большие файлы (до 2000 МБ)

Обычно бот может отправить не больше 50 МБ. Чтобы поднять лимит, на вашем компьютере
запускается собственный сервер Telegram Bot API. Используется неофициальный образ
`aiogram/telegram-bot-api`: ему доверяется токен вашего бота.

**1. Получите ключи.** Войдите на https://my.telegram.org (код придёт в Telegram),
откройте **API development tools**, создайте приложение (название любое).
Скопируйте `api_id` и `api_hash`. Если сайт пишет `Too many attempts`, подождите сутки.

**2. Отключите бота от обычного сервера Telegram.** Подставьте свой токен (слово `bot`
перед ним остаётся). В Linux вместо `curl.exe` пишите `curl`:

    docker compose -f docker-compose.bot.yml stop bot
    curl.exe "https://api.telegram.org/botВАШ_ТОКЕН/logOut"

Нужен ответ `"ok":true`.

**3. Добавьте в `.env`:**

    COMPOSE_PROFILES=big
    TELEGRAM_API_ID=ваш_api_id
    TELEGRAM_API_HASH=ваш_api_hash
    TELEGRAM_API_URL=http://telegram-api:8081
    MAX_FILE_MB=2000

**4. Запустите снова:**

    docker compose -f docker-compose.bot.yml up -d --build

Этому серверу нужен прямой доступ к Telegram. Если Telegram у вас заблокирован,
включите VPN для всей системы.

## Если нужен VPN или прокси

Только для HTTP-прокси. Добавьте в `.env` (порт замените на свой) и повторите запуск:

    BACKEND_PROXY=http://host.docker.internal:10809
    TELEGRAM_PROXY=http://host.docker.internal:10809

Первая строка нужна для скачивания с сайтов, вторая для связи с Telegram.

## Управление и проблемы

- Остановить: `docker compose -f docker-compose.bot.yml down`
- Обновить: замените файлы проекта (свой `.env` сохраните) и повторите запуск.
- Бот молчит: посмотрите `docker compose -f docker-compose.bot.yml logs bot`.
- `HTTP 409` в логах: где-то запущена вторая копия бота с тем же токеном, остановите её.
- Не коммитьте файл `.env` и никому его не отправляйте.
