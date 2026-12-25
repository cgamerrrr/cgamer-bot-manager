# Подготовка CGamer Bot Manager к Microsoft Store

## Почему AppX, а не MSIX

В проекте используется electron-builder 26.0.12. В этой стабильной версии поддерживается цель `appx`, которая создаёт пакет `.appx` для Microsoft Store. Отдельная цель `msix` появилась в electron-builder 27, который на момент подготовки этой ветки ещё не является стабильной версией. Поэтому проект не переводится на неподтверждённый beta-инструментарий.

Microsoft Store принимает AppX и MSIX-пакеты, автоматически переподписывает пакет сертификатом Microsoft после сертификации. Покупать сертификат подписи кода для публикации AppX через Store не нужно.

Текущий NSIS EXE-канал не меняется: он продолжает обновляться через GitHub Releases и electron-updater. Store-установка будет получать обновления через Microsoft Store.

## Бесплатная регистрация индивидуального разработчика

1. Откройте https://storedeveloper.microsoft.com/.
2. Нажмите **Get started for free**.
3. Выберите **Individual developer (free)**.
4. Войдите в личную учётную запись Microsoft.
5. Пройдите проверку личности Microsoft: потребуется государственный документ и селфи.
6. В Partner Center создайте приложение и зарезервируйте имя.

Регистрация индивидуального разработчика бесплатная. Не отправляйте паспорт, селфи, коды подтверждения или пароль в GitHub Issues и ChatGPT — вводите их только на официальных страницах Microsoft.

## Идентификатор приложения

В Partner Center откройте идентификаторы приложения (App identity) и найдите **Package/Identity Name** и **Publisher**. Сверьте их с `build.appx.identityName` и `build.appx.publisher` в `package.json`.

Для CGamer Bot Manager значения из Partner Center уже внесены в `package.json`:
- `identityName`: `cgamer.CGamerBotManager`
- `publisher`: `CN=805049DB-0D8E-40C7-B180-96EB9E01A0DB`
- `publisherDisplayName`: `cgamer__`

Не изменяйте эти поля на произвольные значения: они должны точно совпадать с идентификационными данными приложения в Partner Center.

## Сборка AppX через GitHub Actions

1. Откройте репозиторий https://github.com/cgamerrrr/cgamer-bot-manager/actions.
2. Выберите workflow **Build and publish Windows installer**.
3. Нажмите **Run workflow** на ветке `main`.
4. Включите параметр **Build a Microsoft Store AppX package**.
5. Запустите workflow и дождитесь успешной сборки.
6. Скачайте artifact с именем `cgamer-bot-manager-store-...`. Внутри будет файл `.appx`.
7. Загрузите `.appx` в созданную заявку приложения в Partner Center и заполните описание, возрастной рейтинг и изображения.

Обычные сборки и релизы NSIS не запускают AppX-сборку и продолжают публиковать прежние EXE, `.blockmap` и `latest.yml`.

## Важные ограничения перед первой публикацией

- AppX-сборка electron-builder 26 подходит для Microsoft Store, но локальная установка неподписанного пакета требует режима разработчика или доверенного сертификата. Для обычных пользователей пакет должен устанавливаться из Store после его переподписи Microsoft.
- Microsoft Store управляет обновлениями Store-установки. GitHub auto-update остаётся для NSIS-установки.
- AppX и NSIS могут использовать разные контексты хранения пользовательских данных Windows. До публичного выпуска нужно отдельно проверить миграцию настроек, профилей, журнала и защищённых OAuth-данных. Не удаляйте старую установку и не очищайте AppData в процессе проверки.
- Не устанавливайте тестовый Store-пакет на основной системе, пока миграция данных не проверена на резервной копии.
- Успешная сборка `.appx` не означает, что приложение уже опубликовано: Microsoft должна проверить заявку и сертифицировать приложение.

## Полезные официальные страницы

- Регистрация разработчика: https://storedeveloper.microsoft.com/
- Публикация первого приложения: https://learn.microsoft.com/windows/apps/package-and-deploy/publish-first-app
- AppX target electron-builder 26: https://www.electron.build/v26/docs/appx/
- Подпись пакетов Microsoft Store: https://learn.microsoft.com/en-us/windows/apps/publish/faq/get-started-with-the-microsoft-store
