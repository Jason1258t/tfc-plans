import { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, BarChart3 } from 'lucide-react';
import { Button, ErrorBox } from '@/shared/ui';
import { cx } from '@/shared/lib';
import { devApi, type WorkerModelStat } from '../../model/api';
import styles from './WorkerStats.module.css';

function fmtMs(ms: number | null | undefined): string {
  const value = Number(ms ?? 0);
  if (!Number.isFinite(value)) return '—';
  if (value < 1000) return `${value} мс`;
  return `${(value / 1000).toFixed(1)} с`;
}

function fmtTokens(tokens: { input?: number; output?: number; reasoning?: number } | null | undefined): string {
  if (!tokens) return '—';
  const out = Number(tokens.output ?? 0);
  const total = out + Number(tokens.input ?? 0) + Number(tokens.reasoning ?? 0);
  return total ? `${total} (ответа ${out})` : '—';
}

interface BenchProject {
  name: string;
  description: string;
  url: string;
  stars: number;
  /** 'stream' — бенч на стриме генерации (TTFT, токены/сек, задержки); 'quality' — оценка качества ответов. */
  type: 'stream' | 'quality';
}

/** Открытые и доступные для установки проекты для оценки работы модели.
 * Собраны в отдельную секцию отчётов со статистикой, как требует задача #644. */
const BENCH_PROJECTS: BenchProject[] = [
  {
    name: 'vLLM bench',
    description:
      'Высокопроизводительный клиент бенчмаркинга сервинг-эндпоинтов vLLM: измеряет TTFT, токены в секунду, задержки генерации на стриме модели.',
    url: 'https://github.com/vllm-project/vllm-bench',
    stars: 53,
    type: 'stream',
  },
  {
    name: 'vLLM benchmark (backprop-ai)',
    description: 'Бенчмаркинг возможностей сервинга vLLM: производительность генерации под нагрузкой.',
    url: 'https://github.com/backprop-ai/vllm-benchmark',
    stars: 59,
    type: 'stream',
  },
  {
    name: 'llama.cpp (llama-bench)',
    description:
      'Встроенный бенчмарк llama.cpp: измеряет токены в секунду и латентность генерации на локальном железе.',
    url: 'https://github.com/ggerganov/llama.cpp',
    stars: 72000,
    type: 'stream',
  },
  {
    name: 'llm-speed-bench',
    description:
      'Бенчмарк скорости стриминга для AI-агентов: токены в секунду, TTFT, стоимость внутри опенсорсных клиентов.',
    url: 'https://github.com/itlmkz/llm-speed-bench',
    stars: 0,
    type: 'stream',
  },
  {
    name: 'LMSYS Chatbot Arena',
    description:
      'Оценка качества ответов моделей живыми пользователями в слепом сравнении — Elo-рейтинг и таблица лидеров.',
    url: 'https://lmarena.ai/',
    stars: 0,
    type: 'quality',
  },
  {
    name: 'MT-Bench (FastChat)',
    description:
      'Набор из 80 многовопросов для автоматической оценки качества ответов модели (судья-модель), без растраты токенов на тесты.',
    url: 'https://github.com/lm-sys/FastChat',
    stars: 0,
    type: 'quality',
  },
  {
    name: 'DeepEval',
    description:
      'Открытый фреймворк оценки качества LLM (G-Eval, выявление галлюцинаций, сравнение ответов), интегрируемый в тесты.',
    url: 'https://github.com/confident-ai/deepeval',
    stars: 0,
    type: 'quality',
  },
];

/** Статистика по моделям воркера, собранная обёрткой воркера (не агентскими инструкциями).
 * Показывает попытки, ошибки, задержки и токены ответа по каждой модели Nvidia, плюс
 * отдельную секцию со ссылками на открытые бенчи и инструменты оценки качества. */
export function WorkerStats({ snapshot }: { snapshot?: { stats?: WorkerModelStat[] } | null }) {
  const [stats, setStats] = useState<WorkerModelStat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    if (snapshot?.stats) {
      setStats(snapshot.stats);
      setLoaded(true);
      return;
    }
    try {
      setError(null);
      const data = await devApi.workerStats();
      setStats(Array.isArray(data) ? data : []);
      setLoaded(true);
    } catch (e) {
      setError((e as Error).message);
      setLoaded(true);
    }
  }

  useEffect(() => {
    void load();
  }, [snapshot?.stats]);

  if (!loaded) {
    return (
      <section className={styles.root} aria-label="Статистика моделей воркера">
        <p className={styles.hint}>Загружаю статистику моделей…</p>
      </section>
    );
  }

  const list = stats ?? [];
  if (error) {
    return (
      <section className={styles.root} aria-label="Статистика моделей воркера">
        <ErrorBox>Не удалось загрузить статистику моделей: {error}</ErrorBox>
      </section>
    );
  }
  if (!list.length) {
    return (
      <section className={styles.root} aria-label="Статистика моделей воркера">
        <p className={styles.empty}>
          Статистики моделей ещё нет — она накапливается по мере выполнения задач воркером.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.root} aria-label="Статистика моделей воркера">
      <div className={styles.head}>
        <h2>Статистика моделей</h2>
        <p className={styles.hint}>
          Собрано обёрткой воркера: генерация токенов ответа, задержки, ошибки и время выполнения по моделям Nvidia.
        </p>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label="Статистика по моделям">
          <thead>
            <tr>
              <th>Модель</th>
              <th className="num">Попыток</th>
              <th className="num">Успешно</th>
              <th className="num">Ошибок</th>
              <th className="num">Задержек</th>
              <th className="tokens">Токены ответа</th>
              <th className="time">Время</th>
              <th className="num">Последняя</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => {
              const okRate = s.attempts ? Math.round((s.completed / s.attempts) * 100) : 0;
              return (
                <tr key={s.model}>
                  <td className={styles.model} title={s.model}>
                    {s.model}
                  </td>
                  <td className={styles.num}>{s.attempts}</td>
                  <td className={styles.num}>
                    <span className={cx(styles.badge, okRate === 100 && s.attempts > 0 ? styles.ok : styles.bad)}>
                      {s.completed}
                    </span>
                  </td>
                  <td className={styles.num}>{s.failed}</td>
                  <td className={styles.num}>{s.delays}</td>
                  <td className={styles.tokens}>{fmtTokens(s.tokens)}</td>
                  <td className={styles.time}>{fmtMs(s.durationMs)}</td>
                  <td className={styles.num} title={new Date(s.lastAt).toLocaleString('ru-RU')}>
                    {s.lastAt
                      ? new Date(s.lastAt).toLocaleString('ru-RU', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <section className={styles.bench}>
        <div className={styles.benchHead}>
          <BarChart3 size={16} />
          <h3>Бенчи и инструменты оценки модели</h3>
        </div>
        <p className={styles.benchNote}>
          Открытые и доступные для установки проекты, которые оценивают качество работы модели или замеряют
          производительность по стриму генерации (а не растрату токенов на тесты).
        </p>
        <div className={styles.benchList}>
          {BENCH_PROJECTS.map((p) => (
            <a key={p.url} href={p.url} target="_blank" rel="noopener noreferrer" className={styles.benchItem}>
              <div className={styles.benchBody}>
                <div className={styles.benchTop}>
                  <span className={cx(styles.benchName, p.type === 'stream' ? styles.typeStream : styles.typeQuality)}>
                    {p.type === 'stream' ? 'Стрим' : 'Качество'}
                  </span>
                  <span className={styles.benchStars} title={p.stars + ' звёзд на GitHub'}>
                    ★ {p.stars}
                  </span>
                </div>
                <div className={styles.benchNameBig}>{p.name}</div>
                <p className={styles.benchDesc}>{p.description}</p>
              </div>
              <ExternalLink size={14} className={styles.benchLink} />
            </a>
          ))}
        </div>
      </section>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setStats(null);
          setLoaded(false);
          setError(null);
          void load();
        }}
      >
        <ArrowRight size={14} /> Обновить
      </Button>
    </section>
  );
}
