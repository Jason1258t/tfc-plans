/** Изолированный режим браузерной приёмки; production-конфигурация здесь не используется. */
export const acceptance = import.meta.env.DEV && import.meta.env.MODE === 'acceptance';
if (import.meta.env.MODE === 'acceptance' && !import.meta.env.DEV)
  throw new Error('Режим приёмки разрешён только на dev-сервере');
if (acceptance && location.hostname !== '127.0.0.1') throw new Error('Режим приёмки требует адрес 127.0.0.1');

export const acceptanceFirebase = {
  projectId: 'demo-tfc-screenshots',
  apiKey: 'demo-tfc-screenshots-dummy-key',
  authDomain: '127.0.0.1',
};
