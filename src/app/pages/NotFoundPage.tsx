import { Link } from '../components/Link';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

export function NotFoundPage() {
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={ui.pageHeading}>Page not found</h1>
        <p className={ui.lede}>There is no page at this address. It may have been a routine or exercise that is no longer here.</p>
      </div>
      <p><Link to={{ name: 'home' }}>Go to Home</Link></p>
    </div>
  );
}
