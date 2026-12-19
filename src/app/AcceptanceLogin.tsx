import { useState } from 'react';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from '@/shared/api';

/** Только dev-сервер приёмки: настоящий вход в локальный Auth Emulator. */
export default function AcceptanceLogin() {
  const [role, setRole] = useState('guest');
  const [message, setMessage] = useState('Без сессии');
  const enter = async () => {
    try {
      if (!auth) throw new Error('Нет локального Auth');
      await signInWithEmailAndPassword(auth, `${role}@acceptance.invalid`, 'synthetic-acceptance-only');
      setMessage(`Выполнен локальный вход: ${role}`);
    } catch {
      setMessage('Вход не удался: запустите эмуляторы и подготовьте синтетические аккаунты');
    }
  };
  return (
    <aside aria-label="Локальная приёмка">
      <p>Локальные эмуляторы · синтетические данные</p>
      <label>
        Тестовая роль{' '}
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="guest">Без прав игрока</option>
          <option value="player">Игрок</option>
          <option value="admin">Администратор</option>
        </select>
      </label>
      <button onClick={() => void enter()}>Войти в эмулятор</button>
      <button onClick={() => void (auth && signOut(auth).then(() => setMessage('Без сессии')))}>
        Выйти из эмулятора
      </button>
      <p role="status">{message}</p>
    </aside>
  );
}
