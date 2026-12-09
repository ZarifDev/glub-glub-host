import './avatar.css'

const AVATAR_REQUEST_SIZE = 64

export function Avatar({ login }: { login: string }) {
  return <img className="avatar" src={`https://github.com/${login}.png?size=${AVATAR_REQUEST_SIZE}`} alt="" />
}
