import { createElement as h, useState } from 'react'
import { IconChevronDownOutlineRegular, IconChevronUpOutlineRegular, IconDragHandleOutlineRegular, IconPinFillRegular, IconPinOutlineRegular, Menu } from '@deepseek-ai/dsh-client-ui-primitives'

export function ArrangeControls({ t, arrange }) {
  const [open, setOpen] = useState(false)
  const items = [
    { id: 'pin', label: t(arrange.pinned ? 'arrange.unpin' : 'arrange.pin'), icon: h(IconPinOutlineRegular, { size: 14 }) },
    { id: 'up', label: t('arrange.up'), icon: h(IconChevronUpOutlineRegular, { size: 14 }), disabled: !arrange.canUp },
    { id: 'down', label: t('arrange.down'), icon: h(IconChevronDownOutlineRegular, { size: 14 }), disabled: !arrange.canDown },
  ]
  const choose = id => {
    setOpen(false)
    if (id === 'pin') arrange.onPin()
    else arrange.onMove(id === 'up' ? -1 : 1)
  }
  const onKeyDown = event => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    const delta = event.key === 'ArrowUp' ? -1 : 1
    if (delta < 0 ? arrange.canUp : arrange.canDown) arrange.onMove(delta)
  }
  const onPointerDown = event => { if (event.pointerType === 'mouse') arrange.onGrip(event) }
  return [
    arrange.pinned && h('span', { key: 'pin', className: 'cb-pinMark', role: 'img', title: t('arrange.pinned'), 'aria-label': t('arrange.pinned') }, h(IconPinFillRegular, { size: 14 })),
    h(Menu, {
      key: 'menu',
      open,
      onClose: () => setOpen(false),
      onSelect: choose,
      items,
      align: 'end',
      portal: true,
      compact: true,
      className: 'cb-cardMenu',
      anchor: h('button', { type: 'button', className: `cb-cardLink cb-cardMore${open ? ' cb-open' : ''}`, title: t('arrange.menu'), 'aria-label': t('arrange.menu'), 'aria-haspopup': 'menu', 'aria-expanded': open, onPointerDown, onClick: () => setOpen(value => !value), onKeyDown }, h(IconDragHandleOutlineRegular, { size: 14 })),
    }),
  ]
}
