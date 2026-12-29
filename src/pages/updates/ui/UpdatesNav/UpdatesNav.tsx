import { NavLink } from 'react-router-dom';
import styles from './UpdatesNav.module.css';

/** Переключатель «Лента / Свежесть модов» — общий для двух страниц обновлений */
export function UpdatesNav() {
  return (
    <nav className={styles.nav}>
      <NavLink to="/updates" end>
        Лента обновлений
      </NavLink>
      <NavLink to="/freshness">Свежесть модов</NavLink>
    </nav>
  );
}
