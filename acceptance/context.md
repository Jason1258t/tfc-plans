# Контекст попытки приёмки окружения OCW (задача #742)

## Сведения о сессии и пользователе

- Пользователь: `ocworker` (`whoami`), HOME=`/var/lib/ocworker/agent`
- Worktree: `/var/lib/ocworker/projects/tfc-plans/.claude/worktrees/ocw-a996013174ae4357be39da3dd465b062-2`
- Ветка: `feat/ocw-742-a9960131-2`
- Git HEAD (SHA checkout): `0e06084a70dc1ff81ba9a7c001f4f7b19a1a4c9f` (коротко `0e06084a`, сообщение «Слияние fix/ocw-environment-drift: OCW: согласовать поиск JDK и маршрут стенда в инструкциях»)

## Установленный SDK (minecraft-stand)

Измерено через `stand_runtime` (update=false), а не по исходному чек-ауту:

- Воркер: `0.13.0`, готов
- SHA256 выпуска: `dc0bbc5168315bf7599a1ea7da399ac06de5cd9e45bc599950414ad011c928a0`
- Пакет SDK отправителя: `0.13.0` (dc0bbc51)
  (Для сравнения: `node cli.mjs identity` в исходном репо `/var/lib/ocworker/agent/projects/minecraft-stand` отчитывает `0.12.0` / `5c5d3c134b474c86fc4700631f9528fb4cd13b40c88ffb41f1cb7c5dd7b325cf` — это версия исходников checkout, а не установленный рантайм.)

## Цель стенда (TFC_STAND_TARGET)

- Переменная `TFC_STAND_TARGET` задана: `/var/lib/ocworker/agent/.config/tfc/stand-bridge-target.json`
- Файл существует, содержит `{"kind":"bridge",...}` — kind = `bridge` (отправитель через мост)
- Секреты (`tokenFile`, токены, пароли прокси) не раскрываются и не публикуются.

## Профиль стенда

- Файл `~/.config/tfc/stand-bridge-profile.json` существует.

## hostContext / prompt новой попытки (фактический, через стенд)

- `stand_runtime` (update=false): «Стенд через мост отправителя: worker 0.13.0: готов.» — мост объявлен доступным.
- `stand_jobs`: стенд свободен, через мост отправителя, два готовых прошлых задания #704 (клиент и сервер).
- Старых запретов socket/CAS в выводе runtime не имеет; маршрут через мост активен. Полный фрагмент вывода `stand_runtime` приложен к 증거м пункта 2.

## Окружение сборки (пункт 4)

- `JAVA_HOME` не задан в окружении сессии, `java` не в PATH.
- JDK 21: `/var/lib/ocworker/agent/.gradle/local-tools/jdk21/bin/java` (openjdk 21.0.13.1 Temurin) — требуется `JAVA_HOME=$HOME/.gradle/local-tools/jdk21` и `$JAVA_HOME/bin` в PATH перед Gradle/`./libs.sh`/`compileJava`/`compileDevtestJava`.
- `libs.sh` отсутствует в корне tfc-plans; находится в клоне tfc-addons (`TFC_ADDONS_DIR/ee-extras-mod/libs.sh`); требует кэш модов `~/.cache/tfc-plans/pack/mods`.
- `build.gradle`: `TFC_ADDONS_DIR/ee-extras-mod/build.gradle`, `java.toolchain.languageVersion = JavaLanguageVersion.of(21)`, `mod_version=2.30.0`, `neo_version=21.1.251`.
