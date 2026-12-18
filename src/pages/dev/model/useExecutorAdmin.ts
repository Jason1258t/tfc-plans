import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '@/shared/api';

export function useExecutorAdmin(): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!auth) return;
    let revision = 0;
    const stop = onIdTokenChanged(auth, (user) => {
      const current = ++revision;
      setAdmin(false);
      if (!user) return;
      void user
        .getIdTokenResult()
        .then(({ claims }) => {
          if (revision === current) setAdmin(claims.player === true && claims.role === 'admin');
        })
        .catch(() => undefined);
    });
    return () => {
      revision++;
      stop();
    };
  }, []);
  return admin;
}
