# Выпуск и установка версий

Репозиторий: https://github.com/Izoklinal/PainlessGrid
Имя пакета: @izoklinal/painlessgrid
Registry: https://npm.pkg.github.com
Начальная версия: 0.4.0 (ещё не опубликована при подготовке этого комплекта).

## 1. Первый перенос в репозиторий

Склонируйте свой существующий репозиторий, если он ещё не локален:

    git clone https://github.com/Izoklinal/PainlessGrid.git
    cd PainlessGrid

Если репозиторий уже существует локально, используйте его, а не новый Git init. Проверьте git status, убедитесь в сохранности своих изменений. Создайте ветку chore/package-infrastructure от актуальной main (если пустой репозиторий — начните с main). Распакуйте поставку в корень репозитория, включая скрытые .github, .npmrc, .gitignore и .nvmrc. Не заменяйте существующую .git. Проверьте diff, прежде чем добавлять файлы.

    npm ci
    npm run verify

Запустите браузерные проверки при необходимости:

    npx playwright install chromium
    npm run test:e2e
    npm run build:demo
    npm run test:offline

Откройте PR; после зелёного CI и ревью внесите в main. При первом коммите пустого репозитория убедитесь, что ветка называется main. Включите branch protection/rulesets как в CONTRIBUTING.

## 2. Первая публикация

Сначала проверьте, что версия 0.4.0 ещё не существует в Packages. Важно: публикация начинается только после создания и отправки тега. Перед тегированием изменения должны быть в main, а CI — зелёным.

    git switch main
    git pull --ff-only
    npm run release:check
    git tag -a v0.4.0 -m "PainlessGrid 0.4.0"
    git push origin v0.4.0

В Actions запустится Publish PainlessGrid: повторно выполнит CI, проверит соответствие тега версии, происхождение коммита из main, а затем опубликует проверенный tarball. Используется встроенный GITHUB_TOKEN с packages: write только на шаге публикации. Не требуется хранить PAT для релиза. Пакет привязывается к репозиторию через repository в package.json. Проверить результат: вкладки Actions и Packages в GitHub. Не создавать тег, если выпуск ещё не согласован.

По умолчанию новая публикация GitHub Packages создаётся приватной. Видимость и доступ команды настраиваются отдельно в Package settings. Не делайте пакет публичным без согласования. Никаких токенов в коде/архивах.

Если workflow завершился ошибкой, сначала выяснить, успела ли версия появиться в Packages. Не удалять опубликованную версию и не менять тег под уже опубликованным номером; если исправление потребовало изменения кода, выпустить новую версию. Если ошибка была только в правах и публикации не было, можно повторить failed job.

## 3. Следующие релизы

В отдельной ветке:

    npm version patch --no-git-tag-version
    # либо minor для нового функционала:
    # npm version minor --no-git-tag-version

Коммитить package.json и package-lock.json вместе с CHANGELOG. Открыть PR, затем после merge создать тег v<version>, как выше. До 1.0 отмечать несовместимые изменения явно. Пререлизные версии, например 0.5.0-rc.1, публикуются с dist-tag next, стабильные — latest. Потребители всегда используют точную версию, не latest.

## 4. Установка разработчиком или приложением

В корне потребителя добавить в его .npmrc только карту scope (без токена):

    @izoklinal:registry=https://npm.pkg.github.com

Разработчику с правами на пакет войти локально:

    npm login --scope=@izoklinal --registry=https://npm.pkg.github.com --auth-type=legacy

Вводить имя GitHub и персональный token classic с read:packages и доступом к приватному пакету в приглашениях npm. Никому не передавать токен и не коммитить файл с ним.

    npm install @izoklinal/painlessgrid@0.4.0 --save-exact

Коммитить package.json, package-lock.json и .npmrc с картой registry. Остальные получают ту же версию через npm ci.

Для CI отдельного репозитория предоставить ему read access в настройках пакета (Manage Actions access) и установить permissions: packages: read, contents: read. Для npm ci в CI передавать NODE_AUTH_TOKEN: secrets.GITHUB_TOKEN и использовать actions/setup-node с registry-url https://npm.pkg.github.com и scope @izoklinal. Если пакет находится в другом аккаунте и доступ через GITHUB_TOKEN невозможно предоставить, хранить отдельный token classic с read:packages в секретах CI потребителя. Не отправлять секреты в Docker build args или слои.

Ссылки на официальную документацию:
- https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry
- https://docs.github.com/en/actions/tutorials/publish-packages/publish-nodejs-packages
- https://docs.github.com/en/packages/learn-github-packages/about-permissions-for-github-packages

## 5. Локальное тестирование до публикации

    npm ci
    npm pack

Архив izoklinal-painlessgrid-0.4.0.tgz можно временно установить в wbMonitor:

    npm install /path/to/izoklinal-painlessgrid-0.4.0.tgz --no-save --package-lock=false

Не коммитить локальный tarball, путь к нему или изменения lockfile с file:. После проверки npm ci вернёт опубликованную зафиксированную версию. Если потребитель ещё не использует пакет, подготовьте экспериментальную ветку; после публикации установите точную registry-версию.
