import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Network } from '@capacitor/network'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SplashScreen } from '@capacitor/splash-screen'
import { useLocation, useNavigate } from 'react-router-dom'
import { useArchive } from './ArchiveProvider'

export function MobileShellEffects() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { realtimeStatus } = useArchive()
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let disposed = false
    let statusListener: { remove: () => Promise<void> } | undefined
    let backListener: { remove: () => Promise<void> } | undefined
    void StatusBar.setOverlaysWebView({ overlay: false })
    void StatusBar.setStyle({ style: Style.Dark })
    void StatusBar.setBackgroundColor({ color: '#F7F5F0' })
    void SplashScreen.hide()

    void App.addListener('appStateChange', ({ isActive }) => {
      document.dispatchEvent(new Event(isActive ? 'archive-resume' : 'archive-pause'))
      if (isActive) document.dispatchEvent(new Event('visibilitychange'))
    }).then(listener => {
      if (disposed) void listener.remove()
      else statusListener = listener
    })
    void App.addListener('backButton', ({ canGoBack }) => {
      if (pathname !== '/' && (canGoBack || window.history.length > 1)) navigate(-1)
      else void App.exitApp()
    }).then(listener => {
      if (disposed) void listener.remove()
      else backListener = listener
    })
    return () => {
      disposed = true
      void statusListener?.remove()
      void backListener?.remove()
    }
  }, [navigate, pathname])

  useEffect(() => {
    let disposed = false
    let networkListener: { remove: () => Promise<void> } | undefined
    void Network.getStatus().then(({ connected }) => {
      if (!disposed) setOffline(!connected)
    })
    void Network.addListener('networkStatusChange', ({ connected }) => setOffline(!connected))
      .then(listener => {
        if (disposed) void listener.remove()
        else networkListener = listener
      })
    return () => {
      disposed = true
      void networkListener?.remove()
    }
  }, [])

  const notice = offline ? 'You are offline. Changes cannot be saved.'
    : realtimeStatus === 'reconnecting' ? 'Reconnecting live updates…'
      : realtimeStatus === 'unavailable' ? 'Live updates are unavailable. Reopen the archive to refresh.' : ''
  return notice ? <div className="offline-banner" role="status">{notice}</div> : null
}
