# Media Downloader

Скачивает видео и звук с YouTube, Instagram, X, VK и других сайтов: через сайт и Telegram-бота.
Основан на [Scrappyz/Media-Downloader](https://github.com/Scrappyz/Media-Downloader).

Нужны Git и [Docker Desktop](https://www.docker.com/products/docker-desktop/).

## Запуск

    git clone https://github.com/RocknRollNotDead/Media-Downloader.git
    cd Media-Downloader

Только сайт (http://localhost:5001, в домашней сети http://АДРЕС_КОМПЬЮТЕРА:5001):

    docker compose up -d --build

## Сайт и Telegram-бот

1. В Telegram напишите @BotFather, команда `/newbot`, скопируйте токен.
2. Скопируйте `.example.env` в `.env` (`cp .example.env .env`) и впишите токен.
3. Запустите: `docker compose --profile bot up -d --build`
4. Напишите боту: он ответит вашим ID. Впишите его в `TELEGRAM_ALLOWED_IDS`
   и повторите команду из пункта 3.

Чужим бот не отвечает. Чтобы вырезать кусок, пришлите `ссылка 1:30-2:00`.

**Файлы до 2000 МБ** (без этого до 50 МБ): на https://my.telegram.org откройте
API development tools, создайте приложение, впишите `api_id` и `api_hash` в `.env`
и повторите команду из пункта 3. Остальное произойдёт само. Используется неофициальный
образ `aiogram/telegram-bot-api`, ему доверяется токен бота.

## Если сайты открываются только через VPN

В `docker-compose.yml` впишите HTTP-прокси вашего VPN-клиента в строку `x-proxy` по примеру.
Серверу Telegram для больших файлов нужен прямой доступ или VPN на всю систему.
Обычно это http://host.docker.internal:10809
В happ порт своего прокси можно увидеть в Настройки -> Inbounds -> HTTP
<img width="1222" height="600" alt="image_2026-12-30_11-20-04" src="https://github.com/user-attachments/assets/fc601f3f-a045-4a27-81af-f0c03c7efa80" />
Блок HTTP должен быть также включён.

## Важно

- На сайте нет пароля: не открывайте порты 5001 и 8080 в интернет.
- Cookies (если сайт требует входа) загружаются кнопкой на сайте.
- Не коммитьте и не пересылайте файл `.env`.

## Windows без Docker

Скачайте exe из Releases, распакуйте и запустите `MediaDownloader.exe` (бота в нём нет).
