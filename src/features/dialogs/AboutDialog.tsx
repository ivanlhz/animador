import { APP_COPYRIGHT, APP_LICENSE, APP_VERSION, RIVE_DISCLAIMER } from '../../appInfo';

/** Help > About (y File > About en el navegador): versión, licencia, aviso de marca y avisos de terceros. */
export function AboutDialog() {
  const desktop = window.animadorDesktop;
  return (
    <div className="about" style={{ maxWidth: 520, lineHeight: 1.6 }}>
      <p>
        <strong>animador</strong> {APP_VERSION}
        {desktop ? ` (${desktop.platform})` : ''}
      </p>
      <p>
        {APP_COPYRIGHT}. Licencia {APP_LICENSE}: puedes usarlo, copiarlo y modificarlo (ver el archivo LICENSE).
      </p>
      <p>{RIVE_DISCLAIMER}</p>
      <p>
        Incluye componentes de terceros y fuentes con licencia SIL Open Font License:{' '}
        {desktop ? (
          <button className="btn btn--ghost" onClick={() => void desktop.openNotices()}>
            Avisos de terceros
          </button>
        ) : (
          <a href="licenses/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener noreferrer">
            Avisos de terceros
          </a>
        )}
        .
      </p>
    </div>
  );
}
