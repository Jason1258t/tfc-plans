import { build } from 'esbuild';
export async function buildPanel(origin, direct = true, withQueue = false) {
  const mocks = {
    '@/shared/api': `export {subscribeEvents} from './src/shared/api/eventStream'; export const PACK_SERVER_URL=${direct ? "'/forbidden'" : 'location.origin'},appCheck=null,authReady=Promise.resolve(),auth={currentUser:{getIdToken:async()=>'local',getIdTokenResult:async()=>({claims:{role:'admin'}})}}`,
    'firebase/app-check': 'export const getToken=()=>{}',
    '@/shared/lib': "export const timeAgo=()=>'',cx=(...s)=>s.filter(Boolean).join(' ')",
    '@/shared/ui':
      "export {Select} from './src/shared/ui/Select'; export {Button} from './src/shared/ui/Button/Button'; export const ErrorBox='aside',Modal=()=>null,WorkerErrorDetail=()=>null",
    '@/shared/ui/DotMatrix': 'export const DotMatrix=()=>null',
    './QueueSync': 'export const QueueSync=()=>null',
    './WorkerSettings': 'export const WorkerSettings=()=>null',
  };
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
import {useState} from 'react';
import {ServiceQueue,ServiceDetails} from './src/pages/dev/ui/ServiceQueue';
import {useServiceQueue} from './src/pages/dev/model/useServiceQueue';
import './src/app/theme/tokens.css';
function Queue(){
 const service=useServiceQueue(),[id,setId]=useState(null);
 return <><ServiceQueue service={service} native={[]} tasks={[]} snapshot={null} onOpen={()=>{throw Error('Неверная сессия')}} onService={setId}/>{id&&<ServiceDetails key={id} id={id}/>}</>
}
import {createRoot} from 'react-dom/client';
import {WorkerStatus} from './src/pages/dev/ui/WorkerActivity/WorkerStatus';
import {useWorkerSnapshot} from './src/pages/dev/model/useWorkerSnapshot';
function App(){const {snapshot:s,error}=useWorkerSnapshot();return s?<main data-stat={s.stats?.[0]?.model??'empty'} data-published={s.publishedAt} data-id={s.workerEpoch+'-'+s.stateVersion}><WorkerStatus snapshot={s} queue={null}/></main>:<aside>{error}</aside>}
createRoot(document.querySelector('#root')).render(<><App/>${withQueue ? '<Queue/>' : ''}</>);`,
    },
    bundle: true,
    write: false,
    outfile: 'app.js',
    jsx: 'automatic',
    alias: { '@': process.cwd() + '/src' },
    define: {
      'import.meta.env.VITE_OCW_API_URL': JSON.stringify(direct ? origin : ''),
      'process.env.NODE_ENV': '"production"',
    },
    plugins: [
      {
        name: 'local',
        setup(b) {
          b.onResolve({ filter: /.*/ }, ({ path }) =>
            Object.hasOwn(mocks, path) ? { path, namespace: 'mock' } : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({
            contents: mocks[path],
            resolveDir: process.cwd(),
          }));
        },
      },
    ],
  });
  const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text;
  const bundle = result.outputFiles.find((f) => f.path.endsWith('.js')).contents;
  return { css, bundle };
}
export async function command(p) {
  await p.bringToFront();
  await p.evaluate(() => {
    const button = document.querySelector('button[aria-pressed]');
    const expected = button.ariaPressed === 'true' ? 'Возобновление подтверждено.' : 'Пауза подтверждена.';
    button.addEventListener(
      'click',
      () => {
        const start = performance.now();
        window.elapsed = null;
        function frame() {
          const status = [...document.querySelectorAll('[role=status]')].find((e) => e.innerText === expected);
          if (status?.innerText === expected && status.getClientRects().length)
            window.elapsed = performance.now() - start;
          else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      },
      { once: true, capture: true },
    );
  });
  await p.locator('button[aria-pressed]').click();
  return (await p.waitForFunction(() => window.elapsed)).jsonValue();
}
