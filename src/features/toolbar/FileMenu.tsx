import { editorStore } from '../../store/useEditor';
import { LABELS, type LabelId } from '../../ui/labels';
import { useDropdown } from '../common/useDropdown';
import { useFileActions } from './useFileActions';

export function FileMenu() {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLDivElement>();
  const actions = useFileActions();
  const item = (label: LabelId, run: () => void) => (
    <button
      className="menu__item"
      onClick={() => {
        setOpen(false);
        run();
      }}
    >
      {LABELS[label].text}
      <small>{LABELS[label].hint}</small>
    </button>
  );

  return (
    <div className="menu" ref={ref}>
      <button className="btn btn--ghost" title={LABELS.file.hint} aria-expanded={open} onClick={toggle}>
        {LABELS.file.text}
      </button>
      {open && (
        <div className="menu__list" role="menu">
          {item('newFile', actions.newFile)}
          {item('open', () => void actions.open())}
          {item('save', () => void actions.save())}
          {item('saveAs', () => void actions.save(true))}
          <div className="menu__separator" />
          {item('importSvg', () => void actions.importSvgFile())}
          {item('importImage', () => void actions.importImageFile())}
          {item('exportLottie', actions.exportLottieFile)}
          {item('testLottie', () => editorStore.openDialog('lottie'))}
          {item('exportRiv', actions.exportRivFile)}
          <div className="menu__separator" />
          {item('recover', () => editorStore.openDialog('recover'))}
          {item('shortcuts', () => editorStore.openDialog('shortcuts'))}
          {item('about', () => editorStore.openDialog('about'))}
        </div>
      )}
    </div>
  );
}
