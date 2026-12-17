import { useEffect, useState } from 'react'
import { LinkFailure, linkTablet, type HomeLink, type Resident } from '../cloud/elder'
import { t } from '../i18n'
import type { Lang } from '../types'

/**
 * The shared device's own screens: linking it to the care home, "who is playing?",
 * and giving records made before linking to the right resident. Each resident then
 * uses the ordinary elder screens (ElderApp) with their own record.
 */

/** Kannada first, English under it: the device does not know who is in front of it yet. */
function Both({ k, tag = 'span' }: { k: string; tag?: 'span' | 'h1' | 'p' }) {
  const Tag = tag
  return (
    <Tag className="both">
      {t(k, 'kn')}
      <small>{t(k, 'en')}</small>
    </Tag>
  )
}

function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase()
}

export function ResidentPicker({
  homeName,
  residents,
  onPick,
  onBack,
}: {
  homeName: string
  residents: Resident[]
  onPick: (r: Resident) => void
  onBack: () => void
}) {
  return (
    <div className="elder">
      <div className="picker">
        <p className="picker-home">🏡 {homeName}</p>
        <Both k="whoIsPlaying" tag="h1" />
        <Both k="tapYourName" tag="p" />
        {residents.length === 0 ? (
          <Both k="noResidents" tag="p" />
        ) : (
          <div className="picker-grid">
            {residents.map((r) => (
              <button key={r.id} className="picker-person" onClick={() => onPick(r)}>
                <span className="picker-face" aria-hidden="true">
                  {initials(r.name)}
                </span>
                <span className="picker-name">{r.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="footer-actions">
        <button className="btn-back" onClick={onBack}>
          ← {t('back', 'kn')} · {t('back', 'en')}
        </button>
      </div>
    </div>
  )
}

export function AssignGuest({
  residents,
  onAssign,
  onSkip,
}: {
  residents: Resident[]
  onAssign: (r: Resident) => void
  onSkip: () => void
}) {
  return (
    <div className="elder">
      <div className="picker">
        <Both k="whoseRecords" tag="h1" />
        <Both k="whoseRecordsText" tag="p" />
        <div className="picker-grid">
          {residents.map((r) => (
            <button key={r.id} className="picker-person" onClick={() => onAssign(r)}>
              <span className="picker-face" aria-hidden="true">
                {initials(r.name)}
              </span>
              <span className="picker-name">{r.name}</span>
            </button>
          ))}
        </div>
        <button
          className="btn-big btn-secondary"
          onClick={() => {
            if (window.confirm('These records will stay on this device only and will not be sent. Continue?')) onSkip()
          }}
        >
          {t('notSure', 'kn')} · {t('notSure', 'en')}
        </button>
      </div>
    </div>
  )
}

export function TabletRemoved({ onLinkAgain }: { onLinkAgain: () => void }) {
  return (
    <div className="elder">
      <div className="game link-card">
        <Both k="tabletRemoved" tag="p" />
        <button className="btn-big btn-primary" onClick={onLinkAgain}>
          {t('linkAgain', 'kn')} · {t('linkAgain', 'en')}
        </button>
      </div>
    </div>
  )
}

export function LinkScreen({
  lang,
  firstRun = false,
  onLinked,
  onBack,
  onSkip,
}: {
  lang: Lang
  firstRun?: boolean
  onLinked: (link: HomeLink) => void
  /** Back to the start screen (first run) or to the home screen. */
  onBack: () => void
  /** First run without internet: start using the device now and link later. */
  onSkip?: () => void
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Checking the code needs the internet. Without it, the device can still be used
  // straight away, saving everything on the device, and linked later from home.
  const [online, setOnline] = useState(navigator.onLine)
  const [failedOffline, setFailedOffline] = useState(false)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  const canSkip = Boolean(onSkip) && (!online || failedOffline)

  async function connect() {
    setBusy(true)
    setError(null)
    try {
      onLinked(await linkTablet(code))
    } catch (e) {
      const reason = e instanceof LinkFailure ? e.reason : 'failed'
      if (reason === 'offline') setFailedOffline(true)
      setError(
        t(
          reason === 'notFound'
            ? 'codeNotFound'
            : reason === 'used'
              ? 'codeUsed'
              : reason === 'offline'
                ? 'needInternet'
                : 'tryLater',
          lang,
        ),
      )
      setBusy(false)
    }
  }

  return (
    <div className="elder">
      <div className="game link-card">
        {firstRun ? (
          <>
            <div className="welcome-glyph" aria-hidden="true">
              🙏
            </div>
            <h2>{t('welcomeTitle', lang)}</h2>
            <p className="game-instruction">{t('welcomeText', lang)}</p>
          </>
        ) : (
          <>
            <h2>🔗 {t('connectFamily', lang)}</h2>
            <p className="game-instruction">{t('enterCode', lang)}</p>
          </>
        )}
        <input
          className="code-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label={t('enterCode', lang)}
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        />
        {error && (
          <p className="link-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn-big btn-primary" disabled={code.length !== 6 || busy} onClick={connect}>
          {busy ? t('connecting', lang) : t('connect', lang)}
        </button>
        {canSkip && (
          <>
            <p className="game-instruction">{t('noInternetYet', lang)}</p>
            <button className="btn-big" onClick={onSkip}>
              {t('phoneOnly', lang)}
            </button>
          </>
        )}
      </div>
      <div className="footer-actions">
        <button className="btn-back" onClick={onBack}>
          ← {t('back', lang)}
        </button>
      </div>
    </div>
  )
}
