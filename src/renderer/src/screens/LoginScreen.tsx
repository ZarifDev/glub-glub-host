import { faArrowUpRightFromSquare, faSpinner } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { DeviceLogin } from '../../../shared/contract'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { CopyRow } from '../components/CopyRow'
import { ErrorText } from '../components/ErrorText'
import { Group } from '../components/Group'
import { describeError, mineServer } from '../mine-server'

export function LoginScreen({ onDone }: { onDone: () => void }) {
  const [deviceLogin, setDeviceLogin] = useState<DeviceLogin>()
  const [isStarting, setIsStarting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()

  async function login(): Promise<void> {
    setIsStarting(true)
    setErrorMessage(undefined)
    try {
      setDeviceLogin(await mineServer.startLogin())
      setIsStarting(false)
      await mineServer.finishLogin()
      onDone()
    } catch (error) {
      setErrorMessage(describeError(error))
      setDeviceLogin(undefined)
      setIsStarting(false)
    }
  }

  return (
    <main className="screen">
      <h1 className="title">GitHub</h1>
      {deviceLogin ? (
        <>
          <p className="device-code">{deviceLogin.userCode}</p>
          <Group>
            <CopyRow label="Código" value={deviceLogin.userCode} shownValue="Copiar" />
            <ActionRow
              label="Abrir GitHub"
              trailingIcon={faArrowUpRightFromSquare}
              onClick={() => void mineServer.openExternal(deviceLogin.verificationUri)}
            />
          </Group>
          <Group>
            <ActionRow label="Aguardando confirmação" icon={faSpinner} iconTone="tone-accent" isSpinning />
          </Group>
        </>
      ) : (
        <>
          <Button label={errorMessage ? 'Tentar de novo' : 'Entrar com GitHub'} isDisabled={isStarting} onClick={login} />
          <ErrorText message={errorMessage} />
        </>
      )}
    </main>
  )
}
