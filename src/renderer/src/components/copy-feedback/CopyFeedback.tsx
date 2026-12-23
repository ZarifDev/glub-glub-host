import './copy-feedback.css'

interface CopyFeedbackProps {
  isCopied: boolean
  hasFailed?: boolean
}

export function CopyFeedback({ isCopied, hasFailed }: CopyFeedbackProps) {
  return (
    <span className="copy-feedback-region" role="status" aria-atomic="true">
      <span className="copy-feedback" data-visible={isCopied || hasFailed || undefined} data-failed={hasFailed || undefined} aria-hidden={!isCopied && !hasFailed}>
        {hasFailed ? 'Não copiou' : 'Copiado'}
      </span>
    </span>
  )
}
