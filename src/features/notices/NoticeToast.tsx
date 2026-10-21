import { useEffect } from 'react';
import { editorStore, useEditor } from '../../store/useEditor';

const NOTICE_MS = 4200;

export function NoticeToast() {
  const notice = useEditor((s) => s.notice);
  useEffect(() => {
    if (!notice || notice.actions) return;
    const timer = window.setTimeout(editorStore.dismissNotice, NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  if (!notice) return null;
  return (
    <div className={`toast ${notice.tone === 'error' ? 'toast--error' : ''}`} role="status">
      <span>{notice.text}</span>
      {notice.actions?.map((action) => (
        <button
          key={action.label}
          className="toast__action"
          onClick={() => {
            editorStore.dismissNotice();
            action.run();
          }}
        >
          {action.label}
        </button>
      ))}
      <button onClick={editorStore.dismissNotice} aria-label="Cerrar aviso">
        ✕
      </button>
    </div>
  );
}
