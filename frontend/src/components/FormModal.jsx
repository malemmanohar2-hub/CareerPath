import Modal from './Modal'
import Button from './Button'

/** Modal wrapper for create/edit forms. The form must use id={formId} so the footer button can submit it. */
export default function FormModal({ open, onClose, title, formId, submitting, submitLabel = 'Save', children }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button type="submit" form={formId} loading={submitting}>{submitLabel}</Button>
        </>
      )}
    >
      {children}
    </Modal>
  )
}
