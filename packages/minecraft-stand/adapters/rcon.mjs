/**
 * RCON вместо консоли сервера: команды с ответами. Нужен там, где важен ответ команды (в том числе проверки печати
 * схем, которые гоняют свой сценарий внутри игры), а не только сама отправка строки в stdin.
 */
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const COMMAND_TIMEOUT = 60_000;

/** Пакет RCON: [длина int32le][id][тип][тело][0][0] */
function packet(id, type, body) {
  const data = Buffer.alloc(14 + Buffer.byteLength(body));
  data.writeInt32LE(10 + Buffer.byteLength(body), 0);
  data.writeInt32LE(id, 4);
  data.writeInt32LE(type, 8);
  data.write(body, 12, 'utf8');
  return data;
}

/** Один запрос — один ответ; тип 2 — команда, тип 0 — ответ. */
export function rconCommand({ port, password, host = '127.0.0.1', command, timeoutMs = COMMAND_TIMEOUT, signal }) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ port, host });
    let buffered = Buffer.alloc(0);
    let sent = false;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      socket.destroy();
      if (error) reject(error);
      else resolve(value);
    };
    const abort = () => finish(new Error('Команда RCON отменена'));
    const timer = setTimeout(() => finish(new Error(`RCON не ответил за ${timeoutMs / 1000} с`)), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) return abort();
    socket.once('error', (error) => finish(error));
    socket.once('connect', () => socket.write(packet(1, 3, password)));
    socket.on('data', (chunk) => {
      buffered = Buffer.concat([buffered, chunk]);
      while (buffered.length >= 12) {
        const length = buffered.readInt32LE(0);
        if (buffered.length < length + 4) return;
        const type = buffered.readInt32LE(8);
        const body = buffered.subarray(12, length + 2).toString('utf8');
        buffered = buffered.subarray(length + 4);
        // Тип 2 — ответ авторизации (первый может быть пустым); тип 0 — ответ на команду.
        if (type === 2) {
          if (sent) continue;
          sent = true;
          socket.write(packet(2, 2, command));
        } else if (type === 0) {
          finish(null, body);
          return;
        }
      }
    });
  });
}

/** Свободный порт на loopback сервера. */
async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function readKeyValue(file, separator) {
  const text = await fs.readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf(separator);
    if (at > 0) map.set(line.slice(0, at), line.slice(at + 1));
  }
  return map;
}

const stringList = (values, label) => {
  if (!Array.isArray(values) || values.some((v) => typeof v !== 'string' || /[\r\n\0]/.test(v)))
    throw new Error(`${label}: массив строк без перевода строки`);
};

/**
 * options: { password?: '…' } — пароль иначе случайный; шаг объявляет команды в `rcon: { commands: [...] }`.
 * Команды отправляются после готовности процесса, каждая — с ответом; ответы идут в артефакт rcon.txt.
 */
export const rcon = {
  checkTypes: {
    'rcon-contains': (context, check) => (context.state.rcon?.text ?? '').includes(check.text),
    'rcon-absent': (context, check) => !(context.state.rcon?.text ?? '').includes(check.text),
  },
  validate(step, options) {
    if (step.kind !== 'server') throw new Error('rcon: только серверный шаг');
    if (options.password !== undefined && (typeof options.password !== 'string' || !options.password))
      throw new Error('rcon.password: непустая строка');
    if (options.commands !== undefined) stringList(options.commands, 'rcon.commands');
    const commands = step.rcon?.commands ?? options.commands ?? [];
    stringList(commands, 'rcon.commands');
    if (step.rcon !== undefined && (typeof step.rcon !== 'object' || Array.isArray(step.rcon)))
      throw new Error('rcon: нужен объект');
  },
  async prepare({ game, step, state }, options) {
    const file = path.join(game, 'server.properties');
    const properties = await readKeyValue(file, '=');
    properties.set('enable-rcon', 'true');
    properties.set('rcon.port', String(await freePort()));
    properties.set('rcon.password', options.password ?? randomBytes(12).toString('hex'));
    properties.set('broadcast-rcon-to-ops', 'false');
    await fs.writeFile(file, [...properties].map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
    state.rcon = {
      port: Number(properties.get('rcon.port')),
      password: properties.get('rcon.password'),
      commands: step.rcon?.commands ?? options.commands ?? [],
      replies: [],
    };
  },
  async onReady(context) {
    const { state, output, signal } = context;
    // Остановку шага делает backend: адаптер только выполняет свои команды до неё.
    if (!state.rcon?.commands.length) return;
    const lines = [];
    for (const command of state.rcon.commands) {
      let reply;
      try {
        reply = await rconCommand({
          port: state.rcon.port,
          password: state.rcon.password,
          command,
          signal,
        });
      } catch (error) {
        reply = `ОШИБКА: ${error.message}`;
      }
      state.rcon.replies.push(reply);
      lines.push(`> ${command}`, reply);
    }
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, 'rcon.txt'), `${lines.join('\n')}\n`);
    state.rcon.text = lines.join('\n');
  },
  afterRun({ state }) {
    const text = state.rcon?.text;
    if (text === undefined) return [];
    return [{ name: 'Ответы RCON', status: text.includes('ОШИБКА:') ? 'failed' : 'passed' }];
  },
};

/** Общая валидация своих проверок адаптера: строка text обязательна. */
export function validateTextCheck(check) {
  if (typeof check.text !== 'string' || !check.text) throw new Error(`Проверка ${check.id}: нужен text`);
}
