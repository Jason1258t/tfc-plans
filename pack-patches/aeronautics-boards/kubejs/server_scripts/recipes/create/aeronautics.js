ServerEvents.recipes((event) => {
  const { shaped } = event.recipes.kubejs;

  // ===== Машины Aeronautics: электроника вместо рецептов Create: Flight Control =====
  // Задача #300, чек-лист пункт 4. Вариант (а): платы L2/L3 делаются получаемыми и
  // становятся основой цепочек. Control Unit теперь крафтится на плате L2, Flight
  // Control Computer — на плате L3. Из цепочек убраны алмаз, изумруд и Звезда Незера.
  // Бесплатная перекраска ионных двигателей удалена — ионник теперь через EE.
  // Distance Coupler получает рецепт.

  // --- Платы EE Extras (ранее не имели рецептов получения) ---
  // Плата L2: латунный лист + сплав 안дезита + электронная лампа. Латунный век, средняя стоимость.
  shaped('ee_extras:l2_board', ['SAS', 'ATA', 'SAS'], {
    S: 'create:brass_sheet',
    A: 'create:andesite_alloy',
    T: 'create:electron_tube',
  }).id('kubejs:crafting/l2_board');

  // Плата L3: электронная лампа + латунный лист + плата L2. Дороже L2 — лампы вместо сплава
  // андезита плюс сама плата L2 в основе. Прогрессия L2 -> L3.
  shaped('ee_extras:l3_board', ['TST', 'SLS', 'TST'], {
    T: 'create:electron_tube',
    S: 'create:brass_sheet',
    L: 'ee_extras:l2_board',
  }).id('kubejs:crafting/l3_board');

  // --- Control Unit: на основе платы L2 (заменяет sequenced_assembly с алмазом) ---
  event.remove({ id: 'create_flight_control:sequenced_assembly/control_unit' });
  shaped('create_flight_control:control_unit', ['CIC', 'IL2I', 'CIC'], {
    C: 'create:brass_casing',
    I: 'create:brass_ingot',
    L2: 'ee_extras:l2_board',
  }).id('kubejs:crafting/control_unit');

  // --- Flight Control Computer: на основе платы L3 (заменяет sequenced_assembly с изумрудом) ---
  event.remove({ id: 'create_flight_control:sequenced_assembly/flight_control_computer' });
  shaped('create_flight_control:flight_control_computer', ['CIC', 'IL3I', 'CIC'], {
    C: 'create:brass_casing',
    I: 'create:brass_ingot',
    L3: 'ee_extras:l3_board',
  }).id('kubejs:crafting/flight_control_computer');

  // --- Attitude Display: убраны алмаз и Звезда Незера; Незеру на смену линза (оптика TFC) ---
  event.remove({ id: 'create_flight_control:attitude_display' });
  shaped('create_flight_control:attitude_display', ['LLL', 'ICUI', 'BBB'], {
    L: 'tfc:lens',
    I: 'create:brass_ingot',
    CU: 'create_flight_control:control_unit',
    B: 'create:brass_casing',
  }).id('kubejs:crafting/attitude_display');

  // --- HUD Projector: убраны алмаз и Звезда Незера; Незеру на смену линза (оптика TFC) ---
  event.remove({ id: 'create_flight_control:hud_projector' });
  shaped('create_flight_control:hud_projector', ['LCL', 'CUC', 'LCL'], {
    L: 'tfc:lens',
    C: 'create:brass_casing',
    CU: 'create_flight_control:control_unit',
  }).id('kubejs:crafting/hud_projector');

  // --- Distance Coupler: рецепт, которого не было ---
  shaped('create_flight_control:distance_coupler', ['CSC', 'SCUS', 'CSC'], {
    C: 'create:brass_casing',
    S: 'create:shaft',
    CU: 'create_flight_control:control_unit',
  }).id('kubejs:crafting/distance_coupler');

  // --- Ионный двигатель: убрать 4 бесплатных рецепта перекраски smart_vector_thruster <-> ion ---
  event.remove({ id: 'create_flight_control:smart_vector_ion_thruster' });
  event.remove({ id: 'create_flight_control:smart_vector_ion_thruster_small' });
  event.remove({ id: 'create_flight_control:smart_vector_thruster_from_ion' });
  event.remove({ id: 'create_flight_control:smart_vector_thruster_small_from_ion' });
});
