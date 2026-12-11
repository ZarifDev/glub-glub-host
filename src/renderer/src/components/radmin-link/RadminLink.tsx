import { hostApi } from '../../app/glub-glub-host'
import './radmin-link.css'

/** The word "Radmin" wherever the text mentions it: opens the program, or its download page. */
export function RadminLink() {
  return (
    <button type="button" className="radmin-link" onClick={() => void hostApi.openRadmin()}>
      Radmin
    </button>
  )
}
