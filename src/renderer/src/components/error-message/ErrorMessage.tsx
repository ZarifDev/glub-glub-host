import './error-message.css'

export function ErrorMessage({ message }: { message?: string }) {
  return message ? (
    <p className="error-message motion-reveal" role="alert">
      {message}
    </p>
  ) : null
}
