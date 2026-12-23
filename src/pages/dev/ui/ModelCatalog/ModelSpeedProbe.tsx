import { Tag } from '@/shared/ui';
import { speedProbeDisplay, type SpeedProbeDisplay, type WorkerSpeedProbeSnapshot } from '../../model/speedProbe';
import styles from './ModelSpeedProbe.module.css';
import { providerLabel } from '../../model/executorProvider';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const when = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const stateLabel: Record<SpeedProbeDisplay['state'], string> = {
  loading: 'Загружается снимок',
  unavailable: 'Данных нет',
  'not-run': 'Замер не запускался',
  measured: 'Последний замер',
  incomplete: 'Неполный замер',
  failed: 'Замер не удался',
};

function reason(status: number | null, kind: string | null) {
  if (status === 429 || kind === 'rate-limited') return 'Провайдер ограничил частоту запросов';
  if (status === 401 || status === 403 || kind === 'auth') return 'Провайдер не принял авторизацию';
  if (kind === 'aborted') return 'Замер остановлен';
  if (kind === 'timeout') return 'Истекло время ожидания';
  if (kind === 'empty-stream') return 'В потоке не было сгенерированного текста';
  if (kind === 'upstream') return 'Ошибка на стороне провайдера';
  if (kind === 'network' || kind === 'stream') return 'Соединение с провайдером прервалось';
  return 'Причина не уточнена';
}

function value(raw: number | null, unit: string) {
  return raw === null ? 'Нет данных' : `${number.format(raw)} ${unit}`;
}

export function ModelSpeedProbe({
  speedProbe,
  loading,
  secondProvider = 'freellmapi',
}: {
  speedProbe?: WorkerSpeedProbeSnapshot;
  loading?: boolean;
  secondProvider?: string | null;
}) {
  const slots = speedProbeDisplay(speedProbe, { loading, secondProvider });
  return (
    <section className={styles.root} aria-labelledby="model-speed-probe-heading">
      <h2 id="model-speed-probe-heading">Скорость моделей</h2>
      <p className={styles.caption}>
        Последние контрольные замеры каждого исполнителя. Это не скорость рабочих задач и не оценка качества.
      </p>
      {secondProvider && secondProvider !== 'freellmapi' && (
        <p className={styles.caption}>
          Контрольный замер для второго исполнителя ({providerLabel(secondProvider)}) не поддерживается этим протоколом.
        </p>
      )}
      <div className={styles.slots}>
        {slots.map((entry) => (
          <section aria-label={entry.slot.label} className={styles.card} key={entry.slot.id}>
            <div className={styles.heading}>
              <h3>{entry.slot.label}</h3>
              <Tag>{stateLabel[entry.state]}</Tag>
              {'sample' in entry && entry.stale && <Tag>Исторический замер</Tag>}
            </div>
            {'sample' in entry ? (
              <>
                <p className={styles.caption}>
                  Замер:{' '}
                  <time dateTime={new Date(entry.sample.measuredAt).toISOString()}>
                    {when.format(entry.sample.measuredAt)}
                  </time>
                </p>
                <dl className={styles.metrics}>
                  <div>
                    <dt>Запрошенная модель</dt>
                    <dd>{entry.sample.requestedModel}</dd>
                  </div>
                  <div>
                    <dt>Модель по данным ответа</dt>
                    <dd>{entry.sample.actualModel ?? 'Не указана'}</dd>
                  </div>
                  {entry.slot.id === 'freellmapi' && (
                    <div>
                      <dt>Внутренний шлюз</dt>
                      <dd>{entry.sample.upstreamGateway ?? 'Не подтверждён'}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Первый токен (TTFT)</dt>
                    <dd>{value(entry.sample.ttftMs, 'мс')}</dd>
                  </div>
                  <div>
                    <dt>Первый видимый ответ</dt>
                    <dd>{value(entry.sample.firstAnswerMs, 'мс')}</dd>
                  </div>
                  <div>
                    <dt>Скорость генерации (decode)</dt>
                    <dd>{value(entry.sample.decodeTps, 'ток./с')}</dd>
                  </div>
                  <div>
                    <dt>Скорость за весь запрос (E2E)</dt>
                    <dd>{value(entry.sample.endToEndTps, 'ток./с')}</dd>
                  </div>
                  <div>
                    <dt>Длительность запроса</dt>
                    <dd>{value(entry.sample.durationMs, 'мс')}</dd>
                  </div>
                </dl>
                {entry.sample.usageSemantics === 'estimated' && (
                  <p className={styles.caption}>Токены и токены/с оценочные.</p>
                )}
                {entry.state === 'failed' && (
                  <p className={styles.failure}>
                    {entry.sample.httpStatus !== null ? `HTTP ${entry.sample.httpStatus}: ` : ''}
                    {reason(entry.sample.httpStatus, entry.sample.errorClass)}.
                  </p>
                )}
              </>
            ) : null}
          </section>
        ))}
      </div>
    </section>
  );
}
