# Media Downloader

Скачивает видео и звук с YouTube, Instagram, X, VK и других сайтов через yt-dlp.
Основан на [Scrappyz/Media-Downloader](https://github.com/Scrappyz/Media-Downloader).

## Windows (exe)

1. Скачайте `MediaDownloader-windows.zip` из Releases и распакуйте целиком.
2. Запустите `MediaDownloader.exe`, откроется http://localhost:8765/api/v1/
3. Окно консоли не закрывайте: это и есть приложение.

Файлы и база лежат в `%USERPROFILE%\\MediaDownloader`.

## Docker Compose

    docker compose up -d --build

Интерфейс: http://localhost:5001, API: http://localhost:8080/api/v1.
Английский интерфейс: `VITE_LANG=en` в файле `.env`.

## Прокси (если сайт доступен только через VPN)

В клиенте VPN включите локальный HTTP-прокси и добавьте сервису `backend`
(порт замените на свой):

    HTTP_PROXY: http://host.docker.internal:10809
    HTTPS_PROXY: http://host.docker.internal:10809
    http_proxy: http://host.docker.internal:10809   # его читает ffmpeg

## Cookies

Нужны, когда сайт требует входа. Экспортируйте cookies нужного сайта в формате Netscape
и загрузите кнопкой «Загрузить файл» в интерфейсе. Это доступ к вашему аккаунту:
не передавайте и не коммитьте этот файл.

## Важно

Авторизации нет: не открывайте приложение в интернет.
