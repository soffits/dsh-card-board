import { createElement as h } from 'react'
import { Modal } from '@deepseek-ai/dsh-client-ui-primitives'

export function Sheet({ open, onClose, title, closeLabel, children }) {
  return h(Modal, { open, onClose, title, closeLabel, className: 'cb-sheetModal', contentClassName: 'cb-sheet' }, children)
}
