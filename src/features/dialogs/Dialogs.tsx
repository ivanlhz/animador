import type { ReactNode } from 'react';
import { editorStore, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { AboutDialog } from './AboutDialog';
import { LottieTestDialog } from './LottieTestDialog';
import { PreviewDialog } from './PreviewDialog';
import { RecoverDialog } from './RecoverDialog';
import { ShortcutsDialog } from './ShortcutsDialog';

export function Dialog({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && editorStore.openDialog(null)}>
      <div className="dialog" role="dialog" aria-label={title}>
        <div className="dialog__header">
          <h2 className="dialog__title">{title}</h2>
          <button className="btn dialog__close" onClick={() => editorStore.openDialog(null)}>
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Dialogs() {
  const dialog = useEditor((s) => s.dialog);
  if (dialog === 'preview') return <Dialog title={LABELS.preview.text}><PreviewDialog /></Dialog>;
  if (dialog === 'lottie') return <Dialog title={LABELS.testLottie.text}><LottieTestDialog /></Dialog>;
  if (dialog === 'recover') return <Dialog title={LABELS.recover.text}><RecoverDialog /></Dialog>;
  if (dialog === 'shortcuts') return <Dialog title={LABELS.shortcuts.text}><ShortcutsDialog /></Dialog>;
  if (dialog === 'about') return <Dialog title={LABELS.about.text}><AboutDialog /></Dialog>;
  return null;
}
