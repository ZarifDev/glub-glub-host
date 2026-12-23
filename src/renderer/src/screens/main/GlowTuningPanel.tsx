import { useMemo, useState } from 'react'
import { faCopy, faPaste, faRotateLeft } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { SelectRow } from '../../components/select-row/SelectRow'
import {
  GLOW_COLOR_ROLES, GLOW_NUMERIC_KEYS, GLOW_PLAYBACK_OPTIONS, GLOW_POSITION_MAX, isAnimatedGlow, normalizeGlowValue,
  RADIANS_PER_DEGREE, resolveGlowPalette, type AnimatedGlowAppearance, type GlowColorRole, type GlowNumericKey, type ServerGlowProfiles, type ServerGlowTuning
} from '../../components/server-status/server-glow-tuning'
import { GLOW_FIELD_UNITS_PER_SECOND } from '../../components/server-status/server-glow-flow'
import { useCopy } from '../../hooks/use-copy'
import { CopyFeedback } from '../../components/copy-feedback/CopyFeedback'
import { useAsyncAction } from '../../hooks/use-async-action'
import { GlowNumberField } from './GlowNumberField'
import { readGlowClipboard, writeGlowClipboard } from './use-glow-profiles'

const FACTOR = { unit: '×', scale: 0.01, step: 0.05, min: 0 }
const ANGLE = { unit: '°', scale: 1, step: 1 }
const MOTION_RATE = GLOW_FIELD_UNITS_PER_SECOND * FACTOR.scale
const CONTROLS: Record<GlowNumericKey, { label: string; unit: string; scale: number; step: number; min?: number; hint?: string }> = {
  speed: { label: 'Velocidade do fluxo', unit: 'un/s', scale: MOTION_RATE, step: 0.05, min: 0, hint: 'Unidades do gradiente por segundo' },
  direction: { label: 'Direção do fluxo', ...ANGLE, hint: '0° para a direita, 90° para cima' },
  morphSpeed: { label: 'Ritmo da deformação', unit: '°/s', scale: MOTION_RATE / RADIANS_PER_DEGREE, step: 1, min: 0 },
  shape: { label: 'Intensidade da deformação', ...FACTOR },
  size: { label: 'Tamanho das formas', ...FACTOR },
  stretch: { label: 'Alongamento', ...FACTOR },
  formAngle: { label: 'Inclinação das formas', ...ANGLE },
  definition: { label: 'Definição da borda', ...FACTOR, hint: 'Ajusta a nitidez do contorno' },
  softness: { label: 'Suavidade do halo', ...FACTOR, hint: 'Ajusta a névoa em volta do contorno' },
  drift: { label: 'Ondulação do fluxo', ...FACTOR },
  turbulence: { label: 'Turbulência', ...FACTOR, hint: 'Adiciona filamentos menores à névoa' },
  pointer: { label: 'Reação ao ponteiro', ...FACTOR, hint: 'Mova o ponteiro sobre o gradiente para ver o efeito' },
  color: { label: 'Variação de cor', ...FACTOR },
  saturation: { label: 'Saturação', ...FACTOR },
  position: { label: 'Posição horizontal', unit: '%', scale: 1, step: 1, min: 0 },
  yellow: { label: 'Intensidade do tom quente', ...FACTOR }
}

const COLOR_LABELS: Record<GlowColorRole, string> = {
  backdrop: 'Fundo', ambient: 'Cor base', crest: 'Crista', light: 'Luz', cool: 'Tom frio', warm: 'Tom quente'
}

const APPEARANCE_LABELS: Record<AnimatedGlowAppearance, string> = {
  open: 'Aberto', starting: 'Abrindo', transfer: 'Transferindo', stopping: 'Parando'
}

interface GlowTuningPanelProps {
  appearance: AnimatedGlowAppearance
  tuning: ServerGlowTuning
  onChange: (tuning: ServerGlowTuning) => void
  onReset: () => void
  saveError?: string
}

export function GlowTuningPanel({ appearance, tuning, onChange, onReset, saveError }: GlowTuningPanelProps) {
  const { copy, isCopied, errorMessage } = useCopy()
  const pasteAction = useAsyncAction()
  const [copiedProfiles, setCopiedProfiles] = useState<ServerGlowProfiles>()
  const [isPasted, setIsPasted] = useState(false)
  const copyPreset = () => copy(writeGlowClipboard(appearance, tuning, getComputedStyle(document.documentElement)))

  const applyPreset = (source: AnimatedGlowAppearance, preset: ServerGlowTuning) => {
    const palette = resolveGlowPalette(source, preset.palette, getComputedStyle(document.documentElement))
    onChange({ ...preset, palette })
    setCopiedProfiles(undefined)
    setIsPasted(true)
  }

  const pastePreset = () => pasteAction.run(async () => {
    setIsPasted(false)
    setCopiedProfiles(undefined)
    const copied = readGlowClipboard(await hostApi.readClipboard())
    const { source } = copied
    const preset = source && copied.profiles[source]
    if (source && preset) applyPreset(source, preset)
    else setCopiedProfiles(copied.profiles)
  })

  const palette = useMemo(() => resolveGlowPalette(appearance, tuning.palette, getComputedStyle(document.documentElement)), [appearance, tuning.palette])

  return (
    <ListGroup title="Ajustar gradiente">
      <p className="glow-tuning-notice" role="status">Gradiente de reserva. Ondulação, turbulência e ponteiro exigem WebGL.</p>
      <p className="glow-tuning-reduced-motion" role="status">O sistema está com movimento reduzido.</p>
      <SelectRow
        label="Modo de movimento"
        options={[...GLOW_PLAYBACK_OPTIONS]}
        value={tuning.playback}
        onChange={(value) => {
          const option = GLOW_PLAYBACK_OPTIONS.find((mode) => mode.value === value)
          if (option) onChange({ ...tuning, playback: option.value })
        }}
      />
      <div className="glow-tuning-fields">
        {GLOW_NUMERIC_KEYS.map((key) => {
          const control = CONTROLS[key]
          const requiresMotion = key === 'speed' || key === 'direction' || key === 'morphSpeed' || key === 'pointer'
          const requiresWebGL = key === 'drift' || key === 'pointer' || key === 'turbulence'
          const disabledReason = requiresMotion && tuning.playback === 'static' ? 'Escolha um modo com movimento'
            : key === 'drift' && tuning.shape === 0 ? 'Aumente a deformação'
            : key === 'yellow' && tuning.color === 0 ? 'Aumente a variação de cor'
            : undefined
          return (
            <label className="glow-tuning-field" key={`${appearance}:${key}`} title={disabledReason ?? control.hint}
              data-motion-only={requiresMotion || undefined} data-webgl-only={requiresWebGL || undefined}>
              <span>{control.label}</span>
              <GlowNumberField
                label={control.label}
                unit={control.unit}
                step={control.step}
                min={control.min}
                max={key === 'position' ? GLOW_POSITION_MAX : undefined}
                value={Number((tuning[key] * control.scale).toFixed(3))}
                disabledReason={disabledReason}
                onChange={(value) => {
                  const next = normalizeGlowValue(key, value / control.scale)
                  if (next !== tuning[key]) onChange({ ...tuning, [key]: next })
                }}
              />
            </label>
          )
        })}
      </div>
      <div className="glow-tuning-fields">
        {GLOW_COLOR_ROLES.map((role) => {
          const disabledReason = (role === 'cool' || role === 'warm') && tuning.color === 0 ? 'Aumente a variação de cor'
            : role === 'warm' && tuning.yellow === 0 ? 'Aumente o tom quente'
            : undefined
          return (
            <label className="glow-tuning-color" key={role} title={disabledReason}>
              <span>{COLOR_LABELS[role]}</span>
              <input
                type="color"
                value={palette[role]}
                disabled={Boolean(disabledReason)}
                onChange={(event) => onChange({ ...tuning, palette: { ...tuning.palette, [role]: event.currentTarget.value } })}
              />
            </label>
          )
        })}
      </div>
      <div className="glow-tuning-actions">
        <div className="copy-anchor">
          <Button label="Copiar preset" icon={faCopy} size="compact" variant="secondary" onClick={() => void copyPreset()} />
          <CopyFeedback isCopied={isCopied} />
        </div>
        <Button label="Colar preset" icon={faPaste} size="compact" variant="secondary" isBusy={pasteAction.isBusy} onClick={() => void pastePreset()} />
        <Button label="Usar padrão" icon={faRotateLeft} size="compact" variant="neutral-secondary" onClick={() => {
          setIsPasted(false)
          setCopiedProfiles(undefined)
          onReset()
        }} />
      </div>
      {copiedProfiles && (
        <SelectRow label="Preset de origem" value="" options={[
          { value: '', label: 'Escolher estado' },
          ...Object.keys(copiedProfiles).filter(isAnimatedGlow).map((key) => ({ value: key, label: APPEARANCE_LABELS[key] }))
        ]} onChange={(value) => {
          if (!isAnimatedGlow(value)) return
          const preset = copiedProfiles[value]
          if (preset) applyPreset(value, preset)
        }} />
      )}
      {isPasted && <p className="glow-tuning-feedback" role="status">Preset aplicado.</p>}
      <ErrorMessage message={saveError ?? pasteAction.errorMessage ?? errorMessage} />
    </ListGroup>
  )
}
