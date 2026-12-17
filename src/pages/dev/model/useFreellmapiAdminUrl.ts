import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from '@/shared/api';
import { freellmapiAdminUrl } from './freellmapi';

/** Ссылка живёт вне публичной сборки; правила Firestore разрешают чтение только администратору. */
export function useFreellmapiAdminUrl(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!auth || !db) return;
    const link = doc(db, 'gatewayAdmin', 'freellmapi');
    let revision = 0;
    const stop = onIdTokenChanged(auth, (user) => {
      const current = ++revision;
      setUrl(null);
      if (!user) return;
      void user
        .getIdTokenResult()
        .then(async ({ claims }) => {
          if (current !== revision || claims.player !== true || claims.role !== 'admin') return;
          const address = (await getDocFromServer(link)).data()?.url;
          if (current === revision) setUrl(freellmapiAdminUrl(typeof address === 'string' ? address : undefined));
        })
        .catch(() => {
          if (current === revision) setUrl(null);
        });
    });
    return () => {
      revision++;
      stop();
    };
  }, []);
  return url;
}
