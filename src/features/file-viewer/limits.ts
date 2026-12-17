/** Лимиты просмотрщика файлов и архивов. */

/** Предел размера одной записи архива, Б (как в reportArchive). */
export const MAX_ENTRY_BYTES = 50 * 1024 * 1024;

/** Лимит для изображения, Б. */
export const IMAGE_LIMIT = 12 * 1024 * 1024;

/** Лимит для текстового превью, Б. */
export const TEXT_LIMIT = 2 * 1024 * 1024;

/** Максимальное число записей в ZIP. */
export const MAX_ENTRY_COUNT = 5000;

/** Максимальная сумма размеров записей в ZIP, Б. */
export const MAX_TOTAL_BYTES = 500 * 1024 * 1024;
