import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import { isProviderId, scopedInstance } from '../../model/executorProvider';

/**
 * Страница агента /dev/agent/:provider остаётся входом на страницу основного инстанса
 * этого провайдера. При загрузке снимка воркера ищет инстанс с role='primary' и
 * совпадающим провайдером и перенаправляет на /dev/executor/:id.
 * Если в снимке нет реестра инстансов (старый воркер) — ведёт на страницу провайдера.
 */
export function AgentRedirect() {
  const { provider } = useParams<{ provider: string }>();
  const navigate = useNavigate();
  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const redirected = useRef(false);

  useEffect(() => {
    if (redirected.current || !loaded || !isProviderId(provider)) return;
    if (snapshotError) {
      void navigate(`/dev/providers/${provider}`, { replace: true });
      redirected.current = true;
      return;
    }
    const instances = snapshot ? (snapshot.instances ?? []).map((item) => scopedInstance(snapshot, item)) : null;
    if (instances && instances.length > 0) {
      const main =
        instances.find((inst) => inst.role === 'primary' && inst.provider === provider) ??
        instances.find((inst) => inst.id === 'freellmapi' && inst.provider === provider);
      if (main) {
        void navigate(`/dev/executor/${main.id}`, { replace: true });
        redirected.current = true;
        return;
      }
    }
    // Нет реестра инстансов или нет основного инстанса этого провайдера — на страницу провайдера.
    void navigate(`/dev/providers/${provider}`, { replace: true });
    redirected.current = true;
  }, [provider, navigate, loaded, snapshot, snapshotError]);

  return null;
}
