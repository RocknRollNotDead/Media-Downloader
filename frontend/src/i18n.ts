const ru = {
  title: 'Загрузчик медиа', link: 'Ссылка на видео', find: 'Найти', paste: 'Вставить', pasteFailed: 'Браузер не дал прочитать буфер обмена, вставьте вручную', searching: 'Ищу варианты…',
  from: 'С', to: 'До', clipHint: 'Фрагмент (пусто — целиком)', badRange: 'Проверьте время фрагмента', cutting: 'Вырезаю фрагмент…',
  video: 'Видео', clip: 'Видео №', audio: 'Только звук', best: 'Лучшее качество', muted: 'Видео без звука',
  queued: 'В очереди…', downloading: 'Скачивание на сервере', saving: 'Сохранение файла',
  done: 'Готово, файл сохранён', cancel: 'Отмена', badLink: 'Введите корректную ссылку',
  lookupFailed: 'Не удалось получить варианты для этой ссылки', failed: 'Не удалось скачать',
  waiting: 'В очереди', history: 'История', again: 'Скачать ещё раз', clear: 'Очистить', remove: 'Убрать',
  upload: 'Загрузить файл', cookiesOn: 'загружены', cookiesOff: 'нет', cookiesBad: 'Нужен cookies.txt в формате Netscape',
  howTitle: 'Как пользоваться', how: 'Вставьте ссылку, нажмите «Найти» и выберите нужный вариант.',
  sites: 'Поддерживаемые сайты',
};

const en: typeof ru = {
  title: 'Media Downloader', link: 'Video link', find: 'Find', paste: 'Paste', pasteFailed: 'The browser blocked the clipboard, paste manually', searching: 'Looking up options…',
  from: 'From', to: 'To', clipHint: 'Clip (empty = whole video)', badRange: 'Check the clip times', cutting: 'Cutting the clip…',
  video: 'Video', clip: 'Video #', audio: 'Audio only', best: 'Best quality', muted: 'Video without sound',
  queued: 'Queued…', downloading: 'Downloading on server', saving: 'Saving file',
  done: 'Done, file saved', cancel: 'Cancel', badLink: 'Enter a valid link',
  lookupFailed: 'Could not get options for this link', failed: 'Download failed',
  waiting: 'Waiting', history: 'History', again: 'Download again', clear: 'Clear', remove: 'Remove',
  upload: 'Upload file', cookiesOn: 'loaded', cookiesOff: 'none', cookiesBad: 'A Netscape-format cookies.txt is required',
  howTitle: 'How to use', how: 'Paste a link, press “Find” and pick an option.',
  sites: 'Supported sites',
};

export const lang = import.meta.env.VITE_LANG === 'en' ? 'en' : 'ru';
export const t = lang === 'en' ? en : ru;
