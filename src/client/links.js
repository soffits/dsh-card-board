export function openLink(link) {
  if (/^https?:/i.test(link)) {
    window.open(link, '_blank', 'noopener,noreferrer')
    return
  }
  const url = new URL(link, window.location.origin)
  if (url.origin !== window.location.origin) return
  window.history.pushState(null, '', url.pathname + url.search + url.hash)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function onControl(event) {
  const control = event.target?.closest?.('button,a,input,select,textarea,label,[role=button],[role=link],[role=checkbox],[role=menuitem]')
  return Boolean(control) && control !== event.currentTarget
}
