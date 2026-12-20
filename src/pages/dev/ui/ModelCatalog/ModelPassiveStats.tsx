import { useEffect, useState } from 'react';
import { Select, TableWrap } from '@/shared/ui';
import type { PassiveMetric, PassiveStats } from '../../model/passiveStats';

const errorLabels: Record<string, string> = {
  timeout: 'Таймаут',
  'rate-limit': 'Ограничение частоты (429)',
  server: 'Сбой сервера',
  network: 'Сетевая ошибка',
  cancelled: 'Отмена',
  unknown: 'Причина неизвестна',
};
const labels: [PassiveMetric, string][] = [
  ['ttft', 'Первый непустой вывод'],
  ['firstAnswer', 'Первый видимый ответ'],
  ['stream', 'Длительность стрима'],
  ['decode', 'Интервал генерации'],
];
const ms = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value)} мс`
    : 'Не измерено';
export function ModelPassiveStats({ data, loading }: { data?: PassiveStats; loading?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [days, setDays] = useState(1);
  const [executor, setExecutor] = useState('');
  const [model, setModel] = useState('');
  const [project, setProject] = useState('');
  if (loading)
    return (
      <section aria-label="Рабочие стримы">
        <h2>Рабочие стримы</h2>
        <p role="status">Загружаются пассивные измерения…</p>
      </section>
    );
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.rows))
    return (
      <section aria-label="Рабочие стримы">
        <h2>Рабочие стримы</h2>
        <p>
          Пассивные измерения ещё не опубликованы в снимке воркера. Обновите состояние после публикации нового снимка.
        </p>
      </section>
    );
  const rows = data.rows.filter(
    (r) =>
      r.days === days &&
      (!executor || r.executor === executor) &&
      (!model || r.model === model) &&
      (!project || r.project === project),
  );
  const window = data.windows.find((w) => w.days === days);
  const staleSnapshot = now - data.asOf > 86400000;
  return (
    <section aria-label="Рабочие стримы">
      <h2>Рабочие стримы</h2>
      <p>
        Пассивные наблюдения OpenCode SDK. Это не контрольные пробы, физические сетевые вызовы или оценка качества.
        Нагрузки не считаются сопоставимыми.
      </p>
      <p>
        Срез: {new Date(data.asOf).toLocaleString('ru-RU')}. Источник: локальные события воркера.{' '}
        {staleSnapshot && 'Снимок устарел.'}
      </p>
      <label>
        Период{' '}
        <Select aria-label="Период рабочих стримов" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={1}>24 часа</option>
          <option value={7}>7 дней</option>
          <option value={30}>30 дней</option>
        </Select>
      </label>
      <label>
        Исполнитель{' '}
        <Select aria-label="Исполнитель рабочих стримов" value={executor} onChange={(e) => setExecutor(e.target.value)}>
          <option value="">Все исполнители</option>
          {[...new Set(data.rows.map((r) => r.executor))].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </Select>
      </label>
      <label>
        Модель{' '}
        <Select aria-label="Модель рабочих стримов" value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="">Все модели</option>
          {[...new Set(data.rows.map((r) => r.model))].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </Select>
      </label>
      <label>
        Проект{' '}
        <Select aria-label="Проект рабочих стримов" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">Все проекты</option>
          {[...new Set(data.rows.map((r) => r.project))].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </Select>
      </label>
      {window?.truncated && (
        <p>Показана часть групп: всего {window.totalGroups}. Выборка ограничена опубликованным снимком.</p>
      )}
      {!rows.length && (
        <p>
          В этом периоде и разрезе нет опубликованных рабочих образцов. Отсутствие измерения не означает нулевую
          задержку или отсутствие ошибок.
        </p>
      )}
      {rows.map((r) => (
        <article key={JSON.stringify([r.days, r.project, r.executor, r.model, r.role, r.harnessVersion])}>
          <h3>
            {r.model} · {r.executor}
          </h3>
          <p>
            {r.project} · {r.role || 'Роль неизвестна'} · OpenCode {r.harnessVersion ?? 'Версия неизвестна'}. Образцов:{' '}
            {r.samples}; попыток: {r.independentAttempts}. Попытки не являются независимыми кейсами качества.
          </p>
          <p>
            Последнее измерение: {new Date(r.measuredAt).toLocaleString('ru-RU')}.{' '}
            {staleSnapshot || now > r.validUntil ? 'Данные устарели.' : 'Срок свежести — 24 часа.'}
          </p>
          <TableWrap>
            <table aria-label={`Задержки ${r.model} ${r.executor}`}>
              <thead>
                <tr>
                  <th>Измерение</th>
                  <th>Известно / всего</th>
                  <th>p50</th>
                  <th>p95</th>
                </tr>
              </thead>
              <tbody>
                {labels.map(([key, label]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td>
                      {r[`${key}N`] ?? 0} / {r.samples}
                    </td>
                    <td>{ms(r[`${key}P50Ms`])}</td>
                    <td>{(r[`${key}N`] ?? 0) < 20 ? 'Недостаточно данных (нужно 20)' : ms(r[`${key}P95Ms`])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <p>
            Завершено SDK: {r.outcomes.completed ?? 0}; отказов SDK: {r.outcomes.failed ?? 0}; отмен:{' '}
            {r.outcomes.cancelled ?? 0}; исход неизвестен: {r.outcomes.unknown ?? 0}.
          </p>
          {Object.entries(r.errors ?? {}).map(([kind, count]) => (
            <p key={kind}>
              {errorLabels[kind] ?? 'Другая ошибка SDK'}: {count}
            </p>
          ))}
          <p>Транспортные повторы и шлюз неизвестны. Токены/с не рассчитаны: семантика токенов не подтверждена.</p>
        </article>
      ))}
    </section>
  );
}
