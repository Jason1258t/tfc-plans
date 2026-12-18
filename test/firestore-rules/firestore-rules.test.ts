import { describe, beforeEach, afterEach, it, expect } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, deleteDoc, updateDoc, collection, addDoc } from 'firebase/firestore';
import fs from 'node:fs';

const RULES = fs.readFileSync('firestore.rules', 'utf8');
const PROJECT_ID = 'demo-tfc-rules';

function playerContext(env: any, uid: string) {
  return env.authenticatedContext(uid, { player: true } as any);
}

function anonContext(env: any, uid: string) {
  return env.authenticatedContext(uid, {} as any);
}

function unauthedContext(env: any) {
  return env.unauthenticatedContext();
}

function dbOf(ctx: any) {
  return ctx.firestore();
}

const EMULATOR_HOST = '127.0.0.1';
const EMULATOR_PORT = Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':').at(-1) || 8080);

async function env() {
  return await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: EMULATOR_PORT, rules: RULES },
  });
}

describe('firestore.rules — nick() и роли (вход)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('аноним без player не может создать задачу', async () => {
    const me = unauthedContext(testEnv);
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'tasks/t1'), { title: 'x', author: 'ab', checklist: [] }));
  });

  it('игрок с player=true может создать свою задачу', async () => {
    const me = playerContext(testEnv, 'uid-alice');
    const d = dbOf(me);
    await assertSucceeds(setDoc(doc(d, 'tasks/t1'), { title: 'Задача', author: 'alice', checklist: [] }));
  });

  it('ник короче 2 символов — отказ при создании задачи', async () => {
    const me = playerContext(testEnv, 'uid-alice');
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'tasks/t2'), { title: 'x', author: 'a', checklist: [] }));
  });

  it('игрок не может сменить author при обновлении задачи', async () => {
    const me = playerContext(testEnv, 'uid-a');
    const d = dbOf(me);
    await assertSucceeds(setDoc(doc(d, 'tasks/t3'), { title: 'A', author: 'alice', checklist: [] }));
    await assertFails(updateDoc(doc(d, 'tasks/t3'), { title: 'A2', author: 'чужой' }));
  });

  it('игрок может обновить свою задачу', async () => {
    const me = playerContext(testEnv, 'uid-a');
    const d = dbOf(me);
    await assertSucceeds(setDoc(doc(d, 'tasks/t4'), { title: 'A', author: 'alice', checklist: [] }));
    await assertSucceeds(updateDoc(doc(d, 'tasks/t4'), { title: 'A2' }));
  });

  it('заголовок задачи пустой — отказ', async () => {
    const me = playerContext(testEnv, 'uid-a');
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'tasks/t5'), { title: '', author: 'alice', checklist: [] }));
  });

  it('чек-лист задачи не список — отказ', async () => {
    const me = playerContext(testEnv, 'uid-a');
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'tasks/t6'), { title: 'A', author: 'alice', checklist: 'несписок' }));
  });

  it('anon (без player) только на чтение задач', async () => {
    const me = anonContext(testEnv, 'uid-x');
    const d = dbOf(me);
    // чтение разрешено player() — анон без player не может даже читать
    await assertFails(getDoc(doc(d, 'tasks/t1')));
  });
});

describe('firestore.rules — grupos/groups', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('игрок создаёт группу с валидным именем', async () => {
    const me = playerContext(testEnv, 'uid-g');
    const d = dbOf(me);
    await assertSucceeds(setDoc(doc(d, 'groups/g1'), { name: 'Группа' }));
  });

  it('имя группы пустое — отказ', async () => {
    const me = playerContext(testEnv, 'uid-g');
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'groups/g2'), { name: '' }));
  });

  it('аноним не может создать группу', async () => {
    const me = unauthedContext(testEnv);
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'groups/g3'), { name: 'x' }));
  });
});

describe('firestore.rules — settings/world (профиль и масштаб)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('игрок пишет settings/world с корректной формой', async () => {
    const me = playerContext(testEnv, 'uid-s');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'settings/world'), {
        profile: 'профиль',
        horizontalScale: 1000,
        verticalScale: 500,
        verified: true,
        updatedBy: 'alice',
      }),
    );
  });

  it('id отличный от world — отказ', async () => {
    const me = playerContext(testEnv, 'uid-s');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'settings/other'), {
        profile: 'п',
        horizontalScale: 1,
        verticalScale: 1,
        verified: true,
        updatedBy: 'alice',
      }),
    );
  });

  it('horizontalScale вне диапазона — отказ', async () => {
    const me = playerContext(testEnv, 'uid-s');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'settings/world'), {
        profile: 'п',
        horizontalScale: -5,
        verticalScale: 1,
        verified: true,
        updatedBy: 'alice',
      }),
    );
  });

  it('updatedBy не nick — отказ', async () => {
    const me = playerContext(testEnv, 'uid-s');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'settings/world'), {
        profile: 'п',
        horizontalScale: 1,
        verticalScale: 1,
        verified: true,
        updatedBy: 'x',
      }),
    );
  });
});

describe('firestore.rules — packUpdates (только notes)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  async function seedPackUpdate(id: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = dbOf(ctx);
      await assertSucceeds(
        setDoc(doc(adminDb, `packUpdates/${id}`), {
          version: '1.0',
          notes: { body: 'старый', source: 'manual', updatedBy: 'alice' },
        }),
      );
    });
  }

  it('игрок правит только notes packUpdates', async () => {
    const me = playerContext(testEnv, 'uid-p');
    const d = dbOf(me);
    await seedPackUpdate('u1');
    await assertSucceeds(
      updateDoc(doc(dbOf(me), 'packUpdates/u1'), {
        notes: { body: 'новый патчноут', source: 'agent', updatedBy: 'bob' },
      }),
    );
  });

  it('изменение не-notes ключа — отказ', async () => {
    const me = playerContext(testEnv, 'uid-p');
    const d = dbOf(me);
    await seedPackUpdate('u2');
    await assertFails(updateDoc(doc(dbOf(me), 'packUpdates/u2'), { version: '2.0' }));
  });

  it('notes.source не из допустимых — отказ', async () => {
    const me = playerContext(testEnv, 'uid-p');
    const d = dbOf(me);
    await seedPackUpdate('u3');
    await assertFails(
      updateDoc(doc(dbOf(me), 'packUpdates/u3'), {
        notes: { body: 'б', source: 'bad', updatedBy: 'alice' },
      }),
    );
  });
});

describe('firestore.rules — files (вложения задач)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('игрок создаёт файл с валидной формой', async () => {
    const me = playerContext(testEnv, 'uid-f');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'files/f1'), {
        name: 'отчёт.txt',
        type: 'text/plain',
        size: 100,
        chunks: 1,
        complete: false,
        createdAt: Date.now(),
        author: 'alice',
        taskId: null,
      }),
    );
  });

  it('файл без обязательного поля — отказ', async () => {
    const me = playerContext(testEnv, 'uid-f');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'files/f2'), {
        name: 'x.txt',
        type: 'text/plain',
        size: 10,
        chunks: 1,
        complete: false,
        // нет createdAt
        author: 'alice',
        taskId: null,
      }),
    );
  });

  it('sha256 не 64 символа — отказ', async () => {
    const me = playerContext(testEnv, 'uid-f');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'files/f3'), {
        name: 'x.txt',
        type: 'text/plain',
        size: 10,
        chunks: 1,
        complete: false,
        createdAt: Date.now(),
        author: 'alice',
        taskId: null,
        sha256: 'короткий',
      }),
    );
  });

  it('удаление своего файла разрешено игроку', async () => {
    const me = playerContext(testEnv, 'uid-f');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'files/f7'), {
        name: 'x.txt',
        type: 'text/plain',
        size: 10,
        chunks: 1,
        complete: false,
        createdAt: Date.now(),
        author: 'alice',
        taskId: null,
      }),
    );
    await assertSucceeds(deleteDoc(doc(d, 'files/f7')));
  });
});

describe('firestore.rules — config (запись запрещена)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('конфиг: любая запись запрещена (write: false)', async () => {
    const me = playerContext(testEnv, 'uid-c');
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'config/x'), { a: 1 }));
  });
});

describe('firestore.rules — kubejsScripts (имя файла по регекспу)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('валидное имя скрипта — разрешено', async () => {
    const me = playerContext(testEnv, 'uid-k');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'kubejsScripts/k1'), {
        fileName: 'zzz_my_script.js',
        text: 'console.log(1);',
        updatedBy: 'alice',
      }),
    );
  });

  it('имя скрипта с заглавными — отказ', async () => {
    const me = playerContext(testEnv, 'uid-k');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'kubejsScripts/k2'), {
        fileName: 'Bad_Name.js',
        text: 'x',
        updatedBy: 'alice',
      }),
    );
  });
});

describe('firestore.rules — datapacks', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('да пак с валидными полями — разрешён', async () => {
    const me = playerContext(testEnv, 'uid-d');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'datapacks/d1'), {
        name: 'Мой да пак',
        entries: [{ a: 1 }],
        updatedBy: 'alice',
      }),
    );
  });

  it('имя да пака пустое — отказ', async () => {
    const me = playerContext(testEnv, 'uid-d');
    const d = dbOf(me);
    await assertFails(setDoc(doc(d, 'datapacks/d2'), { name: '', entries: [], updatedBy: 'alice' }));
  });
});

describe('firestore.rules — onboarding (свой uid)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('пользователь пишет свой onboarding документ', async () => {
    const me = playerContext(testEnv, 'uid-o');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'onboarding/uid-o'), {
        seen: {},
        off: false,
        updatedAt: Date.now(),
      }),
    );
  });

  it('чужой onboarding документ — отказ', async () => {
    const me = playerContext(testEnv, 'uid-o');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'onboarding/чужой'), {
        seen: {},
        off: false,
        updatedAt: Date.now(),
      }),
    );
  });
});

describe('firestore.rules — users/{name} (ключ = ник)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('создаёт пользователя под своим ником и uid', async () => {
    const me = playerContext(testEnv, 'uid-u');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'users/alice'), {
        nick: 'alice',
        uid: 'uid-u',
        firstSeen: Date.now(),
        lastSeen: Date.now(),
      }),
    );
  });

  it('имя документа не равно нику — отказ', async () => {
    const me = playerContext(testEnv, 'uid-u');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'users/чужойник'), {
        nick: 'alice',
        uid: 'uid-u',
        firstSeen: Date.now(),
        lastSeen: Date.now(),
      }),
    );
  });

  it('uid не совпадает с auth.uid — отказ', async () => {
    const me = playerContext(testEnv, 'uid-u');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'users/bob'), {
        nick: 'bob',
        uid: 'другой-uid',
        firstSeen: Date.now(),
        lastSeen: Date.now(),
      }),
    );
  });
});

describe('firestore.rules — visits/{id} (свой заход)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('пишет свой визит с совпадающим uid', async () => {
    const me = playerContext(testEnv, 'uid-v');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'visits/v1'), {
        uid: 'uid-v',
        nick: 'alice',
        startedAt: Date.now(),
        lastAt: Date.now(),
        device: 'desktop',
        events: [],
        expireAt: new Date(),
        dev: false,
      }),
    );
  });

  it('чужой uid в визите — отказ', async () => {
    const me = playerContext(testEnv, 'uid-v');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'visits/v2'), {
        uid: 'чужой-uid',
        nick: 'alice',
        startedAt: Date.now(),
        lastAt: Date.now(),
        device: 'desktop',
        events: [],
        expireAt: new Date(),
        dev: false,
      }),
    );
  });
});

describe('firestore.rules — visitDays (форма даты)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('день в формате ГГГГ-ММ-ДД — разрешён', async () => {
    const me = playerContext(testEnv, 'uid-vd');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'visitDays/2026-12-12'), {
        visits: 1,
        views: 2,
        actions: 3,
        searches: 0,
        nicks: ['alice'],
        updatedAt: Date.now(),
      }),
    );
  });

  it('день с dev- и некорректный день — отказ', async () => {
    const me = playerContext(testEnv, 'uid-vd');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'visitDays/недата'), {
        visits: 1,
        updatedAt: Date.now(),
      }),
    );
  });
});

describe('firestore.rules — guides (создание/правка, не удаление)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  it('создаёт гайд с полной формой', async () => {
    const me = playerContext(testEnv, 'uid-gd');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'guides/g1'), {
        section: 'рецепты',
        title: 'Медный клинок',
        summary: 'кратко',
        body: 'подробно',
        group: 'оружие',
        order: 1,
        checked: 'game',
        hidden: false,
        updatedBy: 'alice',
        icon: null,
      }),
    );
  });

  it('поле checked не из допустимых — отказ', async () => {
    const me = playerContext(testEnv, 'uid-gd');
    const d = dbOf(me);
    await assertFails(
      setDoc(doc(d, 'guides/g2'), {
        section: 'с',
        title: 'т',
        summary: 'с',
        body: 'б',
        group: 'г',
        order: 1,
        checked: 'bad',
        hidden: false,
        updatedBy: 'alice',
        icon: null,
      }),
    );
  });

  it('удаление гайда запрещено', async () => {
    const me = playerContext(testEnv, 'uid-gd');
    const d = dbOf(me);
    await assertSucceeds(
      setDoc(doc(d, 'guides/g3'), {
        section: 'с',
        title: 'т',
        summary: 'с',
        body: 'б',
        group: 'г',
        order: 1,
        checked: 'game',
        hidden: false,
        updatedBy: 'alice',
        icon: null,
      }),
    );
    await assertFails(deleteDoc(doc(d, 'guides/g3')));
  });
});

describe('firestore.rules — addonVersions (ревизии, неизменяемые ключи)', () => {
  let testEnv: any;
  beforeEach(async () => {
    testEnv = await env();
  });
  afterEach(async () => {
    await testEnv.cleanup();
  });

  async function seedAddonVersion(id: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = dbOf(ctx);
      await assertSucceeds(
        setDoc(doc(adminDb, `addonVersions/${id}`), {
          addon: 'tfc',
          version: '1.0.0',
          jar: 'tfc.jar',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          changelog: 'всё',
          status: 'draft',
          checked: 'game',
          checkedNote: 'ок',
          date: '2026-12-12',
          updatedBy: 'alice',
          revisions: [],
        }),
      );
    });
  }

  it('обновляет только разрешенные поля addonVersion', async () => {
    const me = playerContext(testEnv, 'uid-av');
    const d = dbOf(me);
    await seedAddonVersion('a1');
    await assertSucceeds(
      updateDoc(doc(dbOf(me), 'addonVersions/a1'), {
        changelog: 'исправлено',
        status: 'released',
        checked: 'server',
        checkedNote: 'проверено на сервере',
        date: '2026-12-13',
        updatedAt: Date.now(),
        updatedBy: 'bob',
      }),
    );
  });

  it('попытка сменить jar/version/addon — отказ', async () => {
    const me = playerContext(testEnv, 'uid-av');
    const d = dbOf(me);
    await seedAddonVersion('a1');
    await assertFails(updateDoc(doc(d, 'addonVersions/a1'), { jar: 'другой.jar' }));
  });
});

describe('firestore.rules — приватный адрес админки FreeLLMAPI', () => {
  it('только администратор может прочитать один документ; списки и запись запрещены', async () => {
    const testEnv = await env();
    const path = 'gatewayAdmin/freellmapi';
    const fixture = {
      url: 'https://gateway.example.test',
      recoveryCommand: 'echo fixture-only',
      providerInventory: { complete: true, checkedAt: 123, providerIds: ['fixture'] },
      providerRecommendations: [{ providerId: 'other-fixture', title: 'Synthetic' }],
    };
    try {
      await testEnv.withSecurityRulesDisabled(async (ctx: any) => {
        await setDoc(doc(ctx.firestore(), path), fixture);
      });
      const adminDb = testEnv.authenticatedContext('gateway-admin', { player: true, role: 'admin' }).firestore();
      const incompleteAdminDb = testEnv.authenticatedContext('no-player', { role: 'admin' }).firestore();
      const read = await assertSucceeds(getDoc(doc(adminDb, path)));
      expect(read.data()).toEqual(fixture);
      await assertFails(getDoc(doc(dbOf(playerContext(testEnv, 'gateway-player')), path)));
      await assertFails(getDoc(doc(dbOf(anonContext(testEnv, 'gateway-guest')), path)));
      await assertFails(getDoc(doc(dbOf(unauthedContext(testEnv)), path)));
      await assertFails(getDoc(doc(incompleteAdminDb, path)));
      await assertFails(getDocs(collection(adminDb, 'gatewayAdmin')));
      await assertFails(setDoc(doc(adminDb, path), { providerRecommendations: [] }));
    } finally {
      await testEnv.cleanup();
    }
  });
});
