/** Russian translations. Keys are the English interface texts (see i18n.ts). */
export const RU: Record<string, string> = {
  // App
  "The secure section was locked after 15 minutes of inactivity": "Секретный раздел заблокирован после 15 минут бездействия",
  "Folder with backups": "Папка с бэкапами",
  "Saved to the vault: {n}": "Сохранено в хранилище: {n}",
  "Couldn't add {n}:": "Не удалось добавить {n}:",
  "Project unavailable": "Проект недоступен",
  "It may have been deleted, or it is in the locked secure section.": "Возможно, он удалён или находится в заблокированном секретном разделе.",
  "Back to projects": "К списку проектов",
  "Drop to add to the vault": "Отпусти, чтобы добавить в хранилище",
  "Project deleted": "Проект удалён",

  // Common
  "Cancel": "Отмена",
  "Save": "Сохранить",
  "Create": "Создать",
  "Delete": "Удалить",
  "Close": "Закрыть",
  "Loading": "Загрузка",
  "Hide password": "Скрыть пароль",
  "Show password": "Показать пароль",
  "Copy": "Скопировать",
  "Show": "Показать",
  "Open": "Открыть",
  "Edit": "Изменить",
  "Name": "Название",
  "Icon": "Иконка",
  "Description": "Описание",
  "Project": "Проект",
  "Category": "Категория",
  "Note": "Заметка",
  "Tags": "Теги",
  "Label": "Метка",
  "Password": "Пароль",
  "Repeat": "Ещё раз",
  "New": "Новый",
  "Check": "Проверить",
  "Unlock": "Открыть",
  "Lock": "Заблокировать",
  "folder": "папка",
  "file": "файл",
  "Nothing found": "Ничего не найдено",

  // Built-in categories
  "Websites": "Сайты",
  "Extensions": "Расширения",
  "Exports": "Экспорты",
  "Game saves": "Сейвы игр",
  "Misc": "Разное",
  "Secure": "Секретное",

  // Sidebar
  "Search": "Поиск",
  "Search the vault": "Поиск по хранилищу",
  "All": "Всё",
  "Import folder": "Импорт папки",
  "Settings": "Настройки",
  "saved {size}": "сэкономлено {size}",

  // Welcome
  "Folder for the vault": "Папка для хранилища",
  "Portable mode: settings are kept next to the program. Keep the vault next to it too, so the whole folder can be moved to a USB drive or another computer.":
    "Портативный режим: настройки хранятся рядом с программой. Держи рядом и хранилище — тогда всю папку можно перенести на флешку или другой компьютер.",
  "Choose a folder for the vault — an HDD is a good place. Backups are copied there and the originals stay where they are. If the folder isn't empty, the vault is created in a “Versiary” subfolder.":
    "Выбери папку для хранилища, лучше на HDD. Туда будут копироваться бэкапы, а оригиналы останутся на своих местах. Если папка не пустая, хранилище создастся в подпапке «Versiary».",
  "Couldn't open the previous vault: {path}. The drive may be disconnected.": "Не удалось открыть прошлое хранилище: {path}. Возможно, диск не подключён.",
  "Keep the vault next to the program": "Хранилище рядом с программой",
  "Choose another folder": "Выбрать другую папку",
  "Choose folder": "Выбрать папку",

  // Secure gate
  "The password must be at least 8 characters long": "Пароль должен быть не короче 8 символов",
  "The passwords don't match": "Пароли не совпадают",
  "Enter the master password": "Введи мастер-пароль",
  "The secure section is locked": "Секретный раздел заблокирован",
  "Create a master password": "Создай мастер-пароль",
  "Files, notes and archive passwords here are encrypted. Enter the master password to open them.":
    "Файлы, заметки и пароли от архивов здесь зашифрованы. Введи мастер-пароль, чтобы открыть их.",
  "Files in this section are encrypted (XChaCha20-Poly1305, key derived from the password with Argon2id). Archive passwords are stored under it too.":
    "Файлы в этом разделе шифруются (XChaCha20-Poly1305, ключ из пароля через Argon2id). Пароли от архивов тоже хранятся под ним.",
  "Master password": "Мастер-пароль",
  "If you forget the password, the encrypted files can't be recovered. Write it down somewhere safe.":
    "Если забудешь пароль, восстановить зашифрованные файлы не получится. Запиши его в надёжное место.",
  "Create and unlock": "Создать и открыть",

  // Progress
  "Extracting": "Извлечение",
  "Preparing to open": "Подготовка к открытию",
  "Integrity check": "Проверка целостности",
  "Import": "Импорт",

  // Project grid
  "latest {date}": "последняя {date}",
  "no versions yet": "пока без версий",
  "Files for the vault": "Файлы для хранилища",
  "encrypted": "зашифровано",
  "New project": "Новый проект",
  "Edit category": "Изменить категорию",
  "All projects": "Все проекты",
  "Drop files or folders here — each one becomes a version of a project": "Перетащи файлы или папки сюда — каждый станет версией проекта",
  "Add the first project to “{name}”": "Добавь первый проект в «{name}»",
  "Put your backups here": "Сложи сюда свои бэкапы",
  "Drag archives and folders into the window or import a whole folder: names, dates and notes are picked up from the file names automatically.":
    "Перетащи архивы и папки в окно или импортируй целую папку: приложение само разберёт имена, даты и заметки из названий файлов.",
  "Choose files": "Выбрать файлы",

  // Project view
  "Folder — a new version": "Папка — новая версия",
  "Files — new versions": "Файлы — новые версии",
  "Extract to": "Куда извлечь",
  "Extracted: {path}": "Извлечено: {path}",
  "“{name}” is a program or script (.{ext}). Opening it will run it.\n\nOnly run it if you're sure it's your file.":
    "«{name}» — исполняемый файл или скрипт (.{ext}). Открытие запустит его.\n\nЗапускай, только если уверен, что это твой файл.",
  "Run program": "Запуск программы",
  "Run": "Запустить",
  "A temporary decrypted copy was opened. It is deleted when the section locks or the app exits; changes to it don't go back into the vault.":
    "Открыта временная расшифрованная копия. Она удалится при блокировке раздела или выходе; изменения в ней в хранилище не попадут.",
  "A temporary copy was opened: changes to it don't go back into the vault.": "Открыта временная копия: изменения в ней в хранилище не попадут.",
  "Delete the version from {date} ({name}) from the vault?\n\nThe copy in the vault is deleted permanently. The original on disk, if it still exists, is not affected.":
    "Удалить версию от {date} ({name}) из хранилища?\n\nКопия в хранилище будет удалена безвозвратно. Оригинал на диске, если он остался, не затрагивается.",
  "Delete version": "Удалить версию",
  "Version deleted": "Версия удалена",
  "updated {date}": "обновлено {date}",
  "New version": "Новая версия",
  "File or archive…": "Файл или архив…",
  "Folder…": "Папка…",
  "Edit project": "Изменить проект",
  "Drop a file or folder here": "Перетащи файл или папку сюда",
  "No versions yet": "Пока нет версий",
  "Drop an archive or folder here — it becomes the first version of the project.": "Перетащи сюда архив или папку — это будет первая версия проекта.",

  // Version card
  "no changes": "без изменений",
  "{n} changed": "изменено {n}",
  "The archive's table of contents is encrypted — open “Contents” and enter the password.":
    "Оглавление архива зашифровано — открой «Содержимое» и введи пароль.",
  "The password didn't fit the archive; the table of contents wasn't read.": "Пароль не подошёл к архиву, оглавление не прочитано.",
  "Couldn't read the table of contents: {msg}": "Не удалось прочитать оглавление: {msg}",
  "latest": "актуальная",
  "working": "рабочая",
  "Password saved": "Пароль сохранён",
  "Contents": "Содержимое",
  "Extract": "Извлечь",
  "You need at least one more version": "Нужна хотя бы ещё одна версия",
  "Compare": "Сравнить",
  "Archive password": "Пароль от архива",

  // Contents dialog
  "Wrong password": "Неверный пароль",
  "Contents: {name}": "Содержимое: {name}",
  "The archive's table of contents is encrypted. Enter the archive password to see the files.":
    "Оглавление архива зашифровано. Введи пароль от архива, чтобы увидеть файлы.",
  "Read": "Прочитать",
  "Unlock the Secure section to save passwords": "Открой «Секретное», чтобы сохранять пароли",
  "Save the password (encrypted)": "Сохранить пароль (зашифрованным)",
  "Find a file": "Найти файл",
  "The file list is unavailable": "Список файлов недоступен",
  "Showing the first 500 of {n}": "Показаны первые 500 из {n}",

  // Compare dialog
  "…and {n} more": "…и ещё {n}",
  "Compare versions": "Сравнение версий",
  "Older": "Старая",
  "Newer": "Новая",
  "Compare the selected version with": "Сравнить выбранную версию с",
  "Added": "Добавлено",
  "Removed": "Удалено",
  "Changed": "Изменено",
  "Unchanged": "Без изменений",
  "Some files have no checksums, so they were compared by size only.": "У части файлов нет контрольных сумм, их сравнили только по размеру.",
  "The versions have identical contents.": "Содержимое версий совпадает.",

  // Edit version
  "Enter a date": "Укажи дату",
  "Edit version": "Изменить версию",
  "Version date": "Дата версии",
  "For example: v1.2.0, final": "Например: v1.2.0, final",
  "What's in this version and why it was saved": "Что в этой версии, почему сохранена",
  "Tags, comma-separated": "Теги через запятую",
  "Claude, before Claude, final": "Claude, до Claude, final",
  "Working version (starred)": "Рабочая версия (отметка со звёздочкой)",

  // Password dialog
  "Password removed": "Пароль удалён",
  "Archive passwords are stored encrypted with the master password.": "Пароли от архивов хранятся зашифрованными мастер-паролем.",
  "Unlock the Secure section to view or save the password.": "Открой раздел «Секретное», чтобы посмотреть или сохранить пароль.",
  "First create a master password in the Secure section.": "Сначала создай мастер-пароль в разделе «Секретное».",
  "Go to Secure": "Перейти в «Секретное»",
  "Remove password": "Удалить пароль",
  "Password copied": "Пароль скопирован",

  // Project and category dialogs
  "Same as the category": "Как у категории",
  "Enter a project name": "Укажи название проекта",
  "Delete the project “{name}” and {versions} from the vault?\n\nThe copies in the vault are deleted permanently. The originals on disk are not affected.":
    "Удалить проект «{name}» и {versions} из хранилища?\n\nКопии в хранилище будут удалены безвозвратно. Оригиналы на диске не затрагиваются.",
  "Delete project": "Удалить проект",
  "What this project is": "Что это за проект",
  "Enter a name": "Укажи название",
  "New category": "Новая категория",
  "Documents": "Документы",

  // Import dialog
  "The master password must be at least 8 characters long": "Мастер-пароль должен быть не короче 8 символов",
  "Nothing is selected": "Ничего не выбрано",
  "{name}: choose a project": "{name}: выбери проект",
  "{name}: enter a project name": "{name}: укажи название проекта",
  "{name}: enter a date": "{name}: укажи дату",
  "Unlock the secure section first": "Сначала открой секретный раздел",
  "Add to the vault": "Добавить в хранилище",
  "{i} of {n}": "{i} из {n}",
  "Files are copied into the vault; the originals stay where they are.": "Файлы копируются в хранилище, оригиналы остаются на месте.",
  "Save to the vault": "Сохранить в хранилище",
  "Project name, date, version and note are taken from the names — adjust them if needed":
    "Имя проекта, дата, версия и заметка взяты из названий — поправь, если нужно",
  "Some files go to Secure or have a password — unlock the section:": "Часть файлов идёт в «Секретное» или с паролем — открой раздел:",
  "Secure files and passwords need a master password — create one (8+ characters):":
    "Для секретных файлов и паролей нужен мастер-пароль — придумай его (от 8 символов):",
  "＋ New project": "＋ Новый проект",
  "Label (v1.0)": "Метка (v1.0)",
  "Version label": "Метка версии",
  "Project name": "Название проекта",
  "New project name": "Название нового проекта",
  "{name} (encrypted)": "{name} (шифруется)",
  "Working version": "Рабочая версия",
  "password": "пароль",
  "Archive password — saved encrypted": "Пароль от архива — сохранится зашифрованным",

  // Search
  "Projects": "Проекты",
  "Versions": "Версии",
  "Files inside versions": "Файлы внутри версий",
  "Found: {n}": "Найдено: {n}",
  "Searching…": "Ищу…",
  "the secure section is not searched": "секретный раздел в поиск не входит",
  "Search covers project names, notes, tags and file names inside archives and folders.":
    "Поиск идёт по названиям проектов, заметкам, тегам и именам файлов внутри архивов и папок.",
  "version from {date}": "версия от {date}",

  // Settings
  "Another vault folder": "Другая папка хранилища",
  "Opened vault: {path}": "Открыто хранилище: {path}",
  "The new password must be at least 8 characters long": "Новый пароль должен быть не короче 8 символов",
  "The new passwords don't match": "Новые пароли не совпадают",
  "Master password changed": "Мастер-пароль изменён",
  "Vault, language, integrity and the secure section": "Хранилище, язык, проверка и секретный раздел",
  "Language": "Язык",
  "The interface language. English is the default.": "Язык интерфейса. По умолчанию — английский.",
  "Vault": "Хранилище",
  "Original size": "Объём оригиналов",
  "Used on disk": "Занято на диске",
  "Saved": "Сэкономлено",
  "Show in Explorer": "Открыть в проводнике",
  "Open another vault": "Открыть другое хранилище",
  "Recalculates the checksums of all files in the vault and removes leftovers of interrupted imports.":
    "Пересчитывает контрольные суммы всех файлов в хранилище и убирает остатки прерванных импортов.",
  "Objects checked: {n}. OK: {ok}.": "Проверено объектов: {n}. В порядке: {ok}.",
  "Unused removed: {n}.": "Удалено ненужных: {n}.",
  "Encrypted skipped: {n} — unlock Secure to check them too.": "Зашифрованных пропущено: {n} — открой «Секретное», чтобы проверить и их.",
  "Missing: {name}": "Отсутствует: {name}",
  "Damaged: {name}": "Повреждён: {name}",
  "Secure section": "Секретный раздел",
  "No master password has been set yet.": "Мастер-пароль ещё не создан.",
  "The section is locked. It locks automatically after 15 minutes of inactivity and when the app closes.":
    "Раздел заблокирован. Автоматически блокируется после 15 минут бездействия и при закрытии приложения.",
  "Unlock the section": "Открыть раздел",
  "The section is unlocked. It locks automatically after 15 minutes of inactivity.":
    "Раздел открыт. Автоматически заблокируется после 15 минут бездействия.",
  "Lock now": "Заблокировать сейчас",
  "Current master password": "Текущий мастер-пароль",
  "Change password": "Сменить пароль",
  "Appearance": "Оформление",
  "System": "Как в системе",
  "Dark": "Тёмная",
  "Light": "Светлая",
  "Theme": "Тема",
  "Portable mode": "Портативный режим",
  "Installed mode": "Установленная версия",
  "Settings and interface data are kept in the “data” folder next to Versiary.exe. The whole folder can be moved to another drive or computer.":
    "Настройки и данные интерфейса лежат в папке «data» рядом с Versiary.exe. Всю папку можно перенести на другой диск или компьютер.",
  "Settings are kept in your Windows profile; updating or reinstalling the app doesn't touch them or the vault.":
    "Настройки хранятся в профиле Windows; обновление или переустановка программы не трогает ни их, ни хранилище.",
  "files are stored as they are (a zip stays a zip), identical files are stored once. Originals are never deleted on import.":
    "файлы хранятся как есть (zip остаётся zip), одинаковые файлы — один раз. Оригиналы при импорте не удаляются.",
};
