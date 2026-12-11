# hand-off.md — файл передачи между сессиями автономного воркера (задача #583)

**Цель:** документировать состояние сессии, ошибки, сделанную работу и планы следующей сессии.

---

## 1. Задача

#583 «Платы EE: добавить отдельную адресуемую полосу L3» (область: addon, аддон ee_extras, ветка feat/ocw-583-e73db50a-1).
Контракт: doc:59 (§6.1 имеет приоритет над черновиком). Полоса 2×5 с Ш/П/З, регистры strip[0..4], пять независимых секций. Исходная полоса L1 (с электрическими контактами) остаётся.

## 2. Что уже готово (в коммите tools 5aaaab0, ветка feat/ocw-583-l3-strip, запушена в origin)

- Код Java: Kind.L3_STRIP в PcbCircuitDevice (busModule, led), busModule()/led()/pins()/pinName()/pinType() обрабатывают полосу; PcbModules.ALL — модуль 2×5, sections=5, level=3, раздел «Индикация»; PcbItems.L3_STRIP_ITEM + ELECTRONICS; PcbAssembly.item; PcbPartModels (модели l3_strip / l3_strip_segment_on, glow); PcbModuleBusNames.baseName → "strip"; PcbWiring.compileAll — 1 электротехнический узел для L3_STRIP (секции программные); readBusReg/writeBusReg — strip[i] (ошибки -1 нет модуля, -2 адрес за пределами 0..4); postTick — нагрузка 0.05 Вт/секция, litIndicators биты секций, безопасное выключение без питания (сброс секций); NBT save/load L3Strip/StripError; setCircuit сброс l3Strip.
- Ресурсы: модели block/item l3_strip + l3_strip_segment_on, текстуры l3_strip_housing/lens/lens_on, рецепт pcb_l3_strip (shapeless: copper_foil + silicon_wafer + redstone + l3_board_blank), lang ru_ru/en_us (item + module), addon.json карточка pcb_l3_strip, иконка icons/pcb_l3_strip.png.
- Devtest: PcbL3StripTest (команды pcbl3strip build/set/expect/addr5/badname), зарегистрирован в DevTest.
- Все JSON валидны (проверено node JSON.parse).

## 3. Где остановились / блокировка

- Полная компиляция Java мода НЕВОЗМОЖНА в этом окружении: в кэше Gradle нет декомпилированных классов Create/TFC/Minecraft, build/classes пуст, ./gradlew compileJava падает на отсутствующих API (com.simibubi.create, net.dries007.tfc, net.minecraft.client и др.). Попытка компиляции через javac с merged.jar + EE jar подтвердила отсутствие Create/TFC классов.
- Живая приёмка на стенде и клиентская проверка кадров НЕДОСТУПНЫ: нет доступа к приватному socket/CAS пользователя master (блокировка #468).
- Чек-лист #583: пункты 2 (измерения питания/нагрузки/задержка 1 тик/выключение/save-unload-cold) и 3 (модель/свечение/клиент/кадры) НЕ выполнены. Пункт 1 (логика шинных регистров strip[0..4], ошибка адреса 5 и неверного имени) реализован в коде, но не измерен на стенде.
- Указатель tools в tfc-plans main НЕ обновлён (нельзя: не прошли проверки компиляции/приёмки). main tfc-plans оставлен чистым, изменений нет.

## 4. Что дальше (следующая сессия / фикс-задача #708)

- Создана dev-задача фикса #708 «Исправить блокировку #583: компиляция и живая приёмка полосы L3».
- Необходимо: компиляция на стенде home-server с полным SDK, resources_check, живые измерения через stand_submit (питание, нагрузка по секциям, задержка 1 тик, выключение без питания, save/unload/cold), клиентская приёмка кадров, затем ship (коммит указателя tools в tfc-plans main → push → deploy).
- SHA tools для следующей задачи: 5aaaab0 (ветка feat/ocw-583-l3-strip в origin/tfc-addons).

## 5. Как НЕ надо

- Не мерджить ветку tools feat/ocw-583-l3-strip в origin/main и не обновлять указатель tools в tfc-plans main до прохождения компиляции и живой приёмки.
- Не запускать /compact — готовить handoff.md.
- Не выдавать фикс-проверки (компиляцию без полного SDK) за живую приёмку.

---

## Принципы ведения

- Подсчёт токенов вести по одной сессии. handoff.md актуализировать при старте новой сессии.
- Ссылка на предыдущий handoff.md: ./handoff.md от корня worktree.
