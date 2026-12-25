# Подготовка CGamer Bot Manager к Microsoft Store

## Зачем нужен отдельный Store-пакет

Текущая версия распространяется через NSIS EXE и обновляется через GitHub Releases с помощью electron-updater. Этот канал остаётся без изменений.

Для Microsoft Store нужен отдельный пакет MSIX. Microsoft Store проверяет и переподписывает принятый MSIX-пакет своим сертификатом; покупать сертификат подписи кода для Store-публикации не требуется. После публикации обновления Store доставляет сам Microsoft Store, а не electron-updater.

## Бесплатная регистрация индивидуального разработчика

1. Откройте https://storedeveloper.microsoft.com/.
2. Нажмите **Get started for free**.
3. Выберите **Individual developer (free)**.
4. Войдите в личную учётную запись Microsoft.
5. Пройдите проверку личности Microsoft: потребуется государственный документ и селфи.
6. В Partner Center создайте приложение и зарезервируйте имя.

Регистрация индивидуального разработчика бесплатная. Не отправляйте паспорт, селфи, коды подтверждения или пароль в GitHub Issues и ChatGPT — вводите их только на официальных страницах Microsoft.

## Идентификатор приложения

В Partner Center откройте идентификаторы приложения (App identity) и найдите **Package/Identity Name**. Сверьте его с `build.msix.identityName` в `package.json`.

Сейчас в репозитории стоит предварительное значение `cgamer-bot-manager`. Оно не считается подтверждённым идентификатором Store. Перед отправкой пакета замените его на точное значение, выданное Partner Center. Не меняйте `publisherDisplayName` без необходимости.

## Сборка MSIX через GitHub Actions

1. Откройте репозиторий https://github.com/cgamerrrr/cgamer-bot-manager/actions.
2. Выберите workflow **Build and publish Windows installer**.
3. Нажмите **Run workflow** на ветке `main`.
4. Включите параметр **Build a Microsoft Store MSIX upload package**.
5. Запустите workflow и дождитесь успешной сборки.
6. Скачайте artifact с именем `cgamer-bot-manager-msix-...`. Внутри будет файл `.msixupload`.
7. Загрузите `.msixupload` в созданную заявку приложения в Partner Center и заполните описание, возрастной рейтинг и изображения.

Обычные сборки и релизы NSIS не запускают MSIX-сборку и продолжают публиковать прежние EXE, `.blockmap` и `latest.yml`.

## Важные ограничения перед первой публикацией

- MSIX target electron-builder сейчас помечен как beta; каждую сборку необходимо проверять.
- Microsoft Store управляет обновлениями Store-установки. GitHub auto-update остаётся для NSIS-установки.
- MSIX и NSIS могут использовать разные контексты хранения пользовательских данных Windows. До публичного выпуска нужно отдельно проверить миграцию настроек, профилей, журнала и защищённых OAuth-данных. Не удаляйте старую установку и не очищайте AppData в процессе проверки.
- Не устанавливайте тестовый Store-пакет поверх рабочей установки, пока миграция данных не проверена на резервной копии.
- Успешная сборка `.msixupload` не означает, что приложение уже опубликовано: Microsoft должна проверить заявку и сертифицировать приложение.

## Полезные официальные страницы

- Регистрация разработчика: https://storedeveloper.microsoft.com/
- Публикация первого приложения: https://learn.microsoft.com/windows/apps/package-and-deploy/publish-first-app
- MSIX target electron-builder: https://www.electron.build/docs/msix/
- Подпись пакетов Microsoft Store: https://learn.microsoft.com/en-us/windows/apps/publish/faq/get-started-with-the-microsoft-store
