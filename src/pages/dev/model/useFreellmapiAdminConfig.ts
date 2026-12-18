import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from '@/shared/api';
import { freellmapiAdminConfig, type FreellmapiAdminConfig } from './freellmapi';
import { providerRecommendations, type ProviderRecommendations } from './providerRecommendations';

/** Настройки живут вне публичной сборки; правила Firestore разрешают чтение только администратору. */
type ProtectedAdminConfig = FreellmapiAdminConfig & { recommendations: ProviderRecommendations };

export function useFreellmapiAdminConfig(): ProtectedAdminConfig | null {
  const [config, setConfig] = useState<ProtectedAdminConfig | null>(null);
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
          const base = freellmapiAdminConfig(fields);
          if (current === revision)
            setConfig(base ? { ...base, recommendations: providerRecommendations(fields, Date.now()) } : null);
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
