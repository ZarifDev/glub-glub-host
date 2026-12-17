import './copy-feedback.css'

interface CopyFeedbackProps {
  isCopied: boolean
  placement?: 'above' | 'after'
}

export function CopyFeedback({ isCopied, placement = 'above' }: CopyFeedbackProps) {
  return (
    <span role="status" aria-atomic="true">
      <span className="copy-feedback" data-placement={placement} data-visible={isCopied || undefined} aria-hidden={!isCopied}>
        Copiado
      </span>
    </span>
  )
}
