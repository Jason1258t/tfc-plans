import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from '@/shared/api';
import { freellmapiAdminConfig, type FreellmapiAdminConfig } from './freellmapi';

/** Настройки живут вне публичной сборки; правила Firestore разрешают чтение только администратору. */
export function useFreellmapiAdminConfig(): FreellmapiAdminConfig | null {
  const [config, setConfig] = useState<FreellmapiAdminConfig | null>(null);
  useEffect(() => {
    if (!auth || !db) return;
    const link = doc(db, 'gatewayAdmin', 'freellmapi');
    let revision = 0;
    const stop = onIdTokenChanged(auth, (user) => {
      const current = ++revision;
      setConfig(null);
      if (!user) return;
      void user
        .getIdTokenResult()
        .then(async ({ claims }) => {
          if (current !== revision || claims.player !== true || claims.role !== 'admin') return;
          const fields = (await getDocFromServer(link)).data();
          if (current === revision) setConfig(freellmapiAdminConfig(fields));
        })
        .catch(() => {
          if (current === revision) setConfig(null);
        });
    });
    return () => {
      revision++;
      stop();
    };
  }, []);
  return config;
}
