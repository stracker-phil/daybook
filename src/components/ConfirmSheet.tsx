import { useId } from "react";
import { useStore } from "../state/store";
import { Modal } from "./Modal";

interface Props {
  title: string;
  text: string;
  action: string;
  /** The action loses something: a red button instead of the filled default one. */
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** A question before a change the owner may not expect: Cancel (also Escape) and the action button. */
export function ConfirmSheet({ title, text, action, danger, onCancel, onConfirm }: Props) {
  const id = useId();
  return (
    <Modal role="alertdialog" labelledBy={`${id}-title`} describedBy={`${id}-text`} onClose={onCancel}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-text`}>{text}</p>
      <div className="sheet__actions">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={danger ? "btn btn--danger" : "btn btn--primary"} autoFocus onClick={onConfirm}>
          {action}
        </button>
      </div>
    </Modal>
  );
}

/** Shows the question `useStore.getState().confirm` asked, in whichever window mounts it. */
export function ConfirmHost() {
  const confirmation = useStore((s) => s.confirmation);
  if (!confirmation) return null;
  return (
    <ConfirmSheet
      title={confirmation.title}
      text={confirmation.text}
      action={confirmation.action}
      danger={confirmation.danger}
      onCancel={() => confirmation.answer(false)}
      onConfirm={() => confirmation.answer(true)}
    />
  );
}
