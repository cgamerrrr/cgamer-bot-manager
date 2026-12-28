## [1.27.0-beta] - тестовая ветка

- Обновлена навигация и компоновка приложения: адаптивное боковое меню, сохранение последнего раздела и быстрый поиск по действиям через Ctrl+K.
- Добавлены горячие клавиши Ctrl+Alt+1…9 и Ctrl+Alt+0 для переключения разделов.
- Расширена главная панель: оперативные показатели, быстрые действия и переход к диагностике.
- Улучшены аналитика зрителей, поиск и CSV-экспорт; история сообщений хранится до 365 дней.
- Добавлены недельное расписание запуска и остановки бота, расширенные фильтры центра событий и экспорт мультичата по выбранному каналу.
- Улучшено управление модулями команд, профилями, резервными копиями и восстановлением настроек.
- Усилена диагностика Twitch OAuth, IRC, входа в канал и статусов интеграций.
- Исправлена нормализация ролей и метаданных сообщений платформенного runtime; добавлены регрессионные тесты для Twitch emotes и badges.
- Тестовая сборка распространяется только через Beta-канал. Стабильный канал не изменяется.

## [1.27.0] - release candidate

- Fixed a platform lifecycle race: disconnect now waits for an in-flight connect and performs a single adapter teardown; added regression coverage.

- Refreshed the application navigation, dashboard, page layout, and responsive two-column shell.
- Added five appearance presets with configurable accent, density, and glow preferences.
- Added in-app stable and beta update channel selection with downgrade protection.
- Improved button consistency, focus states, and dark/light theme contrast.

