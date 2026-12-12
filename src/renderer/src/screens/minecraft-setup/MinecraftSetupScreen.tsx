import { faFolderOpen } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { useAsyncAction } from '../../hooks/use-async-action'

interface MinecraftSetupScreenProps {
  onChosen: () => void
  onSkip: () => void
}

export function MinecraftSetupScreen({ onChosen, onSkip }: MinecraftSetupScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const choose = () =>
    run(async () => {
      await hostApi.pickMinecraftFolder()
      onChosen()
    })

  return (
    <StepScreen
      title="Pasta do Minecraft"
      description="Não achamos a sua pasta"
      actions={
        <>
          <ErrorMessage message={errorMessage} />
          <Button label="Escolher pasta" icon={faFolderOpen} isBusy={isBusy} onClick={() => void choose()} />
          <Button label="Depois" variant="secondary" isDisabled={isBusy} onClick={onSkip} />
        </>
      }
    />
  )
}
