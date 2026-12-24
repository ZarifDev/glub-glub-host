import { faBox, faCaretDown, faCube, faFire, faGamepad, faGem } from '@fortawesome/free-solid-svg-icons'
import { useId, useRef, useState } from 'react'
import type { MinecraftLauncher, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { LAUNCHERS_KEY } from '../../hooks/cache-keys'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { Button } from '../button/Button'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { IconButton } from '../icon-button/IconButton'
import { START_SERVER } from './opening-actions'

const LAUNCHER_PRESENTATION = {
  prism: { name: 'Prism', icon: faGem },
  curseforge: { name: 'CurseForge', icon: faFire },
  minecraft: { name: 'Minecraft', icon: faCube }
} satisfies Record<MinecraftLauncher, { name: string; icon: typeof faBox }>

const loadLaunchers = () => hostApi.listLauncherShortcuts()

interface ServerLaunchActionProps {
  canOpen: boolean
  start?: { isDisabled: boolean; onClick: () => void }
  /** The group whose server is in a game with no window: there is nothing to open, only to bring back. */
  hiddenGame?: WorldRepo
}

export function ServerLaunchAction({ canOpen, start, hiddenGame }: ServerLaunchActionProps) {
  const { value: launchers, errorMessage: detectionError } = useLoadedValue(loadLaunchers, { isEnabled: canOpen, refreshOnFocus: true, cacheKey: LAUNCHERS_KEY })
  const { isBusy, errorMessage, run } = useAsyncAction()
  const [chosenLauncher, setChosenLauncher] = useState<MinecraftLauncher>()
  const pickerId = useId()
  const picker = useRef<HTMLDivElement>(null)
  const selected = launchers?.find(({ launcher }) => launcher === chosenLauncher) ?? launchers?.[0]
  const presentation = selected && LAUNCHER_PRESENTATION[selected.launcher]
  const hasPicker = canOpen && (launchers?.length ?? 0) > 1
  const launch = () => {
    if (canOpen && selected) void run(() => hostApi.openLauncher(selected.launcher))
  }
  const choose = (launcher: MinecraftLauncher) => {
    setChosenLauncher(launcher)
    picker.current?.hidePopover()
  }

  if (hiddenGame) {
    return (
      <div className="server-launch-action">
        <Button size="prominent" label="Voltar ao jogo" hint="Mostra de novo a janela do Minecraft" icon={faGamepad} isDisabled={!canOpen} isBusy={isBusy} onClick={() => void run(() => hostApi.returnToGame(hiddenGame))} />
        <ErrorMessage message={errorMessage} />
      </div>
    )
  }

  return (
    <div className="server-launch-action" title={canOpen && launchers?.length === 0 ? 'Nenhum launcher compatível encontrado' : undefined}>
      <div className="launcher-control" data-with-picker={hasPicker || undefined}>
        <Button
          size="prominent"
          label={start ? START_SERVER.label : presentation ? `Abrir no ${presentation.name}` : 'Abrir no launcher'}
          hint={start ? START_SERVER.hint : selected && 'Abre o launcher para você jogar'}
          variant={start ? START_SERVER.variant : canOpen ? 'primary' : 'surface'}
          icon={start ? START_SERVER.icon : presentation?.icon ?? faBox}
          iconUrl={start ? undefined : selected?.iconUrl}
          isDisabled={start?.isDisabled ?? (!canOpen || !selected)}
          isBusy={!start && isBusy}
          onClick={start?.onClick ?? launch}
        />
        {hasPicker && <IconButton variant="prominent" icon={faCaretDown} label="Escolher launcher" popoverTarget={pickerId} isDisabled={isBusy} />}
      </div>
      {hasPicker && (
        <div className="launcher-picker" id={pickerId} ref={picker} popover="auto" role="group" aria-label="Launchers instalados">
          {launchers?.map(({ launcher, iconUrl }) => {
            const option = LAUNCHER_PRESENTATION[launcher]
            return (
              <Button key={launcher} size="compact" variant="surface" label={option.name} icon={option.icon} iconUrl={iconUrl}
                isPressed={launcher === selected?.launcher} onClick={() => choose(launcher)} />
            )
          })}
        </div>
      )}
      {canOpen && <ErrorMessage message={errorMessage ?? detectionError} />}
    </div>
  )
}
