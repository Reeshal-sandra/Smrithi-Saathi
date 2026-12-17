import { cloudEnabled } from './cloud/config'

export type Role = 'elder' | 'caregiver' | 'family'

/**
 * The first screen on a device nobody has signed in on yet. Each person signs in to their
 * own side only: a shared device with the care home's 6-digit code, the person in charge
 * and family members with email and password. Both languages are shown together, since
 * the language setting belongs to each elder and is not known yet.
 */
export default function StartScreen({ onChoose }: { onChoose: (role: Role) => void }) {
  return (
    <div className="start">
      <h1 className="start-title">
        ಸ್ವಾಗತ <span>· Welcome</span>
      </h1>
      <p className="start-sub">ನೀವು ಯಾರು? · Who is signing in?</p>
      <div className="start-choices three">
        <button className="start-choice" onClick={() => onChoose('elder')}>
          <span className="start-glyph" aria-hidden="true">
            🙏
          </span>
          <span className="start-name">ಹಿರಿಯರು</span>
          <span className="start-en">Elder</span>
          <span className="start-how">
            {cloudEnabled ? 'The home’s shared device' : 'Open the elder’s screen'}
          </span>
        </button>
        <button className="start-choice" onClick={() => onChoose('caregiver')}>
          <span className="start-glyph" aria-hidden="true">
            🏡
          </span>
          <span className="start-name">ಆರೈಕೆ ಮನೆ</span>
          <span className="start-en">Care home</span>
          <span className="start-how">
            {cloudEnabled ? 'Person in charge: email and password' : 'Open the care home page'}
          </span>
        </button>
        <button className="start-choice" onClick={() => onChoose('family')}>
          <span className="start-glyph" aria-hidden="true">
            👪
          </span>
          <span className="start-name">ಕುಟುಂಬ</span>
          <span className="start-en">Family</span>
          <span className="start-how">
            {cloudEnabled ? 'See your relative and the weekly report' : 'See this device’s records and the weekly report'}
          </span>
        </button>
      </div>
    </div>
  )
}
