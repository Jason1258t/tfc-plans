ServerEvents.recipes((event) => {
  // #1078: только сопоставление проверенных игровых ID. Количество исходных рецептов и расход не меняются; обратный крафт блока возвращает эквивалент IE.
  if (!Item.exists('goingnuclear:lead_ingot') || !Item.exists('goingnuclear:raw_uranium')) return;

  if (Item.exists('immersiveengineering:ingot_lead')) {
    // Включая старый свинец Going Nuclear через общий тег. Блок сохраняет свой исходный игровой ID.
    const leadRecipes = [
      'cooling_towers_banner_pattern',
      'dry_cask',
      'fallout_armor_trim_smithing_template_from_uranium',
      'lead_block',
      'lead_boots',
      'lead_chestplate',
      'lead_helmet',
      'lead_leggings',
      'lead_pipe',
      'lead_tank',
      'purification_core',
      'rbmk_shield',
      'reprocessing_plant',
    ];
    leadRecipes.forEach((id) =>
      event.replaceInput({ id: `goingnuclear:${id}` }, 'goingnuclear:lead_ingot', '#c:ingots/lead'),
    );
    // Обратный крафт исходного блока возвращает канонический слиток IE в прежнем количестве.
    const reverse = 'goingnuclear:lead_ingot_from_block';
    event.remove({ id: reverse });
    event.shapeless('9x immersiveengineering:ingot_lead', ['goingnuclear:lead_block']).id(reverse);
  }

  const uranium = 'tfc_ie_addon:powder/uraninite';
  if (Item.exists(uranium)) {
    // Ранние игровые аксессуары остаются доступны из существующего материала TFC; старые запасы сохраняют применение.
    ['fallout_armor_trim_smithing_template_from_uranium', 'geiger_counter', 'radiation_banner_pattern'].forEach((id) =>
      event.replaceInput({ id: `goingnuclear:${id}` }, 'goingnuclear:raw_uranium', [
        'goingnuclear:raw_uranium',
        uranium,
      ]),
    );
    // Замена только входного предмета одного уже существующего рецепта; никакого нового процесса или бесплатного выхода.
    // Допуск на игровом стенде после #1079: проверить поддержку составного входа и стоимость в реестре.
    event.replaceInput({ id: 'goingnuclear:sequenced_assembly/yellowcake' }, 'goingnuclear:crushed_uranium_ore', [
      'goingnuclear:crushed_uranium_ore',
      uranium,
    ]);
  }
});
