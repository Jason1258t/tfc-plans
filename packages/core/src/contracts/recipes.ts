/**
 * Рецепт сайта — формат public/recipes.json. Каждая запись — один рецепт мода или KubeJS
 * с сырым JSON в j (формат зависит от типа t и мода; схему не накладываем).
 */
export interface Recipe {
  /** Путь к файлу рецепта: «мод:путь/в/data/ns/recipe/…json» */
  i: string;
  /** Тип рецепта: «мод:тип» (minecraft:smelting, tfc:anvil, create:crushing и т. п.) */
  t: string;
  /** Источник: jar мода или kubejs */
  s: string;
  /** Сырой JSON рецепта (схему не накладываем — зависит от t) */
  j: Record<string, unknown>;
}

/** recipes.json — массив рецептов */
export type Recipes = Recipe[];
